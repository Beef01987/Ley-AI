from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


class ChatAttachmentSchema(BaseModel):
    model_config = ConfigDict(extra="ignore")

    name: str
    mimeType: str
    dataBase64: str | None = None
    extractedText: str | None = None


class ChatMessageSchema(BaseModel):
    model_config = ConfigDict(extra="ignore")

    role: Literal["user", "assistant", "system"]
    content: str
    attachments: list[ChatAttachmentSchema] = Field(default_factory=list)


class NovaConfigSchema(BaseModel):
    model_config = ConfigDict(extra="ignore")

    assistantName: str = "LEY AI"
    personalityPrompt: str = (
        "You are LEY AI, a clear, thoughtful, and helpful personal AI assistant."
    )
    memoryEnabled: bool = True
    customMemoryNotes: str = ""
    temperature: float = 0.7


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    provider: Literal["gemini", "groq", "openai", "ollama"]
    model: str
    messages: list[ChatMessageSchema]
    config: NovaConfigSchema = Field(default_factory=NovaConfigSchema)


class ChatResponse(BaseModel):
    reply: str
    provider: str
    model: str