'use client'

/**
 * Página unificada de Términos y Privacidad.
 *
 * Diseño inspirado en https://docs.github.com — tres columnas en desktop:
 *   • Sidebar izquierda: índice general agrupado por capítulos.
 *   • Contenido central: artículo con jerarquía clara de headings.
 *   • TOC derecho sticky: "On this page" con scroll-spy.
 *
 * Mobile colapsa a una sola columna con sheet del índice arriba.
 */

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Calendar,
  ChevronRight,
  ExternalLink,
  FileText,
  Hash,
  Info,
  Link as LinkIcon,
  Mail,
  Menu,
  Shield,
  X,
} from 'lucide-react'

/* ------------------------------------------------------------------------- */
/* Estructura del documento                                                  */
/* ------------------------------------------------------------------------- */
/** Cada entry es renderizable en sidebar + ancla en el contenido. El `id`   */
/** se usa tanto como hash en URL (#id) como en el TOC. Mantén ids estables  */
/** porque cualquier link externo a /legal#id depende de ellos.              */

type TocItem = { id: string; label: string }
type TocChapter = { id: string; label: string; icon: typeof FileText; items: TocItem[] }

const DOCUMENT_LAST_UPDATED = '11 de mayo de 2026'

const CHAPTERS: TocChapter[] = [
  {
    id: 'general',
    label: 'General',
    icon: Info,
    items: [
      { id: 'introduccion', label: 'Introducción' },
      { id: 'aceptacion', label: 'Aceptación' },
      { id: 'definiciones', label: 'Definiciones' },
    ],
  },
  {
    id: 'terminos',
    label: 'Términos de Servicio',
    icon: FileText,
    items: [
      { id: 'cuenta', label: 'Tu cuenta' },
      { id: 'uso-aceptable', label: 'Uso aceptable' },
      { id: 'contenido-usuario', label: 'Contenido del usuario' },
      { id: 'inteligencia-artificial', label: 'Inteligencia artificial' },
      { id: 'disponibilidad', label: 'Disponibilidad y modificaciones' },
      { id: 'suspension', label: 'Suspensión y terminación' },
      { id: 'propiedad-intelectual', label: 'Propiedad intelectual' },
    ],
  },
  {
    id: 'privacidad',
    label: 'Política de Privacidad',
    icon: Shield,
    items: [
      { id: 'datos-recopilados', label: 'Datos que recopilamos' },
      { id: 'uso-datos', label: 'Cómo los usamos' },
      { id: 'terceros', label: 'Compartir con terceros' },
      { id: 'almacenamiento', label: 'Almacenamiento y retención' },
      { id: 'cookies', label: 'Cookies y sesiones' },
      { id: 'derechos', label: 'Tus derechos' },
      { id: 'seguridad', label: 'Seguridad' },
    ],
  },
  {
    id: 'habeas-data',
    label: 'Habeas Data',
    icon: Shield,
    items: [
      { id: 'hd-responsable', label: 'Identificación del responsable' },
      { id: 'hd-alcance', label: 'Alcance de la política' },
      { id: 'hd-definiciones', label: 'Definiciones legales' },
      { id: 'hd-finalidades', label: 'Finalidades del tratamiento' },
      { id: 'hd-derechos-titular', label: 'Derechos del titular' },
      { id: 'hd-deberes', label: 'Deberes del responsable' },
      { id: 'hd-mecanismos', label: 'Mecanismos para ejercer derechos' },
      { id: 'hd-seguridad', label: 'Medidas de seguridad' },
      { id: 'hd-vigencia', label: 'Vigencia y modificaciones' },
    ],
  },
  {
    id: 'cumplimiento',
    label: 'Cumplimiento',
    icon: Info,
    items: [
      { id: 'menores', label: 'Menores de edad' },
      { id: 'cambios', label: 'Cambios a estos términos' },
      { id: 'ley-aplicable', label: 'Ley aplicable' },
    ],
  },
  {
    id: 'contacto-cap',
    label: 'Contacto',
    icon: Mail,
    items: [{ id: 'contacto', label: 'Contacto' }],
  },
]

/** Lista plana de ids de h2/h3 para scroll-spy. */
const ALL_SECTION_IDS = CHAPTERS.flatMap((c) => [c.id, ...c.items.map((i) => i.id)])

/* ------------------------------------------------------------------------- */
/* Componentes auxiliares                                                    */
/* ------------------------------------------------------------------------- */

/**
 * `Heading` añade un anchor visible al hover, igual que GitHub Docs.
 * Click sobre el # copia el enlace al portapapeles y actualiza la URL.
 */
