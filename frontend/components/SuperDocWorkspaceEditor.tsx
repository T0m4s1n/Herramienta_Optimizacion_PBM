'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import SuperDocEditor from '@superdoc-dev/react'
import '@superdoc-dev/react/style.css'
import '@/lib/editor/wordySuperdocSelection.css'
import { BlankDOCX, getFileObject, SuperDoc } from 'superdoc'

import { isSubstantivePmJson, pmPlainTextLength } from '@/lib/editor-v2/documentContent'
import { editorDebugLog } from '@/lib/editor-v2/editorDebug'
import {
  hydrateSuperdocMedia,
  seedMediaOnEditor,
  startImageSrcObserver,
  type SuperdocMediaMap,
} from '@/lib/editor/superdocImageMedia'
import { enableSuperdocNativeSelection } from '@/lib/editor/enableSuperdocNativeSelection'
import { WORDY_SUPERDOC_MODULES } from '@/lib/editor/wordySuperdocConfig'

export type SuperDocWorkspaceEditorProps = {
  editorKey: number
  markdown?: string
  jsonOverride?: Record<string, unknown> | null
  contained?: boolean
  hideToolbar?: boolean
  className?: string
  /** Hook oficial de SuperDoc para subir imágenes pegadas/insertadas. Si se
   *  omite, SuperDoc usa su handler interno que convierte la imagen a
   *  `data:` URL y la guarda en memoria (no persiste tras recargar). */
  handleImageUpload?: (file: File) => Promise<string>
  /** Mapa `word/media/...` → URL del proxy; debe aplicarse antes del primer render. */
  initialMedia?: SuperdocMediaMap
  /** Módulos SuperDoc; por defecto desactiva comentarios nativos. */
  modules?: typeof WORDY_SUPERDOC_MODULES
  onReady?: (sd: InstanceType<typeof SuperDoc>) => void
  onEditorUpdate?: () => void
}

export type SuperDocWorkspaceHandle = {
  getInstance: () => InstanceType<typeof SuperDoc> | null
}

/**
 * SuperDoc solo aplica `config.markdown` al crear un doc vacío (sin `document` File).
 * Si pasamos `document: blank.docx` + `markdown`, el markdown se ignora → editor vacío.
 */
export const SuperDocWorkspaceEditor = forwardRef<SuperDocWorkspaceHandle, SuperDocWorkspaceEditorProps>(
  function SuperDocWorkspaceEditor(
    {
      editorKey,
      markdown,
      jsonOverride,
      contained = true,
      hideToolbar = false,
      className,
      handleImageUpload,
      initialMedia,
      modules = WORDY_SUPERDOC_MODULES,
      onReady,
      onEditorUpdate,
    },
    ref
  ) {
    const [blankFile, setBlankFile] = useState<File | null>(null)
    const [loadError, setLoadError] = useState<string | null>(null)
    const innerRef = useRef<{ getInstance: () => InstanceType<typeof SuperDoc> | null } | null>(null)
    const initialMediaRef = useRef(initialMedia)
    initialMediaRef.current = initialMedia

    useImperativeHandle(ref, () => ({
      getInstance: () => innerRef.current?.getInstance() ?? null,
    }))

    const useJson = isSubstantivePmJson(jsonOverride ?? undefined)
    const useMarkdown = !useJson && typeof markdown === 'string' && markdown.trim().length > 0
    /** Con markdown no pasamos `document`: SuperDoc crea blank.docx interno y aplica el markdown. */
    const needsBlankFile = !useMarkdown

    useEffect(() => {
      if (!needsBlankFile) return
      let cancelled = false
      setLoadError(null)
      getFileObject(BlankDOCX, 'blank.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
        .then((f) => {
          if (!cancelled) setBlankFile(f)
        })
        .catch((e: unknown) => {
          if (!cancelled) setLoadError(e instanceof Error ? e.message : 'No se pudo cargar la plantilla')
        })
      return () => {
        cancelled = true
      }
    }, [needsBlankFile])

    useEffect(() => {
      editorDebugLog('SuperDocWorkspaceEditor', {
        editorKey,
        useJson,
        useMarkdown,
        needsBlankFile,
        passesDocumentProp: needsBlankFile && !!blankFile,
        markdownChars: markdown?.length ?? 0,
        pmTextChars: jsonOverride ? pmPlainTextLength(jsonOverride) : 0,
      })
    }, [editorKey, useJson, useMarkdown, needsBlankFile, blankFile, markdown, jsonOverride])

    useEffect(() => {
      let disconnectObserver: (() => void) | undefined
      const timer = window.setTimeout(() => {
        const shell = document.querySelector('.editor-superdoc-shell')
        if (shell instanceof HTMLElement) {
          // The getter reads initialMediaRef.current which is always current,
          // so we don't need to recreate the observer when initialMedia changes.
          disconnectObserver = startImageSrcObserver(shell, () => initialMediaRef.current ?? {})
        }
      }, 0)
      return () => {
        window.clearTimeout(timer)
        disconnectObserver?.()
      }
      // editorKey drives reconnection. initialMedia is included to satisfy
      // the deps size constraint; the ref getter ensures the observer always
      // reads the latest map, so recreating on media changes is harmless.
    }, [editorKey, initialMedia])

    if (loadError) {
      return <p className="p-4 text-sm text-red-600">SuperDoc: {loadError}</p>
    }
    if (needsBlankFile && !blankFile) {
      return <p className="p-4 text-sm text-slate-500">Cargando motor de documento…</p>
    }

    return (
      <SuperDocEditor
        key={editorKey}
        ref={innerRef}
        className={className}
        {...(needsBlankFile && blankFile ? { document: blankFile } : {})}
        contained={contained}
        hideToolbar={hideToolbar}
        modules={modules}
        {...(handleImageUpload ? { handleImageUpload } : {})}
        {...(useJson && jsonOverride ? { jsonOverride } : {})}
        {...(useMarkdown ? { markdown } : {})}
        onEditorCreate={(ev) => {
          seedMediaOnEditor(ev.editor, initialMediaRef.current ?? {})
        }}
        onReady={(ev) => {
          const inst = ev.superdoc
          const ed = inst?.activeEditor as { getText?: () => string } | null | undefined
          let editorTextLen = 0
          try {
            editorTextLen = typeof ed?.getText === 'function' ? (ed.getText() ?? '').length : 0
          } catch {
            editorTextLen = -1
          }
          editorDebugLog('SuperDoc.onReady', {
            editorKey,
            useJson,
            useMarkdown,
            needsBlankFile,
            editorTextLen,
            hasActiveEditor: !!ed,
          })
          hydrateSuperdocMedia(inst, initialMediaRef.current ?? {})
          window.setTimeout(() => enableSuperdocNativeSelection(), 500)
          onReady?.(inst)
        }}
        onContentError={(ev) => {
          editorDebugLog('SuperDoc.onContentError', {
            editorKey,
            message: ev.error?.message ?? String(ev.error),
          })
        }}
        onEditorUpdate={() => {
          onEditorUpdate?.()
        }}
      />
    )
  }
)
