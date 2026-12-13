import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Cloud,
  Cpu,
  PanelLeftOpen,
  SlidersHorizontal,
  SquarePen,
} from 'lucide-react'
import type { AIModelOption } from '../types/nova'

interface HeaderProps {

  isSidebarOpen: boolean
  onOpenSidebar: () => void
  onNewChat: () => void
  models: AIModelOption[]
  selectedModel: AIModelOption
  onSelectModel: (model: AIModelOption) => void
  onOpenConfig: () => void
}

export function Header({
  isSidebarOpen,
  onOpenSidebar,
  onNewChat,
  models,
  selectedModel,
  onSelectModel,
  onOpenConfig,
}: HeaderProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <header className="flex h-14 shrink-0 items-center justify-between px-4 text-neutral-200 select-none">
      {/* Left: Reopen Sidebar & Quick New Chat (shown only when sidebar is closed) + Model Selector */}
      <div className="flex items-center gap-2">
        {!isSidebarOpen && (
          <div className="flex items-center gap-1 mr-1">
            <button
              type="button"
              onClick={onOpenSidebar}
              title="Open sidebar"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <PanelLeftOpen className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={onNewChat}
              title="New chat"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <SquarePen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Hybrid Model Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setDropdownOpen((prev) => !prev)}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-base font-semibold text-neutral-100 transition-colors hover:bg-white/10"
          >
            <span>LEY</span>
            <span className="text-sm font-normal text-neutral-400">
              {selectedModel.name}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                selectedModel.mode === 'local'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-sky-500/15 text-sky-400'
              }`}
            >
              {selectedModel.mode === 'local' ? (
                <Cpu className="h-3 w-3" />
              ) : (
                <Cloud className="h-3 w-3" />
              )}
              {selectedModel.mode === 'local' ? 'Local' : 'Cloud'}
            </span>
            <ChevronDown className="h-4 w-4 text-neutral-400" />
          </button>

          {dropdownOpen && (
            <div className="absolute left-0 z-30 mt-2 w-80 rounded-2xl border border-white/10 bg-[#2f2f2f] p-1.5 shadow-2xl">
              <div className="px-3 py-1.5 text-[11px] font-medium tracking-wider text-neutral-400 uppercase">
                Hybrid AI Engine
              </div>

              <div className="space-y-1">
                {models.map((model) => {
                  const isSelected = model.id === selectedModel.id
                  return (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() => {
                        onSelectModel(model)
                        setDropdownOpen(false)
                      }}
                      className={`flex w-full items-start justify-between rounded-xl px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? 'bg-white/10 text-white'
                          : 'text-neutral-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <div className="pr-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">
                            {model.name}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              model.mode === 'local'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-sky-500/15 text-sky-400'
                            }`}
                          >
                            {model.mode === 'local' ? 'Ollama' : model.provider.toUpperCase()}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-400">
                          {model.description}
                        </p>
                      </div>

                      {isSelected && (
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Quick NOVA Lab Trigger */}
      <button
        type="button"
        onClick={onOpenConfig}
        title="Configure NOVA personality, memory & parameters"
        className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-400" />
        <span className="hidden sm:inline">LEY Lab</span>
      </button>
    </header>
  )
}