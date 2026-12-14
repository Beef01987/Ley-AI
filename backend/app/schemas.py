from typing import Literal
from pydantic import BaseModel, Field


class ChatAttachmentSchema(BaseModel):
    name: str
    mimeType: str
    dataBase64: str | None = None
    extractedText: str | None = None


class ChatMessageSchema(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str
    attachments: list[ChatAttachmentSchema] = Field(default_factory=list)


class NovaConfigSchema(BaseModel):
    assistantName: str = "LEY AI"
    personalityPrompt: str = (
        "You are LEY AI, a clear, thoughtful, and helpful personal AI assistant."
    )
    memoryEnabled: bool = True
    customMemoryNotes: str = ""
    temperature: float = 0.7


class ChatRequest(BaseModel):
    provider: Literal["gemini", "groq", "openai", "ollama"]
    model: str
    messages: list[ChatMessageSchema]
    config: NovaConfigSchema = Field(default_factory=NovaConfigSchema)


class ChatResponse(BaseModel):
    reply: str
    provider: str
    model: str