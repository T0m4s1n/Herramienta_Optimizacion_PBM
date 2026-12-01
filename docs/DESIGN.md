# Diseño — Wordy (sistema visual y patrones de UI)

> Cómo se ve Wordy y cómo mantener la coherencia visual al crear o modificar pantallas.
> Arquitectura y flujos: [`ARCHITECTURE.md`](ARCHITECTURE.md). Datos y API: [`DATA.md`](DATA.md).
>
> Última revisión contra el código: 2026-12-01 (rama `main`, commit `437d79d`).

---

## Índice

1. [Identidad y principios](#1-identidad-y-principios)
2. [Stack de estilos](#2-stack-de-estilos)
3. [Tokens: color](#3-tokens-color)
4. [Tokens: tipografía](#4-tokens-tipografía)
5. [Espaciado, radios, sombras y capas (z-index)](#5-espaciado-radios-sombras-y-capas)
6. [Componentes y recetas de clases](#6-componentes-y-recetas-de-clases)
7. [Estilos del documento (lo que se imprime)](#7-estilos-del-documento)
8. [Layouts por zona de la app](#8-layouts-por-zona-de-la-app)
9. [El editor: anatomía visual](#9-el-editor-anatomía-visual)
10. [Movimiento y animación](#10-movimiento-y-animación)
11. [Iconografía e ilustración](#11-iconografía-e-ilustración)
12. [Accesibilidad y responsive](#12-accesibilidad-y-responsive)
13. [Idioma y tono del copy](#13-idioma-y-tono-del-copy)
14. [Reglas para nuevas pantallas (checklist)](#14-reglas-para-nuevas-pantallas)
15. [Deuda visual conocida](#15-deuda-visual-conocida)

---

## 1. Identidad y principios

- **Marca:** "Wordy". Logo = imagen `/wordy-logo.png` (`next/image`, 40×40 `rounded-xl object-contain`) + texto "Wordy" `text-xl font-bold tracking-tight` (o `font-black` en el sidebar). Favicons: `app/icon.png` y `app/apple-icon.png` (declarados en `metadata.icons` con `?v=2` para romper caché). El antiguo icono `Rocket` de lucide ya no se usa como logo.
- **Referente visual:** Microsoft Word / Fluent UI. El azul de acento `#185ABD` es el azul de Word y los neutros más usados (`#323130`, `#605E5C`, `#8A8886`, `#E1DFDD`, `#F3F3F3`, `#FAFAFA`) son la paleta neutral de Fluent. El editor imita la cinta (ribbon) y el lienzo de páginas de Word.
- **Principios:**
  1. Un solo color de acento (azul Wordy). Todo lo demás es neutro.
  2. Superficies blancas sobre fondos gris muy claro; bordes finos grises; sombras suaves y frías (tinte slate o azul).
  3. Jerarquía por peso tipográfico y etiquetas en MAYÚSCULAS con tracking amplio, no por color.
  4. Densidad tipo herramienta de productividad: textos de 10–14 px en chrome, contenido del documento en su tipografía académica real.
  5. Movimiento breve y funcional (≤ 220 ms en UI; framer-motion para entradas de página), siempre respetando `prefers-reduced-motion`.

---

## 2. Stack de estilos

| Pieza | Detalle |
|---|---|
| Tailwind CSS v4 | `@import "tailwindcss"` en `frontend/app/globals.css`; tokens expuestos con `@theme inline`. Sin `tailwind.config` |
| PostCSS | `@tailwindcss/postcss` (`frontend/postcss.config.mjs`) |
| Utilidades | `cn()` = `clsx` + `tailwind-merge` (`frontend/lib/utils.ts`) |
| Fuentes | `next/font/google` en `app/layout.tsx` (self-hosted en build) |
| Animación | framer-motion (entradas, paneles), keyframes CSS en `globals.css`, lottie-react (ilustraciones animadas), GSAP disponible como skill pero no como dependencia |
| Iconos | `lucide-react` (principal), `react-icons`, `simple-icons` (logos de marca: Google, GitHub) |
| Componentes | Propios (no hay librería tipo shadcn instalada aunque existe la skill). Formularios con react-hook-form + zod |
| Editor | Estilos de SuperDoc (`@superdoc-dev/react/style.css`) + overrides en `globals.css` y `frontend/lib/editor/wordySuperdocSelection.css` |

Convención: clases utilitarias inline con valores arbitrarios (`text-[#323130]`, `shadow-[…]`). Para patrones repetidos dentro de una página se declaran constantes (`cardClass`, `inputClass`, `sectionTitleClass`) al inicio del archivo.

---

## 3. Tokens: color

### 3.1 Variables CSS (`frontend/app/globals.css`)

| Token | Valor | Utilidad Tailwind | Uso |
|---|---|---|---|
| `--wordy-blue` / `--primary` / `--accent` | `#185ABD` | `bg-primary`, `text-primary`, `ring-primary`… | Acento único: CTAs, selección, foco, links activos |
| `--wordy-blue-hover` | `#124A9C` | (arbitrario) | Hover de botones primarios |
| `--wordy-blue-light` | `#E8F1FC` | | Fondos tintados, chips activos |
| `--wordy-blue-muted` | `#DCE8F7` | | Fondos de estado suave |
| `--wordy-blue-ring` | `#B8D4F5` | | Anillos de foco suaves |
| `--primary-foreground` / `--accent-foreground` | `#FFFFFF` | `text-primary-foreground` | Texto sobre azul |
| `--background` | `#F8FAFC` | `bg-background` | Fondo de `body` |
| `--foreground` | `#0F172A` | `text-foreground` | Texto base |
| `--muted` / `--muted-foreground` | `#F1F5F9` / `#64748B` | `bg-muted`, `text-muted-foreground` | Superficies secundarias / texto secundario |
| `--card` / `--card-foreground` | `#FFFFFF` / `#0F172A` | `bg-card` | Tarjetas |
| `--border` | `#E2E8F0` | `border-border` | Bordes por defecto |
| `--vue-dark` | `#1E3A5F` | `bg-vue-dark` | Panel oscuro de las pantallas de auth |
| `--vue-green` | = `--wordy-blue` | `bg-vue-green` | **Alias legado** (antes verde Vue). No usar en código nuevo |
| `--deluge-100…900` | `#E8F1FC, #DCE8F7, #C5DAF7, #7EB3E8, #185ABD, #124A9C, #0F2D52` | (vars) | Escala azul decorativa (fondos, `GranularBackground`) |

### 3.2 Neutros de uso real (frecuencia en el código)

| Hex | Rol |
|---|---|
| `#323130` | Texto principal en workspace/cuenta (Fluent "neutralPrimary") |
| `#605E5C` | Texto secundario, títulos de sección en mayúsculas |
| `#8A8886` | Placeholders, metadatos, etiquetas terciarias |
| `#D1D1D1` | Borde de tarjetas e inputs del workspace |
| `#D8D8D8`, `#E1DFDD` | Divisores del shell y del ribbon |
| `#E5E7EB`, `#E2E8F0` | Bordes del chrome del editor, popovers |
| `#FAFAFA`, `#F3F3F3`, `#F8FAFC`, `#F9FAFB` | Fondos de shell, lienzo, status bar, dock del chat |
| `#0F172A`, `#334155`, `#475569`, `#64748B`, `#94A3B8` | Escala slate del chrome del editor (títulos → iconos → etiquetas) |
| `#1A1A1A` / hover `#333333` | Botones oscuros del chat ("Aplicar cambios", enviar) |
| `#0F172A/92` | Fondo del toolbar flotante de IA sobre selección (oscuro translúcido) |

### 3.3 Colores semánticos

No hay tokens semánticos formales; se usa la paleta de Tailwind:
- Éxito: `emerald-*` / `green-*` (badges "Activo", guardado).
- Error: `red-*` (mensajes de error, bordes de input inválido, OTP inválido).
- Advertencia: `amber-*`.
- Resaltado de búsqueda: amarillo `rgba(250,204,21,.35)`; coincidencia activa naranja `rgba(251,146,60,.55)` + outline `#EA580C`.
- Chip "Nuevo"/beta del sidebar: `bg-[#EEE8FF] text-[#7556C8]` (lila, uso puntual).

---

## 4. Tokens: tipografía

### 4.1 Familias

| Familia | Variable | Utilidad | Uso |
|---|---|---|---|
| **Poppins** (300–900) | `--font-poppins` | `font-poppins`, `font-sans` | Toda la UI (`body` la usa por defecto) |
| **Source Serif 4** (400/600/700, normal + italic) | `--font-source-serif` | `font-serif` | Acentos editoriales: hero de landing, citas, zonas "documento" |
| Tipografías del documento | — | inline vía SuperDoc | Times New Roman, Calibri, Arial, Cambria, Georgia, Verdana, Helvetica, Courier New (ver §7) |
| `font-mono` | sistema | | Atajos `<kbd>`, secretos TOTP, códigos de respaldo |

### 4.2 Escala usada

| Clase | Uso típico |
|---|---|
| `text-[9.5px]`–`text-[10.5px]` | Encabezados de menús/popovers en MAYÚSCULAS, metadatos del sidebar, botones compactos del header del editor |
| `text-[11px]`, `text-xs` (12) | Etiquetas, chips, status bar, ayudas |
| `text-[13px]`–`text-sm` (14) | Cuerpo de UI, ítems de navegación (`text-[14px] font-medium`), inputs |
| `text-[15px]`, `text-base` | Título editable del documento, párrafos destacados |
| `text-lg`–`text-2xl` | Títulos de tarjetas / secciones de página |
| `text-[clamp(1.25rem,2.8vw,1.75rem)]` | Título de página del workspace (`FloatingWorkspacePageHeading`) |
| `text-3xl`–`text-4xl` | Hero de auth y landing |
| `text-[26px] font-black` | Wordmark en el sidebar |

Pesos: `font-bold` y `font-semibold` dominan; `font-medium` para navegación; `font-black` para el wordmark y micro-títulos en mayúsculas.

Patrón de **micro-título de sección** (muy usado):

```tsx
const sectionTitleClass =
  'mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#605E5C]'
```

Tracking: `tracking-tight` en titulares; `tracking-[0.12em]`/`[0.14em]`/`[0.2em]` en etiquetas en mayúsculas.

---

## 5. Espaciado, radios, sombras y capas

### 5.1 Radios

| Clase | Uso |
|---|---|
| `rounded-md` | Botones compactos del editor, items de menú, botones primarios del workspace |
| `rounded-lg` | Popovers, dropdowns, botones del chat |
| `rounded-xl` | **Por defecto**: tarjetas, inputs, botones de formulario, logo, toolbar flotante |
| `rounded-2xl` | Chat flotante, composer, QR del 2FA, iconos destacados |
| `rounded-full` | Avatares, pills, botón "volver", progress bars |
| `rounded-none` | Chrome del editor (header, ribbon, status bar, dock): **sin esquinas** para que los menús no se corten |

### 5.2 Sombras

| Sombra | Uso |
|---|---|
| `shadow-[0_6px_18px_-14px_rgba(15,23,42,0.2)]` | Reposo de tarjetas del workspace |
| `shadow-[0_12px_28px_-16px_rgba(24,90,189,0.12)]` | Hover de tarjetas (tinte azul) |
| `shadow-[0_1px_0_rgba(15,23,42,0.06)]` | Línea inferior del header del editor |
| `shadow-sm` | Botones, inputs, chips |
| `shadow-lg` / `shadow-xl` | Toolbar flotante, dropdowns |
| `shadow-2xl` | Modales |
| `.editor-navbar` | `0 18px 44px -28px rgba(15,23,42,.55), 0 2px 12px rgba(15,23,42,.08)` |
| Pill activo del nav rail | `0 8px 16px rgba(24,90,189,.32)` (+ hover `.42`) |

### 5.3 Espaciado

Escala de Tailwind. Tarjetas `p-5 sm:p-6`; inputs `px-4 py-2.5`; botones primarios `px-4 py-2`/`py-2.5` (workspace) o `px-6 py-3` (auth/landing); separación vertical entre bloques `space-y-4`–`space-y-6`; encabezado de página `mb-6 sm:mb-8`. Separación de párrafos dentro del documento: variable `--wordy-paragraph-gap` (default `0.75rem`; tamaños S/M/L/XL = 0.25/0.5/1/1.5 rem en `lib/editor/paperSizes.ts`).

### 5.4 Capas (z-index) — escala vigente

| z | Elemento |
|---|---|
| `z-[200]` | Modales del header del editor, menú flotante de la status bar |
| `z-[100]`–`z-[130]` | Overlays/popovers puntuales (selección IA, composer) |
| `z-[60]`, `z-[70]` | Elementos flotantes sobre paneles |
| `z-50` | Dropdowns del header (exportar, compartir, opciones) |
| `z-[45]` | **Header del editor** (`.editor-workspace-chrome`, `sticky top-0`) |
| `z-40` | Dock del chat, panel lateral derecho, status bar |
| `z-30` | Overlay móvil (`bg-black/40`), botones flotantes del shell en móvil |
| `z-25` | Capa de numeración de páginas (`.wordy-page-numbers-layer`) |
| `z-20` | Lienzo del editor |
| `z-10`, `z-0` | Contenido local (tarjetas, decoraciones) |

Regla: un elemento nuevo debe encajar en esta escala; no inventar valores intermedios sin documentarlos aquí.

---

## 6. Componentes y recetas de clases

### 6.1 Botones

```tsx
// Primario (workspace / editor)
'inline-flex items-center gap-2 rounded-md bg-[#185ABD] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#124a9c] disabled:opacity-50'

// Primario grande (auth / landing)
'rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground'

// Secundario / tintado
'rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-xs font-bold text-primary'

// Ghost de icono (chrome del editor)
'rounded-md p-1.5 text-[#475569] transition hover:bg-[#F1F5F9] hover:text-[#0F172A]'

// Oscuro (acciones del chat: Aplicar cambios / enviar)
'inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#333333]'
```

Estados de carga: icono `Loader2` con `animate-spin` dentro del botón y `disabled`.

### 6.2 Tarjetas e inputs (workspace / cuenta)

```tsx
const cardClass =
  'rounded-xl border border-[#D1D1D1] bg-white p-5 sm:p-6 shadow-[0_6px_18px_-14px_rgba(15,23,42,0.2)] transition-[box-shadow,border-color] hover:border-primary/25 hover:shadow-[0_12px_28px_-16px_rgba(24,90,189,0.12)]'

const inputClass =
  'w-full rounded-xl border border-[#D1D1D1] bg-white px-4 py-2.5 text-sm text-[#323130] placeholder:text-[#8A8886] focus:outline-none focus:ring-2 focus:ring-[#185ABD]/35'
```

Variante minimalista (auth): `.input-minimalist` (solo borde inferior `border-b-2 border-slate-200`, foco `border-primary`).

### 6.3 Menús y popovers

`absolute right-0 top-[calc(100%+4px)] z-50 w-[200px] rounded-lg border border-[#E5E7EB] bg-white p-1 shadow-xl`; encabezado `text-[9.5px] font-bold uppercase tracking-wide text-[#94A3B8]`; ítems `flex w-full items-center gap-2.5 rounded px-2 py-1.5 text-xs text-[#334155] hover:bg-[#F1F5F9]`.

### 6.4 Modales

Overlay `fixed inset-0 z-[200] … bg-black/30 backdrop-blur-sm`; caja `relative z-10 w-full max-w-lg rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-2xl`.

### 6.5 Atajos de teclado

`<kbd className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded border border-[#D1D1D1] bg-[#F5F5F5] px-1 font-mono text-[10px] text-[#323130] shadow-[0_1px_0_#C8C8C8]">`.

### 6.6 Componentes compartidos

| Componente | Archivo | Notas |
|---|---|---|
| `AuthSplitLayout` | `components/auth/AuthSplitLayout.tsx` | Layout de dos columnas de auth (ver §8.2). Props `eyebrow`, `title`, `description` |
| `LoginSplitShell` | `components/auth/LoginSplitShell.tsx` | Mismo layout exacto que `/login` (alto de pantalla fijo, `h-screen overflow-hidden`, padding `px-8 py-6`). Usado por `/login/offer-2fa`; preferirlo para pantallas nuevas del flujo de login |
| `OtpInput` | `components/auth/OtpInput.tsx` | 6 cajas, auto-focus, pegar distribuye dígitos, `onComplete` |
| `TwoFactorEnrollWizard` + `TwoFactorEnrollStepper` | `components/auth/` | Wizard 2FA con stepper visual |
| `BackupCodesPanel` | `components/auth/BackupCodesPanel.tsx` | Grid de códigos mono, copiar / descargar .txt |
| `FloatingWorkspacePageHeading` | `components/FloatingWorkspacePageHeading.tsx` | Botón volver circular + H1. **`backHref` es obligatorio** |
| `ProyectosShell` | `components/ProyectosShell.tsx` | Sidebar + chrome del workspace |
| `UserProfileMenu` | `components/UserProfileMenu.tsx` | Avatar + menú de cuenta |
| `Header` | `components/Header.tsx` | Navbar pública (landing, explore) |
| `GranularBackground` | `components/GranularBackground.tsx` | Fondo animado de partículas/grano para paneles oscuros |
| `WordTemplatePicker` | `components/WordTemplatePicker.tsx` | Galería de plantillas tipo "Nuevo documento" de Word |
| `PlannedSectionsEditor` | `components/PlannedSectionsEditor.tsx` | Lista ordenable (dnd-kit) de secciones + mínimo de párrafos |
| `ProjectCreationStepper` | `components/project-creation/` | Stepper del wizard (Requisitos → Estilos → Generación) |
| `ThesisCoverStyleEditor` | `components/project-creation/` | Editor de campos de portada con indicador "sugerido por IA" |
| `PrepareDocumentSvg`, `PreparePhaseChip` | `components/prepare/` | Hoja animada y chips de fase en `/preparing` |
| Editor: `EditorWorkspaceHeader`, `EditorSuperDocRibbon`, `EditorWorkspaceNavRail`, `EditorStatusBar`, `EditorSectionsPanel`, `EditorSearchPanel`, `EditorReferencesPanel`, `EditorChangeHistoryPanel`, `EditorSelectionAIToolbar`, `EditorRibbonColorPicker`, `EditorDocumentCanvas`, `EditorDocumentLoader` | `components/editor/` | Ver §9 |
| IA: `EditorAIChatPanel`, `ChatAssistantMarkdown`, `DocumentAnalysisPanel` | `components/ai/` | |

---

## 7. Estilos del documento

Lo que el usuario ve **dentro** de la hoja y lo que sale en el .docx. Fuente de verdad: `backend/projects/document_formats.py` (spec) + `frontend/lib/editor/documentFormatSpec.ts` y `applyDocumentFormatToSuperdoc.ts` (aplicación en SuperDoc).

### 7.1 Formatos académicos

**APA 7** (default de tesis, informe, carta, blank)
- Página: márgenes 2.54 cm en los cuatro lados; número de página arriba-derecha.
- Cuerpo: Times New Roman 12 (permitidas: TNR, Calibri, Arial, Georgia); interlineado 2.0; alineación izquierda; sangría de primera línea 1.27 cm; 0 pt después.
- Encabezados (todos 12 pt): N1 centrado negrita · N2 izquierda negrita · N3 izquierda negrita cursiva · N4 sangrado negrita con punto final · N5 sangrado negrita cursiva con punto final.
- Portada: centrada, título en la mitad superior, negrita, sin running head.
- Citas: `(Apellido, Año)`, `(García et al., 2023, p. 45)`; et al. desde 3 autores. Lista "Referencias", alfabética, sangría francesa 1.27 cm.

**IEEE** (default de propuesta y memo)
- Márgenes 1.9 / 2.54 / 1.45 / 1.45 cm (sup/inf/izq/der); número abajo-centro.
- Times New Roman 10; interlineado 1.0; justificado; sangría 0.5 cm.
- Encabezados: N1 centrado negrita MAYÚSCULAS con numeral romano · N2 cursiva con letra · N3 cursiva con número, sangrado.
- Citas `[N]`; "References" en orden de aparición, numeradas.

**MLA 9** (default de wiki)
- Márgenes 2.54; número arriba-derecha precedido del apellido del autor.
- TNR 12; interlineado 2.0; izquierda; sangría 1.27.
- Encabezados: N1 centrado negrita · N2 izquierda negrita · N3 cursiva.
- Sin portada separada (encabezado en primera página). Citas `(Apellido página)`; "Works Cited" alfabético.

**Chicago Author-Date**
- Márgenes 2.54; número arriba-derecha, omitido en la primera página.
- TNR 12; interlineado 2.0; izquierda; sangría 1.27. Encabezados como MLA.
- Portada centrada en el tercio superior. Citas `(Apellido Año, página)`; et al. desde 4; "Bibliografía" alfabética.

**Vancouver**
- Márgenes 2.54; número abajo-centro.
- TNR 12 (o Arial); interlineado 1.5; justificado; sin sangría; 6 pt después.
- Encabezados: N1 izquierda negrita · N2 izquierda negrita cursiva.
- Citas `(N)` o superíndice; "Referencias" numeradas por orden de aparición.

Los usuarios (o el chat con `apply_style_profile`) pueden sobrescribir fuente, tamaño, interlineado y margen vía `documentFormatOverrides` (ver `DATA.md §4.5`).

### 7.2 Perfil tipográfico por plantilla (defaults de prepare)

| Plantilla | Cuerpo | Interlineado | Encabezados | Espaciado de párrafo |
|---|---|---|---|---|
| thesis | Times New Roman 12 | 1.5 | Times New Roman | 6 pt |
| memo, carta | Calibri 11 | 1.15 | Calibri | — |
| resto | Calibri 11 | 1.5 | Calibri | — |

En el modo extensivo la IA elige el perfil (`set_document_style_profile`) con estas guías: tesis/informe académico → TNR 12 / 1.5; memo/carta formal corta → Calibri o Arial 11 / 1.15; propuesta → Cambria o Calibri 11–12; máx. 2 familias; solo fuentes de la whitelist del formato. Cuerpo de tesis/informe justificado.

### 7.3 Portadas

- **`thesis_ucc`** (tesis): Times New Roman 12, todo centrado, sin listas; bloques: TÍTULO EN MAYÚSCULAS → espacio → AUTOR 1 / AUTOR 2 en mayúsculas → espacio → "Asesor: Nombre" en caja normal → espacio → UNIVERSIDAD / FACULTAD / PROGRAMA / CIUDAD en mayúsculas → año. Espaciados antes de párrafo de referencia: 0, 120, 0, 0, 96, 0, 120 pt (`THESIS_COVER_PARAGRAPH_STYLES`). Nunca placeholders ("NOMBRE DEL ESTUDIANTE", "[Título]"): si no hay dato, la línea no se renderiza.
- **`report_simple`** (informe y propuesta, en la sección `RESUMEN`): Calibri 12 centrado; título en mayúsculas, espacio de 72 pt, autor, fecha/año.
- **`freeform`**: la IA redacta la portada en markdown centrado.

En el paso `/projects/<id>/styles` los campos sugeridos por IA (confianza < 1) se marcan visualmente para que el usuario los confirme.

### 7.4 Contenido generado por IA

- Subapartados con `###` (nivel 3 dentro de la sección; el `##` es el título de sección).
- Tablas GFM; imágenes como figura con pie en cursiva `*Fuente / descripción*`; diagramas Mermaid renderizados a SVG (nunca código visible).
- Citas en texto según el formato activo; bibliografía en el panel de Referencias y en la sección final.

### 7.5 Página y lienzo

- Tamaños de papel (`lib/editor/paperSizes.ts`): **Carta** 816 × 1056 px, **Oficio** 816 × 1344 px; márgenes de pantalla 96 px (1 in). Separación entre páginas `PAGE_GAP_PX = 40`.
- Número de página: overlay en pantalla (capa z-25) y campo PAGE real en el .docx exportado, con posición/prefijo según formato.
- Marcas de formato opcionales estilo Word: `¶` al final de cada bloque (clase `.wordy-format-marks`).
- Selección de texto en azul (`wordySuperdocSelection.css`); sin UI nativa de comentarios de SuperDoc (oculta por CSS y por `modules.comments=false`).

---

## 8. Layouts por zona de la app

### 8.1 Público (landing `/`, `/explore`, `/legal`)

- `Header` global fijo (solo aquí; `ClientLayout` lo oculta en auth y workspace). `main` con `pt-20`.
- Landing (`app/page.tsx`): hero con titulares grandes (Poppins bold + acentos Source Serif), blobs decorativos `bg-primary/[0.06] blur-[90px]`, utilidades `.bg-noise` y `.grid-paper-bg` (cuadrícula de papel milimetrado azulada).
- `/legal`: documento largo con su propio header sticky y breadcrumb estilo GitHub Docs (`LegalPage.tsx`).

### 8.2 Autenticación (`/login`, `/register`, `/login/verify`, `/login/recover`, `/login/offer-2fa`, `/forgot-password`, `/reset-password`, `/auth/*`)

Patrón `AuthSplitLayout` / `LoginSplitShell` (este último replica `/login` y lo usa `/login/offer-2fa`):
- Columna izquierda blanca (100 % en móvil; 35 % en `lg`, 30 % en `xl`), padding `p-8 lg:p-12`, logo arriba (`mb-16`), formulario centrado `max-w-sm`.
- Columna derecha (`lg+`): `bg-vue-dark` (#1E3A5F) con `GranularBackground`, eyebrow en mayúsculas `text-white/60 tracking-[0.2em]`, título `text-4xl font-bold text-white`, descripción `text-lg text-white/70`, pie con copyright y enlaces legales `text-white/30`.
- Entradas con framer-motion (fade + `y: 12→0`, delays escalonados 0.05–0.35 s).
- reCAPTCHA en login y registro. Botones de Google/GitHub con iconos de `simple-icons`.

### 8.3 Workspace (`/projects…`, `/account…`, `/help`, `/support`)

- `ProyectosShell`: `min-h-screen bg-[#FAFAFA]`; sidebar a la izquierda con borde `#D8D8D8`, wordmark `text-[26px] font-black`, ítems `rounded-xl px-3 py-2 text-[14px] font-medium text-[#323130] hover:bg-white` con icono lucide 18 px `text-[#5f5f5f]` stroke 1.9; bloque inferior con progreso de proyectos en creación (barras `h-1.5 rounded-full bg-slate-200`). En móvil el sidebar es un drawer con botón flotante `fixed left-3 top-2 z-30`.
- Páginas internas: `FloatingWorkspacePageHeading` + contenido en tarjetas (`cardClass`) con micro-títulos en mayúsculas.
- `/account/*`: misma receta de tarjetas; `/account/security` muestra estado de 2FA con badges y el wizard.
- Wizard de creación (`/projects/new` → `requirements` → `styles` → `preparing`): `ProjectCreationStepper` arriba; `/preparing` muestra la hoja SVG animada (`PrepareDocumentSvg`, líneas con `.prepare-doc-line-shimmer`), chips de fase y progreso.
- Dashboard `/projects`: tarjetas de proyecto con estado (`requirements_pending | draft | review | ready`), archivado local, acceso a plantillas.

### 8.4 Editor (`/projects/<id>/edit`)

Ver §9.

---

## 9. El editor: anatomía visual

```
┌──────────────────────────────────────────────────────────────────────────┐
│ EditorWorkspaceHeader  (sticky top-0, z-[45], bg-white, h-11/12)         │
│  ← volver · título editable · estado de guardado · exportar ▾ · cuenta   │
│ EditorSuperDocRibbon   (cinta tipo Word: fuente, tamaño, estilos,        │
│                         alineación, listas, color, insertar, formato)    │
├────┬───────────────┬───────────────────────────────────────┬────────────┤
│Nav │ Panel lateral │  Lienzo (EditorDocumentCanvas)        │ Chat IA    │
│rail│ (secciones,   │  fondo gris, páginas blancas de       │ (dock z-40,│
│    │ buscar, refs, │  816 px con sombra, numeración        │ bg #F9FAFB,│
│    │ historial,    │  de página, toolbar flotante de IA    │ redimensio-│
│    │ análisis)     │  sobre la selección                   │ nable)     │
├────┴───────────────┴───────────────────────────────────────┴────────────┤
│ EditorStatusBar (z-40, bg #F8FAFC, text-xs): selector de sección activa, │
│ "Página X de Y", "N palabras" (es-CO), idioma, zoom (− / % / +)          │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Chrome sin esquinas** (`.editor-workspace-chrome`, `rounded-none`) y con `overflow-visible` para que los dropdowns no se recorten.
- **Nav rail** (`.editor-navbar`): columna de iconos 74×56 (compacto 40×48) con un "pill" azul degradado (`.editor-navbar__gooey`, `linear-gradient(135deg,#1a66c4,#185abd)`) que se desplaza al ítem activo; etiqueta flotante a la derecha en hover (`rgba(255,255,255,.94)` + blur, texto azul 0.72 rem bold).
- **Toolbar de IA sobre selección**: oscuro translúcido (`bg-[#0F172A]/92 backdrop-blur-md border-slate-600/50 rounded-xl`), animación `.wordy-toolbar-pop`; acciones Mejorar / Acortar / Expandir / Corregir / Traducir / Personalizada; panel "Texto sugerido" con scroll fino (`.wordy-suggestion-scroll`) y degradado inferior; botón aceptar azul.
- **Composer Ctrl+K**: mismo lenguaje, animación `.wordy-composer-pop` (entra desde arriba).
- **Chat**: burbujas y markdown (`ChatAssistantMarkdown`) con cursor parpadeante `▋` mientras hace stream; chips de herramientas ejecutadas; botón oscuro "Aplicar cambios"; input `rounded-2xl border-[#E5E5E5]` que gana sombra en foco. Puede ir acoplado (sin bordes) o flotante (`rounded-2xl`).
- **Buscar/Reemplazar**: resaltado con CSS Custom Highlight API (inyectado en runtime porque Lightning CSS no parsea `::highlight()`), fallback `<mark>`.
- **Indicadores de estado**: guardando/guardado/error en el header; pill de estado de IA ("Conectando", "IA escribiendo") con `.wordy-status-fade-in`.
- Responsive: `useEditorViewportWide` decide si los paneles son columnas o drawers (`max-md:fixed … w-[min(100%,360px)]` + overlay `z-30`).

---

## 10. Movimiento y animación

| Animación | Definición | Uso |
|---|---|---|
| Entradas de página | framer-motion `opacity 0→1`, `y 12/20→0`, delays 0.05–0.35 s | Auth, landing, tarjetas |
| `wordy-toolbar-pop` | 140 ms `cubic-bezier(0.22,1,0.36,1)`, `translateY(4px) scale(.96)` → reposo | Toolbar de selección |
| `wordy-composer-pop` | 160 ms, desde `translateY(-6px) scale(.97)` | Composer Ctrl+K |
| `wordy-toolbar-button-active` | 1.6 s pulso de fondo | Botón de la acción IA en curso |
| `wordy-status-fade-in` | 180 ms ease-out | Pills de estado |
| `chat-cursor-blink` | 0.85 s | Cursor de stream del chat |
| `prepare-doc-line-shimmer` | 1.1 s lineal (stroke-dash) | Hoja animada de `/preparing` |
| Nav rail | color/transform 90 ms; etiqueta 220 ms | Rail del editor |
| Paneles laterales | `EditorSidePanelAnimate` / `useChatPanelAnimation` (`CHAT_PANEL_ANIMATION_MS`) | Abrir/cerrar paneles |
| Scroll | `html { scroll-behavior: smooth }` | Navegación a secciones |

**Todas** estas animaciones tienen su bloque `@media (prefers-reduced-motion: reduce)` que las desactiva. Cualquier animación nueva debe hacer lo mismo.

---

## 11. Iconografía e ilustración

- **lucide-react** es la familia por defecto: tamaño 16–18 px en navegación (`h-4 w-4`, `h-[18px] w-[18px]`), `strokeWidth` 1.9–2.25. Iconos habituales: `Loader2` (carga), `ChevronLeft/Right`, `Shield`/`KeyRound` (seguridad), `Wand2` (autocompletar con IA), `Copy`/`Download`, `User`.
- **simple-icons** para logos de terceros (Google, GitHub) en botones OAuth.
- **react-icons** de forma puntual.
- Ilustraciones: lottie-react (animaciones), `PrepareDocumentSvg` (SVG propio), `GranularBackground` (canvas/partículas en paneles oscuros), utilidades `.bg-noise` y `.grid-paper-bg`.

---

## 12. Accesibilidad y responsive

- Foco visible: `focus:ring-2 focus:ring-[#185ABD]/35` en inputs; `focus-visible` en el nav rail; botones de icono con `aria-label`.
- Respeto de `prefers-reduced-motion` en todas las animaciones CSS.
- `html lang="es"`.
- Breakpoints de Tailwind (`sm` 640, `md` 768, `lg` 1024, `xl` 1280). Patrones: auth de una columna < `lg`; sidebar del workspace como drawer < `md`; paneles del editor como drawers < `md`.
- Resultado de la última auditoría (wiki "Resultados de pruebas"): Lighthouse Accessibility **86/100** y el caso TC-A11Y-01 quedó con observaciones; TC-W3C-02 también. Tenerlo en cuenta al tocar contraste y semántica.

---

## 13. Idioma y tono del copy

- La **interfaz está en español** (neutro con algunos rasgos rioplatenses en textos antiguos, p. ej. "Elegí"). Preferir español neutro en textos nuevos.
- Las **rutas están en inglés** (`/projects`, `/account`); las rutas en español redirigen.
- Prompts al modelo mayormente en inglés pero exigen salida en español; el chat responde siempre en español.
- Mensajes de error del backend llegan en inglés (`error.message`); la UI suele mapear `error.code` a textos propios en español.
- Tono: directo, de herramienta profesional ("Verificando sesión…", "Completando 5 secciones (5 en paralelo)…"). Sin emojis en la UI de producto.

---

## 14. Reglas para nuevas pantallas

1. Usa `bg-primary` / `#185ABD` como **único** acento; hover `#124A9C`. No introduzcas otro color de marca.
2. Texto: `#323130` principal, `#605E5C` secundario, `#8A8886` terciario (workspace); escala slate en el chrome del editor.
3. Tarjetas e inputs: copia `cardClass` / `inputClass` (§6.2). Radio por defecto `rounded-xl`.
4. Títulos de bloque: micro-título en MAYÚSCULAS `text-xs font-bold tracking-[0.12em] text-[#605E5C]`.
5. Páginas del workspace: empieza con `FloatingWorkspacePageHeading` (con `backHref`).
6. Pantallas de auth: usa `AuthSplitLayout`.
7. Respeta la escala de z-index (§5.4).
8. Animaciones ≤ 220 ms en UI, con `prefers-reduced-motion`.
9. Iconos lucide 16–18 px.
10. Componentes cliente con `'use client'`; si dependen de sesión, espera `sessionReady`.
11. Copy en español; rutas con los helpers de `frontend/lib/routes.ts`.
12. Si la pantalla muestra contenido del documento, usa la tipografía del formato académico, no Poppins.

---

## 15. Deuda visual conocida

- Las pantallas de 2FA (`/login/verify`, `/login/recover`, `/account/security`, `OtpInput`, `TwoFactorEnrollWizard`, `BackupCodesPanel`) tienen estilos provisionales pendientes de alinear con el resto (tarea "Estilos del flujo 2FA" en `PLANNING_PROXIMAS_TAREAS.md`).
- Conviven dos escalas de grises (Fluent `#323130…` en workspace y slate `#0F172A…` en el editor). No mezclar ambas en un mismo componente.
- Tokens legados `--vue-green` / `bg-vue-green` (hoy azul) siguen en uso en algunos componentes; no usarlos en código nuevo.
- Muchos colores están como hex arbitrarios en lugar de tokens; si se crea un token nuevo, documentarlo aquí y en `globals.css`.
- Accesibilidad 86/100 y observaciones W3C pendientes (ver §12).
- La tarea "Header del editor (z-index)" del planning: el header ya es `sticky top-0 z-[45]`; verificar el caso concreto reportado antes de cambiar la escala.
