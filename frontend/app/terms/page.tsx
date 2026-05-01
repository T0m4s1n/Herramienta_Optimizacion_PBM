import Link from 'next/link'

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-background">
      <section className="mx-auto w-full max-w-4xl px-4 pb-16 pt-10 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-border bg-card p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Términos</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-foreground sm:text-4xl">
            Términos de servicio de Wordy
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Al usar Wordy aceptas un uso responsable de la plataforma, sin actividades ilícitas ni abuso del servicio.
            Nos reservamos el derecho de suspender cuentas que comprometan la seguridad, disponibilidad o integridad de
            la aplicación.
          </p>

          <div className="mt-6 space-y-4 text-sm leading-relaxed text-muted-foreground">
            <p>
              - Tu cuenta es personal y no debe compartirse sin autorización.<br />
              - Eres responsable del contenido que subes y editas en tus proyectos.<br />
              - Wordy puede actualizar estos términos para reflejar mejoras del producto.
            </p>
            <p>
              Si no estás de acuerdo con estos términos, debes dejar de usar el servicio y solicitar la baja de tu
              cuenta.
            </p>
          </div>

          <div className="mt-8">
            <Link href="/" className="inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
              Volver al inicio
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
