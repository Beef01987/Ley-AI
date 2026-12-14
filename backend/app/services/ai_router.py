import base64
import json
import os
from collections.abc import AsyncGenerator
from datetime import datetime, timezone
import httpx
from fastapi import HTTPException
from google import genai
from google.genai import types
from openai import AsyncOpenAI

from app.schemas import ChatMessageSchema, ChatRequest
from app.services.tools import execute_tool

AGENT_SYSTEM_ADDON = (
    "You are an autonomous multi-step AI agent with ONLY these three exact function names:\n"
    "1. `web_search(query)` — Search the live web for current events, rankings, facts, or documentation.\n"
    "2. `read_webpage(url)` — Fetch and read text from a specific HTTP/HTTPS URL.\n"
    "3. `calculate_expression(expression)` — Safely evaluate exact arithmetic or scientific math.\n\n"
    "Strict tool rules:\n"
    "- ONLY call `web_search`, `read_webpage`, or `calculate_expression`. NEVER call `web_read_page`, `open_url`, or any other tool name.\n"
    "- In most cases, 1 or 2 `web_search` calls provide complete snippets and source URLs—answer directly from those results without extra page reads.\n"
    "- Never repeat the exact same search query or URL twice.\n"
    "- Cite source URLs clearly when presenting web research."
)

GEMINI_TOOLS = [
    types.Tool(
        function_declarations=[
            types.FunctionDeclaration(
                name="web_search",
                description="Search the live internet for up-to-date facts, news, rankings, documentation, or comparisons.",
                parameters={
                    "type": "OBJECT",
                    "properties": {
                        "query": {
                            "type": "STRING",
                            "description": "Specific search query.",
                        }
                    },
                    "required": ["query"],
                },
            ),
            types.FunctionDeclaration(
                name="read_webpage",
                description="Fetch and extract clean readable text from a specific HTTP/HTTPS URL.",
                parameters={
                    "type": "OBJECT",
                    "properties": {
                        "url": {
                            "type": "STRING",
                            "description": "Full http:// or https:// URL to read.",
                        }
                    },
                    "required": ["url"],
                },
            ),
            types.FunctionDeclaration(
                name="calculate_expression",
                description="Safely evaluate exact arithmetic or scientific math expressions (supports sqrt, log, sin, cos, tan, abs, round, pi, e).",
                parameters={
                    "type": "OBJECT",
                    "properties": {
                        "expression": {
                            "type": "STRING",
                            "description": "Math expression to evaluate, e.g. '(1450 * 0.12) + sqrt(144)'.",
                        }
                    },
                    "required": ["expression"],
                },
            ),
        ]
    )
]

OPENAI_STYLE_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "web_search",
            "description": "Search the live internet for up-to-date facts, news, rankings, documentation, or comparisons.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Specific search query."}
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "read_webpage",
            "description": "Fetch and extract clean readable text from a specific HTTP/HTTPS URL.",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "Full http:// or https:// URL to read."}
                },
                "required": ["url"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "calculate_expression",
            "description": "Safely evaluate exact arithmetic or scientific math expressions.",
            "parameters": {
                "type": "object",
                "properties": {
                    "expression": {"type": "string", "description": "Math expression to evaluate."}
                },
                "required": ["expression"],
            },
        },
    },
]

_TOOL_NAME_ALIASES = {
    "web_search": "web_search",
    "search_web": "web_search",
    "search": "web_search",
    "read_webpage": "read_webpage",
    "web_read_page": "read_webpage",
    "read_page": "read_webpage",
    "fetch_url": "read_webpage",
    "calculate_expression": "calculate_expression",
    "calculate": "calculate_expression",
    "calc": "calculate_expression",
}

MAX_AGENT_STEPS = 5


def _is_gemini_quota_error(exc: Exception) -> bool:
    msg = str(exc).upper()
    return "429" in msg or "RESOURCE_EXHAUSTED" in msg or "QUOTA" in msg


