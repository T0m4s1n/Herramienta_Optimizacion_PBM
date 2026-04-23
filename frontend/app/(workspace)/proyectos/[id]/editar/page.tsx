'use client'

import { useParams } from 'next/navigation'
import { ProjectEditorWorkspace } from '@/components/ProjectEditorWorkspace'

export default function EditarProyectoPage() {
  const params = useParams()
  const id = typeof params.id === 'string' ? params.id : ''
  return <ProjectEditorWorkspace projectId={id} />
}
