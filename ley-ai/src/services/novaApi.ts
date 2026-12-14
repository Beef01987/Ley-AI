import type {
  AIModelOption,
  ChatAttachment,
  ChatMessage,
  NovaConfig,
} from '../types/nova'

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
).replace(/\/$/, '')

export async function extractDocumentText(file: File): Promise<ChatAttachment> {
  const formData = new FormData()
  formData.append('file', file)

  const response = await fetch(`${API_BASE_URL}/api/extract-file`, {
    method: 'POST',
    body: formData,
  })

  if (!response.ok) {
    let detail = `Failed to extract "${file.name}" (${response.status}).`
    try {
      const err = (await response.json()) as { detail?: string }
      if (err.detail) detail = err.detail
    } catch {
      // Ignore JSON parse failure
    }
    throw new Error(detail)
  }

  return (await response.json()) as ChatAttachment
}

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
          .filter((a) => Boolean(a.dataBase64 || a.extractedText))
          .map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            ...(a.dataBase64 ? { dataBase64: a.dataBase64 } : {}),
            ...(a.extractedText ? { extractedText: a.extractedText } : {}),
          })),
      })),
      config,
    }),
  })

  if (!response.ok || !response.body) {
    let detail = `Streaming connection failed (${response.status}).`
    try {
      const errBody = await response.json()
      if (errBody?.detail) {
        detail = `Streaming connection failed (${response.status}): ${JSON.stringify(errBody.detail)}`
      }
    } catch {
      // Fallback to status code message
    }
    throw new Error(detail)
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