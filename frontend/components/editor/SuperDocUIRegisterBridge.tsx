'use client'

import { useEffect, type MutableRefObject } from 'react'
import type { SuperDoc } from 'superdoc'
import { useSetSuperDoc } from 'superdoc/ui/react'

/** Exposes the provider `setSuperDoc` to code that mounts `<SuperDoc />` outside the ribbon tree. */
export function SuperDocUIRegisterBridge({
  bridgeRef,
}: {
  bridgeRef: MutableRefObject<((instance: InstanceType<typeof SuperDoc>) => void) | null>
}) {
  const setSuperDoc = useSetSuperDoc()
  useEffect(() => {
    bridgeRef.current = setSuperDoc
    return () => {
      bridgeRef.current = null
    }
  }, [bridgeRef, setSuperDoc])
  return null
}
