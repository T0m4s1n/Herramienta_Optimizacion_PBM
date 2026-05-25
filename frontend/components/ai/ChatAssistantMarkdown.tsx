'use client'

import type { Components } from 'react-markdown'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

import { splitAssistantDisplayParts } from '@/lib/ai/normalizeAssistantMarkdown'
import { cn } from '@/lib/utils'

const mdComponents: Components = {
  p: ({ children }) => (
    <p className="mb-2.5 last:mb-0 leading-relaxed text-[#334155]">{children}</p>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-[#0f172a]">{children}</strong>
  ),
  em: ({ children }) => <em className="italic text-[#475569]">{children}</em>,
  ul: ({ children }) => (
    <ul className="mb-2.5 list-disc space-y-1.5 pl-5 last:mb-0">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-2.5 list-decimal space-y-1.5 pl-5 last:mb-0">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-relaxed text-[#334155]">{children}</li>,
  h1: ({ children }) => (
    <h3 className="mb-2 mt-1 text-base font-bold text-[#0f172a]">{children}</h3>
  ),
  h2: ({ children }) => (
    <h4 className="mb-2 mt-1 text-sm font-bold text-[#0f172a]">{children}</h4>
  ),
  h3: ({ children }) => (
    <h5 className="mb-1.5 mt-1 text-sm font-semibold text-[#1e293b]">{children}</h5>
  ),
  hr: () => <hr className="my-3 border-0 border-t border-[#E2E8F0]" />,
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-[3px] border-[#0d9488]/40 pl-3 text-[#475569] italic">
      {children}
    </blockquote>
  ),
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-lg border border-[#E2E8F0] shadow-sm">
      <table className="w-full min-w-[220px] border-collapse text-left text-[13px]">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-[#F8FAFC]">{children}</thead>,
  tbody: ({ children }) => <tbody className="divide-y divide-[#E2E8F0]">{children}</tbody>,
  tr: ({ children }) => <tr className="last:border-0">{children}</tr>,
  th: ({ children }) => (
    <th className="border-b border-[#E2E8F0] px-3 py-2 font-semibold text-[#334155] whitespace-nowrap">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-b border-[#F1F5F9] px-3 py-2 align-top text-[#475569]">{children}</td>
  ),
  code: ({ className, children }) => {
    const inline = !className
    if (inline) {
      return (
        <code className="rounded bg-[#F1F5F9] px-1 py-0.5 font-mono text-[12px] text-[#0f172a]">
          {children}
        </code>
      )
    }
    return (
      <code className="block overflow-x-auto rounded-md bg-[#F8FAFC] p-2 font-mono text-[12px] text-[#334155]">
        {children}
      </code>
    )
  },
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[12px] leading-relaxed">
      {children}
    </pre>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      className="font-medium text-[#185ABD] underline decoration-[#185ABD]/30 hover:decoration-[#185ABD]"
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  ),
}

function ProposalFooterCallout({ text }: { text: string }) {
  const label = text.replace(/^─+\s*/u, '').trim()
  return (
    <div
      className="mt-3 flex items-start gap-2 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-[12px] text-[#475569]"
      role="status"
    >
      <span className="shrink-0 text-base leading-none" aria-hidden>
        📋
      </span>
      <span className="leading-snug">{label}</span>
    </div>
  )
}

export function ChatAssistantMarkdown({
  content,
  pending,
  className,
}: {
  content: string
  pending?: boolean
  className?: string
}) {
  const { markdown, proposalFooter } = splitAssistantDisplayParts(content)

  if (!markdown && !proposalFooter) {
    return pending ? (
      <span className="text-[#94A3B8]">···</span>
    ) : null
  }

  return (
    <div className={cn('chat-assistant-markdown min-w-0', pending && 'opacity-95', className)}>
      {markdown ? (
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
          {markdown}
        </ReactMarkdown>
      ) : null}
      {proposalFooter ? <ProposalFooterCallout text={proposalFooter} /> : null}
    </div>
  )
}

/** Texto plano para vistas que no usan markdown (p. ej. resumen corto). */
export function assistantPlainPreview(content: string, maxLen = 120): string {
  const { markdown } = splitAssistantDisplayParts(content)
  const flat = markdown
    .replace(/\|/g, ' ')
    .replace(/[#*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (flat.length <= maxLen) return flat
  return `${flat.slice(0, maxLen)}…`
}
