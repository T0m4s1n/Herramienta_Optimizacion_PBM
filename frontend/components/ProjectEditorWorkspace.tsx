'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import {
 ArrowDownWideNarrow,
 AlignCenter,
 AlignJustify,
 AlignLeft,
 AlignRight,
 AlertCircle,
 Bold,
 CheckCircle2,
 ChevronDown,
 ChevronLeft,
 ChevronRight,
 ChevronUp,
 CircleDot,
 Columns2,
 Copy,
 ClipboardPaste,
 Eraser,
 FileSearch,
 Heading2,
 Heading3,
 Highlighter,
 Home,
 IndentDecrease,
 IndentIncrease,
 Italic,
 LayoutTemplate,
 List,
 ListChecks,
 ListOrdered,
 Loader2,
 MessageSquare,
 Minus,
 PaintBucket,
 Palette,
 Pilcrow,
 Plus,
 Redo2,
 Replace,
 Save,
 Scissors,
 Search,
 Sparkles,
 Strikethrough,
 Subscript,
 Superscript,
 Table,
 Text,
 TextCursorInput,
 Trash2,
 Type,
 Undo2,
 Underline,
} from 'lucide-react'
import { getProject, updateProject } from '@/lib/projectsStorage'
import {
 PROJECT_STATUSES,
 type Project,
 type ProjectSection,
 type ProjectStatus,
 type ProjectTemplateId,
} from '@/lib/projectTypes'
import { isProjectTemplateId } from '@/lib/projectTypes'
import { cn } from '@/lib/utils'
import {
 applyTemplateStructure,
 ensureProjectSections,
 newSectionId,
} from '@/lib/documentStructure'
import { WordTemplatePicker, WORD_TEMPLATE_CARDS } from '@/components/WordTemplatePicker'

const STATUS_LABEL: Record<ProjectStatus, string> = {
 draft: 'Borrador',
 review: 'En revisión',
 ready: 'Listo',
}

type SidebarTab = 'home' | 'templates' | 'sections' | 'ai'

/** Pausa tras la última edición antes de persistir en localStorage. */
const AUTO_SAVE_DEBOUNCE_MS = 900

function escapeHtml(input: string): string {
 return input
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;')
}

function markdownToRichHtml(raw: string): string {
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
 const joined = html.join('')
  .replace(/(<li data-list="ul">[\s\S]*?<\/li>)+/g, (m) => `<ul>${m.replaceAll(' data-list="ul"', '')}</ul>`)
  .replace(/(<li data-list="ol">[\s\S]*?<\/li>)+/g, (m) => `<ol>${m.replaceAll(' data-list="ol"', '')}</ol>`)
 return joined
}

