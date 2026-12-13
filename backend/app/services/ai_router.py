import base64
import json
import os
from collections.abc import AsyncGenerator
import httpx
from fastapi import HTTPException
from google import genai
from google.genai import types
from openai import AsyncOpenAI

from app.schemas import ChatRequest


def build_system_instruction(request: ChatRequest) -> str:
    """Combine assistant identity, personality prompt, and optional memory notes."""
    parts = [
        f"Your name is {request.config.assistantName}.",
        request.config.personalityPrompt.strip(),
    ]

    if request.config.memoryEnabled and request.config.customMemoryNotes.strip():
        parts.append(
            "Persistent User Memory & Preferences (use naturally when relevant):\n"
            + request.config.customMemoryNotes.strip()
        )

    return "\n\n".join(part for part in parts if part)


async def call_gemini(request: ChatRequest, system_instruction: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="GEMINI_API_KEY is missing in backend/.env. Add your key or switch to another model.",
        )

    client = genai.Client(api_key=api_key)
    formatted_contents = []
    for msg in request.messages:
        if msg.role not in ("user", "assistant"):
            continue
        parts = [types.Part.from_text(text=msg.content)]
        for att in getattr(msg, "attachments", []):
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

    try:
        response = await client.aio.models.generate_content(
            model=request.model,
            contents=formatted_contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=request.config.temperature,
            ),
        )
        return response.text or "(No text returned by Gemini.)"
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gemini API error: {exc}") from exc


async def stream_gemini(
    request: ChatRequest, system_instruction: str
) -> AsyncGenerator[str, None]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise ValueError(
            "GEMINI_API_KEY is missing in backend/.env. Add your key or switch to another model."
        )

    client = genai.Client(api_key=api_key)
    formatted_contents = []
    for msg in request.messages:
        if msg.role not in ("user", "assistant"):
            continue
        parts = [types.Part.from_text(text=msg.content)]
        for att in getattr(msg, "attachments", []):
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

    stream = await client.aio.models.generate_content_stream(
        model=request.model,
        contents=formatted_contents,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=request.config.temperature,
        ),
    )
    async for chunk in stream:
        if chunk.text:
            yield chunk.text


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
    groq_messages = [{"role": "system", "content": system_instruction}]
    for msg in request.messages:
        if msg.role in ("user", "assistant"):
            groq_messages.append({"role": msg.role, "content": msg.content})

    max_tokens = 800 if request.model == "qwen/qwen3.8-27b" else 2048

    try:
        completion = await client.chat.completions.create(
            model=request.model,
            messages=groq_messages,
            temperature=request.config.temperature,
            max_tokens=max_tokens,
        )
        return completion.choices[0].message.content or "(No text returned by Groq.)"
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Groq API error: {exc}") from exc


async def stream_groq(
    request: ChatRequest, system_instruction: str
) -> AsyncGenerator[str, None]:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        raise ValueError(
            "GROQ_API_KEY is missing in backend/.env. Get a free key at console.groq.com/keys."
        )

    client = AsyncOpenAI(
        api_key=api_key,
        base_url="https://api.groq.com/openai/v1",
    )
    groq_messages = [{"role": "system", "content": system_instruction}]
    for msg in request.messages:
        if msg.role in ("user", "assistant"):
            groq_messages.append({"role": msg.role, "content": msg.content})

    max_tokens = 800 if request.model == "qwen/qwen3.8-27b" else 2048

    stream = await client.chat.completions.create(
        model=request.model,
        messages=groq_messages,
        temperature=request.config.temperature,
        max_tokens=max_tokens,
        stream=True,
    )
    async for chunk in stream:
        delta = chunk.choices[0].delta.content if chunk.choices else None
        if delta:
            yield delta


async def call_openai(request: ChatRequest, system_instruction: str) -> str:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="OPENAI_API_KEY is missing in backend/.env. Add your key or select Gemini / Groq.",
        )

    client = AsyncOpenAI(api_key=api_key)
    openai_messages = [{"role": "system", "content": system_instruction}]
    for msg in request.messages:
        if msg.role in ("user", "assistant"):
            openai_messages.append({"role": msg.role, "content": msg.content})

    try:
        completion = await client.chat.completions.create(
            model=request.model,
            messages=openai_messages,
            temperature=request.config.temperature,
        )
        return completion.choices[0].message.content or "(No text returned by OpenAI.)"
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OpenAI API error: {exc}") from exc


async def stream_openai(
    request: ChatRequest, system_instruction: str
) -> AsyncGenerator[str, None]:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise ValueError(
            "OPENAI_API_KEY is missing in backend/.env. Add your key or select Gemini / Groq."
        )

    client = AsyncOpenAI(api_key=api_key)
    openai_messages = [{"role": "system", "content": system_instruction}]
    for msg in request.messages:
        if msg.role in ("user", "assistant"):
            openai_messages.append({"role": msg.role, "content": msg.content})

    stream = await client.chat.completions.create(
        model=request.model,
        messages=openai_messages,
        temperature=request.config.temperature,
        stream=True,
    )
    async for chunk in stream:
        delta = chunk.choices[0].delta.content if chunk.choices else None
        if delta:
            yield delta


async def call_ollama(request: ChatRequest, system_instruction: str) -> str:
    base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
    ollama_model = request.model.removeprefix("ollama-")

    ollama_messages = [{"role": "system", "content": system_instruction}]
    for msg in request.messages:
        if msg.role in ("user", "assistant"):
            ollama_messages.append({"role": msg.role, "content": msg.content})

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


async def stream_ollama(
    request: ChatRequest, system_instruction: str
) -> AsyncGenerator[str, None]:
    base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
    ollama_model = request.model.removeprefix("ollama-")

    ollama_messages = [{"role": "system", "content": system_instruction}]
    for msg in request.messages:
        if msg.role in ("user", "assistant"):
            ollama_messages.append({"role": msg.role, "content": msg.content})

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
                        yield token
    except httpx.ConnectError as exc:
        raise ValueError(
            f"Could not connect to Ollama at {base_url}. Make sure the Ollama desktop app or 'ollama serve' is running."
        ) from exc


async def generate_hybrid_reply(request: ChatRequest) -> str:
    system_instruction = build_system_instruction(request)

    if request.provider == "gemini":
        return await call_gemini(request, system_instruction)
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
    """Yield Server-Sent Events (SSE) JSON frames for real-time token streaming."""
    system_instruction = build_system_instruction(request)

    try:
        if request.provider == "gemini":
            generator = stream_gemini(request, system_instruction)
        elif request.provider == "groq":
            generator = stream_groq(request, system_instruction)
        elif request.provider == "openai":
            generator = stream_openai(request, system_instruction)
        elif request.provider == "ollama":
            generator = stream_ollama(request, system_instruction)
        else:
            raise ValueError(f"Unsupported AI provider: {request.provider}")

        async for token in generator:
            yield f"data: {json.dumps({'token': token})}\n\n"

        yield f"data: {json.dumps({'done': True})}\n\n"
    except Exception as exc:
        yield f"data: {json.dumps({'error': str(exc)})}\n\n"