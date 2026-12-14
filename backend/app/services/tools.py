import ast
import math
import operator
import os
import re
from typing import Any
from urllib.parse import quote_plus

import httpx
from bs4 import BeautifulSoup

# Safe AST math operators
_ALLOWED_OPERATORS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}

_ALLOWED_FUNCTIONS = {
    "sqrt": math.sqrt,
    "log": math.log,
    "log10": math.log10,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "abs": abs,
    "round": round,
    "min": min,
    "max": max,
    "pi": math.pi,
    "e": math.e,
}


def _eval_ast(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _eval_ast(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return float(node.value)
    if isinstance(node, ast.Name) and node.id in _ALLOWED_FUNCTIONS:
        val = _ALLOWED_FUNCTIONS[node.id]
        if isinstance(val, (int, float)):
            return float(val)
        raise ValueError(f"'{node.id}' must be called as a function.")
    if isinstance(node, ast.BinOp) and type(node.op) in _ALLOWED_OPERATORS:
        left = _eval_ast(node.left)
        right = _eval_ast(node.right)
        return _ALLOWED_OPERATORS[type(node.op)](left, right)
    if isinstance(node, ast.UnaryOp) and type(node.op) in _ALLOWED_OPERATORS:
        return _ALLOWED_OPERATORS[type(node.op)](_eval_ast(node.operand))
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
        func_name = node.func.id
        if func_name in _ALLOWED_FUNCTIONS and callable(_ALLOWED_FUNCTIONS[func_name]):
            args = [_eval_ast(arg) for arg in node.args]
            return float(_ALLOWED_FUNCTIONS[func_name](*args))
    raise ValueError("Unsupported mathematical expression.")


async def _search_tavily(query: str, max_results: int) -> str | None:
    api_key = os.getenv("TAVILY_API_KEY", "").strip()
    if not api_key:
        return None

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            "https://api.tavily.com/search",
            json={
                "api_key": api_key,
                "query": query,
                "max_results": min(max_results, 5),
                "include_answer": True,
            },
        )
        resp.raise_for_status()
        data = resp.json()

    lines: list[str] = []
    if data.get("answer"):
        lines.append(f"Direct Answer Summary: {data['answer']}\n")

    for idx, item in enumerate(data.get("results", []), start=1):
        title = item.get("title", "Untitled")
        url = item.get("url", "")
        content = item.get("content", "")[:450]
        lines.append(f"{idx}. {title}\n   URL: {url}\n   Snippet: {content}")

    return "\n\n".join(lines) if lines else None


async def _search_ddg_html(query: str, max_results: int) -> str | None:
    url = f"https://html.duckduckgo.com/html/?q={quote_plus(query)}"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
    }
    async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
        resp = await client.get(url, headers=headers)
        resp.raise_for_status()

    soup = BeautifulSoup(resp.text, "html.parser")
    results = soup.select(".result")
    if not results:
        return None

    formatted: list[str] = []
    for idx, res in enumerate(results[:max_results], start=1):
        title_el = res.select_one(".result__a")
        snippet_el = res.select_one(".result__snippet")
        if not title_el:
            continue
        title = title_el.get_text(strip=True)
        href = title_el.get("href", "")
        snippet = (snippet_el.get_text(strip=True) if snippet_el else "")[:450]
        formatted.append(f"{idx}. {title}\n   URL: {href}\n   Snippet: {snippet}")

    return "\n\n".join(formatted) if formatted else None


async def web_search(query: str, max_results: int = 4) -> str:
    """Search the live internet using Tavily (if configured) with DuckDuckGo HTML fallback."""
    errors: list[str] = []

    try:
        tavily_out = await _search_tavily(query, max_results)
        if tavily_out:
            return tavily_out[:2500]
    except Exception as exc:
        errors.append(f"Tavily: {exc}")

    try:
        ddg_out = await _search_ddg_html(query, max_results)
        if ddg_out:
            return ddg_out[:2500]
    except Exception as exc:
        errors.append(f"DDG: {exc}")

    detail = f" ({'; '.join(errors)})" if errors else ""
    return (
        f"Live search returned no results for '{query}'{detail}. "
        "Inform the user transparently that live search could not retrieve current data, and do NOT invent URLs or outdated figures."
    )


async def read_webpage(url: str) -> str:
    """Fetch and extract clean readable text from a specific URL."""
    if not url.startswith(("http://", "https://")):
        return "Invalid URL: must start with http:// or https://"

    try:
        async with httpx.AsyncClient(
            follow_redirects=True,
            timeout=12.0,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            },
        ) as client:
            resp = await client.get(url)
            resp.raise_for_status()

        soup = BeautifulSoup(resp.text, "html.parser")
        for tag in soup(["script", "style", "nav", "footer", "header", "aside"]):
            tag.decompose()

        text = re.sub(r"\s+", " ", soup.get_text(separator=" ")).strip()
        if not text:
            return "Page loaded, but no readable text was extracted."
        return text[:3500]
    except Exception as exc:
        return f"Failed to read '{url}': {exc}"


def calculate_expression(expression: str) -> str:
    """Safely evaluate arithmetic or scientific math expressions."""
    try:
        tree = ast.parse(expression.strip(), mode="eval")
        result = _eval_ast(tree)
        if result.is_integer():
            return str(int(result))
        return f"{result:.6g}"
    except Exception as exc:
        return f"Calculation error: {exc}"


async def execute_tool(name: str, args: dict[str, Any]) -> tuple[str, str]:
    """
    Runs the requested tool and returns (human_status_label, tool_output_text).
    """
    if name == "web_search":
        query = str(args.get("query", "")).strip()
        status = f"Searching the web for \"{query}\"..."
        output = await web_search(query=query)
        return status, output

    if name == "read_webpage":
        url = str(args.get("url", "")).strip()
        status = f"Reading webpage {url}..."
        output = await read_webpage(url=url)
        return status, output

    if name == "calculate_expression":
        expr = str(args.get("expression", "")).strip()
        status = f"Calculating {expr}..."
        output = calculate_expression(expression=expr)
        return status, output

    return f"Running {name}...", f"Unknown tool '{name}'."