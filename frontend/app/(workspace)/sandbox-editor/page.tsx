'use client'

import Link from 'next/link'
import { useCallback, useRef, useState } from 'react'
import { SuperDocWorkspaceEditor, type SuperDocWorkspaceHandle } from '@/components/SuperDocWorkspaceEditor'

export default function SandboxEditorPage() {
  const ref = useRef<SuperDocWorkspaceHandle | null>(null)
  const [key, setKey] = useState(0)
  const [log, setLog] = useState('')

  const tryExport = useCallback(async () => {
    const inst = ref.current?.getInstance()
    if (!inst) {
      setLog('SuperDoc aún no listo')
      return
    }
    try {
      const blob = (await inst.export({ triggerDownload: false })) as Blob | void
      if (blob instanceof Blob) {
        setLog(`Blob docx: ${blob.size} bytes, type=${blob.type}`)
      } else {
        setLog('export() no devolvió Blob')
      }
    } catch (e) {
      setLog(e instanceof Error ? e.message : String(e))
    }
  }, [ref])

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] p-4">
      <div className="mb-3 flex items-center gap-3">
        <Link href="/proyectos" className="text-sm text-[#185ABD] underline">
          Volver
        </Link>
        <h1 className="text-lg font-semibold text-slate-800">Sandbox SuperDoc (POC)</h1>
        <button
          type="button"
          className="rounded border border-slate-300 bg-white px-3 py-1 text-sm"
          onClick={() => setKey((k) => k + 1)}
        >
          Remontar editor
        </button>
        <button
          type="button"
          className="rounded bg-[#185ABD] px-3 py-1 text-sm text-white"
          onClick={() => void tryExport()}
        >
          Probar export (blob)
        </button>
      </div>
      {log ? <p className="mb-2 text-xs text-slate-600">{log}</p> : null}
      <div className="min-h-[70vh] flex-1 rounded-lg border border-slate-200 bg-white shadow-sm">
        <SuperDocWorkspaceEditor
          ref={ref}
          editorKey={key}
          markdown={'# Sandbox\n\nPárrafo de **prueba**.\n\n- Item 1\n- Item 2'}
          contained
          hideToolbar={false}
        />
      </div>
      <p className="mt-2 text-xs text-slate-500">
        SuperDoc (AGPL-3.0). Este POC valida carga, edición y exportación sin el resto de la app.
      </p>
    </div>
  )
}
