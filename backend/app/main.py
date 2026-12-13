import os
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app.schemas import ChatRequest, ChatResponse
from app.services.ai_router import generate_hybrid_reply, stream_hybrid_sse

load_dotenv()

app = FastAPI(
    title="LEY Hybrid Backend",
    description="Hybrid AI routing engine for Cloud APIs (Gemini, OpenAI) and Local Models (Ollama).",
    version="0.2.0",
)

raw_origins = os.getenv(
    "ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
)
allowed_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health_check():
    return {
        "status": "ok",
        "service": "LEY Backend",
        "providers": {
            "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
            "openai_configured": bool(os.getenv("OPENAI_API_KEY", "").strip()),
            "ollama_url": os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"),
        },
    }


@app.post("/api/chat", response_model=ChatResponse)
async def chat_endpoint(request: ChatRequest):
    reply_text = await generate_hybrid_reply(request)
    return ChatResponse(
        reply=reply_text,
        provider=request.provider,
        model=request.model,
    )


@app.post("/api/chat/stream")
async def chat_stream_endpoint(request: ChatRequest):
    """Stream AI tokens in real time over Server-Sent Events (SSE)."""
    return StreamingResponse(
        stream_hybrid_sse(request),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )