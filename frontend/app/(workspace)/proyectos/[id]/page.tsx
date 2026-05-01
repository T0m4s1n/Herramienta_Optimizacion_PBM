'use client'

import { useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { getProject } from '@/lib/projectsStorage'
import { resolveProjectFlowRoute } from '@/lib/projectRouting'

export default function ProjectEntryPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = typeof params.id === 'string' ? params.id : ''

  useEffect(() => {
    const resolve = async () => {
      if (!projectId) {
        router.replace('/proyectos')
        return
      }
      const project = await getProject(projectId)
      if (!project) {
        router.replace('/proyectos')
        return
      }
      const next = await resolveProjectFlowRoute(project)
      router.replace(next)
    }
    void resolve()
  }, [projectId, router])

  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-[#F3F3F3]">
      <Loader2 className="h-7 w-7 animate-spin text-primary" />
    </div>
  )
}