def _is_payload_too_large_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return "413" in msg or "request too large" in msg or "tokens per minute" in msg


def _is_tool_validation_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return "tool call validation failed" in msg or "was not in request.tools" in msg


def _format_message_with_documents(
    msg: ChatMessageSchema, max_doc_chars: int = 24000
) -> str:
    """Combine extracted text from attached documents/code files with the user prompt."""
    doc_sections: list[str] = []
    for att in getattr(msg, "attachments", []) or []:
        extracted = getattr(att, "extractedText", None)
        if extracted:
            trimmed_doc = extracted[:max_doc_chars]
            doc_sections.append(
                f"[Attached Document: {att.name}]\n```\n{trimmed_doc}\n```"
            )
    if not doc_sections:
        return msg.content
    return "\n\n".join(doc_sections + [msg.content]).strip()


def _prepare_compact_messages(
    messages: list[dict], max_history: int = 8, max_chars_per_msg: int = 4500
) -> list[dict]:
    """Keep system message + recent messages trimmed to fit tight free-tier TPM limits."""
    if not messages:
        return []
    system_msgs = [m for m in messages if m.get("role") == "system"]
    non_system = [m for m in messages if m.get("role") != "system"][-max_history:]

    trimmed: list[dict] = list(system_msgs)
    for m in non_system:
        content = m.get("content")
        if isinstance(content, str) and len(content) > max_chars_per_msg:
            trimmed.append(
                {**m, "content": content[:max_chars_per_msg] + "\n...[truncated]"}
            )
        else:
            trimmed.append(m)
    return trimmed


def build_system_instruction(request: ChatRequest) -> str:
    """Combine assistant identity, current date, personality prompt, agent tool guidance, and optional memory notes."""
    now_utc = datetime.now(timezone.utc)
    today_str = now_utc.strftime("%B %d, %Y")
    current_year = now_utc.year

    temporal_and_formatting_rules = (
        f"Current Date: {today_str} (Year: {current_year}).\n"
        f"- For any 'current', 'latest', 'today', or time-sensitive query, ALWAYS include '{current_year}' in your `web_search` query and prioritize {current_year} results over older years.\n"
        f"- Never present 2023 or 2024 news as 'current' when today is {today_str}.\n"
        "- Markdown Formatting Rule: Whenever you output a Markdown table, ALWAYS place a blank line before the header row and put every row on its own separate line starting and ending with `|`.\n"
        "- Never use HTML tags like `<br>` inside Markdown tables; separate multiple points in a table cell using `•` or `;` on a single line."
    )

    parts = [
        f"Your name is {request.config.assistantName}.",
        temporal_and_formatting_rules,
        request.config.personalityPrompt.strip(),
        AGENT_SYSTEM_ADDON,
    ]

    if request.config.memoryEnabled and request.config.customMemoryNotes.strip():
        parts.append(
            "Persistent User Memory & Preferences (use naturally when relevant):\n"
            + request.config.customMemoryNotes.strip()
        )

    return "\n\n".join(part for part in parts if part)


def _build_gemini_contents(request: ChatRequest) -> list[types.Content]:
    formatted_contents: list[types.Content] = []
    for msg in request.messages:
        if msg.role not in ("user", "assistant"):
            continue
        combined_text = _format_message_with_documents(msg, max_doc_chars=28000)
        parts = [types.Part.from_text(text=combined_text)]
        for att in getattr(msg, "attachments", []) or []:
            if att.mimeType.startswith("image/") and att.dataBase64:
                parts.append(
                    types.Part.from_bytes(
                        data=base64.b64decode(att.dataBase64),
                        mime_type=att.mimeType,
                    )
                )
        formatted_contents.append(
            types.Content(
                role="model" if msg.role == "assistant" else "user",
                parts=parts,
            )
        )
    return formatted_contents


