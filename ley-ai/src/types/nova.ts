export type AIProvider = 'gemini' | 'groq' | 'openai' | 'ollama'

export interface AIModelOption {
  id: string
  name: string
  provider: AIProvider
  mode: 'cloud' | 'local'
  description: string
}

export type MessageRole = 'user' | 'assistant' | 'system'

export interface ChatMessage {
  id: string
  role: MessageRole
  content: string
  timestamp: string
  modelUsed?: string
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