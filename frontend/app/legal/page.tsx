import type { Metadata } from 'next'
import { LegalPage } from './LegalPage'

export const metadata: Metadata = {
  title: 'Términos y Privacidad — Wordy',
  description:
    'Términos de Servicio y Política de Privacidad de Wordy. Conoce cómo manejamos tus datos, qué puedes hacer en la plataforma y tus derechos.',
  alternates: { canonical: '/legal' },
  openGraph: {
    title: 'Términos y Privacidad — Wordy',
    description: 'Documento unificado de términos y privacidad de Wordy.',
    type: 'article',
  },
}

export default function Page() {
  return <LegalPage />
}
