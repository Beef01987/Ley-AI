import type { AIModelOption, ChatMessage, NovaConfig } from '../types/nova'

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
).replace(/\/$/, '')

export async function streamChatFromBackend(params: {
  model: AIModelOption
  messages: ChatMessage[]
  config: NovaConfig
  signal?: AbortSignal
  onToken: (token: string) => void
  onStatus?: (status: string) => void
}): Promise<string> {
  const { model, messages, config, signal, onToken, onStatus } = params

  const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal,
    body: JSON.stringify({
      provider: model.provider,
      model: model.id,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
        attachments: (m.attachments ?? [])
          .filter((a) => Boolean(a.dataBase64))
          .map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            dataBase64: a.dataBase64!,
          })),
      })),
      config,
    }),
  })

  if (!response.ok || !response.body) {
    throw new Error(`Streaming connection failed (${response.status}).`)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let fullReply = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const events = buffer.split('\n\n')
    buffer = events.pop() ?? ''

    for (const rawEvent of events) {
      const line = rawEvent.trim()
      if (!line.startsWith('data:')) continue

      const payload = JSON.parse(line.slice(5).trim()) as {
        token?: string
        status?: string
        error?: string
        done?: boolean
      }

      if (payload.error) {
        throw new Error(payload.error)
      }

      if (payload.status && onStatus) {
        onStatus(payload.status)
      }

      if (payload.token) {
        fullReply += payload.token
        onToken(payload.token)
      }
    }
  }

  return fullReply
}