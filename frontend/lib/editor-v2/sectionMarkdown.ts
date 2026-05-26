/**
 * Joins sections into one markdown with `##` headings (editor v2 / SuperDoc style).
 */
const BRIEF_SENTINEL = '[WORDY_BRIEF_OK]'

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ',
  i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ',
  r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ',
  A: 'ᴬ', B: 'ᴮ', C: 'ᶜ', D: 'ᴰ', E: 'ᴱ', G: 'ᴳ', H: 'ᴴ', I: 'ᴵ',
  J: 'ᴶ', K: 'ᴷ', L: 'ᴸ', M: 'ᴹ', N: 'ᴺ', O: 'ᴼ', P: 'ᴾ', R: 'ᴿ',
  S: 'ˢ', T: 'ᵀ', U: 'ᵁ', V: 'ᵛ', W: 'ᵂ',
}

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ',
  m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ',
  u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
}

function toUnicodeScript(text: string, map: Record<string, string>): string {
  return [...text].map((ch) => map[ch] ?? ch).join('')
}

/** Convert <sup>/<sub> HTML to Unicode; strip other decorative inline tags. */
function convertHtmlInline(text: string): string {
  return text
    .replace(/<sup>(.*?)<\/sup>/gi, (_, inner) => toUnicodeScript(inner, SUPERSCRIPT_MAP))
    .replace(/<sub>(.*?)<\/sub>/gi, (_, inner) => toUnicodeScript(inner, SUBSCRIPT_MAP))
    .replace(/<\/?(?:b|i|em|strong|s|strike|u|span|mark)[^>]*>/gi, '')
}

function isBriefEntry(s: { title?: string; body?: string }): boolean {
  if ((s.title || '').trim().toLowerCase() === 'brief inicial') return true
  if ((s.body || '').includes(BRIEF_SENTINEL)) return true
  return false
}

export function combineSectionsToMarkdown(
  sections: ReadonlyArray<{ title: string; body: string }>
): string {
  return sections
    .filter((s) => !isBriefEntry(s))
    .map((s) => {
      const t = (s.title || '').trim()
      const b = convertHtmlInline((s.body || '').trim())
      return `## ${t || 'Section'}\n\n${b}`
    })
    .join('\n\n')
}

/**
 * Splits combined markdown into bodies by order of `## title` headings.
 * Assigns the i-th body to `sections[i]` (same order as the template).
 */
export function splitCombinedMarkdownToSectionBodies(
  markdown: string,
  sections: ReadonlyArray<{ id: string; title: string }>
): string[] {
  const trimmed = (markdown || '').trim()
  if (!trimmed) return sections.map(() => '')

  const re = /^##\s+(.+)$/gm
  const matches = [...trimmed.matchAll(re)]
  if (matches.length === 0) {
    const out = sections.map(() => '')
    if (sections.length) out[0] = trimmed
    return out
  }

  const normalize = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ')
  const bodies: string[] = []
  const byTitle = new Map<string, string>()

  for (let i = 0; i < matches.length; i++) {
    const start = (matches[i].index ?? 0) + matches[i][0].length
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? trimmed.length) : trimmed.length
    const body = trimmed.slice(start, end).trim()
    bodies.push(body)
    const title = (matches[i][1] ?? '').trim()
    if (title) byTitle.set(normalize(title), body)
  }

  return sections.map((section, idx) => {
    const byName = byTitle.get(normalize(section.title ?? ''))
    if (byName !== undefined) return byName
    return bodies[idx] ?? ''
  })
}
