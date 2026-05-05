function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

export function markdownToRichHtml(raw: string): string {
  const t = raw.trim()
  if (!t) return '<p><br></p>'
  if (/<\/?[a-z][\s\S]*>/i.test(t)) return raw
  const lines = raw.split('\n')
  const html = lines.map((line) => {
    const h = line.match(/^##\s+(.+)$/)
    if (h) return `<h2>${escapeHtml(h[1])}</h2>`
    const ul = line.match(/^-+\s+(.+)$/)
    if (ul) return `<li data-list="ul">${escapeHtml(ul[1])}</li>`
    const ol = line.match(/^\d+\.\s+(.+)$/)
    if (ol) return `<li data-list="ol">${escapeHtml(ol[1])}</li>`
    const strong = escapeHtml(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>')
    return `<p>${strong || '<br>'}</p>`
  })
  const joined = html
    .join('')
    .replace(/(<li data-list="ul">[\s\S]*?<\/li>)+/g, (m) => `<ul>${m.replaceAll(' data-list="ul"', '')}</ul>`)
    .replace(/(<li data-list="ol">[\s\S]*?<\/li>)+/g, (m) => `<ol>${m.replaceAll(' data-list="ol"', '')}</ol>`)
  return joined
}

export function richHtmlToMarkdown(html: string): string {
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/h2>/gi, '\n\n')
    .replace(/<\/h3>/gi, '\n\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/ul>/gi, '\n')
    .replace(/<\/ol>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<h2[^>]*>/gi, '## ')
    .replace(/<h3[^>]*>/gi, '### ')
    .replace(/<strong[^>]*>/gi, '**')
    .replace(/<\/strong>/gi, '**')
    .replace(/<em[^>]*>/gi, '*')
    .replace(/<\/em>/gi, '*')
    .replace(/<u[^>]*>/gi, '')
    .replace(/<\/u>/gi, '')
    .replace(/<[^>]*>/g, '')
  const div = typeof window !== 'undefined' ? document.createElement('div') : null
  if (div) {
    div.innerHTML = withBreaks
    return div.innerText.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()
  }
  return withBreaks.replace(/\n{3,}/g, '\n\n').trim()
}

export function normalizeRichInputHtml(html: string): string {
  if (typeof window === 'undefined') return html
  const div = document.createElement('div')
  div.innerHTML = html
  const plain = div.innerText.replace(/\r/g, '')
  const hasMdSyntax =
    /^##\s+/m.test(plain) ||
    /\*\*[^*\n]+\*\*/.test(plain) ||
    /(^|\s)\*[^*\n]+\*/.test(plain) ||
    /^\d+\.\s+/m.test(plain) ||
    /^-\s+/m.test(plain)
  if (!hasMdSyntax) return html
  return markdownToRichHtml(plain)
}

export function htmlPreview(html: string): string {
  const plain = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return plain
}
