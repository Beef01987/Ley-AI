import { useEffect, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { AuthModal } from './components/AuthModal'
import { ChatArea } from './components/ChatArea'
import { ChatInput } from './components/ChatInput'
import { Header } from './components/Header'
import { NovaConfigDrawer } from './components/NovaConfigDrawer'
import { Sidebar } from './components/Sidebar'
import { streamChatFromBackend } from './services/novaApi'
import { supabase } from './services/supabaseClient'
import {
  createCloudSession,
  deleteCloudSession,
  fetchUserConfig,
  fetchUserSessions,
  insertCloudMessage,
  upsertUserConfig,
} from './services/supabaseSync'
import type {
  AIModelOption,
  ChatAttachment,
  ChatMessage,
  ChatSession,
  NovaConfig,
} from './types/nova'

const HYBRID_MODELS: AIModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    provider: 'gemini',
    mode: 'cloud',
    description: 'Ultra-fast, low-latency cloud responses via Google Gemini API.',
  },
  {
    id: 'gemini-3.5-flash',
    name: 'Gemini 3.5 Flash',
    provider: 'gemini',
    mode: 'cloud',
    description: 'Advanced cloud reasoning, coding, and multimodal tasks via Google Gemini API.',
  },
  {
    id: 'openai/gpt-oss-120b',
    name: 'GPT-OSS 120B (Groq Cloud)',
    provider: 'groq',
    mode: 'cloud',
    description: 'Open-weight 120B flagship reasoning & coding model on Groq Cloud (~500 t/s).',
  },
  {
    id: 'openai/gpt-oss-20b',
    name: 'GPT-OSS 20B (Groq Cloud)',
    provider: 'groq',
    mode: 'cloud',
    description: 'Ultra-fast open-weight 20B model on Groq Cloud (~1,000 t/s).',
  },
  {
    id: 'qwen/qwen3.8-27b',
    name: 'Qwen 3.8 27B (Groq Cloud)',
    provider: 'groq',
    mode: 'cloud',
    description: 'Fast coding and reasoning with Alibaba Qwen 3.8 27B on Groq Cloud.',
  },
  {
    id: 'ollama-llama3.2',
    name: 'Llama 3.2 (Local Ollama)',
    provider: 'ollama',
    mode: 'local',
    description: 'Offline local inference when Ollama is running on your machine.',
  },
]

const DEFAULT_CONFIG: NovaConfig = {
  assistantName: 'LEY AI',
  personalityPrompt:
    'You are LEY AI, a clear, thoughtful, and helpful personal AI assistant.',
  memoryEnabled: true,
  customMemoryNotes: '',
  temperature: 0.7,
}

const STORAGE_KEYS = {
  SESSIONS: 'ley_ai_sessions_v1',
  CONFIG: 'ley_ai_config_v1',
  MODEL_ID: 'ley_ai_selected_model_v1',
  VOICE_REPLY: 'ley_ai_voice_reply_v1',
  TAB_ACTIVE_SESSION: 'ley_ai_tab_active_session_v1',
}

function createId(): string {
  return crypto.randomUUID()
}

function cleanTextForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[#>*_~|-]+/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export function App() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  )
  const [isConfigOpen, setIsConfigOpen] = useState(false)
  const [isAuthOpen, setIsAuthOpen] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [agentStatus, setAgentStatus] = useState<string | null>(null)
  const [currentUser, setCurrentUser] = useState<User | null>(null)

  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState<boolean>(() => {
    return localStorage.getItem(STORAGE_KEYS.VOICE_REPLY) === 'true'
  })
  const [isSpeaking, setIsSpeaking] = useState(false)

  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SESSIONS)
      return raw ? (JSON.parse(raw) as ChatSession[]) : []
    } catch {
      return []
    }
  })

  // New window / new tab has empty sessionStorage -> starts on New Chat.
  // Refreshing an existing tab preserves sessionStorage -> stays in that tab's active chat.
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEYS.TAB_ACTIVE_SESSION) || null
    } catch {
      return null
    }
  })

  const [config, setConfig] = useState<NovaConfig>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CONFIG)
      return raw ? { ...DEFAULT_CONFIG, ...JSON.parse(raw) } : DEFAULT_CONFIG
    } catch {
      return DEFAULT_CONFIG
    }
  })

  const [selectedModel, setSelectedModel] = useState<AIModelOption>(() => {
    const savedId = localStorage.getItem(STORAGE_KEYS.MODEL_ID)
    return HYBRID_MODELS.find((m) => m.id === savedId) ?? HYBRID_MODELS[0]
  })

  const abortControllerRef = useRef<AbortController | null>(null)

  // Keep per-tab activeSessionId synced to sessionStorage
  useEffect(() => {
    try {
      if (activeSessionId) {
        sessionStorage.setItem(STORAGE_KEYS.TAB_ACTIVE_SESSION, activeSessionId)
      } else {
        sessionStorage.removeItem(STORAGE_KEYS.TAB_ACTIVE_SESSION)
      }
    } catch {
      // Ignore storage errors
    }
  }, [activeSessionId])

  function stopSpeaking() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setIsSpeaking(false)
  }

  function speakReply(text: string) {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      !text.trim()
    ) {
      return
    }
    window.speechSynthesis.cancel()
    const clean = cleanTextForSpeech(text)
    if (!clean) return

    const utterance = new SpeechSynthesisUtterance(clean)
    utterance.rate = 1.03
    utterance.pitch = 1.0
    utterance.onstart = () => setIsSpeaking(true)
    utterance.onend = () => setIsSpeaking(false)
    utterance.onerror = () => setIsSpeaking(false)
    window.speechSynthesis.speak(utterance)
  }

  function handleToggleVoiceReply() {
    setVoiceReplyEnabled((prev) => {
      const next = !prev
      localStorage.setItem(STORAGE_KEYS.VOICE_REPLY, String(next))
      if (!next) {
        stopSpeaking()
      }
      return next
    })
  }

  useEffect(() => {
    return () => stopSpeaking()
  }, [])

  useEffect(() => {
    if (!supabase) return

    supabase.auth.getSession().then(({ data }) => {
      setCurrentUser(data.session?.user ?? null)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setCurrentUser(session?.user ?? null)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!currentUser) return

    let cancelled = false
    async function loadCloudWorkspace(userId: string) {
      const [cloudConfig, cloudSessions] = await Promise.all([
        fetchUserConfig(userId, DEFAULT_CONFIG),
        fetchUserSessions(userId),
      ])

      if (cancelled) return
      setConfig(cloudConfig)
      setSessions(cloudSessions)

      // Restore tab session only if this tab was refreshed while inside a valid cloud session
      const savedTabSessionId = sessionStorage.getItem(
        STORAGE_KEYS.TAB_ACTIVE_SESSION
      )
      if (
        savedTabSessionId &&
        cloudSessions.some((s) => s.id === savedTabSessionId)
      ) {
        setActiveSessionId(savedTabSessionId)
      } else {
        setActiveSessionId(null)
      }
    }

    loadCloudWorkspace(currentUser.id)
    return () => {
      cancelled = true
    }
  }, [currentUser])

  useEffect(() => {
    if (!currentUser) {
      localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(sessions))
    }
  }, [sessions, currentUser])

  useEffect(() => {
    if (!currentUser) {
      localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(config))
    }
  }, [config, currentUser])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.MODEL_ID, selectedModel.id)
  }, [selectedModel])

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? null
  const activeMessages = activeSession ? activeSession.messages : []

  function closeSidebarOnMobile() {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsSidebarOpen(false)
    }
  }

  function handleNewChat() {
    if (isGenerating) handleStopGenerating()
    stopSpeaking()
    setActiveSessionId(null)
    closeSidebarOnMobile()
  }

  function handleSaveConfig(updated: NovaConfig) {
    setConfig(updated)
    if (currentUser) {
      void upsertUserConfig(currentUser.id, updated)
    }
  }

  function handleDeleteSession(sessionId: string) {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId))
    if (activeSessionId === sessionId) {
      setActiveSessionId(null)
    }
    if (currentUser) {
      void deleteCloudSession(sessionId)
    }
  }

  async function handleSignOut() {
    if (!supabase) return
    stopSpeaking()
    await supabase.auth.signOut()
    setCurrentUser(null)
    setSessions([])
    setActiveSessionId(null)
    setConfig(DEFAULT_CONFIG)
    closeSidebarOnMobile()
  }

  function handleStopGenerating() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
    setAgentStatus(null)
    setIsGenerating(false)
  }

  async function runAssistantStream(
    capturedSessionId: string,
    historyForBackend: ChatMessage[],
    activeUserId: string | null
  ) {
    setIsGenerating(true)
    const controller = new AbortController()
    abortControllerRef.current = controller

    const capturedModel = selectedModel
    const capturedConfig = config
    const shouldSpeak = voiceReplyEnabled

    const assistantMessageId = createId()
    const assistantTimestamp = new Date().toISOString()
    let hasInsertedBubble = false
    let accumulatedReply = ''

    try {
      const finalReply = await streamChatFromBackend({
        model: capturedModel,
        messages: historyForBackend,
        config: capturedConfig,
        signal: controller.signal,
        onStatus: (status) => {
          setAgentStatus(status)
        },
        onToken: (token) => {
          accumulatedReply += token

          if (!hasInsertedBubble) {
            hasInsertedBubble = true
            setAgentStatus(null)
            setIsGenerating(false)
            const initialAssistantMsg: ChatMessage = {
              id: assistantMessageId,
              role: 'assistant',
              content: accumulatedReply,
              timestamp: assistantTimestamp,
              modelUsed: capturedModel.name,
            }
            setSessions((prev) =>
              prev.map((session) =>
                session.id === capturedSessionId
                  ? {
                      ...session,
                      updatedAt: assistantTimestamp,
                      messages: [...session.messages, initialAssistantMsg],
                    }
                  : session
              )
            )
          } else {
            setSessions((prev) =>
              prev.map((session) =>
                session.id === capturedSessionId
                  ? {
                      ...session,
                      messages: session.messages.map((m) =>
                        m.id === assistantMessageId
                          ? { ...m, content: accumulatedReply }
                          : m
                      ),
                    }
                  : session
              )
            )
          }
        },
      })

      if (shouldSpeak && finalReply.trim()) {
        speakReply(finalReply)
      }

      if (activeUserId && finalReply.trim()) {
        void insertCloudMessage({
          id: assistantMessageId,
          sessionId: capturedSessionId,
          userId: activeUserId,
          message: {
            id: assistantMessageId,
            role: 'assistant',
            content: finalReply,
            timestamp: assistantTimestamp,
            modelUsed: capturedModel.name,
          },
        })
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        if (activeUserId && accumulatedReply.trim()) {
          void insertCloudMessage({
            id: assistantMessageId,
            sessionId: capturedSessionId,
            userId: activeUserId,
            message: {
              id: assistantMessageId,
              role: 'assistant',
              content: accumulatedReply,
              timestamp: assistantTimestamp,
              modelUsed: capturedModel.name,
            },
          })
        }
        return
      }

      const message =
        err instanceof Error
          ? err.message
          : 'Failed to reach LEY AI backend.'

      const errorMessage: ChatMessage = {
        id: createId(),
        role: 'assistant',
        content: `⚠️ ${message}`,
        timestamp: new Date().toISOString(),
        modelUsed: `${capturedModel.name} (Error)`,
      }

      setSessions((prev) =>
        prev.map((session) =>
          session.id === capturedSessionId
            ? {
                ...session,
                updatedAt: new Date().toISOString(),
                messages: [...session.messages, errorMessage],
              }
            : session
        )
      )
    } finally {
      abortControllerRef.current = null
      setAgentStatus(null)
      setIsGenerating(false)
    }
  }

  async function handleSendMessage(content: string, attachments?: ChatAttachment[]) {
    stopSpeaking()
    setAgentStatus(null)
    const now = new Date().toISOString()
    const userMessage: ChatMessage = {
      id: createId(),
      role: 'user',
      content,
      timestamp: now,
      attachments,
    }

    let targetSessionId = activeSessionId
    const updatedHistory = [...activeMessages, userMessage]
    const activeUserId = currentUser?.id ?? null

    if (!targetSessionId) {
      const title = content.length > 36 ? `${content.slice(0, 36)}...` : content
      const newSession: ChatSession = {
        id: createId(),
        title,
        updatedAt: now,
        messages: [userMessage],
      }
      targetSessionId = newSession.id
      setSessions((prev) => [newSession, ...prev])
      setActiveSessionId(targetSessionId)

      if (activeUserId) {
        await createCloudSession({
          id: newSession.id,
          userId: activeUserId,
          title,
          updatedAt: now,
        })
        void insertCloudMessage({
          id: userMessage.id,
          sessionId: newSession.id,
          userId: activeUserId,
          message: userMessage,
        })
      }
    } else {
      setSessions((prev) => {
        const updated = prev.map((session) =>
          session.id === targetSessionId
            ? {
                ...session,
                updatedAt: now,
                messages: [...session.messages, userMessage],
              }
            : session
        )
        const current = updated.find((s) => s.id === targetSessionId)
        const others = updated.filter((s) => s.id !== targetSessionId)
        return current ? [current, ...others] : updated
      })

      if (activeUserId) {
        void insertCloudMessage({
          id: userMessage.id,
          sessionId: targetSessionId,
          userId: activeUserId,
          message: userMessage,
        })
      }
    }

    await runAssistantStream(targetSessionId, updatedHistory, activeUserId)
  }

  async function handleEditMessage(messageId: string, newContent: string) {
    if (!activeSessionId) return
    if (isGenerating) handleStopGenerating()
    stopSpeaking()
    setAgentStatus(null)

    const targetIndex = activeMessages.findIndex((m) => m.id === messageId)
    if (targetIndex === -1) return

    const now = new Date().toISOString()
    const originalMsg = activeMessages[targetIndex]
    const editedUserMessage: ChatMessage = {
      ...originalMsg,
      id: createId(),
      content: newContent,
      timestamp: now,
    }

    const truncatedHistory = [
      ...activeMessages.slice(0, targetIndex),
      editedUserMessage,
    ]
    const capturedSessionId = activeSessionId
    const activeUserId = currentUser?.id ?? null

    setSessions((prev) =>
      prev.map((session) =>
        session.id === capturedSessionId
          ? {
              ...session,
              updatedAt: now,
              messages: truncatedHistory,
            }
          : session
      )
    )

    if (activeUserId) {
      void insertCloudMessage({
        id: editedUserMessage.id,
        sessionId: capturedSessionId,
        userId: activeUserId,
        message: editedUserMessage,
      })
    }

    await runAssistantStream(capturedSessionId, truncatedHistory, activeUserId)
  }

  return (
    <div className="relative flex h-[100dvh] w-screen overflow-hidden bg-[#212121] text-neutral-100">
      {/* Mobile Backdrop Overlay when Sidebar Drawer is Open */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[1px] md:hidden"
        />
      )}

      <Sidebar
        isOpen={isSidebarOpen}
        onToggle={() => setIsSidebarOpen((prev) => !prev)}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onNewChat={handleNewChat}
        onSelectSession={(id) => {
          if (isGenerating) handleStopGenerating()
          stopSpeaking()
          setActiveSessionId(id)
          closeSidebarOnMobile()
        }}
        onDeleteSession={handleDeleteSession}
        onOpenConfig={() => {
          closeSidebarOnMobile()
          setIsConfigOpen(true)
        }}
        userEmail={currentUser?.email ?? null}
        onOpenAuth={() => {
          closeSidebarOnMobile()
          setIsAuthOpen(true)
        }}
        onSignOut={handleSignOut}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <Header
          isSidebarOpen={isSidebarOpen}
          onOpenSidebar={() => setIsSidebarOpen(true)}
          onNewChat={handleNewChat}
          models={HYBRID_MODELS}
          selectedModel={selectedModel}
          onSelectModel={setSelectedModel}
          onOpenConfig={() => setIsConfigOpen(true)}
        />

        <ChatArea
          assistantName={config.assistantName}
          messages={activeMessages}
          isGenerating={isGenerating}
          onSelectStarterPrompt={handleSendMessage}
          onEditMessage={handleEditMessage}
        />

        {agentStatus && (
          <div className="mx-auto mb-1 flex w-full max-w-3xl items-center gap-2 px-4 text-xs text-sky-400">
            <span className="inline-block h-2 w-2 animate-ping rounded-full bg-sky-400" />
            <span>{agentStatus}</span>
          </div>
        )}

        <ChatInput
          assistantName={config.assistantName}
          isGenerating={isGenerating}
          memoryEnabled={config.memoryEnabled}
          voiceReplyEnabled={voiceReplyEnabled}
          isSpeaking={isSpeaking}
          onToggleVoiceReply={handleToggleVoiceReply}
          onStopSpeaking={stopSpeaking}
          onSendMessage={handleSendMessage}
          onStopGenerating={handleStopGenerating}
          onNewChat={handleNewChat}
        />
      </main>

      <NovaConfigDrawer
        isOpen={isConfigOpen}
        config={config}
        defaultConfig={DEFAULT_CONFIG}
        onClose={() => setIsConfigOpen(false)}
        onSaveConfig={handleSaveConfig}
      />

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
      />
    </div>
  )
}

export default App