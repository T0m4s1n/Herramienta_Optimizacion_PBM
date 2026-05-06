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

/** Recorre nodos inline (navegadores usan &lt;b&gt;, &lt;i&gt;, no solo strong/em). */
function richInlineToMarkdown(nodes: NodeList | Iterable<Node>): string {
  let out = ''
  for (const node of Array.from(nodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? ''
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement
      const tag = el.tagName.toLowerCase()
      const inner = richInlineToMarkdown(el.childNodes)
      if (tag === 'strong' || tag === 'b') out += `**${inner}**`
      else if (tag === 'em' || tag === 'i') out += `*${inner}*`
      else if (tag === 'u') out += `<u>${inner}</u>`
      else if (tag === 's' || tag === 'strike' || tag === 'del') out += `~~${inner}~~`
      else if (tag === 'sub') out += `<sub>${inner}</sub>`
      else if (tag === 'sup') out += `<sup>${inner}</sup>`
      else if (tag === 'br') out += '\n'
      else if (tag === 'span' || tag === 'font') out += inner
      else out += inner
    }
  }
  return out
}

function richBlockToMarkdown(el: Element): string {
  const tag = el.tagName.toLowerCase()
  if (tag === 'p') return richInlineToMarkdown(el.childNodes)
  if (tag === 'h2') return `## ${richInlineToMarkdown(el.childNodes)}`
  if (tag === 'h3') return `### ${richInlineToMarkdown(el.childNodes)}`
  if (tag === 'ul') {
    const items = Array.from(el.querySelectorAll(':scope > li')).map((li) => {
      const txt = richInlineToMarkdown(li.childNodes).trim()
      return `- ${txt}`
    })
    return items.join('\n')
  }
  if (tag === 'ol') {
    let n = 1
    const items = Array.from(el.querySelectorAll(':scope > li')).map((li) => {
      const txt = richInlineToMarkdown(li.childNodes).trim()
      return `${n++}. ${txt}`
    })
    return items.join('\n')
  }
  if (tag === 'li') return `- ${richInlineToMarkdown(el.childNodes)}`
  if (tag === 'div') return richInlineToMarkdown(el.childNodes)
  return richInlineToMarkdown(el.childNodes)
}

/**
 * Convierte HTML rico (execCommand, portapapeles) a markdown guardado en estado.
 * Importante: document.execCommand('bold') suele producir &lt;b&gt;, no &lt;strong&gt;.
 */
export function richHtmlToMarkdown(html: string): string {
  const trimmed = html.trim()
  if (!trimmed) return ''
  if (typeof window === 'undefined') {
    return legacyRegexRichHtmlToMarkdown(trimmed)
  }
  const container = document.createElement('div')
  container.innerHTML = trimmed

  const blocks: string[] = []
  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const t = (child.textContent ?? '').trim()
      if (t) blocks.push(t)
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      blocks.push(richBlockToMarkdown(child as Element))
    }
  }
  let result = blocks.filter((b) => b.length > 0).join('\n\n')
  result = result.replace(/\n{3,}/g, '\n\n').trim()
  return result
}

/** SSR / fallback sin DOM — incluye &lt;b&gt;/&lt;i&gt; que antes se perdían al hacer strip. */
function legacyRegexRichHtmlToMarkdown(html: string): string {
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
    .replace(/<b[^>]*>/gi, '**')
    .replace(/<\/b>/gi, '**')
    .replace(/<em[^>]*>/gi, '*')
    .replace(/<\/em>/gi, '*')
    .replace(/<i[^>]*>/gi, '*')
    .replace(/<\/i>/gi, '*')
    .replace(/<u[^>]*>/gi, '')
    .replace(/<\/u>/gi, '')
    .replace(/<[^>]*>/g, '')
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
