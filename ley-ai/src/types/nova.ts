export type AIProvider = 'gemini' | 'groq' | 'openai' | 'ollama'

export interface AIModelOption {
  id: string
  name: string
  provider: AIProvider
  mode: 'cloud' | 'local'
  description: string
}

export type MessageRole = 'user' | 'assistant' | 'system'

export interface ChatAttachment {
  name: string
  mimeType: string
  dataBase64?: string
  extractedText?: string
}

export interface ChatMessage {
  id: string
  role: MessageRole
  content: string
  timestamp: string
  modelUsed?: string
  attachments?: ChatAttachment[]
}

export interface ChatSession {
  id: string
  title: string
  updatedAt: string
  messages: ChatMessage[]
}

export interface NovaConfig {
  assistantName: string
  personalityPrompt: string
  memoryEnabled: boolean
  customMemoryNotes: string
  temperature: number
}