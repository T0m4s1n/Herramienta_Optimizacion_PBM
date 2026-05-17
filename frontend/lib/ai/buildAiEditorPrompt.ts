import type { AIContextPayload } from '@/lib/ai/editorChatTypes'

/** Serializa contexto estructural en el texto del usuario (el backend sólo recibe prompt + scope). */
export function serializeContextForPrompt(ctx: AIContextPayload): string {
 const lines = [
  '[CONTEXTO_DOCUMENTO]',
  `Título: ${ctx.documentMeta.title}`,
  `Secciones: ${ctx.documentMeta.totalSections} · Papel: ${ctx.documentMeta.paperSize} · Palabras ≈ ${ctx.documentMeta.totalWords}`,
  '',
  `[SECCIÓN_ACTIVA id=${ctx.activeSection.id}]`,
  `${ctx.activeSection.title} (${ctx.activeSection.wordCount} palabras)`,
  ctx.activeSection.content.slice(0, 12_000),
  '',
 ]

 if (ctx.includedSections.length) {
  lines.push('[SECCIONES_INCLUIDAS]')
  for (const s of ctx.includedSections) {
   lines.push(`--- ${s.title} (${s.id}) — ${s.wordCount} palabras ---`)
   lines.push(s.content.slice(0, 8_000))
   lines.push('')
  }
 }

 if (ctx.selectedText?.trim()) {
  lines.push('[TEXTO_SELECCIONADO]')
  lines.push(ctx.selectedText.trim())
  lines.push(`\n(Contexto cercano antes:)\n${ctx.surroundingContext.before.slice(-280)}`)
  lines.push(`\n(Contexto cercano después:)\n${ctx.surroundingContext.after.slice(0, 280)}`)
  lines.push('')
 }

 if (ctx.savedCitations?.length) {
  lines.push('[BIBLIOTECA_LOCAL_CITAS]')
  lines.push(
   'Las siguientes entradas pertenecen a la biblioteca guardada por el usuario para este proyecto. Cuando desarrolles contenido académico donde encaje fuente real, puedes citar verbatim el texto APA de una entrada usando su cite_id.',
  )
  for (const c of ctx.savedCitations) {
   lines.push(`cite_id=${c.id}`)
   lines.push(`APA::: ${c.apa.slice(0, 3800)}`)
   lines.push('')
  }
  lines.push('[/BIBLIOTECA_LOCAL_CITAS]')
  lines.push('')
 }

 if (ctx.conversationHistory.length) {
  lines.push('[HISTORIAL_RECIENTE]')
  for (const h of ctx.conversationHistory) {
   lines.push(`${h.role === 'user' ? 'Usuario' : 'Wordy'}: ${h.content.slice(0, 2_500)}`)
  }
  lines.push('')
 }

 lines.push('[/CONTEXTO_DOCUMENTO]')
 return lines.join('\n')
}

export function composeUserFacingPrompt(userInstruction: string, ctx: AIContextPayload): string {
 const block = serializeContextForPrompt(ctx)
 return `${block}\n\n--- INSTRUCCIÓN DEL USUARIO ---\n${userInstruction.trim()}`
}
