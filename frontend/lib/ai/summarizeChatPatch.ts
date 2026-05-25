/** Resumen legible de un projectPatch pendiente de aprobación. */
export function summarizeChatProjectPatch(patch: Record<string, unknown>): string[] {
  const lines: string[] = []

  if (typeof patch.name === 'string' && patch.name.trim()) {
    lines.push(`Renombrar proyecto a «${patch.name.trim()}»`)
  }
  if (typeof patch.documentFormat === 'string' && patch.documentFormat.trim()) {
    lines.push(`Cambiar formato académico a ${patch.documentFormat}`)
  }
  if (patch.documentFormatOverrides && typeof patch.documentFormatOverrides === 'object') {
    lines.push('Ajustar tipografía / márgenes del documento')
  }
  const rewritten = patch.rewrittenSection
  if (rewritten && typeof rewritten === 'object') {
    const rs = rewritten as { title?: string; body?: string }
    const title = rs.title?.trim() || 'un apartado'
    const words = (typeof rs.body === 'string' ? rs.body : '').split(/\s+/).filter(Boolean).length
    lines.push(`Reescribir «${title}» (~${words} palabras)`)
  }
  if (Array.isArray(patch.sections) && patch.sections.length > 0 && !patch.rewrittenSection) {
    lines.push(`Actualizar ${patch.sections.length} apartado(s)`)
  }
  if (patch.thesisCover && typeof patch.thesisCover === 'object') {
    lines.push('Actualizar portada de la tesis')
  }
  if (Array.isArray(patch.savedCitations)) {
    const n = patch.savedCitations.length
    lines.push(n === 1 ? 'Agregar 1 cita a la biblioteca' : `Biblioteca con ${n} citas`)
  }
  const imgSingle = patch.imageInsert
  const imgList = patch.imageInserts
  let imgCount = 0
  if (imgSingle && typeof imgSingle === 'object') imgCount += 1
  if (Array.isArray(imgList)) imgCount += imgList.length
  if (imgCount > 0) {
    lines.push(imgCount === 1 ? 'Insertar 1 imagen o diagrama' : `Insertar ${imgCount} imágenes`)
  }
  if (patch.remountFromMarkdown) {
    lines.push('Reconstruir el editor desde el texto de las secciones')
  }

  if (lines.length === 0) {
    lines.push('Cambios en el documento (revisar antes de aplicar)')
  }
  return lines
}
