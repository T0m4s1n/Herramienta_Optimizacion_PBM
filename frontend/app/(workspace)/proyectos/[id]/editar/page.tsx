'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { ProjectEditorWorkspace } from '@/components/ProjectEditorWorkspace'
import { getProject } from '@/lib/projectsStorage'
import { projectHasRequiredBrief } from '@/lib/projectBrief'
import { getProjectRequirementsStatus } from '@/lib/projectApi'

export default function EditarProyectoPage() {
  const params = useParams()
  const router = useRouter()
  const id = typeof params.id === 'string' ? params.id : ''
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const validateBrief = async () => {
      if (!id) {
        router.replace('/proyectos')
        return
      }
      const project = await getProject(id)
      if (!project) {
        router.replace('/proyectos')
        return
      }
      if (!projectHasRequiredBrief(project)) {
        try {
          const requirements = await getProjectRequirementsStatus(id)
          if (!requirements.hasRequirements) {
            router.replace(`/proyectos/${id}/requisitos`)
            return
          }
        } catch {
          router.replace(`/proyectos/${id}/requisitos`)
          return
        }
      }
      setReady(true)
    }
    void validateBrief()
  }, [id, router])

  if (!ready) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#F3F3F3]">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    )
  }

  return <ProjectEditorWorkspace projectId={id} />
}
