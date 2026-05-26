const META_MARKERS = [
  'we are asked',
  'we need to output',
  'the original selected text',
  'original selected text is',
  'respond with only',
  'output only the replacement',
  'without explanations',
  'quotes, or tags',
]

const META_LINE_START =
  /^\s*(we are asked|we need to|the original selected|output only|respond with only|without explanations)/i

function stripCodeFence(text: string): string {
  let t = text.trim()
  if (t.startsWith('```')) {
    t = t.replace(/^```[\w]*\n?/, '').replace(/\n?```$/, '').trim()
  }
  return t
}

function stripPromptEcho(text: string): string {
  let t = text
  const cuts = [
    /^(?:[\s\S]*?)(?:the original selected text is:|texto seleccionado:)\s*/i,
    /^(?:[\s\S]*?)(?:we need to output only[^.]*\.\s*)+/i,
    /^(?:[\s\S]*?)(?:we are asked[^.]*\.\s*)+/i,
  ]
  for (const re of cuts) {
    const next = t.replace(re, '').trim()
    if (next && next !== t) {
      t = next
      break
    }
  }
  return t
}

function isMetaLine(line: string): boolean {
  const stripped = line.trim()
  if (!stripped) return true
  if (META_LINE_START.test(stripped)) return true
  const low = stripped.toLowerCase()
  if (META_MARKERS.some((m) => low.includes(m)) && stripped.length < 220) return true
  return false
}

function stillHasMeta(text: string): boolean {
  const low = text.toLowerCase()
  return META_MARKERS.some((m) => low.includes(m))
}

/** Strips reasoning/thinking from the stream; only the final replacement for the user. */
export function sanitizeInlineEditOutput(raw: string, selectedText: string): string {
  let text = stripCodeFence(raw)
  if (!text) return ''

  text = stripPromptEcho(text)

  const lines = text.split('\n').filter((ln) => !isMetaLine(ln))
  text = lines.join('\n').trim()

  if (!text || stillHasMeta(text)) return ''

  if (
    text.length >= 2 &&
    ((text.startsWith('"') && text.endsWith('"')) ||
      (text.startsWith("'") && text.endsWith("'")))
  ) {
    text = text.slice(1, -1).trim()
  }

  const sel = selectedText.trim()
  if (sel && text === sel) return ''

  return text.trim()
}
