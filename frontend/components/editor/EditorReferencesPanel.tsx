'use client'

import { motion } from 'framer-motion'
import { useCallback, useMemo, useState } from 'react'
import {
  ArrowRightCircle,
  BookMarked,
  Copy,
  Loader2,
  MessagesSquare,
  Plus,
  Trash2,
} from 'lucide-react'

import {
  buildCitationsSearchPrompt,
  parseCitationsDiscoveryResponse,
  toSavedCitationAi,
  type CitationStyleId,
  type ParsedDiscoveryCitation,
} from '@/lib/ai/citationsDiscovery'
import type { ProjectSavedCitation, ProjectSection } from '@/lib/projectTypes'
import { isValidSavedCitationsList } from '@/lib/projectTypes'
import { isBriefSection } from '@/lib/projectBrief'
import { cn } from '@/lib/utils'
import { useAIChatStreaming } from '@/hooks/ai/useAIChatStreaming'

type Props = {
  projectId: string
  citations: ProjectSavedCitation[]
  onPersistCitations: (next: ProjectSavedCitation[]) => Promise<void>
  sections: ProjectSection[]
  activeSectionId: string | null
  onAppendCitationMarkdown: (sectionId: string, markdown: string) => void
  onOpenAiTab: () => void
}

const FRONT_MATTER_TITLE = /^(\d+\.\s*)?(PORTADA|TABLA DE CONTENIDO|INDICE)\b/
const BIBLIOGRAPHY_TITLE = /^(\d+\.\s*)?(BIBLIOGRAF|REFERENCIAS|REFERENCES)/

function titleKey(title: string): string {
  return title.trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
}

export function normalizeCitationsLoaded(raw: unknown): ProjectSavedCitation[] {
  if (!isValidSavedCitationsList(raw)) return []
  return raw.map((c) => ({
    ...c,
    source: c.source ?? 'user',
    savedAt: c.savedAt || new Date().toISOString(),
  }))
}

