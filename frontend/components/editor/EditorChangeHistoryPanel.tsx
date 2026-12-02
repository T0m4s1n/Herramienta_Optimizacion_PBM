'use client'

import { History, RotateCcw, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'

import type { ChangeHistoryEntry } from '@/lib/editor/editorTypes'
import type { DocumentSnapshot } from '@/lib/editor/documentSnapshots'

type EditorChangeHistoryPanelProps = {
  entries: ChangeHistoryEntry[]
  snapshots: DocumentSnapshot[]
  onClearLog: () => void
  onRestoreSnapshot: (snapshotId: string) => void | Promise<void>
  restoringSnapshotId?: string | null
}

function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const diffMs = now.getTime() - d.getTime()
  const diffMin = Math.floor(diffMs / 60_000)
  if (diffMin < 1) return 'Hace un momento'
  if (diffMin < 60) return `Hace ${diffMin} min`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return `Hace ${diffH} h`
  return d.toLocaleString('es-CO', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const REASON_LABEL: Record<string, string> = {
  chat_pending: 'Antes del chat',
  restore_backup: 'Copia de seguridad',
  autosave: 'Guardado',
  manual: 'Manual',
}

export function EditorChangeHistoryPanel({
  entries,
  snapshots,
  onClearLog,
  onRestoreSnapshot,
  restoringSnapshotId = null,
}: EditorChangeHistoryPanelProps) {
  const [tab, setTab] = useState<'versions' | 'activity'>('versions')

  const sortedLog = useMemo(
    () =>
      [...entries].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [entries]
  )

  const sortedSnaps = useMemo(
    () =>
      [...snapshots].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [snapshots]
  )

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white">
      <div className="border-b border-[#E8EDEF] px-3 py-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
          Historial y versiones
        </p>
        <p className="mt-0.5 text-[10px] text-[#94A3B8]">
          {sortedSnaps.length} {sortedSnaps.length === 1 ? 'versión' : 'versiones'} · {sortedLog.length}{' '}
          {sortedLog.length === 1 ? 'evento' : 'eventos'}
        </p>
        <div className="mt-2 flex gap-1 rounded-md bg-[#F1F5F9] p-0.5">
          <button
            type="button"
            onClick={() => setTab('versions')}
            className={`flex-1 rounded px-2 py-1 text-[10px] font-semibold ${
              tab === 'versions' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'
            }`}
          >
            Versiones
          </button>
          <button
            type="button"
            onClick={() => setTab('activity')}
            className={`flex-1 rounded px-2 py-1 text-[10px] font-semibold ${
              tab === 'activity' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'
            }`}
          >
            Actividad
          </button>
        </div>
      </div>

      {tab === 'versions' ? (
        <ul className="flex-1 space-y-2 overflow-y-auto p-2" aria-live="polite">
          {sortedSnaps.length === 0 ? (
            <li className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-xs text-[#94A3B8]">
              <History className="h-8 w-8 opacity-40" aria-hidden />
              <p>
                Aún no hay versiones guardadas. Se crean al aplicar cambios del chat o al
                restaurar otra versión.
              </p>
            </li>
          ) : (
            sortedSnaps.map((snap) => {
              const sectionCount = snap.data.sections.length
              const restoring = restoringSnapshotId === snap.id
              return (
                <li
                  key={snap.id}
                  className="rounded-lg border border-[#E8EDEF] bg-[#FAFBFC] px-3 py-2.5"
                >
                  <p className="text-xs font-medium leading-snug text-[#334155]">{snap.label}</p>
                  <p className="mt-0.5 text-[10px] text-[#94A3B8]">
                    {sectionCount} apartados · {REASON_LABEL[snap.reason] ?? snap.reason}
                  </p>
                  <time
                    className="mt-1 block text-[10px] tabular-nums text-[#94A3B8]"
                    dateTime={snap.createdAt}
                  >
                    {formatWhen(snap.createdAt)}
                  </time>
                  <button
                    type="button"
                    disabled={!!restoringSnapshotId}
                    onClick={() => void onRestoreSnapshot(snap.id)}
                    className="mt-2 flex min-h-[30px] items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[10px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
                  >
                    <RotateCcw
                      className={`h-3 w-3 ${restoring ? 'animate-spin' : ''}`}
                      aria-hidden
                    />
                    {restoring ? 'Restaurando…' : 'Restaurar'}
                  </button>
                </li>
              )
            })
          )}
        </ul>
      ) : (
        <>
          <div className="flex justify-end border-b border-[#E8EDEF] px-2 py-1">
            {sortedLog.length > 0 && (
              <button
                type="button"
                onClick={onClearLog}
                className="flex min-h-[28px] items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-red-600"
                aria-label="Vaciar actividad"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Vaciar
              </button>
            )}
          </div>
          <ul className="flex-1 space-y-2 overflow-y-auto p-2" aria-live="polite">
            {sortedLog.length === 0 ? (
              <li className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-xs text-[#94A3B8]">
                <History className="h-8 w-8 opacity-40" aria-hidden />
                <p>Al editar, guardar o aplicar cambios aparecerán aquí.</p>
              </li>
            ) : (
              sortedLog.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-lg border border-[#E8EDEF] bg-[#FAFBFC] px-3 py-2.5"
                >
                  <p className="text-xs leading-snug text-[#334155]">{entry.text}</p>
                  <time
                    className="mt-1 block text-[10px] tabular-nums text-[#94A3B8]"
                    dateTime={entry.createdAt}
                  >
                    {formatWhen(entry.createdAt)}
                  </time>
                </li>
              ))
            )}
          </ul>
        </>
      )}
    </div>
  )
}
