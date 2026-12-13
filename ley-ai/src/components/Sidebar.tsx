import {
  Cloud,
  LogIn,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  Plus,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react'
import type { ChatSession } from '../types/nova'

interface SidebarProps {
  isOpen: boolean
  onToggle: () => void
  sessions: ChatSession[]
  activeSessionId: string | null
  onNewChat: () => void
  onSelectSession: (id: string) => void
  onDeleteSession: (id: string) => void
  onOpenConfig: () => void
  userEmail: string | null
  onOpenAuth: () => void
  onSignOut: () => void
}

export function Sidebar({
  isOpen,
  onToggle,
  sessions,
  activeSessionId,
  onNewChat,
  onSelectSession,
  onDeleteSession,
  onOpenConfig,
  userEmail,
  onOpenAuth,
  onSignOut,
}: SidebarProps) {
  if (!isOpen) return null

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-white/10 bg-[#171717] text-neutral-200">
      {/* Top Bar: Collapse Sidebar & New Chat */}
      <div className="flex items-center justify-between p-3">
        <button
          type="button"
          onClick={onToggle}
          title="Close sidebar"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
        >
          <PanelLeftClose className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onNewChat}
          title="New chat"
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-neutral-200 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Plus className="h-4 w-4" />
          <span>New chat</span>
        </button>
      </div>

      {/* Conversation History List */}
      <div className="flex-1 overflow-y-auto px-2 py-1">
        <div className="mb-2 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
            Conversations
          </span>
          {userEmail && (
            <span
              title="Synced to Supabase PostgreSQL"
              className="flex items-center gap-1 text-[10px] text-emerald-400"
            >
              <Cloud className="h-3 w-3" />
              <span>Synced</span>
            </span>
          )}
        </div>

        {sessions.length === 0 ? (
          <p className="px-2 py-4 text-xs text-neutral-500">
            No conversations yet. Start a new chat above.
          </p>
        ) : (
          <ul className="space-y-1">
            {sessions.map((session) => {
              const isActive = session.id === activeSessionId
              return (
                <li key={session.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectSession(session.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        onSelectSession(session.id)
                      }
                    }}
                    className={`group flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors ${
                      isActive
                        ? 'bg-white/10 text-white'
                        : 'text-neutral-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <MessageSquare className="h-4 w-4 shrink-0 text-neutral-400" />
                      <span className="truncate">{session.title}</span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onDeleteSession(session.id)
                      }}
                      title="Delete chat"
                      className="ml-1 hidden rounded p-1 text-neutral-400 hover:bg-white/10 hover:text-red-400 group-hover:block"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* Bottom Footer: NOVA Lab Settings & Account Sync */}
      <div className="space-y-1 border-t border-white/10 p-3">
        <button
          type="button"
          onClick={onOpenConfig}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <span>LEY Lab &amp; Memory</span>
          </div>
          <Settings className="h-4 w-4 text-neutral-500" />
        </button>

        {userEmail ? (
          <div className="flex items-center justify-between rounded-lg bg-white/[0.04] px-2.5 py-2 text-xs">
            <div className="min-w-0 pr-2">
              <p className="truncate font-medium text-neutral-200">
                {userEmail}
              </p>
              <p className="text-[10px] text-emerald-400">Cloud account active</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-white/10 hover:text-red-400"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <div className="flex items-center gap-2.5">
              <LogIn className="h-4 w-4 text-sky-400" />
              <span>Sign in / Sync</span>
            </div>
            <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-neutral-400">
              Guest
            </span>
          </button>
        )}
      </div>
    </aside>
  )
}