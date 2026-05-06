export function splitSectionMarkdownIntoBlocks(markdown: string): string[] {
  const normalized = markdown.replace(/\r\n/g, '\n').trim()
  if (!normalized) return ['']
  const blocks = normalized
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)
  return blocks.length ? blocks : ['']
}
