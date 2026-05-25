import type { CitationFormatter } from './types'
import { apa7Formatter } from './apa7'
import { ieeeFormatter } from './ieee'
import { mla9Formatter } from './mla9'

export type { CitationFormatter, InTextOptions } from './types'
export { apa7Formatter } from './apa7'
export { ieeeFormatter } from './ieee'
export { mla9Formatter } from './mla9'

const FORMATTERS: Record<string, CitationFormatter> = {
  apa7: apa7Formatter,
  ieee: ieeeFormatter,
  mla9: mla9Formatter,
  chicago_author_date: apa7Formatter,
  vancouver: ieeeFormatter,
}

export function getFormatter(formatId?: string): CitationFormatter {
  return FORMATTERS[formatId ?? 'apa7'] ?? apa7Formatter
}
