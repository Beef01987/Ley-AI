import io
import os
from dotenv import load_dotenv
from docx import Document
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pypdf import PdfReader

from app.schemas import ChatRequest, ChatResponse
from app.services.ai_router import generate_hybrid_reply, stream_hybrid_sse

load_dotenv()

app = FastAPI(
    title="LEY Hybrid Backend",
    description="Hybrid AI routing engine for Cloud APIs (Gemini, Groq, OpenAI) and Local Models (Ollama).",
    version="0.3.0",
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
            "groq_configured": bool(os.getenv("GROQ_API_KEY", "").strip()),
            "openai_configured": bool(os.getenv("OPENAI_API_KEY", "").strip()),
            "ollama_url": os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"),
        },
    }


@app.post("/api/extract-file")
async def extract_file_endpoint(file: UploadFile = File(...)):
    """Extract clean readable text from uploaded PDF, DOCX, CSV, or code/text files."""
    filename = file.filename or "document"
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    raw_bytes = await file.read()

    if len(raw_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 10 MB limit.")

    try:
        if ext == "pdf" or file.content_type == "application/pdf":
            reader = PdfReader(io.BytesIO(raw_bytes))
            pages: list[str] = []
            for idx, page in enumerate(reader.pages[:30], start=1):
                page_text = (page.extract_text() or "").strip()
                if page_text:
                    pages.append(f"--- Page {idx} ---\n{page_text}")
            extracted = "\n\n".join(pages)
        elif ext == "docx" or file.content_type in (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/msword",
        ):
            doc = Document(io.BytesIO(raw_bytes))
            blocks: list[str] = []
            for p in doc.paragraphs:
                if p.text.strip():
                    blocks.append(p.text.strip())
            for table in doc.tables:
                for row in table.rows:
                    cells = [c.text.strip() for c in row.cells]
                    if any(cells):
                        blocks.append(" | ".join(cells))
            extracted = "\n".join(blocks)
        else:
            extracted = raw_bytes.decode("utf-8", errors="replace")

        if not extracted.strip():
            raise HTTPException(
                status_code=422,
                detail=f"No readable text could be extracted from '{filename}'.",
            )

        return {
            "name": filename,
            "mimeType": file.content_type or "text/plain",
            "extractedText": extracted[:30000],
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=400, detail=f"Failed to parse '{filename}': {exc}"
        ) from exc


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