async def call_gemini(request: ChatRequest, system_instruction: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="GEMINI_API_KEY is missing in backend/.env. Add your key or switch to another model.",
        )

    client = genai.Client(api_key=api_key)
    contents = _build_gemini_contents(request)
    seen_calls: set[str] = set()

    try:
        for _step in range(MAX_AGENT_STEPS):
            response = await client.aio.models.generate_content(
                model=request.model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=request.config.temperature,
                    tools=GEMINI_TOOLS,
                ),
            )

            function_calls = response.function_calls or []
            if not function_calls:
                return response.text or "(No text returned by Gemini.)"

            if response.candidates and response.candidates[0].content:
                contents.append(response.candidates[0].content)

            tool_response_parts = []
            for fc in function_calls:
                args = dict(fc.args) if fc.args else {}
                call_sig = f"{fc.name}:{json.dumps(args, sort_keys=True)}"
                if call_sig in seen_calls:
                    output = "Already executed this exact tool call. Use the information you already have to write the final answer now."
                else:
                    seen_calls.add(call_sig)
                    _status, output = await execute_tool(fc.name, args)

                tool_response_parts.append(
                    types.Part.from_function_response(
                        name=fc.name,
                        response={"result": output},
                    )
                )

            contents.append(types.Content(role="user", parts=tool_response_parts))

        contents.append(
            types.Content(
                role="user",
                parts=[
                    types.Part.from_text(
                        text="Stop calling tools and write the complete, well-structured final answer now using everything gathered above."
                    )
                ],
            )
        )
        final_response = await client.aio.models.generate_content(
            model=request.model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=request.config.temperature,
            ),
        )
        return final_response.text or "(No text returned by Gemini.)"
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gemini API error: {exc}") from exc


async def stream_gemini_events(
    request: ChatRequest, system_instruction: str
) -> AsyncGenerator[dict, None]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise ValueError(
            "GEMINI_API_KEY is missing in backend/.env. Add your key or switch to another model."
        )

    client = genai.Client(api_key=api_key)
    contents = _build_gemini_contents(request)
    seen_calls: set[str] = set()

    for _step in range(MAX_AGENT_STEPS):
        response = await client.aio.models.generate_content(
            model=request.model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=request.config.temperature,
                tools=GEMINI_TOOLS,
            ),
        )

        function_calls = response.function_calls or []
        if not function_calls:
            final_text = response.text or "(No text returned by Gemini.)"
            chunk_size = 24
            for i in range(0, len(final_text), chunk_size):
                yield {"token": final_text[i : i + chunk_size]}
            return

        if response.candidates and response.candidates[0].content:
            contents.append(response.candidates[0].content)

        tool_response_parts = []
        for fc in function_calls:
            args = dict(fc.args) if fc.args else {}
            call_sig = f"{fc.name}:{json.dumps(args, sort_keys=True)}"
            if call_sig in seen_calls:
                output = "Already executed this exact tool call. Synthesize your final answer now using the gathered data."
            else:
                seen_calls.add(call_sig)
                status_label, output = await execute_tool(fc.name, args)
                yield {"status": status_label}

            tool_response_parts.append(
                types.Part.from_function_response(
                    name=fc.name,
                    response={"result": output},
                )
            )

        contents.append(types.Content(role="user", parts=tool_response_parts))

    yield {"status": "Synthesizing final answer..."}
    contents.append(
        types.Content(
            role="user",
            parts=[
                types.Part.from_text(
                    text="Stop calling tools and write the complete, well-structured final answer now using everything gathered above."
                )
            ],
        )
    )
    final_response = await client.aio.models.generate_content(
        model=request.model,
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=request.config.temperature,
        ),
    )
    final_text = final_response.text or "(No text returned by Gemini.)"
    chunk_size = 24
    for i in range(0, len(final_text), chunk_size):
        yield {"token": final_text[i : i + chunk_size]}


async def _run_openai_compatible_agent(
    client: AsyncOpenAI,
    model: str,
    messages: list[dict],
    temperature: float,
    max_tokens: int | None = None,
) -> AsyncGenerator[dict, None]:
    working_messages = _prepare_compact_messages(messages)
    seen_calls: set[str] = set()
    active_model = model

    for _step in range(MAX_AGENT_STEPS):
        kwargs: dict = {
            "model": active_model,
            "messages": working_messages,
            "temperature": temperature,
            "tools": OPENAI_STYLE_TOOLS,
            "tool_choice": "auto",
        }
        if max_tokens is not None:
            kwargs["max_tokens"] = max_tokens

        try:
            completion = await client.chat.completions.create(**kwargs)
        except Exception as exc:
            if _is_payload_too_large_error(exc) and active_model == "openai/gpt-oss-120b":
                active_model = "openai/gpt-oss-20b"
                working_messages = _prepare_compact_messages(
                    working_messages, max_history=4, max_chars_per_msg=2500
                )
                yield {"status": "Context too large for 120B — switching to GPT-OSS 20B..."}
                kwargs["model"] = active_model
                kwargs["messages"] = working_messages
                completion = await client.chat.completions.create(**kwargs)
            elif _is_tool_validation_error(exc):
                break
            else:
                raise

        choice_msg = completion.choices[0].message
        tool_calls = choice_msg.tool_calls or []

        if not tool_calls:
            final_text = choice_msg.content or ""
            chunk_size = 24
            for i in range(0, len(final_text), chunk_size):
                yield {"token": final_text[i : i + chunk_size]}
            return

        working_messages.append(choice_msg.model_dump(exclude_none=True))

        for tc in tool_calls:
            raw_fn_name = tc.function.name
            fn_name = _TOOL_NAME_ALIASES.get(raw_fn_name, raw_fn_name)
            try:
                fn_args = json.loads(tc.function.arguments or "{}")
            except json.JSONDecodeError:
                fn_args = {}

            if fn_name not in {"web_search", "read_webpage", "calculate_expression"}:
                output = (
                    f"Tool '{raw_fn_name}' is unavailable. Use only 'web_search', "
                    "'read_webpage', or 'calculate_expression' to answer the user."
                )
                working_messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.id,
                        "content": output,
                    }
                )
                continue

            call_sig = f"{fn_name}:{json.dumps(fn_args, sort_keys=True)}"
            if call_sig in seen_calls:
                output = "Already executed this exact tool call. Synthesize your final answer now."
            else:
                seen_calls.add(call_sig)
                status_label, output = await execute_tool(fn_name, fn_args)
                yield {"status": status_label}

            working_messages.append(
                {
                    "role": "tool",
                    "tool_call_id": tc.id,
                    "content": output[:2500],
                }
            )

    yield {"status": "Synthesizing final answer..."}
    working_messages = _prepare_compact_messages(
        working_messages, max_history=6, max_chars_per_msg=3000
    )
    working_messages.append(
        {
            "role": "user",
            "content": "Stop calling tools and write the complete, well-structured final answer now using everything gathered above.",
        }
    )
    final_kwargs: dict = {
        "model": active_model,
        "messages": working_messages,
        "temperature": temperature,
    }
    if max_tokens is not None:
        final_kwargs["max_tokens"] = max_tokens
    final_completion = await client.chat.completions.create(**final_kwargs)
    final_text = final_completion.choices[0].message.content or ""
    chunk_size = 24
    for i in range(0, len(final_text), chunk_size):
        yield {"token": final_text[i : i + chunk_size]}


def _build_chat_messages(request: ChatRequest, system_instruction: str) -> list[dict]:
    msgs = [{"role": "system", "content": system_instruction}]
    for msg in request.messages:
        if msg.role in ("user", "assistant"):
            msgs.append(
                {
                    "role": msg.role,
                    "content": _format_message_with_documents(msg, max_doc_chars=8000),
                }
            )
    return msgs


