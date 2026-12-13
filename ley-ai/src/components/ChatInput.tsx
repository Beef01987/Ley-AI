import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  Brain,
  FileText,
  Image as ImageIcon,
  Mic,
  MicOff,
  Paperclip,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import type { ChatAttachment } from '../types/nova'

interface ChatInputProps {
  assistantName: string
  isGenerating: boolean
  memoryEnabled: boolean
  voiceReplyEnabled: boolean
  isSpeaking: boolean
  onToggleVoiceReply: () => void
  onStopSpeaking: () => void
  onSendMessage: (content: string, attachments?: ChatAttachment[]) => void
  onStopGenerating?: () => void
  onNewChat?: () => void
}

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'csv',
  'json',
  'py',
  'js',
  'jsx',
  'ts',
  'tsx',
  'html',
  'css',
  'sql',
  'xml',
  'yaml',
  'yml',
  'env',
  'log',
])

async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString()

  const buffer = await file.arrayBuffer()
  const pdf = await pdfjs.getDocument({ data: buffer }).promise
  const pages: string[] = []

  for (let pageNum = 1; pageNum <= Math.min(pdf.numPages, 25); pageNum++) {
    const page = await pdf.getPage(pageNum)
    const content = await page.getTextContent()
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
    pages.push(`--- Page ${pageNum} ---\n${pageText}`)
  }
  return pages.join('\n\n')
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      const commaIdx = result.indexOf(',')
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function ChatInput({
  assistantName,
  isGenerating,
  memoryEnabled,
  voiceReplyEnabled,
  isSpeaking,
  onToggleVoiceReply,
  onStopSpeaking,
  onSendMessage,
  onStopGenerating,
  onNewChat,
}: ChatInputProps) {
  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState<ChatAttachment[]>([])
  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const [isListening, setIsListening] = useState(false)
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null)

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`
  }, [input])

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop()
      }
    }
  }, [])

  async function processFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return
    setAttachmentError(null)

    const added: ChatAttachment[] = []

    for (const file of Array.from(fileList)) {
      if (file.size > 10 * 1024 * 1024) {
        setAttachmentError(`"${file.name}" exceeds the 10 MB limit.`)
        continue
      }

      const ext = file.name.split('.').pop()?.toLowerCase() ?? ''

      if (file.type.startsWith('image/')) {
        const dataBase64 = await fileToBase64(file)
        added.push({
          name: file.name,
          mimeType: file.type,
          dataBase64,
        })
      } else if (ext === 'pdf' || file.type === 'application/pdf') {
        try {
          const text = await extractPdfText(file)
          added.push({
            name: file.name,
            mimeType: 'application/pdf',
            extractedText: text.slice(0, 30000),
          })
        } catch {
          setAttachmentError(
            `Could not read PDF "${file.name}". Ensure pdfjs-dist is installed.`
          )
        }
      } else if (TEXT_EXTENSIONS.has(ext) || file.type.startsWith('text/')) {
        const text = await file.text()
        added.push({
          name: file.name,
          mimeType: file.type || 'text/plain',
          extractedText: text.slice(0, 30000),
        })
      } else {
        setAttachmentError(
          `Unsupported file type: "${file.name}". Use images, PDFs, or text/code files.`
        )
      }
    }

    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added])
    }
  }

  function toggleVoiceCommand() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognitionAPI =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition

    if (!SpeechRecognitionAPI) {
      setVoiceStatus('Voice recognition is not supported on this browser.')
      return
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop()
      setIsListening(false)
      setVoiceStatus(null)
      return
    }

    // Stop any ongoing speech playback before listening
    onStopSpeaking()

    const recognition = new SpeechRecognitionAPI()
    recognition.lang = 'en-US'
    recognition.interimResults = true
    recognition.continuous = true

    const baseText = input.trim()

    recognition.onstart = () => {
      setIsListening(true)
      setVoiceStatus('Listening... say "send message" to submit')
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      let transcript = ''
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript
      }

      const lower = transcript.trim().toLowerCase()

      if (lower.endsWith('clear input') || lower.endsWith('clear text')) {
        setInput('')
        recognition.stop()
        setIsListening(false)
        setVoiceStatus('Cleared input.')
        return
      }

      if (lower.endsWith('new chat') && onNewChat) {
        setInput('')
        recognition.stop()
        setIsListening(false)
        setVoiceStatus(null)
        onNewChat()
        return
      }

      const sendMatch = transcript.match(
        /\b(send message|send it|submit prompt)\s*[.!?]?$/i
      )
      if (sendMatch) {
        const cleaned = transcript.slice(0, sendMatch.index).trim()
        const finalPrompt = [baseText, cleaned].filter(Boolean).join(' ').trim()
        recognition.stop()
        setIsListening(false)
        setVoiceStatus(null)
        if (finalPrompt) {
          submitWithPayload(finalPrompt, attachments)
        }
        return
      }

      const combined = [baseText, transcript.trim()].filter(Boolean).join(' ')
      setInput(combined)
    }

    recognition.onerror = () => {
      setIsListening(false)
      setVoiceStatus('Microphone error or permission denied.')
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognitionRef.current = recognition
    recognition.start()
  }

  function submitWithPayload(text: string, currentAttachments: ChatAttachment[]) {
    if ((!text && currentAttachments.length === 0) || isGenerating) return

    const docBlocks = currentAttachments
      .filter((att) => att.extractedText)
      .map(
        (att) =>
          `[Attached File: ${att.name}]\n\`\`\`\n${att.extractedText}\n\`\`\``
      )
      .join('\n\n')

    const imageNames = currentAttachments
      .filter((att) => att.dataBase64)
      .map((att) => `[Attached Image: ${att.name}]`)
      .join(' ')

    const finalContent = [docBlocks, imageNames, text]
      .filter(Boolean)
      .join('\n\n')

    onSendMessage(finalContent, currentAttachments)
    setInput('')
    setAttachments([])
    setAttachmentError(null)
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
  }

  function handleSubmit() {
    submitWithPayload(input.trim(), attachments)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  return (
    <div
      className="shrink-0 px-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1.5 sm:px-4 sm:pb-4 sm:pt-2"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        void processFiles(e.dataTransfer.files)
      }}
    >
      <div className="mx-auto max-w-3xl">
        <div className="relative flex flex-col rounded-2xl border border-white/10 bg-[#2f2f2f] px-3 py-2.5 shadow-lg transition-colors focus-within:border-white/25 sm:rounded-3xl sm:px-4 sm:py-3">
          {/* Attached File Chips */}
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5 sm:gap-2">
              {attachments.map((att, idx) => (
                <span
                  key={`${att.name}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-neutral-200"
                >
                  {att.mimeType.startsWith('image/') ? (
                    <ImageIcon className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  )}
                  <span className="max-w-[140px] truncate sm:max-w-[180px]">
                    {att.name}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded p-0.5 text-neutral-400 hover:bg-white/10 hover:text-white"
                    title="Remove file"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {(attachmentError || voiceStatus) && (
            <p
              className={`mb-1.5 text-xs ${
                attachmentError ? 'text-rose-400' : 'text-sky-400'
              }`}
            >
              {attachmentError ?? voiceStatus}
            </p>
          )}

          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isListening
                ? 'Listening... speak your command or prompt...'
                : `Message ${assistantName}...`
            }
            className="max-h-[160px] w-full resize-none bg-transparent text-base leading-relaxed text-neutral-100 placeholder-neutral-400 focus:outline-none sm:max-h-[180px] sm:text-[15px]"
          />

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.txt,.md,.csv,.json,.py,.js,.jsx,.ts,.tsx,.html,.css,.sql,.xml,.yaml,.yml"
            className="hidden"
            onChange={(e) => {
              void processFiles(e.target.files)
              e.target.value = ''
            }}
          />

          {/* Bottom Toolbar inside the Composer */}
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach images, PDFs, or code/text files"
                className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-neutral-200 active:bg-white/15 sm:h-8 sm:w-8"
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
                <Brain className="h-3 w-3 shrink-0" />
                <span>{memoryEnabled ? 'Memory On' : 'Memory Off'}</span>
              </span>

              <button
                type="button"
                onClick={() => {
                  if (isSpeaking) {
                    onStopSpeaking()
                  } else {
                    onToggleVoiceReply()
                  }
                }}
                title={
                  isSpeaking
                    ? 'Tap to stop LEY AI speaking'
                    : voiceReplyEnabled
                    ? 'Spoken replies ON (click to mute)'
                    : 'Spoken replies OFF (click to enable)'
                }
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  isSpeaking
                    ? 'animate-pulse bg-sky-500/20 text-sky-300'
                    : voiceReplyEnabled
                    ? 'bg-sky-500/10 text-sky-400 hover:bg-sky-500/20'
                    : 'bg-white/5 text-neutral-400 hover:bg-white/10 hover:text-neutral-200'
                }`}
              >
                {voiceReplyEnabled ? (
                  <Volume2 className="h-3 w-3 shrink-0" />
                ) : (
                  <VolumeX className="h-3 w-3 shrink-0" />
                )}
                <span>
                  {isSpeaking
                    ? 'Speaking...'
                    : voiceReplyEnabled
                    ? 'Voice On'
                    : 'Voice Off'}
                </span>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={toggleVoiceCommand}
                title={
                  isListening
                    ? 'Stop voice input'
                    : 'Voice command (say "send message" to submit)'
                }
                className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors sm:h-8 sm:w-8 ${
                  isListening
                    ? 'animate-pulse bg-rose-500 text-white'
                    : 'text-neutral-400 hover:bg-white/10 hover:text-neutral-200 active:bg-white/15'
                }`}
              >
                {isListening ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </button>

              {isGenerating ? (
                <button
                  type="button"
                  onClick={onStopGenerating}
                  title="Stop generating"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-neutral-900 transition-opacity hover:opacity-90 sm:h-8 sm:w-8"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!input.trim() && attachments.length === 0}
                  title="Send message"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-neutral-900 transition-all hover:bg-neutral-200 disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-neutral-500 sm:h-8 sm:w-8"
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.5]" />
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="mt-2 hidden text-center text-[11px] text-neutral-500 sm:block">
          {assistantName} Hybrid Workspace • Attach files, use voice commands, or press Enter to send
        </p>
      </div>
    </div>
  )
}