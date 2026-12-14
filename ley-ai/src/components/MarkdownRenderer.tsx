import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism'
import remarkGfm from 'remark-gfm'

interface MarkdownRendererProps {
  content: string
}

interface CodeBlockProps {
  language: string
  code: string
}

function normalizeMarkdown(raw: string): string {
  // 1. Strip OpenAI/GPT-OSS internal citation tokens like 【1†L1-L10】
  let cleaned = raw.replace(/【[^】]+】/g, '')

  // 2. Ensure a blank line exists before Markdown table headers so remark-gfm always parses them
  cleaned = cleaned.replace(
    /([^\n])\n(\|[^\n]+\|\n\|[\s:|-]+\|)/g,
    '$1\n\n$2'
  )

  return cleaned
}

function CodeBlock({ language, code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false)

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore if clipboard access is blocked
    }
  }

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/10 bg-[#171717]">
      {/* Code Block Header Bar */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#1e1e1e] px-4 py-2 text-xs text-neutral-400">
        <span className="font-mono lowercase">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopyCode}
          className="flex items-center gap-1.5 rounded px-2 py-0.5 text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>

      {/* Syntax Highlighted Code Body */}
      <SyntaxHighlighter
        style={oneDark}
        language={language || 'text'}
        PreTag="div"
        customStyle={{
          margin: 0,
          padding: '1rem',
          background: 'transparent',
          fontSize: '0.84rem',
          lineHeight: '1.6',
        }}
      >
        {code}
      </SyntaxHighlighter>
    </div>
  )
}

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  const normalizedContent = normalizeMarkdown(content)

  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-neutral-200">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="mt-4 mb-2 text-xl font-semibold text-white">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-4 mb-2 text-lg font-semibold text-white">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3 mb-1.5 text-base font-semibold text-white">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="leading-7">{children}</p>,
          ul: ({ children }) => (
            <ul className="my-2 list-disc space-y-1.5 pl-6">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2 list-decimal space-y-1.5 pl-6">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-7">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-white">{children}</strong>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-400 underline underline-offset-4 hover:text-emerald-300"
            >
              {children}
            </a>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-3 border-l-2 border-emerald-500/60 pl-4 italic text-neutral-300">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full border-collapse text-left text-sm">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-white/10 bg-white/5 text-xs uppercase text-neutral-300">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-4 py-2.5 font-semibold">{children}</th>
          ),
          td: ({ children }) => (
            <td className="border-t border-white/10 px-4 py-2.5 text-neutral-200">
              {children}
            </td>
          ),
          code: ({ className, children, ...props }) => {
            const match = /language-(\w+)/.exec(className || '')
            const rawCode = String(children).replace(/\n$/, '')
            const isBlock = Boolean(match) || rawCode.includes('\n')

            if (isBlock) {
              return (
                <CodeBlock
                  language={match ? match[1] : 'text'}
                  code={rawCode}
                />
              )
            }

            return (
              <code
                className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[13px] text-emerald-300"
                {...props}
              >
                {children}
              </code>
            )
          },
        }}
      >
        {normalizedContent}
      </ReactMarkdown>
    </div>
  )
}