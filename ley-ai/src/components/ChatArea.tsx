import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Code2,
  Copy,
  Cpu,
  FileText,
  Image as ImageIcon,
  Lightbulb,
  Pencil,
  Send,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react'
import type { ChatMessage } from '../types/nova'
import { MarkdownRenderer } from './MarkdownRenderer'

interface ChatAreaProps {
  assistantName: string
  messages: ChatMessage[]
  isGenerating: boolean
  onSelectStarterPrompt: (prompt: string) => void
  onEditMessage: (messageId: string, newContent: string) => void
}

const STARTER_PROMPTS = [
  {
    icon: Code2,
    title: 'Debug or refactor code',
    prompt: 'Review my TypeScript architecture and suggest clean modular improvements.',
  },
  {
    icon: Cpu,
    title: 'Compare Cloud vs. Local AI',
    prompt: 'When should LEY route a prompt to local Ollama vs. a cloud API?',
  },
  {
    icon: Terminal,
    title: 'Design a FastAPI endpoint',
    prompt: 'Write a clean FastAPI streaming endpoint skeleton in Python for LEY.',
  },
  {
    icon: Lightbulb,
    title: 'Plan a personal workflow',
    prompt: 'Help me organize my daily software engineering tasks and study schedule.',
  },
]

export function ChatArea({
  assistantName,
  messages,
  isGenerating,
  onSelectStarterPrompt,
  onEditMessage,
}: ChatAreaProps) {
  const bottomRef = useRef<HTMLDivElement>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')

  useEffect(() => {
    if (!editingId) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, isGenerating, editingId])

  async function handleCopy(id: string, content: string) {
    try {
      await navigator.clipboard.writeText(content)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 1800)
    } catch {
      // Fallback ignored if clipboard permissions are restricted
    }
  }

  function startEditing(message: ChatMessage) {
    setEditingId(message.id)
    setEditDraft(message.content)
  }

  function cancelEditing() {
    setEditingId(null)
    setEditDraft('')
  }

  function submitEdit(messageId: string) {
    const trimmed = editDraft.trim()
    if (!trimmed) return
    setEditingId(null)
    setEditDraft('')
    onEditMessage(messageId, trimmed)
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-8">
        <div className="w-full max-w-2xl text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[#2f2f2f] text-emerald-400 shadow-md">
            <Sparkles className="h-6 w-6" />
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            How can {assistantName} help today?
          </h1>
          <p className="mt-2 text-sm text-neutral-400">
            Hybrid Cloud &amp; Local AI workspace with document analysis, live web tools, and memory.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
            {STARTER_PROMPTS.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => onSelectStarterPrompt(item.prompt)}
                  className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:border-white/20 hover:bg-white/[0.07]"
                >
                  <div className="flex items-center gap-2 text-sm font-medium text-neutral-200 group-hover:text-white">
                    <Icon className="h-4 w-4 text-emerald-400" />
                    <span>{item.title}</span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-neutral-400">
                    {item.prompt}
                  </p>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6">
      <div className="mx-auto max-w-3xl space-y-6">
        {messages.map((message) => {
          const isUser = message.role === 'user'

          if (isUser) {
            const isEditing = editingId === message.id
            const attachments = message.attachments ?? []

            return (
              <div key={message.id} className="group flex flex-col items-end">
                {/* Attached Document / Image Pills */}
                {attachments.length > 0 && (
                  <div className="mb-1.5 flex max-w-[80%] flex-wrap justify-end gap-1.5">
                    {attachments.map((att, idx) => (
                      <span
                        key={`${att.name}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-1 text-xs text-neutral-200"
                      >
                        {att.mimeType.startsWith('image/') ? (
                          <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-emerald-400" />
                        )}
                        <span className="max-w-[180px] truncate">{att.name}</span>
                      </span>
                    ))}
                  </div>
                )}

                {isEditing ? (
                  <div className="w-full max-w-[85%] rounded-2xl border border-white/15 bg-[#2a2a2a] p-3 shadow-lg">
                    <textarea
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault()
                          submitEdit(message.id)
                        } else if (e.key === 'Escape') {
                          cancelEditing()
                        }
                      }}
                      rows={Math.min(Math.max(editDraft.split('\n').length, 2), 8)}
                      autoFocus
                      className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-neutral-100 outline-none"
                    />
                    <div className="mt-2 flex items-center justify-end gap-2 border-t border-white/10 pt-2">
                      <button
                        type="button"
                        onClick={cancelEditing}
                        className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Cancel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => submitEdit(message.id)}
                        disabled={!editDraft.trim()}
                        className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
                      >
                        <Send className="h-3 w-3" />
                        <span>Save &amp; Resend</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="max-w-[80%] rounded-3xl bg-[#2f2f2f] px-5 py-3 text-[15px] leading-relaxed whitespace-pre-wrap text-neutral-100">
                      {message.content}
                    </div>

                    <div className="mt-1.5 flex items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => handleCopy(message.id, message.content)}
                        title="Copy message"
                        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-neutral-400 transition-colors hover:bg-white/10 hover:text-neutral-200"
                      >
                        {copiedId === message.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => startEditing(message)}
                        title="Edit and resend"
                        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-neutral-400 transition-colors hover:bg-white/10 hover:text-neutral-200"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )
          }

          return (
            <div key={message.id} className="group flex items-start gap-4">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#2f2f2f] text-emerald-400">
                <Sparkles className="h-4 w-4" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center gap-2">
                  <span className="text-xs font-semibold text-neutral-200">
                    {assistantName}
                  </span>
                  {message.modelUsed && (
                    <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-neutral-400">
                      {message.modelUsed}
                    </span>
                  )}
                </div>

                <MarkdownRenderer content={message.content} />

                <div className="mt-2 flex items-center gap-2 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => handleCopy(message.id, message.content)}
                    title="Copy response"
                    className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-neutral-400 transition-colors hover:bg-white/10 hover:text-neutral-200"
                  >
                    {copiedId === message.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )
        })}

        {isGenerating && (
          <div className="flex items-start gap-4">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#2f2f2f] text-emerald-400">
              <Sparkles className="h-4 w-4 animate-pulse" />
            </div>
            <div className="flex items-center gap-1.5 pt-2.5">
              <span className="h-2 w-2 animate-bounce rounded-full bg-neutral-400 [animation-delay:-0.3s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-neutral-400 [animation-delay:-0.15s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-neutral-400" />
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </div>
  )
}