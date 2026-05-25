import { DEFAULT_PAGE_NUMBERS, type PageNumbersConfig } from '@/lib/editor/pageNumberTypes'

const POSITIONS = new Set(['top-right', 'top-center', 'bottom-center', 'bottom-right'])

/** Deriva config de numeración desde documentFormat + overrides del proyecto. */
export function resolvePageNumbersConfig(
  formatId: string,
  overrides?: Record<string, unknown>,
  ctx?: { authorLastName?: string }
): PageNumbersConfig {
  const base: PageNumbersConfig = { ...DEFAULT_PAGE_NUMBERS }

  const byFormat: Record<string, Partial<PageNumbersConfig>> = {
    apa7: { position: 'top-right', skip_first_page: false },
    ieee: { position: 'bottom-center' },
    mla9: {
      position: 'top-right',
      prefix: ctx?.authorLastName?.trim() ? `${ctx.authorLastName.trim()} ` : '',
    },
    chicago_author_date: { position: 'top-right', skip_first_page: true },
    vancouver: { position: 'bottom-center' },
  }
  Object.assign(base, byFormat[formatId] ?? byFormat.apa7)

  const pageOverrides = overrides?.pageNumbers ?? overrides?.page_numbers
  if (pageOverrides && typeof pageOverrides === 'object') {
    const o = pageOverrides as Record<string, unknown>
    if (typeof o.enabled === 'boolean') base.enabled = o.enabled
    if (typeof o.position === 'string' && POSITIONS.has(o.position)) {
      base.position = o.position as PageNumbersConfig['position']
    }
    if (typeof o.prefix === 'string') base.prefix = o.prefix
    if (typeof o.skip_first_page === 'boolean') base.skip_first_page = o.skip_first_page
  }

  return base
}

export function extractAuthorLastName(
  thesisCover?: Record<string, unknown> | null,
  userName?: string
): string {
  const author =
    (typeof thesisCover?.author1 === 'string' && thesisCover.author1) ||
    (typeof userName === 'string' && userName) ||
    ''
  const part = author.trim().split(/\s+/).filter(Boolean)
  if (!part.length) return ''
  return part[part.length - 1] ?? ''
}
