import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Brain, Paperclip, Square } from 'lucide-react'

interface ChatInputProps {
  assistantName: string
  isGenerating: boolean
  memoryEnabled: boolean
  onSendMessage: (content: string) => void
  onStopGenerating?: () => void
}

export function ChatInput({
  assistantName,
  isGenerating,
  memoryEnabled,
  onSendMessage,
  onStopGenerating,
}: ChatInputProps) {
  const [input, setInput] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Dynamically adjust textarea height up to 200px as content grows
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`
  }, [input])

  function handleSubmit() {
    const trimmed = input.trim()
    if (!trimmed || isGenerating) return
    onSendMessage(trimmed)
    setInput('')
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  return (
    <div className="shrink-0 px-4 pb-4 pt-2">
      <div className="mx-auto max-w-3xl">
        <div className="relative flex flex-col rounded-3xl border border-white/10 bg-[#2f2f2f] px-4 py-3 shadow-lg transition-colors focus-within:border-white/25">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Message ${assistantName}...`}
            className="max-h-[200px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-neutral-100 placeholder-neutral-400 focus:outline-none"
          />

          {/* Bottom Toolbar inside the Composer */}
          <div className="mt-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                title="File attachments (coming in Backend Phase)"
                className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-neutral-200"
              >
                <Paperclip className="h-4 w-4" />
              </button>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                  memoryEnabled
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : 'bg-white/5 text-neutral-500'
                }`}
              >
                <Brain className="h-3 w-3" />
                <span>{memoryEnabled ? 'Memory On' : 'Memory Off'}</span>
              </span>
            </div>

            {isGenerating ? (
              <button
                type="button"
                onClick={onStopGenerating}
                title="Stop generating"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-neutral-900 transition-opacity hover:opacity-90"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!input.trim()}
                title="Send message"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-neutral-900 transition-all hover:bg-neutral-200 disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-neutral-500"
              >
                <ArrowUp className="h-4 w-4 stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>

        <p className="mt-2 text-center text-[11px] text-neutral-500">
          {assistantName} Hybrid Workspace • Press Enter to send, Shift + Enter for a new line
        </p>
      </div>
    </div>
  )
}