export function EditorReferencesPanel({
  projectId,
  citations,
  onPersistCitations,
  sections,
  activeSectionId,
  onAppendCitationMarkdown,
  onOpenAiTab,
}: Props) {
  const { streamMessage, isStreaming } = useAIChatStreaming()

  const [apaInput, setApaInput] = useState('')
  const [busyLocal, setBusyLocal] = useState(false)
  const [discoveryQuery, setDiscoveryQuery] = useState('')
  const [discoveryStyle, setDiscoveryStyle] = useState<CitationStyleId>('apa')
  const [discoveryNotes, setDiscoveryNotes] = useState<ParsedDiscoveryCitation[]>([])
  const [discoveryErr, setDiscoveryErr] = useState<string | null>(null)

  // A reference entry belongs in the bibliography. Without one, the active section — never the hidden
  // brief, the cover or the table of contents (the editor opens on the cover).
  const targetSectionId = useMemo(() => {
    const usable = sections.filter((s) => !isBriefSection(s) && !FRONT_MATTER_TITLE.test(titleKey(s.title)))
    const bibliography = usable.find((s) => BIBLIOGRAPHY_TITLE.test(titleKey(s.title)))
    if (bibliography) return bibliography.id
    const active = usable.find((s) => s.id === activeSectionId)
    if (active) return active.id
    return (usable[0] ?? sections.find((s) => !isBriefSection(s)) ?? sections[0])?.id ?? ''
  }, [activeSectionId, sections])

  const targetSectionLabel = sections.find((x) => x.id === targetSectionId)?.title ?? 'Apartado'

  const persist = async (next: ProjectSavedCitation[]) => {
    setBusyLocal(true)
    try {
      await onPersistCitations(next)
    } finally {
      setBusyLocal(false)
    }
  }

  const addManual = () => {
    const apa = apaInput.trim()
    if (apa.length < 4 || !projectId) return
    const now = new Date().toISOString()
    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `cite_${Date.now()}`
    const row: ProjectSavedCitation = {
      id,
      apa,
      source: 'user',
      savedAt: now,
    }
    void persist([row, ...citations])
    setApaInput('')
  }

  const removeCitation = (id: string) => void persist(citations.filter((c) => c.id !== id))

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      //
    }
  }

  const runDiscovery = async () => {
    const q = discoveryQuery.trim()
    if (!q || !projectId) return
    setDiscoveryErr(null)
    setDiscoveryNotes([])
    try {
      const prompt = buildCitationsSearchPrompt(q, discoveryStyle)
      const res = await streamMessage(
        { projectId, prompt, timeoutMs: 140_000, maxAttempts: 2 },
        { onStarted: () => {}, onDelta: () => {} }
      )
      const parsed = parseCitationsDiscoveryResponse(res.response)
      if (!parsed.length) {
        setDiscoveryErr('La IA devolvió un formato no reconocible. Prueba a reformular la búsqueda.')
        return
      }
      setDiscoveryNotes(parsed)
    } catch (e) {
      setDiscoveryErr(e instanceof Error ? e.message : 'No se pudo buscar referencias.')
    }
  }

  const saveParsedSelection = async (picked: ParsedDiscoveryCitation[]) => {
    if (!picked.length) return
    const fresh = picked.map(toSavedCitationAi)
    const seenLower = new Set(citations.map((c) => c.apa.trim().toLowerCase()))
    const onlyNew = fresh.filter((f) => !seenLower.has(f.apa.trim().toLowerCase()))
    await persist([...onlyNew, ...citations])
    setDiscoveryNotes([])
    setDiscoveryQuery('')
  }

  const insertCitation = useCallback(
    (apa: string) => {
      if (!targetSectionId) return
      onAppendCitationMarkdown(targetSectionId, apa)
    },
    [targetSectionId, onAppendCitationMarkdown]
  )

  const busyPanel = busyLocal || isStreaming

  return (
    <motion.div
      className="flex h-full min-h-0 flex-col gap-3 overflow-hidden p-4"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.05, ease: [0.4, 0, 0.2, 1] }}
    >
      <div className="shrink-0 border-b border-[#EEF2F7] pb-3">
        <div className="flex items-center gap-2 text-[#0F172A]">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100 text-violet-800">
            <BookMarked className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-bold">Recursos bibliográficos</p>
            <p className="text-[11px] leading-snug text-[#64748B]">
              Guarda tus citas aquí · la IA del chat las ve al redactar y puede insertarlas cuando encajen en la propuesta.
            </p>
          </div>
        </div>
        <button
          type="button"
          className={cn(
            'mt-3 flex w-full items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-left text-[11px] font-semibold text-[#475569]',
            'hover:border-[#185ABD]/40 hover:bg-[#eff6ff] hover:text-[#185abd]'
          )}
          onClick={onOpenAiTab}
        >
          <MessagesSquare className="h-4 w-4 shrink-0" aria-hidden />
          Abrir chat de IA para redactar con estas citas
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
        <section>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#64748B]">
            Nueva cita manual
          </p>
          <textarea
            className="min-h-[76px] w-full resize-y rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none placeholder:text-[#94A3B8] focus-visible:ring-2 focus-visible:ring-[#185ABD]/35"
            placeholder="Pega o escribe aquí una entrada APA / ISO completa..."
            value={apaInput}
            onChange={(e) => setApaInput(e.target.value)}
          />
          <button
            type="button"
            disabled={busyPanel || apaInput.trim().length < 4}
            onClick={() => void addManual()}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#185ABD] py-2 text-xs font-bold text-white hover:brightness-[1.03] disabled:opacity-35"
          >
            <Plus className="h-3.5 w-3.5" />
            Guardar en biblioteca
          </button>
        </section>

        <section>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#64748B]">
            Buscar fuentes con IA
          </p>
          <textarea
            className="min-h-[64px] w-full resize-y rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-[#185ABD]/35"
            placeholder="Describe el tema — ej.: “métricas de usabilidad móvil 2020–2024”..."
            value={discoveryQuery}
            onChange={(e) => setDiscoveryQuery(e.target.value)}
          />
          <div className="mt-2 flex gap-2">
            <select
              className="h-9 flex-1 rounded-lg border border-[#E2E8F0] bg-white px-2 text-xs"
              value={discoveryStyle}
              onChange={(e) => setDiscoveryStyle(e.target.value as CitationStyleId)}
            >
              <option value="apa">Formato APA 7</option>
              <option value="iso690">ISO 690 (rápido)</option>
              <option value="mla">MLA (humanidades)</option>
            </select>
            <button
              type="button"
              disabled={busyPanel || discoveryQuery.trim().length < 6}
              onClick={() => void runDiscovery()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-35"
            >
              {isStreaming ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Buscando
                </>
              ) : (
                <>
                  <ArrowRightCircle className="h-3.5 w-3.5" aria-hidden /> Buscar
                </>
              )}
            </button>
          </div>
          {discoveryErr && (
            <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">{discoveryErr}</p>
          )}
          {discoveryNotes.length > 0 && (
            <div className="mt-3 space-y-2">
              <p className="text-[10px] font-semibold uppercase text-[#94A3B8]">
                Sugerencias (revisalas antes de guardar)
              </p>
              <ul className="space-y-2">
                {discoveryNotes.map((d, idx) => (
                  <li
                    key={`${idx}-${d.apa.slice(0, 24)}`}
                    className="rounded-xl border border-[#EEF2F7] bg-[#FAFBFF] p-2.5 text-[11px]"
                  >
                    <p className="leading-snug text-[#0F172A]">{d.apa}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <button
                        type="button"
                        className="rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[10px] font-semibold hover:bg-blue-50"
                        onClick={() => void saveParsedSelection([d])}
                      >
                        Guardar
                      </button>
                      <button
                        type="button"
                        className="rounded-md border border-transparent px-2 py-1 text-[10px] font-semibold text-primary underline"
                        onClick={() => void copyText(d.apa)}
                      >
                        Copiar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={busyPanel}
                className="w-full rounded-lg border border-[#E8F1FC] bg-blue-50 py-2 text-[11px] font-bold text-blue-950"
                onClick={() => void saveParsedSelection(discoveryNotes)}
              >
                Guardar todas (evita duplicados por texto APA igual)
              </button>
            </div>
          )}
        </section>

        <section>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#64748B]">
            Biblioteca ({citations.length})
          </p>
          {citations.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-3 py-4 text-center text-[11px] text-[#64748B]">
              Aún no hay citas guardadas. Agregalas manualmente o buscando con IA.
            </p>
          ) : (
            <ul className="space-y-2 pb-8">
              {citations.map((c) => (
                <li
                  key={c.id}
                  className="rounded-xl border border-[#EEF2F7] bg-white p-3 shadow-[0_1px_8px_-4px_rgba(15,23,42,0.08)]"
                >
                  <div className="flex flex-wrap items-center gap-1.5 pb-2">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[9px] font-bold uppercase',
                        c.source === 'ai'
                          ? 'bg-violet-100 text-violet-900'
                          : 'bg-slate-100 text-slate-700'
                      )}
                    >
                      {c.source === 'ai' ? 'IA' : 'Manual'}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#1e293b]">{c.apa}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[#F1F5F9] pt-2">
                    <button
                      type="button"
                      disabled={!targetSectionId || busyPanel}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#185ABD]/10 px-2 py-1 text-[10px] font-bold text-[#185abd] hover:bg-[#185ABD]/15 disabled:opacity-35"
                      onClick={() => insertCitation(c.apa)}
                      title={`Al final del apartado: ${targetSectionLabel}`}
                    >
                      Al documento ({targetSectionLabel.slice(0, 18)}
                      {(targetSectionLabel.length > 18 && '…') || ''})
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-2 py-1 text-[10px] font-semibold"
                      onClick={() => void copyText(c.apa)}
                    >
                      <Copy className="h-3 w-3" />
                      Copiar
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-lg text-[10px] font-semibold text-red-700 hover:bg-red-50"
                      disabled={busyPanel}
                      onClick={() => removeCitation(c.id)}
                      aria-label="Eliminar"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </motion.div>
  )
}
