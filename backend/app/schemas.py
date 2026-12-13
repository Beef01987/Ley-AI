from typing import Literal
from pydantic import BaseModel, Field

AIProvider = Literal["gemini", "groq", "openai", "ollama"]


class ChatMessageSchema(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str


class NovaConfigSchema(BaseModel):
    assistantName: str = "LEY"
    personalityPrompt: str = (
        "You are LEY, a clear, thoughtful, and helpful personal AI assistant."
    )
    memoryEnabled: bool = True
    customMemoryNotes: str = ""
    temperature: float = Field(default=0.7, ge=0.0, le=2.0)


class ChatRequest(BaseModel):
    provider: AIProvider
    model: str
    messages: list[ChatMessageSchema]
    config: NovaConfigSchema


class ChatResponse(BaseModel):
    reply: str
    provider: AIProvider
    model: str