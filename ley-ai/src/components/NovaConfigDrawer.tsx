import { useEffect, useState } from 'react'
import {
  Brain,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Thermometer,
  X,
} from 'lucide-react'
import type { NovaConfig } from '../types/nova'

interface NovaConfigDrawerProps {
  isOpen: boolean
  config: NovaConfig
  defaultConfig: NovaConfig
  onClose: () => void
  onSaveConfig: (updated: NovaConfig) => void
}

const PERSONALITY_PRESETS = [
  {
    label: 'Balanced Assistant',
    prompt:
      'You are LEY AI, a clear, thoughtful, and helpful personal AI assistant.',
  },
  {
    label: 'Senior Engineer',
    prompt:
      'You are LEY AI acting as a senior software engineer. Give concise, production-ready code, explain trade-offs clearly, and highlight edge cases.',
  },
  {
    label: 'Experimental Lab',
    prompt:
      'You are LEY AI in experimental mode. Think from first principles, propose unconventional architectures, and challenge assumptions.',
  },
]

export function NovaConfigDrawer({
  isOpen,
  config,
  defaultConfig,
  onClose,
  onSaveConfig,
}: NovaConfigDrawerProps) {
  const [draft, setDraft] = useState<NovaConfig>(config)

  // Sync draft state whenever drawer opens or external config updates
  useEffect(() => {
    setDraft(config)
  }, [config, isOpen])

  if (!isOpen) return null

  function handleSave(e: React.FormEvent) {
    e.preventDefault()
    onSaveConfig({
      ...draft,
      assistantName: draft.assistantName.trim() || defaultConfig.assistantName,
    })
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      {/* Backdrop click to close */}
      <div className="flex-1" onClick={onClose} />

      {/* Slide-over Panel */}
      <form
        onSubmit={handleSave}
        className="flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#171717] text-neutral-200 shadow-2xl"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                LEY Lab &amp; Memory
              </h2>
              <p className="text-xs text-neutral-400">
                Customize identity, memory, and inference parameters
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Close panel"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Settings Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {/* 1. Assistant Identity */}
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-neutral-300">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              <span>Assistant Name</span>
            </label>
            <input
              type="text"
              value={draft.assistantName}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, assistantName: e.target.value }))
              }
              placeholder="LEY"
              className="w-full rounded-xl border border-white/10 bg-[#212121] px-3.5 py-2 text-sm text-white placeholder-neutral-500 focus:border-emerald-500/50 focus:outline-none"
            />
          </div>

          {/* 2. Personality & System Prompt */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-neutral-300">
                Personality &amp; System Instructions
              </label>
            </div>

            {/* Quick Presets */}
            <div className="mb-2 flex flex-wrap gap-1.5">
              {PERSONALITY_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      personalityPrompt: preset.prompt,
                    }))
                  }
                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <textarea
              rows={4}
              value={draft.personalityPrompt}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  personalityPrompt: e.target.value,
                }))
              }
              placeholder="Define how LEY behaves, reasons, and formats answers..."
              className="w-full resize-none rounded-xl border border-white/10 bg-[#212121] p-3 text-sm leading-relaxed text-neutral-100 placeholder-neutral-500 focus:border-emerald-500/50 focus:outline-none"
            />
          </div>

          {/* 3. Persistent Custom Memory */}
          <div className="rounded-2xl border border-white/10 bg-[#212121] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Brain className="h-4 w-4 text-emerald-400" />
                <span className="text-sm font-medium text-white">
                  Persistent Memory
                </span>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={draft.memoryEnabled}
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    memoryEnabled: !prev.memoryEnabled,
                  }))
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  draft.memoryEnabled ? 'bg-emerald-500' : 'bg-neutral-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                    draft.memoryEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <p className="mt-1.5 text-xs text-neutral-400">
              Inject custom facts, coding preferences, and project context into every conversation.
            </p>

            <textarea
              rows={4}
              disabled={!draft.memoryEnabled}
              value={draft.customMemoryNotes}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  customMemoryNotes: e.target.value,
                }))
              }
              placeholder="Example: Prefer TypeScript strict mode, FastAPI async endpoints, and concise explanations."
              className="mt-3 w-full resize-none rounded-xl border border-white/10 bg-[#171717] p-3 text-xs leading-relaxed text-neutral-200 placeholder-neutral-500 focus:border-emerald-500/50 focus:outline-none disabled:opacity-40"
            />
          </div>

          {/* 4. Experimental Temperature Control */}
          <div className="rounded-2xl border border-white/10 bg-[#212121] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Thermometer className="h-4 w-4 text-sky-400" />
                <span className="text-sm font-medium text-white">
                  Temperature
                </span>
              </div>
              <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-xs text-emerald-400">
                {draft.temperature.toFixed(1)}
              </span>
            </div>

            <input
              type="range"
              min="0"
              max="1.5"
              step="0.1"
              value={draft.temperature}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  temperature: parseFloat(e.target.value),
                }))
              }
              className="mt-3 w-full accent-emerald-400 cursor-pointer"
            />

            <div className="mt-1 flex justify-between text-[11px] text-neutral-500">
              <span>0.0 (Deterministic / Code)</span>
              <span>0.7 (Balanced)</span>
              <span>1.5 (Creative)</span>
            </div>
          </div>
        </div>

        {/* Drawer Footer Actions */}
        <div className="flex items-center justify-between border-t border-white/10 px-5 py-4">
          <button
            type="button"
            onClick={() => setDraft(defaultConfig)}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-neutral-300 transition-colors hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-neutral-950 transition-colors hover:bg-emerald-400"
            >
              Save Configuration
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}