function htmlPreview(html: string): string {
 const plain = html
  .replace(/<[^>]*>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
 return plain
}

function normalizeRichInputHtml(html: string): string {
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

export function ProjectEditorWorkspace({ projectId }: { projectId: string }) {
 const areaRef = useRef<HTMLDivElement>(null)
 const dirtyGenerationRef = useRef(0)
 const persistRef = useRef<() => boolean>(() => false)

 const [loadError, setLoadError] = useState(false)
 const [project, setProject] = useState<Project | null | undefined>(undefined)
 const [name, setName] = useState('')
 const [template, setTemplate] = useState<ProjectTemplateId>('blank')
 const [pendingTemplate, setPendingTemplate] = useState<ProjectTemplateId>('blank')
 const [status, setStatus] = useState<ProjectStatus>('draft')
 const [sections, setSections] = useState<ProjectSection[]>([])
 const [selectedId, setSelectedId] = useState<string | null>(null)
 const [sidebarTab, setSidebarTab] = useState<SidebarTab>('home')
 const [openMenu, setOpenMenu] = useState<string | null>(null)
 const [mobileSidebar, setMobileSidebar] = useState(false)
 const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
 const [dirty, setDirty] = useState(false)

 const load = useCallback(() => {
  if (!projectId) {
   setLoadError(true)
   setProject(null)
   return
  }
  const p = getProject(projectId)
  if (!p || !isProjectTemplateId(p.template)) {
   setLoadError(true)
   setProject(null)
   return
  }
  setLoadError(false)
  setProject(p)
  setName(p.name)
  setTemplate(p.template)
  setPendingTemplate(p.template)
  setStatus(p.status ?? 'draft')
  const sec = ensureProjectSections(p)
  setSections(sec)
  setSelectedId(sec[0]?.id ?? null)
  dirtyGenerationRef.current = 0
  setDirty(false)
 }, [projectId])

 const markDirty = useCallback(() => {
  dirtyGenerationRef.current += 1
  setDirty(true)
 }, [])

 useEffect(() => {
  load()
 }, [load])

 const selected = useMemo(
  () => sections.find((s) => s.id === selectedId) ?? sections[0] ?? null,
  [sections, selectedId]
 )

 const structurePreview = useMemo(() => {
  const t = WORD_TEMPLATE_CARDS.find((c) => c.id === template)
  return t?.structure ?? ''
 }, [template])

 useEffect(() => {
  if (!areaRef.current || !selected) return
  areaRef.current.innerHTML = markdownToRichHtml(selected.body)
 }, [selected?.id])

 const updateSection = (id: string, patch: Partial<Pick<ProjectSection, 'title' | 'body'>>) => {
  setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  markDirty()
 }

 const applyPendingTemplate = (preserveBodies: boolean) => {
  const next = applyTemplateStructure(pendingTemplate, name, {
   preserveBodies,
   previous: sections,
  })
  setTemplate(pendingTemplate)
  setSections(next)
  setSelectedId(next[0]?.id ?? null)
  markDirty()
 }

 const addSection = () => {
  const title = `Apartado ${sections.length + 1}`
  const s: ProjectSection = { id: newSectionId(), title, body: '' }
  setSections((prev) => [...prev, s])
  setSelectedId(s.id)
  markDirty()
 }

 const moveSection = (id: string, dir: -1 | 1) => {
  setSections((prev) => {
   const i = prev.findIndex((s) => s.id === id)
   const j = i + dir
   if (i < 0 || j < 0 || j >= prev.length) return prev
   const c = [...prev]
   ;[c[i], c[j]] = [c[j], c[i]]
   return c
  })
  markDirty()
 }

 const removeSection = (id: string) => {
  if (sections.length <= 1) return
  if (!confirm('¿Eliminar este apartado?')) return
  setSections((prev) => prev.filter((s) => s.id !== id))
  setSelectedId((cur) => {
   if (cur !== id) return cur
   const rest = sections.filter((s) => s.id !== id)
   return rest[0]?.id ?? null
  })
  markDirty()
 }

 const syncEditorToState = () => {
  if (!areaRef.current || !selected) return
  const normalized = normalizeRichInputHtml(areaRef.current.innerHTML)
  if (normalized !== areaRef.current.innerHTML) {
   areaRef.current.innerHTML = normalized
  }
  updateSection(selected.id, { body: normalized })
 }

 const exec = (command: string, value?: string) => {
  if (!areaRef.current || !selected) return
  areaRef.current.focus()
  document.execCommand(command, false, value)
  syncEditorToState()
 }

 const insertFormat = (command: 'bold' | 'italic' | 'underline' | 'strikeThrough' | 'subscript' | 'superscript') => {
  exec(command)
 }

 const insertHeading = () => exec('formatBlock', 'h2')
 const insertList = (ordered: boolean) => exec(ordered ? 'insertOrderedList' : 'insertUnorderedList')
 const insertHorizontalRule = () => exec('insertHorizontalRule')
 const applyFontName = (name: string) => exec('fontName', name)
 const applyFontSize = (size: string) => exec('fontSize', size)

 const persistToStorage = useCallback((): boolean => {
  if (!projectId) return false
  const n = name.trim()
  if (n.length < 3 || !sections.length) return false
  const genAtStart = dirtyGenerationRef.current
  setSaveState('saving')
  const updated = updateProject(projectId, {
   name: n,
   template,
   status,
   sections,
  })
  if (!updated) {
   setSaveState('error')
   return false
  }
  setProject(updated)
  setSections(ensureProjectSections(updated))
  if (dirtyGenerationRef.current === genAtStart) {
   setDirty(false)
  }
  setSaveState('saved')
  window.setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 2200)
  return true
 }, [projectId, name, template, status, sections])

 persistRef.current = persistToStorage

 useEffect(() => {
  if (!dirty) return
  if (!projectId || name.trim().length < 3 || !sections.length) return
  const t = window.setTimeout(() => {
   persistRef.current()
  }, AUTO_SAVE_DEBOUNCE_MS)
  return () => window.clearTimeout(t)
 }, [dirty, projectId, name, template, status, sections])

 const dirtyRef = useRef(dirty)
 dirtyRef.current = dirty
 const nameRef = useRef(name)
 const sectionsRef = useRef(sections)
 nameRef.current = name
 sectionsRef.current = sections

 useEffect(() => {
  if (!projectId) return
  const flush = () => {
   if (!dirtyRef.current) return
   const n = nameRef.current.trim()
   if (n.length < 3 || !sectionsRef.current.length) return
   persistRef.current()
  }
  const onVis = () => {
   if (document.visibilityState === 'hidden') flush()
  }
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', onVis)
  return () => {
   window.removeEventListener('pagehide', flush)
   document.removeEventListener('visibilitychange', onVis)
  }
 }, [projectId])

 useEffect(() => {
  if (!openMenu) return
  const onDoc = (e: MouseEvent) => {
   const target = e.target as HTMLElement | null
   if (target?.closest('[data-menubar-root]')) return
   setOpenMenu(null)
  }
  const onKey = (e: KeyboardEvent) => {
   if (e.key === 'Escape') setOpenMenu(null)
  }
  document.addEventListener('mousedown', onDoc)
  document.addEventListener('keydown', onKey)
  return () => {
   document.removeEventListener('mousedown', onDoc)
   document.removeEventListener('keydown', onKey)
  }
 }, [openMenu])

 if (loadError || project === null) {
  return (
   <div className="flex min-h-screen flex-col items-center justify-center bg-[#F3F3F3] px-6 font-poppins">
    <p className="text-center text-lg font-bold text-[#323130]">No encontramos este proyecto</p>
    <Link href="/proyectos" className="mt-6 rounded-md bg-[#185ABD] px-6 py-3 text-sm font-semibold text-white">
     Volver a mis proyectos
    </Link>
   </div>
  )
 }

 if (project === undefined) {
  return (
   <div className="flex min-h-screen items-center justify-center bg-[#F3F3F3]">
    <Loader2 className="h-8 w-8 animate-spin text-primary" />
   </div>
  )
 }

 const ribbonBtn =
  'flex h-9 min-w-[2.25rem] items-center justify-center rounded border border-transparent px-2 text-[#323130] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D1D1D1] hover:bg-white disabled:opacity-40'

 const navIcon = (tab: SidebarTab, Icon: typeof Home, label: string) => (
  <button
   key={tab}
   type="button"
   title={label}
   onClick={() => {
    setSidebarTab(tab)
    setMobileSidebar(tab !== 'home')
   }}
   className={cn(
    'flex h-11 w-11 items-center justify-center rounded-md transition-all duration-200 hover:scale-[1.03]',
    sidebarTab === tab ? 'bg-[#E1DFDD] text-[#185ABD]' : 'text-[#605E5C] hover:bg-black/[0.06]'
   )}
  >
   <Icon className="h-5 w-5" strokeWidth={1.75} />
  </button>
 )

 const menuBar: { id: string; label: string; items: string[] }[] = [
  { id: 'archivo', label: 'Archivo', items: ['Nuevo', 'Abrir', 'Guardar', 'Guardar como', 'Exportar PDF', 'Imprimir', 'Cerrar'] },
  { id: 'editar', label: 'Editar', items: ['Deshacer', 'Rehacer', 'Cortar', 'Copiar', 'Pegar', 'Pegar sin formato', 'Seleccionar todo', 'Buscar', 'Reemplazar'] },
  { id: 'ver', label: 'Ver', items: ['Zoom', 'Regla', 'Cuadrícula', 'Panel de navegación', 'Modo lectura', 'Pantalla completa'] },
  { id: 'insertar', label: 'Insertar', items: ['Imagen', 'Tabla', 'Enlace', 'Comentario', 'Nota al pie', 'Número de página', 'Encabezado', 'Pie de página', 'Salto de página', 'Forma', 'Gráfico', 'Ecuación'] },
  { id: 'formato', label: 'Formato', items: ['Fuente', 'Párrafo', 'Listas', 'Tabulaciones', 'Bordes y sombreado', 'Columnas', 'Marca de agua'] },
  { id: 'herramientas', label: 'Herramientas', items: ['Ortografía y gramática', 'Contar palabras', 'Idioma', 'Macros', 'Opciones'] },
  { id: 'tabla', label: 'Tabla', items: ['Insertar tabla', 'Eliminar', 'Combinar celdas', 'Dividir celdas', 'Propiedades de tabla'] },
  { id: 'ayuda', label: 'Ayuda', items: ['Centro de ayuda', 'Atajos', 'Soporte'] },
 ]

 return (
  <div className="flex min-h-screen flex-col bg-[#E7E6E6] font-poppins text-[#323130]">
   {/* Barra título */}
   <header className="sticky top-0 z-40 flex h-11 shrink-0 items-center gap-2 border-b border-[#D1D1D1] bg-[#F3F3F3] px-2 sm:h-12 sm:px-3">
    <Link href="/proyectos" className="rounded p-1.5 text-[#605E5C] hover:bg-black/[0.05]">
     <ChevronLeft className="h-5 w-5" />
    </Link>
    <input
     value={name}
     onChange={(e) => {
      setName(e.target.value)
      markDirty()
     }}
     className="min-w-0 flex-1 truncate border-0 bg-transparent text-sm font-semibold outline-none sm:text-base"
    />
   <div data-menubar-root className="relative ml-1 hidden items-center gap-0.5 xl:flex">
    {menuBar.map((m) => (
     <button
      key={m.id}
      type="button"
      onClick={() => setOpenMenu((cur) => (cur === m.id ? null : m.id))}
      className={cn(
       'rounded px-2 py-1 text-[11px] font-semibold transition-all hover:bg-white hover:text-[#323130]',
       openMenu === m.id ? 'bg-white text-[#185ABD] shadow-sm' : 'text-[#605E5C]'
      )}
     >
      {m.label}
     </button>
    ))}
    <AnimatePresence>
     {openMenu && (
      <motion.div
       initial={{ opacity: 0, y: 6 }}
       animate={{ opacity: 1, y: 0 }}
       exit={{ opacity: 0, y: 6 }}
       transition={{ duration: 0.15 }}
       className="absolute right-0 top-[calc(100%+4px)] z-50 max-h-[260px] w-[260px] overflow-y-auto rounded-md border border-[#D1D1D1] bg-white p-1 shadow-lg"
      >
       {menuBar.find((m) => m.id === openMenu)?.items.map((item) => (
        <button
         key={item}
         type="button"
         onClick={() => setOpenMenu(null)}
         className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs text-[#323130] hover:bg-[#F3F3F3]"
        >
         {item}
         <ChevronRight className="h-3 w-3 text-[#8A8886]" />
        </button>
       ))}
      </motion.div>
     )}
    </AnimatePresence>
   </div>
    <div className="hidden items-center gap-1 text-xs text-[#605E5C] lg:flex">
     <CircleDot className="h-3.5 w-3.5 text-primary" />
     {WORD_TEMPLATE_CARDS.find((c) => c.id === template)?.name}
    </div>
    <select
     value={status}
     onChange={(e) => {
      setStatus(e.target.value as ProjectStatus)
      markDirty()
     }}
     className="max-w-[7rem] rounded border border-[#D1D1D1] bg-white px-1.5 py-1 text-[11px] font-semibold sm:max-w-none sm:text-xs"
    >
     {PROJECT_STATUSES.map((s) => (
      <option key={s} value={s}>
       {STATUS_LABEL[s]}
      </option>
     ))}
    </select>
    <div
     className="flex shrink-0 items-center gap-1.5 rounded border border-[#E1DFDD] bg-white/90 px-2 py-1 text-[10px] font-semibold text-[#605E5C] sm:gap-2 sm:px-3 sm:text-xs"
     title="El documento se guarda solo en este dispositivo"
    >
    <AnimatePresence mode="wait" initial={false}>
     <motion.span
      key={saveState}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.18 }}
      className="flex items-center gap-1.5"
     >
      {saveState === 'saving' && (
       <>
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
        <span className="hidden sm:inline">Guardando…</span>
       </>
      )}
      {saveState === 'saved' && (
       <>
        <Save className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="hidden sm:inline">Guardado</span>
       </>
      )}
      {saveState === 'error' && (
       <>
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />
        <span className="text-red-600">Error</span>
       </>
      )}
      {saveState === 'idle' && (
       <>
        <CheckCircle2 className={cn('h-3.5 w-3.5 shrink-0', dirty ? 'text-amber-600' : 'text-emerald-600')} />
        <span className="max-w-[7rem] truncate sm:max-w-none">{dirty ? 'Pendiente…' : 'Listo'}</span>
       </>
      )}
     </motion.span>
    </AnimatePresence>
    </div>
   </header>

  {/* Cinta tipo Word */}
  <div className="z-30 border-b border-[#D1D1D1] bg-[#FAFAFA] shadow-sm">
   <div className="px-2 py-1.5 sm:px-4">
    <div className="mx-auto flex max-w-[1600px] flex-wrap items-start gap-2 sm:gap-3">
     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Deshacer" onClick={() => exec('undo')}><Undo2 className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Rehacer" onClick={() => exec('redo')}><Redo2 className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Pegar"><ClipboardPaste className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Cortar" onClick={() => exec('cut')}><Scissors className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Copiar" onClick={() => exec('copy')}><Copy className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Copiar formato"><PaintBucket className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-2 text-xs" onChange={(e) => applyFontName(e.target.value)} defaultValue="Arial">
       <option>Arial</option><option>Times New Roman</option><option>Calibri</option><option>Georgia</option><option>Verdana</option>
      </select>
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-1 text-xs" onChange={(e) => applyFontSize(e.target.value)} defaultValue="3">
       <option value="2">10</option><option value="3">12</option><option value="4">14</option><option value="5">18</option>
      </select>
      <button type="button" className={ribbonBtn} title="Aumentar tamaño"><Type className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Reducir tamaño"><TextCursorInput className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Borrar formato" onClick={() => exec('removeFormat')}><Eraser className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Negrita" onClick={() => insertFormat('bold')}><Bold className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Cursiva" onClick={() => insertFormat('italic')}><Italic className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Subrayado" onClick={() => insertFormat('underline')}><Underline className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Tachado" onClick={() => insertFormat('strikeThrough')}><Strikethrough className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Subíndice" onClick={() => insertFormat('subscript')}><Subscript className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Superíndice" onClick={() => insertFormat('superscript')}><Superscript className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Color de texto"><Palette className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Resaltado"><Highlighter className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Viñetas" onClick={() => insertList(false)}><List className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Numeración" onClick={() => insertList(true)}><ListOrdered className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Multinivel"><ListChecks className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Disminuir sangría"><IndentDecrease className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Aumentar sangría"><IndentIncrease className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Ordenar"><ArrowDownWideNarrow className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Marcas de formato"><Pilcrow className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Alinear izquierda" onClick={() => exec('justifyLeft')}><AlignLeft className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Centrar" onClick={() => exec('justifyCenter')}><AlignCenter className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Alinear derecha" onClick={() => exec('justifyRight')}><AlignRight className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Justificar" onClick={() => exec('justifyFull')}><AlignJustify className="h-4 w-4" /></button>
      <select className="h-9 rounded border border-[#D1D1D1] bg-white px-1 text-xs"><option>1.0</option><option>1.15</option><option>1.5</option><option>2.0</option></select>
      <button type="button" className={ribbonBtn} title="Sombreado"><PaintBucket className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Bordes"><Table className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1 border-r border-[#E1DFDD] pr-2 sm:pr-3">
      <button type="button" className={ribbonBtn} title="Normal" onClick={() => exec('formatBlock', 'p')}><Text className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Título 2" onClick={insertHeading}><Heading2 className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Título 3" onClick={() => exec('formatBlock', 'h3')}><Heading3 className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Cambiar estilos"><Columns2 className="h-4 w-4" /></button>
     </div>

     <div className="flex items-start gap-1">
      <button type="button" className={ribbonBtn} title="Buscar"><Search className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Reemplazar"><Replace className="h-4 w-4" /></button>
      <button type="button" className={ribbonBtn} title="Seleccionar todo" onClick={() => exec('selectAll')}><FileSearch className="h-4 w-4" /></button>
     </div>
    </div>
    {sidebarTab === 'home' && (
     <p className="mt-1 w-full border-t border-[#F3F2F1] pt-1.5 text-[10px] text-[#605E5C] sm:text-[11px]">
      Vista tipo Word: menús y cinta avanzada activos. El contenido se edita en formato visual (sin Markdown visible).
     </p>
    )}
   </div>
  </div>

   <div className="relative flex min-h-0 flex-1">
    {/* Overlay móvil */}
    <button
     type="button"
     className={cn(
      'fixed inset-0 z-30 bg-black/40 transition-opacity md:hidden',
      mobileSidebar && sidebarTab !== 'home' ? 'opacity-100' : 'pointer-events-none opacity-0'
     )}
     aria-hidden={!mobileSidebar || sidebarTab === 'home'}
     onClick={() => setMobileSidebar(false)}
    />

    {/* Franja iconos */}
    <aside className="z-40 flex w-[52px] shrink-0 flex-col items-center gap-1 border-r border-[#D1D1D1] bg-[#F3F3F3] py-2">
     {navIcon('home', Home, 'Inicio')}
     {navIcon('templates', LayoutTemplate, 'Plantillas')}
     {navIcon('sections', List, 'Apartados')}
     {navIcon('ai', MessageSquare, 'Asistente IA')}
    </aside>

    {/* Panel lateral */}
    <aside
     className={cn(
      'z-40 flex w-[min(100%,300px)] shrink-0 flex-col border-r border-[#D1D1D1] bg-white max-md:fixed max-md:inset-y-0 max-md:left-[52px] max-md:z-40 max-md:shadow-xl max-md:transition-transform md:relative md:translate-x-0',
      sidebarTab === 'home' ? 'hidden' : '',
      mobileSidebar ? 'max-md:translate-x-0' : 'max-md:-translate-x-full'
     )}
    >
     <div className="flex-1 overflow-y-auto p-3 sm:p-4">
      <AnimatePresence mode="wait" initial={false}>
       {sidebarTab === 'templates' && (
        <motion.div
         key="panel-templates"
         initial={{ opacity: 0, y: 8 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: -6 }}
         transition={{ duration: 0.2, ease: 'easeOut' }}
         className="space-y-4"
        >
        <div>
         <p className="text-[11px] font-bold uppercase tracking-wide text-[#605E5C]">Plantillas </p>
         <p className="mt-1 text-xs text-[#605E5C]">
          Elige una plantilla y genera los apartados en el orden definido .
         </p>
        </div>
        <WordTemplatePicker
         mode="select"
         variant="sidebar"
         selectedId={pendingTemplate}
         showFullStructure
         onSelect={(id) => setPendingTemplate(id)}
        />
        <div className="rounded-md border border-[#E1DFDD] bg-[#FAFAFA] p-3 text-xs text-[#605E5C]">
         <p className="font-semibold text-[#323130]">Estructura actual del proyecto</p>
         <ol className="mt-2 list-decimal space-y-1 pl-4">
          {sections.map((s, i) => (
           <li key={s.id}>
            {i + 1}. {s.title}
           </li>
          ))}
         </ol>
        </div>
        <div className="flex flex-col gap-2">
         <button
          type="button"
          className="rounded-md bg-[#185ABD] px-3 py-2 text-xs font-bold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#124a9c]"
          onClick={() => {
           const hasBodies = sections.some((s) => s.body.trim().length > 0)
           if (hasBodies && pendingTemplate !== template) {
            if (!confirm('Se regenerarán los apartados según la plantilla. ¿Continuar?')) return
            const preserve = confirm(
             '¿Conservar el texto de los apartados cuando el título coincida con la nueva plantilla? (Cancelar = apartados nuevos vacíos)'
            )
            applyPendingTemplate(preserve)
            return
           }
           applyPendingTemplate(false)
          }}
         >
          Aplicar plantilla y regenerar apartados
         </button>
         <p className="text-[10px] text-[#605E5C]">
          Plantilla guardada en el proyecto: <strong>{template}</strong>. Pendiente:{' '}
          <strong>{pendingTemplate}</strong>
         </p>
        </div>
        </motion.div>
       )}

       {sidebarTab === 'sections' && (
        <motion.div
         key="panel-sections"
         initial={{ opacity: 0, y: 8 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: -6 }}
         transition={{ duration: 0.2, ease: 'easeOut' }}
         className="space-y-3"
        >
        <p className="text-[11px] font-bold uppercase tracking-wide text-[#605E5C]">Apartados </p>
        <button
         type="button"
         onClick={addSection}
         className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-primary/40 bg-primary/5 py-2 text-xs font-bold text-primary transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary/10"
        >
         <Plus className="h-4 w-4" />
         Nuevo apartado
        </button>
        <ul className="space-y-1">
         {sections.map((s, idx) => (
          <li
           key={s.id}
           className={cn(
            'rounded-md border p-2 text-left transition-all duration-200 hover:-translate-y-0.5',
            selectedId === s.id ? 'border-primary bg-primary/5' : 'border-[#E1DFDD] hover:bg-[#FAFAFA]'
           )}
          >
           <button type="button" className="w-full text-left" onClick={() => setSelectedId(s.id)}>
            <span className="text-xs font-bold text-[#323130]">{s.title}</span>
            <span className="mt-0.5 block line-clamp-2 text-[10px] text-[#605E5C]">{htmlPreview(s.body) || 'Vacío'}</span>
           </button>
           <div className="mt-2 flex items-center justify-between gap-1 border-t border-[#F3F2F1] pt-2">
            <div className="flex gap-0.5">
             <button
              type="button"
              className="rounded p-1 text-[#605E5C] hover:bg-slate-100"
              disabled={idx === 0}
              onClick={() => moveSection(s.id, -1)}
              aria-label="Subir"
             >
              <ChevronUp className="h-4 w-4" />
             </button>
             <button
              type="button"
              className="rounded p-1 text-[#605E5C] hover:bg-slate-100"
              disabled={idx === sections.length - 1}
              onClick={() => moveSection(s.id, 1)}
              aria-label="Bajar"
             >
              <ChevronDown className="h-4 w-4" />
             </button>
            </div>
            <button
             type="button"
             className="rounded p-1 text-red-600 hover:bg-red-50"
             onClick={() => removeSection(s.id)}
             aria-label="Eliminar apartado"
            >
             <Trash2 className="h-4 w-4" />
            </button>
           </div>
          </li>
         ))}
        </ul>
        </motion.div>
       )}

       {sidebarTab === 'ai' && (
        <motion.div
         key="panel-ai"
         initial={{ opacity: 0, y: 8 }}
         animate={{ opacity: 1, y: 0 }}
         exit={{ opacity: 0, y: -6 }}
         transition={{ duration: 0.2, ease: 'easeOut' }}
         className="flex flex-col items-center justify-center gap-3 py-8 text-center"
        >
        <Sparkles className="h-10 w-10 text-primary/60" />
        <p className="text-sm font-semibold text-[#323130]">Asistente con IA</p>
        <p className="text-xs text-[#605E5C]">
         Próximamente podrás chatear con un asistente para resumir, reformular o generar ideas sobre este
         documento.
        </p>
        <div className="w-full rounded-md border border-dashed border-[#C8C6C4] bg-[#FAFAFA] px-3 py-6 text-xs text-[#605E5C]">
         Placeholder: sin conexión a modelo en esta versión local.
        </div>
        </motion.div>
       )}
      </AnimatePresence>
     </div>
    </aside>

    {/* Lienzo */}
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
     {saveState === 'error' && (
      <p className="mx-3 mt-2 text-xs font-semibold text-red-600 sm:mx-6">No se pudo guardar.</p>
     )}

     <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-[816px] rounded-sm border border-[#D1D1D1] bg-white px-6 py-8 shadow-[0_2px_12px_rgba(0,0,0,0.1)] sm:px-12 sm:py-10">
       {selected && (
        <>
         <label className="sr-only" htmlFor="section-title">
          Título del apartado
         </label>
         <input
          id="section-title"
          value={selected.title}
          onChange={(e) => updateSection(selected.id, { title: e.target.value })}
          className="mb-4 w-full border-0 border-b-2 border-[#E1DFDD] bg-transparent pb-2 font-serif text-xl font-bold text-[#201F1E] outline-none focus:border-primary sm:text-2xl"
         />
         <p className="mb-3 text-xs text-[#605E5C]">
          Plantilla del proyecto: <strong>{template}</strong> · {structurePreview.slice(0, 120)}
          {structurePreview.length > 120 ? '…' : ''}
         </p>
         <div
          ref={areaRef}
          contentEditable
          suppressContentEditableWarning
          onInput={() => syncEditorToState()}
          onBlur={() => syncEditorToState()}
          className="min-h-[55vh] w-full border-0 bg-transparent font-serif text-[15px] leading-[1.75] text-[#201F1E] outline-none [&_h2]:mt-4 [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:mt-3 [&_h3]:text-xl [&_h3]:font-semibold [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-1"
          spellCheck
          role="textbox"
          aria-label="Contenido del apartado"
         />
        </>
       )}
      </div>
      <div className="mx-auto mt-4 flex max-w-[816px] justify-between gap-3 text-xs text-[#605E5C]">
       <span>
        {name.trim().length < 3
         ? 'Añade al menos 3 caracteres al título para poder guardar.'
         : dirty
          ? 'Guardado automático al dejar de escribir…'
          : 'Guardado en este dispositivo'}
       </span>
       <Link href="/proyectos" className="font-semibold text-[#185ABD] hover:underline">
        Volver al inicio
       </Link>
      </div>
     </div>
    </div>
   </div>
  </div>
 )
}