async def call_groq(request: ChatRequest, system_instruction: str) -> str:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="GROQ_API_KEY is missing in backend/.env. Get a free key at console.groq.com/keys.",
        )

    client = AsyncOpenAI(
        api_key=api_key,
        base_url="https://api.groq.com/openai/v1",
    )
    groq_messages = _build_chat_messages(request, system_instruction)
    max_tokens = 1200 if request.model == "qwen/qwen3.8-27b" else 2048

    try:
        chunks: list[str] = []
        async for event in _run_openai_compatible_agent(
            client=client,
            model=request.model,
            messages=groq_messages,
            temperature=request.config.temperature,
            max_tokens=max_tokens,
        ):
            if "token" in event:
                chunks.append(event["token"])
        return "".join(chunks) or "(No text returned by Groq.)"
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Groq API error: {exc}") from exc


async def stream_groq_events(
    request: ChatRequest, system_instruction: str
) -> AsyncGenerator[dict, None]:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        raise ValueError(
            "GROQ_API_KEY is missing in backend/.env. Get a free key at console.groq.com/keys."
        )

    client = AsyncOpenAI(
        api_key=api_key,
        base_url="https://api.groq.com/openai/v1",
    )
    groq_messages = _build_chat_messages(request, system_instruction)
    max_tokens = 1200 if request.model == "qwen/qwen3.8-27b" else 2048

    async for event in _run_openai_compatible_agent(
        client=client,
        model=request.model,
        messages=groq_messages,
        temperature=request.config.temperature,
        max_tokens=max_tokens,
    ):
        yield event


async def call_openai(request: ChatRequest, system_instruction: str) -> str:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="OPENAI_API_KEY is missing in backend/.env. Add your key or select Gemini / Groq.",
        )

    client = AsyncOpenAI(api_key=api_key)
    openai_messages = _build_chat_messages(request, system_instruction)

    try:
        chunks: list[str] = []
        async for event in _run_openai_compatible_agent(
            client=client,
            model=request.model,
            messages=openai_messages,
            temperature=request.config.temperature,
        ):
            if "token" in event:
                chunks.append(event["token"])
        return "".join(chunks) or "(No text returned by OpenAI.)"
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OpenAI API error: {exc}") from exc


async def stream_openai_events(
    request: ChatRequest, system_instruction: str
) -> AsyncGenerator[dict, None]:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise ValueError(
            "OPENAI_API_KEY is missing in backend/.env. Add your key or select Gemini / Groq."
        )

    client = AsyncOpenAI(api_key=api_key)
    openai_messages = _build_chat_messages(request, system_instruction)

    async for event in _run_openai_compatible_agent(
        client=client,
        model=request.model,
        messages=openai_messages,
        temperature=request.config.temperature,
    ):
        yield event


async def call_ollama(request: ChatRequest, system_instruction: str) -> str:
    base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
    ollama_model = request.model.removeprefix("ollama-")
    ollama_messages = _build_chat_messages(request, system_instruction)

    payload = {
        "model": ollama_model,
        "messages": ollama_messages,
        "stream": False,
        "options": {"temperature": request.config.temperature},
    }

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            res = await client.post(f"{base_url}/api/chat", json=payload)
            if res.status_code == 404:
                raise HTTPException(
                    status_code=404,
                    detail=f"Ollama model '{ollama_model}' is not pulled yet. Run 'ollama pull {ollama_model}' in terminal.",
                )
            res.raise_for_status()
            data = res.json()
            return data.get("message", {}).get("content", "(Empty Ollama response.)")
    except HTTPException:
        raise
    except httpx.ConnectError as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Could not connect to Ollama at {base_url}. Make sure the Ollama desktop app or 'ollama serve' is running.",
        ) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Ollama error: {exc}") from exc