function Heading({
  id,
  level,
  children,
}: {
  id: string
  level: 2 | 3
  children: React.ReactNode
}) {
  const [copied, setCopied] = useState(false)
  const Tag = (`h${level}` as unknown) as keyof React.JSX.IntrinsicElements
  const copy = useCallback(async () => {
    if (typeof window === 'undefined') return
    const url = `${window.location.origin}${window.location.pathname}#${id}`
    try {
      await navigator.clipboard.writeText(url)
      window.history.replaceState(null, '', `#${id}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Fallback silencioso: navegador sin clipboard API o con permission denegado.
    }
  }, [id])

  const baseClass =
    level === 2
      ? 'scroll-mt-24 mt-12 mb-3 text-2xl font-bold tracking-tight text-foreground first:mt-0'
      : 'scroll-mt-24 mt-8 mb-2 text-lg font-semibold tracking-tight text-foreground'

  return (
    <Tag id={id} className={`group relative ${baseClass}`}>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copiar enlace a ${typeof children === 'string' ? children : id}`}
        className="absolute -left-7 top-1/2 hidden -translate-y-1/2 items-center justify-center text-muted-foreground/50 opacity-0 transition-opacity hover:text-primary group-hover:opacity-100 group-hover:flex lg:flex"
      >
        <Hash className="h-4 w-4" />
      </button>
      {children}
      {copied && (
        <span className="ml-2 align-middle text-xs font-medium text-primary">enlace copiado</span>
      )}
    </Tag>
  )
}

/** Callout estilo "Note" / "Important" / "Warning" de GitHub Docs. */
function Callout({
  variant = 'note',
  title,
  children,
}: {
  variant?: 'note' | 'tip' | 'warning'
  title?: string
  children: React.ReactNode
}) {
  const styles = {
    note: { border: 'border-l-blue-400', bg: 'bg-blue-50/60', icon: Info, label: 'Nota', color: 'text-blue-700' },
    tip: { border: 'border-l-emerald-400', bg: 'bg-emerald-50/60', icon: Info, label: 'Tip', color: 'text-emerald-700' },
    warning: { border: 'border-l-amber-400', bg: 'bg-amber-50/60', icon: Info, label: 'Importante', color: 'text-amber-700' },
  }[variant]
  const Icon = styles.icon
  return (
    <div className={`my-5 rounded-r-md border-l-4 ${styles.border} ${styles.bg} px-4 py-3 text-[15px]`}>
      <div className={`mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${styles.color}`}>
        <Icon className="h-3.5 w-3.5" />
        {title || styles.label}
      </div>
      <div className="leading-relaxed text-foreground/80">{children}</div>
    </div>
  )
}

/* ------------------------------------------------------------------------- */
/* Página principal                                                           */
/* ------------------------------------------------------------------------- */

export function LegalPage() {
  /** Scroll-spy: id de la sección activa para resaltar en sidebar + TOC. */
  const [activeId, setActiveId] = useState<string>('introduccion')
  /** Estado del sheet del sidebar en mobile. */
  const [navOpen, setNavOpen] = useState(false)
  /** Refs a los elementos observados; evita lookup en el callback. */
  const observerRef = useRef<IntersectionObserver | null>(null)
  const router = useRouter()

  /**
   * Volver a la página previa. Si el usuario llegó a /legal desde otra ruta
   * dentro de la app (history.length > 1), retrocede. Si abrió /legal directo
   * vía URL o desde una pestaña nueva (sin historial), cae a `/` como default
   * seguro. Esto cubre tanto "vengo de /register → vuelvo a /register" como
   * "abrí /legal en pestaña nueva → vuelvo al home".
   */
  const handleBack = useCallback(() => {
    if (typeof window === 'undefined') return
    if (window.history.length > 1) {
      router.back()
    } else {
      router.push('/')
    }
  }, [router])

  /* IntersectionObserver: marca como "activo" el primer heading visible    */
  /* desde el top (rootMargin negativo abajo).                              */
  useEffect(() => {
    if (typeof window === 'undefined') return

    const visible = new Set<string>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id)
          else visible.delete(entry.target.id)
        }
        if (visible.size === 0) return
        // Tomamos el primero (más alto en el documento) ordenando por su
        // posición en el array de ids declarado, no por orden de inserción
        // en el Set (que puede variar según scroll direction).
        const ordered = ALL_SECTION_IDS.find((id) => visible.has(id))
        if (ordered) setActiveId(ordered)
      },
      {
        rootMargin: '-80px 0px -70% 0px',
        threshold: 0,
      },
    )

    for (const id of ALL_SECTION_IDS) {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    }

    observerRef.current = observer
    return () => observer.disconnect()
  }, [])

  /** Si la URL viene con hash, hacemos scroll suave al cargar. */
  useEffect(() => {
    if (typeof window === 'undefined') return
    const hash = window.location.hash.replace('#', '')
    if (!hash) return
    const el = document.getElementById(hash)
    if (!el) return
    // requestAnimationFrame: dejamos que el layout asiente antes del scroll y
    // del setState, así evitamos el warning de "setState synchronously within
    // an effect" y además garantizamos que el elemento ya está pintado.
    const raf = requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      setActiveId(hash)
    })
    return () => cancelAnimationFrame(raf)
  }, [])

  /** Cerrar sheet al click en cualquier ítem (mobile). */
  const handleNavClick = useCallback(() => setNavOpen(false), [])

  /** TOC plano para mostrar a la derecha — solo el capítulo activo. */
  const visibleChapter = useMemo(
    () => CHAPTERS.find((c) => c.id === activeId || c.items.some((i) => i.id === activeId)),
    [activeId],
  )

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header sticky --------------------------------------------------- */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-screen-2xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={handleBack}
            className="flex shrink-0 cursor-pointer items-center gap-2 text-sm font-semibold text-foreground transition-colors hover:text-primary"
            aria-label="Volver a la página anterior"
          >
            <ArrowLeft className="h-4 w-4" />
            Wordy
          </button>

          <nav className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
            <ChevronRight className="h-3.5 w-3.5" />
            <span>Legal</span>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-medium text-foreground">Términos y Privacidad</span>
          </nav>

          <div className="flex-1" />

          <button
            type="button"
            onClick={() => setNavOpen((v) => !v)}
            className="flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted lg:hidden"
            aria-expanded={navOpen}
            aria-controls="legal-sidebar"
          >
            {navOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            Índice
          </button>
        </div>
      </header>

      {/* Layout 3-column ------------------------------------------------- */}
      <div className="mx-auto grid max-w-screen-2xl grid-cols-1 gap-x-8 px-4 py-8 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)_240px] lg:gap-x-12 lg:px-8 lg:py-12">
        {/* Sidebar izquierda */}
        <aside
          id="legal-sidebar"
          className={`${
            navOpen ? 'block' : 'hidden'
          } lg:block lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto`}
        >
          <div className="rounded-lg border border-border bg-card p-3 lg:border-0 lg:bg-transparent lg:p-0">
            {CHAPTERS.map((chapter) => {
              const ChapterIcon = chapter.icon
              return (
                <div key={chapter.id} className="mb-5 last:mb-0">
                  <div className="mb-1.5 flex items-center gap-2 px-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <ChapterIcon className="h-3.5 w-3.5" />
                    {chapter.label}
                  </div>
                  <ul className="space-y-0.5">
                    {chapter.items.map((item) => {
                      const isActive = activeId === item.id
                      return (
                        <li key={item.id}>
                          <a
                            href={`#${item.id}`}
                            onClick={handleNavClick}
                            className={`flex items-center rounded-md px-2 py-1.5 text-sm transition-colors ${
                              isActive
                                ? 'bg-primary/10 font-semibold text-primary'
                                : 'text-foreground/70 hover:bg-muted hover:text-foreground'
                            }`}
                          >
                            {item.label}
                          </a>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            })}
          </div>
        </aside>

        {/* Contenido principal */}
        <article className="min-w-0">
          {/* Hero */}
          <div className="mb-8 border-b border-border pb-6">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Calendar className="h-3.5 w-3.5" />
              Actualizado el {DOCUMENT_LAST_UPDATED}
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Términos y Privacidad
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
              Este documento unificado describe las reglas para usar Wordy y cómo tratamos tus
              datos. Está pensado para ser claro y completo: si algo no se entiende, escríbenos.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <a
                href="#introduccion"
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                Comenzar a leer
                <ChevronRight className="h-4 w-4" />
              </a>
              <a
                href="#contacto"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                <Mail className="h-4 w-4" />
                Contacto
              </a>
            </div>
          </div>

          {/* Cuerpo: prose-like styling sin la dependencia de @tailwindcss/typography */}
          <div className="space-y-4 text-[15px] leading-7 text-foreground/85">
            {/* ============================================================ */}
            {/* GENERAL                                                       */}
            {/* ============================================================ */}
            <Heading id="general" level={2}>
              1. General
            </Heading>

            <Heading id="introduccion" level={3}>
              1.1 Introducción
            </Heading>
            <p>
              Wordy es una plataforma de edición de documentos asistida por inteligencia artificial,
              orientada a la elaboración de tesis, informes, propuestas y otros textos académicos o
              profesionales. Estos Términos y esta Política de Privacidad rigen tu acceso y uso de
              la plataforma, incluida la versión web y todas las funcionalidades asociadas
              (en adelante, el <strong>Servicio</strong>).
            </p>

            <Heading id="aceptacion" level={3}>
              1.2 Aceptación
            </Heading>
            <p>
              Al crear una cuenta o utilizar el Servicio aceptas estos Términos en su totalidad.
              Si no estás de acuerdo con alguna parte, debes abstenerte de usar el Servicio y, en
              caso de tener una cuenta activa, solicitar su cierre.
            </p>
            <Callout variant="note">
              La versión vigente de este documento es siempre la publicada en{' '}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[13px]">/legal</code>. Las
              versiones anteriores no aplican retroactivamente.
            </Callout>

            <Heading id="definiciones" level={3}>
              1.3 Definiciones
            </Heading>
            <ul className="ml-6 list-disc space-y-2">
              <li>
                <strong>Usuario</strong>: persona natural que crea una cuenta para usar el Servicio.
              </li>
              <li>
                <strong>Cuenta</strong>: registro identificado por correo electrónico que agrupa los
                proyectos del Usuario, junto con sesiones y preferencias.
              </li>
              <li>
                <strong>Proyecto</strong>: documento o conjunto de secciones creado o subido por el
                Usuario dentro de la plataforma.
              </li>
              <li>
                <strong>Contenido</strong>: texto, imágenes, archivos y demás material que el
                Usuario produce o sube al Servicio.
              </li>
              <li>
                <strong>IA</strong>: modelos de lenguaje y servicios de inferencia integrados al
                Servicio para asistir al Usuario en la redacción.
              </li>
            </ul>

            {/* ============================================================ */}
            {/* TÉRMINOS                                                      */}
            {/* ============================================================ */}
            <Heading id="terminos" level={2}>
              2. Términos de Servicio
            </Heading>

            <Heading id="cuenta" level={3}>
              2.1 Tu cuenta
            </Heading>
            <p>
              Para usar el Servicio necesitas una cuenta. Eres responsable de mantener la
              confidencialidad de tus credenciales y de toda actividad que ocurra bajo tu cuenta.
              Notifícanos de inmediato si detectas acceso no autorizado.
            </p>
            <ul className="ml-6 list-disc space-y-2">
              <li>Tu cuenta es personal e intransferible.</li>
              <li>Debes proporcionar información veraz al registrarte.</li>
              <li>Puedes solicitar la baja en cualquier momento desde Ajustes.</li>
            </ul>

            <Heading id="uso-aceptable" level={3}>
              2.2 Uso aceptable
            </Heading>
            <p>Te comprometes a no usar el Servicio para:</p>
            <ul className="ml-6 list-disc space-y-2">
              <li>Actividades ilegales o que infrinjan derechos de terceros.</li>
              <li>
                Generar contenido difamatorio, fraudulento, discriminatorio, sexual de menores o
                que incite a la violencia.
              </li>
              <li>Intentar comprometer la seguridad, disponibilidad o integridad del Servicio.</li>
              <li>
                Hacer ingeniería inversa, scraping masivo o automatizar interacciones más allá de
                lo permitido por la API pública.
              </li>
              <li>Suplantar identidades o crear cuentas duplicadas para evadir restricciones.</li>
            </ul>

            <Heading id="contenido-usuario" level={3}>
              2.3 Contenido del usuario
            </Heading>
            <p>
              Tú conservas la titularidad de todo el Contenido que crees o subas al Servicio. Para
              poder mostrar, almacenar y procesar ese Contenido nos otorgas una licencia limitada,
              no exclusiva, mundial y revocable de uso técnico, válida únicamente para operar el
              Servicio en tu beneficio.
            </p>
            <Callout variant="tip">
              No usamos tu Contenido para entrenar modelos de IA ni se comparte con terceros más
              allá de los proveedores estrictamente necesarios (ver{' '}
              <a href="#terceros" className="font-medium text-primary hover:underline">
                §3.3
              </a>
              ).
            </Callout>
            <p>
              Eres responsable del Contenido que produces, incluida cualquier obra derivada de
              salidas de la IA. Verifica siempre la exactitud de las sugerencias antes de
              publicarlas como tuyas.
            </p>

            <Heading id="inteligencia-artificial" level={3}>
              2.4 Inteligencia artificial
            </Heading>
            <p>
              El Servicio utiliza modelos de lenguaje de terceros (actualmente{' '}
              <strong>DeepSeek</strong>) para generar sugerencias de redacción, completar texto y
              proporcionar análisis de documentos. Estos modelos pueden producir resultados
              inexactos, sesgados o desactualizados.
            </p>
            <ul className="ml-6 list-disc space-y-2">
              <li>
                Las salidas de la IA <strong>no son consejos profesionales</strong> (legal, médico,
                financiero, etc.).
              </li>
              <li>
                Los textos enviados al modelo se transmiten al proveedor de IA bajo su propia
                política de privacidad (ver{' '}
                <a href="#terceros" className="font-medium text-primary hover:underline">
                  §3.3
                </a>
                ).
              </li>
              <li>
                Eres responsable de revisar y editar el contenido generado antes de incorporarlo a
                un documento final.
              </li>
            </ul>

            <Heading id="disponibilidad" level={3}>
              2.5 Disponibilidad y modificaciones
            </Heading>
            <p>
              El Servicio se ofrece &quot;tal cual&quot; y &quot;según disponibilidad&quot;. Hacemos
              esfuerzos razonables para mantenerlo accesible, pero no garantizamos un uptime
              específico. Podemos modificar, suspender o discontinuar características en cualquier
              momento. Avisaremos con razonable antelación cuando un cambio implique pérdida de
              funcionalidad relevante.
            </p>

            <Heading id="suspension" level={3}>
              2.6 Suspensión y terminación
            </Heading>
            <p>
              Podemos suspender o terminar tu cuenta si:
            </p>
            <ul className="ml-6 list-disc space-y-2">
              <li>Infringes los Términos de forma material o reiterada.</li>
              <li>Tu uso pone en riesgo la seguridad, disponibilidad o reputación del Servicio.</li>
              <li>
                Estamos legalmente obligados a hacerlo por orden de autoridad competente.
              </li>
            </ul>
            <p>
              Tú puedes terminar tu cuenta en cualquier momento. Al hacerlo, tu Contenido se
              eliminará en un plazo razonable salvo que la ley exija conservarlo.
            </p>

            <Heading id="propiedad-intelectual" level={3}>
              2.7 Propiedad intelectual
            </Heading>
            <p>
              El Servicio, su código, su diseño, sus marcas y todo el material proporcionado por
              Wordy están protegidos por derechos de autor y otras leyes de propiedad intelectual.
              No puedes copiar, redistribuir ni crear obras derivadas sin autorización explícita.
            </p>

            {/* ============================================================ */}
            {/* PRIVACIDAD                                                    */}
            {/* ============================================================ */}
            <Heading id="privacidad" level={2}>
              3. Política de Privacidad
            </Heading>

            <Heading id="datos-recopilados" level={3}>
              3.1 Datos que recopilamos
            </Heading>
            <p>Recopilamos únicamente la información necesaria para operar el Servicio:</p>
            <div className="my-4 overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Categoría</th>
                    <th className="px-4 py-2.5">Ejemplos</th>
                    <th className="px-4 py-2.5">Origen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Cuenta</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      Correo, nombre, contraseña hash, preferencias
                    </td>
                    <td className="px-4 py-2.5 align-top text-muted-foreground">Tú</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Contenido</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      Texto de secciones, archivos adjuntos, mensajes al chat de IA
                    </td>
                    <td className="px-4 py-2.5 align-top text-muted-foreground">Tú</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Sesión</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      Token bearer opaco, IP, user-agent, fecha de último uso
                    </td>
                    <td className="px-4 py-2.5 align-top text-muted-foreground">Automático</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Operativos</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      Logs de errores, métricas de uso agregadas, latencias de IA
                    </td>
                    <td className="px-4 py-2.5 align-top text-muted-foreground">Automático</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">OAuth</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      Identificadores externos de Google o GitHub si vinculas tu cuenta
                    </td>
                    <td className="px-4 py-2.5 align-top text-muted-foreground">Proveedor OAuth</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <Heading id="uso-datos" level={3}>
              3.2 Cómo los usamos
            </Heading>
            <ul className="ml-6 list-disc space-y-2">
              <li>Autenticar y proteger tu cuenta.</li>
              <li>Permitir editar, guardar y recuperar tus documentos.</li>
              <li>Enviar tu prompt a un proveedor de IA cuando lo solicitas explícitamente.</li>
              <li>Monitorear errores y mejorar el rendimiento de la plataforma.</li>
              <li>Cumplir obligaciones legales o responder a solicitudes de autoridad competente.</li>
            </ul>
            <p>
              <strong>No vendemos tus datos.</strong> No usamos tu Contenido para entrenar modelos
              de IA propios ni de terceros.
            </p>

            <Heading id="terceros" level={3}>
              3.3 Compartir con terceros
            </Heading>
            <p>Compartimos datos únicamente con los proveedores estrictamente necesarios:</p>
            <div className="my-4 overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Proveedor</th>
                    <th className="px-4 py-2.5">Propósito</th>
                    <th className="px-4 py-2.5">Datos compartidos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">
                      <a
                        href="https://www.deepseek.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        DeepSeek <ExternalLink className="h-3 w-3" />
                      </a>
                    </td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">Modelos de lenguaje (IA)</td>
                    <td className="px-4 py-2.5 align-top text-muted-foreground">
                      Prompt y contexto enviado por ti
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">
                      <a
                        href="https://railway.app/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        Railway <ExternalLink className="h-3 w-3" />
                      </a>
                    </td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">Hosting de la app y base de datos</td>
                    <td className="px-4 py-2.5 align-top text-muted-foreground">
                      Toda la información operativa
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">
                      <a
                        href="https://www.cloudflare.com/products/r2/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        Cloudflare R2 <ExternalLink className="h-3 w-3" />
                      </a>
                    </td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">Almacenamiento de archivos adjuntos</td>
                    <td className="px-4 py-2.5 align-top text-muted-foreground">
                      Archivos que subes a tus proyectos
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Google / GitHub OAuth</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">Inicio de sesión opcional</td>
                    <td className="px-4 py-2.5 align-top text-muted-foreground">
                      Email y nombre público del proveedor
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <Callout variant="warning">
              Cuando envías un prompt a la IA, el texto incluido (y el contexto seleccionado) viaja
              al proveedor del modelo bajo su propia política de privacidad. Evita pegar datos
              personales sensibles, secretos o información clasificada.
            </Callout>

            <Heading id="almacenamiento" level={3}>
              3.4 Almacenamiento y retención
            </Heading>
            <p>
              Tus datos se almacenan en infraestructura administrada en regiones de Railway y
              Cloudflare. Conservamos tu Contenido mientras tu cuenta esté activa. Al eliminar tu
              cuenta:
            </p>
            <ul className="ml-6 list-disc space-y-2">
              <li>Tus proyectos, secciones y archivos se borran en un plazo de 30 días.</li>
              <li>Los logs operativos se rotan automáticamente cada 90 días.</li>
              <li>
                Algunos datos pueden conservarse más tiempo si la ley aplicable lo exige (por
                ejemplo, registros fiscales o de seguridad).
              </li>
            </ul>

            <Heading id="cookies" level={3}>
              3.5 Cookies y sesiones
            </Heading>
            <p>
              Wordy <strong>no usa cookies de tracking</strong>. Para mantener la sesión iniciada
              guardamos un token bearer opaco en{' '}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[13px]">localStorage</code>{' '}
              (clave{' '}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[13px]">
                wordy_api_token_v1
              </code>
              ). Este token no es accesible a otros dominios y se invalida al cerrar sesión.
            </p>

            <Heading id="derechos" level={3}>
              3.6 Tus derechos
            </Heading>
            <p>
              Dependiendo de tu jurisdicción puedes tener derechos como acceso, rectificación,
              supresión, oposición, portabilidad y limitación del tratamiento. Para ejercerlos:
            </p>
            <ul className="ml-6 list-disc space-y-2">
              <li>Desde Ajustes → Privacidad puedes descargar tus datos o eliminar tu cuenta.</li>
              <li>
                Para solicitudes específicas escribe a{' '}
                <a
                  href="mailto:soporte@wordy.app"
                  className="font-medium text-primary hover:underline"
                >
                  soporte@wordy.app
                </a>{' '}
                con &quot;Solicitud de datos&quot; en el asunto. Respondemos en máximo 15 días
                hábiles.
              </li>
            </ul>
            <Callout variant="note">
              Si te encuentras en Colombia, además se aplica la <strong>Ley 1581 de 2012</strong>{' '}
              (Habeas Data). Consulta el capítulo dedicado{' '}
              <a href="#habeas-data" className="font-medium text-primary hover:underline">
                §4
              </a>{' '}
              donde se detallan los siete derechos legales del titular y los plazos formales de
              respuesta.
            </Callout>

            <Heading id="seguridad" level={3}>
              3.7 Seguridad
            </Heading>
            <p>
              Aplicamos medidas razonables de seguridad: cifrado en tránsito (HTTPS/TLS),
              almacenamiento de contraseñas con hash + salt, principio de mínimo privilegio en el
              acceso a la base de datos, y monitoreo continuo de errores. Ningún sistema es 100 %
              infalible: si detectamos un incidente que afecte tus datos, te notificaremos sin
              demoras indebidas.
            </p>

            {/* ============================================================ */}
            {/* HABEAS DATA — Ley 1581 de 2012 (Colombia)                     */}
            {/* ============================================================ */}
            {/* Este capítulo cumple con la estructura formal que exige la    */}
            {/* Ley 1581 de 2012 y sus decretos reglamentarios (1377/2013).  */}
            {/* Es complementario al capítulo de Privacidad: aquí declaramos */}
            {/* expresamente los 9 puntos requeridos por la SIC.              */}

            <Heading id="habeas-data" level={2}>
              4. Habeas Data (Ley 1581 de 2012)
            </Heading>
            <p>
              Este capítulo formaliza el tratamiento de datos personales en cumplimiento de la{' '}
              <strong>Ley 1581 de 2012</strong>, su Decreto Reglamentario{' '}
              <strong>1377 de 2013</strong> y demás normas concordantes que regulan la protección
              de datos personales en Colombia. Complementa lo establecido en el capítulo de
              Política de Privacidad.
            </p>
            <Callout variant="warning" title="Pendiente de personalización">
              Antes de publicar este sitio en producción, completa los datos del{' '}
              <a href="#hd-responsable" className="font-medium text-primary hover:underline">
                responsable
              </a>{' '}
              (razón social, NIT, dirección física) con la información real de la persona natural o
              jurídica titular del Servicio. Los placeholders entre corchetes deben reemplazarse.
            </Callout>

            <Heading id="hd-responsable" level={3}>
              4.1 Identificación del responsable
            </Heading>
            <p>El responsable del tratamiento de los datos personales recolectados a través de Wordy es:</p>
            <div className="my-4 overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-border">
                  <tr>
                    <td className="bg-muted/40 px-4 py-2.5 align-top font-medium text-foreground">Razón social</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      [Razón social del responsable]
                    </td>
                  </tr>
                  <tr>
                    <td className="bg-muted/40 px-4 py-2.5 align-top font-medium text-foreground">NIT / identificación</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">[NIT o cédula del responsable]</td>
                  </tr>
                  <tr>
                    <td className="bg-muted/40 px-4 py-2.5 align-top font-medium text-foreground">Domicilio</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">Bogotá D.C., Colombia</td>
                  </tr>
                  <tr>
                    <td className="bg-muted/40 px-4 py-2.5 align-top font-medium text-foreground">Correo de Habeas Data</td>
                    <td className="px-4 py-2.5 align-top">
                      <a
                        href="mailto:habeasdata@wordy.app"
                        className="text-primary hover:underline"
                      >
                        habeasdata@wordy.app
                      </a>
                    </td>
                  </tr>
                  <tr>
                    <td className="bg-muted/40 px-4 py-2.5 align-top font-medium text-foreground">Teléfono</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">[+57 ___ ___ ____]</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <Heading id="hd-alcance" level={3}>
              4.2 Alcance de la política
            </Heading>
            <p>Esta política aplica a todos los datos personales:</p>
            <ul className="ml-6 list-disc space-y-2">
              <li>
                Recolectados a través de la aplicación web <strong>Wordy</strong>{' '}
                (<code className="rounded bg-muted px-1 py-0.5 font-mono text-[13px]">wordy.app</code>)
                y cualquiera de sus subdominios actuales o futuros.
              </li>
              <li>
                Suministrados por <strong>usuarios registrados</strong> al crear cuenta, editar
                proyectos, subir adjuntos o interactuar con las funcionalidades de IA.
              </li>
              <li>
                Recolectados automáticamente mediante registros de sesión, logs operativos y
                métricas agregadas necesarias para la prestación del Servicio.
              </li>
              <li>
                Recibidos de terceros con autorización del titular (p. ej. proveedores de
                autenticación como Google y GitHub OAuth).
              </li>
            </ul>

            <Heading id="hd-definiciones" level={3}>
              4.3 Definiciones legales
            </Heading>
            <p>
              Para los efectos de esta política, los términos tienen el significado que les asigna
              el artículo 3 de la Ley 1581 de 2012 y el Decreto 1377 de 2013:
            </p>
            <ul className="ml-6 list-disc space-y-2">
              <li>
                <strong>Autorización</strong>: consentimiento previo, expreso e informado del
                titular para llevar a cabo el tratamiento de datos personales.
              </li>
              <li>
                <strong>Base de datos</strong>: conjunto organizado de datos personales objeto de
                tratamiento.
              </li>
              <li>
                <strong>Dato personal</strong>: cualquier información vinculada o que pueda
                asociarse a una o varias personas naturales determinadas o determinables.
              </li>
              <li>
                <strong>Dato sensible</strong>: aquellos que afectan la intimidad del titular o
                cuyo uso indebido puede generar discriminación (origen racial, orientación
                política, salud, vida sexual, biométricos, entre otros). Wordy{' '}
                <strong>no solicita ni trata</strong> datos sensibles.
              </li>
              <li>
                <strong>Encargado del tratamiento</strong>: persona que realiza el tratamiento de
                datos personales por cuenta del responsable (p. ej. Railway, Cloudflare, DeepSeek).
              </li>
              <li>
                <strong>Responsable del tratamiento</strong>: persona que decide sobre la base de
                datos y/o el tratamiento de los datos. Para Wordy es la entidad identificada en{' '}
                <a href="#hd-responsable" className="font-medium text-primary hover:underline">
                  §4.1
                </a>
                .
              </li>
              <li>
                <strong>Titular</strong>: persona natural cuyos datos personales son objeto de
                tratamiento.
              </li>
              <li>
                <strong>Tratamiento</strong>: cualquier operación o conjunto de operaciones sobre
                datos personales: recolección, almacenamiento, uso, circulación o supresión.
              </li>
              <li>
                <strong>Transferencia</strong>: envío de datos personales a un receptor que se
                encuentra dentro o fuera del territorio nacional y que actúa como responsable.
              </li>
              <li>
                <strong>Transmisión</strong>: envío de datos personales que se realiza al encargado
                del tratamiento.
              </li>
            </ul>

            <Heading id="hd-finalidades" level={3}>
              4.4 Finalidades del tratamiento
            </Heading>
            <p>
              Los datos personales recolectados serán tratados exclusivamente para las siguientes
              finalidades autorizadas por el titular al momento de aceptar esta política:
            </p>
            <ol className="ml-6 list-decimal space-y-2">
              <li>
                <strong>Crear y administrar la cuenta del usuario</strong>: autenticación, recuperación de contraseña, gestión de preferencias.
              </li>
              <li>
                <strong>Prestar el Servicio</strong>: permitir editar, guardar, recuperar y
                organizar proyectos y secciones; ejecutar funcionalidades de IA solicitadas por el
                titular.
              </li>
              <li>
                <strong>Comunicarse con el titular</strong>: envío de notificaciones operativas
                (cambios de contraseña, alertas de seguridad, actualizaciones materiales del
                Servicio o de esta política).
              </li>
              <li>
                <strong>Atender consultas, reclamos y solicitudes de Habeas Data</strong> conforme
                a los procedimientos descritos en{' '}
                <a href="#hd-mecanismos" className="font-medium text-primary hover:underline">
                  §4.7
                </a>
                .
              </li>
              <li>
                <strong>Mejorar el Servicio</strong>: monitorear errores, medir desempeño y
                analizar el uso agregado (sin identificar al titular).
              </li>
              <li>
                <strong>Cumplir obligaciones legales</strong>: responder requerimientos de
                autoridades competentes cuando exista orden legal o judicial.
              </li>
              <li>
                <strong>Compartir con encargados</strong>: transmitir datos a los proveedores
                listados en{' '}
                <a href="#terceros" className="font-medium text-primary hover:underline">
                  §3.3
                </a>{' '}
                exclusivamente para hacer posible el Servicio.
              </li>
            </ol>
            <Callout variant="note">
              Wordy <strong>no usa los datos personales ni el contenido del usuario para entrenar
              modelos de IA</strong>, propios o de terceros, ni para fines de marketing
              comportamental.
            </Callout>

            <Heading id="hd-derechos-titular" level={3}>
              4.5 Derechos del titular
            </Heading>
            <p>
              El titular de los datos personales tiene los siguientes derechos, conforme al
              artículo 8 de la Ley 1581 de 2012:
            </p>
            <ul className="ml-6 list-disc space-y-2">
              <li>
                <strong>Conocer</strong>: solicitar al responsable información sobre los datos
                personales que reposan en sus bases.
              </li>
              <li>
                <strong>Actualizar</strong>: solicitar la actualización de los datos cuando estén
                incompletos o desactualizados.
              </li>
              <li>
                <strong>Rectificar</strong>: solicitar la corrección de datos parciales,
                inexactos, fraccionados o erróneos.
              </li>
              <li>
                <strong>Suprimir</strong>: solicitar la eliminación de sus datos cuando no se
                respete la ley, la autorización dada o esta política, salvo deber legal o
                contractual de conservarlos.
              </li>
              <li>
                <strong>Revocar la autorización</strong>: retirar el consentimiento otorgado para
                el tratamiento de sus datos en cualquier momento.
              </li>
              <li>
                <strong>Acceder gratuitamente</strong>: a los datos personales que hayan sido
                objeto de tratamiento, al menos una vez al mes calendario o cuando existan
                modificaciones sustanciales a esta política.
              </li>
              <li>
                <strong>Presentar quejas ante la SIC</strong>: la Superintendencia de Industria y
                Comercio es la autoridad de control en Colombia. El titular puede acudir a ella si
                considera que Wordy incumple sus obligaciones.
              </li>
            </ul>

            <Heading id="hd-deberes" level={3}>
              4.6 Deberes del responsable
            </Heading>
            <p>Wordy, como responsable del tratamiento, asume los siguientes compromisos:</p>
            <ul className="ml-6 list-disc space-y-2">
              <li>
                Garantizar al titular el ejercicio pleno y efectivo de sus derechos.
              </li>
              <li>
                Solicitar y conservar copia de la autorización otorgada por el titular.
              </li>
              <li>
                Informar debidamente al titular sobre la finalidad del tratamiento y los derechos
                que le asisten.
              </li>
              <li>
                Conservar la información bajo medidas de seguridad técnicas, administrativas y
                humanas que eviten su adulteración, pérdida, consulta, uso o acceso no autorizado
                (ver{' '}
                <a href="#hd-seguridad" className="font-medium text-primary hover:underline">
                  §4.8
                </a>
                ).
              </li>
              <li>
                Garantizar que la información sea veraz, completa, exacta, actualizada,
                comprobable y comprensible.
              </li>
              <li>
                Actualizar la información, comunicando oportunamente al encargado todas las
                novedades sobre los datos previamente suministrados.
              </li>
              <li>
                Rectificar la información cuando sea incorrecta y comunicarlo al encargado.
              </li>
              <li>
                Tramitar las consultas y reclamos formulados por los titulares en los términos
                señalados en la ley.
              </li>
              <li>
                Adoptar un manual interno de políticas y procedimientos para garantizar el
                adecuado cumplimiento de la ley.
              </li>
              <li>
                Informar a la autoridad de control cuando se presenten violaciones a los códigos
                de seguridad y existan riesgos en la administración de la información.
              </li>
              <li>
                Cumplir las instrucciones y requerimientos que imparta la Superintendencia de
                Industria y Comercio.
              </li>
            </ul>

            <Heading id="hd-mecanismos" level={3}>
              4.7 Mecanismos para ejercer derechos
            </Heading>
            <p>
              El titular puede ejercer cualquiera de los derechos descritos en{' '}
              <a href="#hd-derechos-titular" className="font-medium text-primary hover:underline">
                §4.5
              </a>{' '}
              a través de los siguientes canales:
            </p>
            <div className="my-4 overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Canal</th>
                    <th className="px-4 py-2.5">Cómo usarlo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Correo electrónico</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      <a
                        href="mailto:habeasdata@wordy.app"
                        className="text-primary hover:underline"
                      >
                        habeasdata@wordy.app
                      </a>{' '}
                      — indica en el asunto el tipo de solicitud (consulta, reclamo, supresión,
                      revocatoria).
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Dentro de la aplicación</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      Ajustes → Privacidad → descargar datos / eliminar cuenta.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Correspondencia física</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      [Dirección física del responsable], Bogotá D.C., Colombia.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              <strong>Requisitos de la solicitud</strong>: nombre completo del titular,
              identificación, correo asociado a la cuenta, descripción clara y concreta de los
              hechos, y los documentos que soporten la solicitud (cuando aplique).
            </p>
            <p>
              <strong>Plazos de respuesta</strong> (Ley 1581/2012, arts. 14 y 15):
            </p>
            <ul className="ml-6 list-disc space-y-2">
              <li>
                <strong>Consultas</strong>: máximo <strong>diez (10) días hábiles</strong> contados
                desde la fecha de recibo. Si no es posible atender en ese plazo, se informará al
                interesado, expresando los motivos y la fecha en que se atenderá (no superior a 5
                días hábiles adicionales).
              </li>
              <li>
                <strong>Reclamos</strong>: máximo <strong>quince (15) días hábiles</strong>{' '}
                contados desde el día siguiente al recibo. Si el reclamo está incompleto, se
                requerirá al interesado dentro de los cinco (5) días siguientes para que subsane.
                Si no es posible atender en quince días, se informará al interesado los motivos
                y la nueva fecha (no mayor a ocho días hábiles adicionales).
              </li>
            </ul>

            <Heading id="hd-seguridad" level={3}>
              4.8 Medidas de seguridad
            </Heading>
            <p>
              Wordy implementa medidas de seguridad técnicas, administrativas y humanas razonables
              para proteger los datos personales contra pérdida, acceso no autorizado, uso
              indebido, alteración o divulgación:
            </p>
            <div className="my-4 overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Tipo</th>
                    <th className="px-4 py-2.5">Medidas implementadas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Técnicas</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      <ul className="ml-4 list-disc space-y-1">
                        <li>Cifrado en tránsito mediante HTTPS / TLS 1.2 o superior.</li>
                        <li>
                          Contraseñas almacenadas con hash + salt usando algoritmos modernos
                          recomendados por OWASP.
                        </li>
                        <li>
                          Sesiones gestionadas con tokens bearer opacos rotables y revocables.
                        </li>
                        <li>
                          Aislamiento de credenciales mediante variables de entorno; nunca se
                          exponen en el código fuente.
                        </li>
                        <li>
                          Almacenamiento de archivos en object storage S3-compatible con URLs
                          firmadas y expiración.
                        </li>
                        <li>
                          Bases de datos con conexiones cifradas y respaldos automáticos por el
                          proveedor de infraestructura.
                        </li>
                      </ul>
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Administrativas</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      <ul className="ml-4 list-disc space-y-1">
                        <li>
                          Principio de <strong>mínimo privilegio</strong> en los accesos a bases
                          de datos y consolas administrativas.
                        </li>
                        <li>
                          Contratos de tratamiento de datos (DPA) con los encargados que tratan
                          datos por cuenta de Wordy.
                        </li>
                        <li>
                          Rotación periódica de credenciales sensibles (claves de API, tokens).
                        </li>
                        <li>
                          Logs de auditoría con retención de 90 días para detectar accesos
                          anómalos.
                        </li>
                      </ul>
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 align-top font-medium">Humanas</td>
                    <td className="px-4 py-2.5 align-top text-foreground/80">
                      <ul className="ml-4 list-disc space-y-1">
                        <li>
                          Capacitación al personal autorizado en buenas prácticas de manejo de
                          datos personales.
                        </li>
                        <li>
                          Compromisos de confidencialidad explícitos para cualquier persona con
                          acceso a información de usuarios.
                        </li>
                        <li>
                          Procedimiento documentado de respuesta a incidentes de seguridad.
                        </li>
                      </ul>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              En caso de <strong>violación a la seguridad de los datos</strong> que pueda afectar a
              los titulares, Wordy lo informará a la Superintendencia de Industria y Comercio y a
              los titulares afectados sin dilaciones indebidas, conforme al artículo 17 literal n)
              de la Ley 1581 de 2012.
            </p>

            <Heading id="hd-vigencia" level={3}>
              4.9 Vigencia y modificaciones
            </Heading>
            <p>
              Esta política de tratamiento de datos personales está vigente desde el{' '}
              <strong>{DOCUMENT_LAST_UPDATED}</strong>. Las bases de datos administradas por Wordy
              tienen una vigencia equivalente al tiempo necesario para cumplir las finalidades
              declaradas en{' '}
              <a href="#hd-finalidades" className="font-medium text-primary hover:underline">
                §4.4
              </a>{' '}
              o mientras la cuenta del titular permanezca activa.
            </p>
            <p>
              Cualquier modificación sustancial a esta política será comunicada al titular por
              alguno de los siguientes medios, con una antelación mínima de{' '}
              <strong>diez (10) días hábiles</strong> a su entrada en vigor:
            </p>
            <ul className="ml-6 list-disc space-y-2">
              <li>Correo electrónico al correo registrado en la cuenta.</li>
              <li>Aviso destacado al iniciar sesión en la aplicación.</li>
              <li>Publicación en esta página con la fecha de actualización modificada.</li>
            </ul>
            <p>
              Si la modificación implica cambios materiales en las finalidades del tratamiento, se
              solicitará nueva autorización al titular.
            </p>

            {/* ============================================================ */}
            {/* CUMPLIMIENTO                                                  */}
            {/* ============================================================ */}
            <Heading id="cumplimiento" level={2}>
              5. Cumplimiento
            </Heading>

            <Heading id="menores" level={3}>
              5.1 Menores de edad
            </Heading>
            <p>
              El Servicio está destinado a mayores de 13 años. Si descubrimos que un menor de esa
              edad ha creado una cuenta sin consentimiento parental verificable, procederemos a
              eliminarla y a borrar la información asociada.
            </p>

            <Heading id="cambios" level={3}>
              5.2 Cambios a estos términos
            </Heading>
            <p>
              Podemos actualizar estos Términos y la Política de Privacidad para reflejar mejoras
              del Servicio o cambios regulatorios. Cuando los cambios sean significativos te
              avisaremos por correo o mediante un aviso destacado en la aplicación con al menos 7
              días de antelación. La fecha de actualización siempre figura al inicio de este
              documento.
            </p>

            <Heading id="ley-aplicable" level={3}>
              5.3 Ley aplicable
            </Heading>
            <p>
              Estos Términos se rigen por las leyes de la República de Colombia. Cualquier
              controversia derivada de su interpretación o ejecución se someterá a la jurisdicción
              ordinaria de los jueces y tribunales competentes en Bogotá, salvo que la ley imponga
              otro fuero por motivos de protección al consumidor.
            </p>

            {/* ============================================================ */}
            {/* CONTACTO                                                      */}
            {/* ============================================================ */}
            <Heading id="contacto" level={2}>
              6. Contacto
            </Heading>
            <p>
              Para cualquier consulta, ejercicio de derechos o reporte relacionado con estos
              Términos o la Privacidad:
            </p>
            <div className="my-4 rounded-lg border border-border bg-card p-5">
              <div className="flex items-start gap-3">
                <Mail className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div className="min-w-0">
                  <div className="font-medium text-foreground">Equipo de Soporte de Wordy</div>
                  <a
                    href="mailto:soporte@wordy.app"
                    className="block break-all text-sm text-primary hover:underline"
                  >
                    soporte@wordy.app
                  </a>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Respondemos en menos de 48 horas hábiles.
                  </p>
                </div>
              </div>
            </div>

            {/* Footer del artículo */}
            <div className="mt-12 border-t border-border pt-6">
              <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Última actualización: <strong className="text-foreground">{DOCUMENT_LAST_UPDATED}</strong>
                </div>
                <Link href="/" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Volver a Wordy
                </Link>
              </div>
            </div>
          </div>
        </article>

        {/* TOC derecho (sticky) -------------------------------------------- */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto">
            <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <LinkIcon className="h-3.5 w-3.5" />
              En esta sección
            </div>
            {visibleChapter ? (
              <ul className="space-y-0.5 border-l border-border pl-3">
                {visibleChapter.items.map((item) => {
                  const isActive = activeId === item.id
                  return (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        className={`block rounded-sm py-1 pl-2 text-xs transition-colors ${
                          isActive
                            ? '-ml-[13px] border-l-2 border-primary pl-[10px] font-semibold text-primary'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {item.label}
                      </a>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">—</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
