export function normalizeSectionTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

export function isTableOfContentsTitle(title: string): boolean {
  const t = normalizeSectionTitle(title)
  return t.includes('tabla de contenido') || t === 'indice' || t === 'índice'
}

export function toRoman(value: number): string {
  const map: Array<[number, string]> = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ]
  let n = Math.max(1, Math.floor(value))
  let out = ''
  for (const [num, sym] of map) {
    while (n >= num) {
      out += sym
      n -= num
    }
  }

  return out
}