async def stream_ollama_events(
    request: ChatRequest, system_instruction: str
) -> AsyncGenerator[dict, None]:
    base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
    ollama_model = request.model.removeprefix("ollama-")
    ollama_messages = _build_chat_messages(request, system_instruction)

    payload = {
        "model": ollama_model,
        "messages": ollama_messages,
        "stream": True,
        "options": {"temperature": request.config.temperature},
    }

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            async with client.stream("POST", f"{base_url}/api/chat", json=payload) as res:
                if res.status_code == 404:
                    raise ValueError(
                        f"Ollama model '{ollama_model}' is not pulled yet. Run 'ollama pull {ollama_model}' in terminal."
                    )
                res.raise_for_status()
                async for line in res.aiter_lines():
                    if not line.strip():
                        continue
                    data = json.loads(line)
                    token = data.get("message", {}).get("content", "")
                    if token:
                        yield {"token": token}
    except httpx.ConnectError as exc:
        raise ValueError(
            f"Could not connect to Ollama at {base_url}. Make sure the Ollama desktop app or 'ollama serve' is running."
        ) from exc


async def generate_hybrid_reply(request: ChatRequest) -> str:
    system_instruction = build_system_instruction(request)

    if request.provider == "gemini":
        try:
            return await call_gemini(request, system_instruction)
        except HTTPException as exc:
            if _is_gemini_quota_error(exc) and os.getenv("GROQ_API_KEY", "").strip():
                fallback_req = request.model_copy(
                    update={"provider": "groq", "model": "openai/gpt-oss-120b"}
                )
                reply = await call_groq(fallback_req, system_instruction)
                return (
                    "*(Gemini free-tier quota reached — automatically switched to GPT-OSS 120B)*\n\n"
                    + reply
                )
            raise
    if request.provider == "groq":
        return await call_groq(request, system_instruction)
    if request.provider == "openai":
        return await call_openai(request, system_instruction)
    if request.provider == "ollama":
        return await call_ollama(request, system_instruction)

    raise HTTPException(
        status_code=400, detail=f"Unsupported AI provider: {request.provider}"
    )


async def stream_hybrid_sse(request: ChatRequest) -> AsyncGenerator[str, None]:
    """Yield Server-Sent Events (SSE) JSON frames with automatic Groq fallback on Gemini 429 quota limits."""
    system_instruction = build_system_instruction(request)

    try:
        if request.provider == "gemini":
            try:
                async for event in stream_gemini_events(request, system_instruction):
                    yield f"data: {json.dumps(event)}\n\n"
                yield f"data: {json.dumps({'done': True})}\n\n"
                return
            except Exception as gemini_exc:
                if (
                    _is_gemini_quota_error(gemini_exc)
                    and os.getenv("GROQ_API_KEY", "").strip()
                ):
                    yield f"data: {json.dumps({'status': 'Gemini quota reached — falling back to GPT-OSS 120B (Groq)...'})}\n\n"
                    fallback_req = request.model_copy(
                        update={"provider": "groq", "model": "openai/gpt-oss-120b"}
                    )
                    async for event in stream_groq_events(
                        fallback_req, system_instruction
                    ):
                        yield f"data: {json.dumps(event)}\n\n"
                    yield f"data: {json.dumps({'done': True})}\n\n"
                    return
                raise

        if request.provider == "groq":
            generator = stream_groq_events(request, system_instruction)
        elif request.provider == "openai":
            generator = stream_openai_events(request, system_instruction)
        elif request.provider == "ollama":
            generator = stream_ollama_events(request, system_instruction)
        else:
            raise ValueError(f"Unsupported AI provider: {request.provider}")

        async for event in generator:
            yield f"data: {json.dumps(event)}\n\n"

        yield f"data: {json.dumps({'done': True})}\n\n"
    except Exception as exc:
        yield f"data: {json.dumps({'error': str(exc)})}\n\n"