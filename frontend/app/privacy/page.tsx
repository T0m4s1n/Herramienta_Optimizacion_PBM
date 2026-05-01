import Link from 'next/link'

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <section className="mx-auto w-full max-w-4xl px-4 pb-16 pt-10 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-border bg-card p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Privacidad</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-foreground sm:text-4xl">
            Política de privacidad de Wordy
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Wordy almacena la información necesaria para autenticar tu cuenta, gestionar tus proyectos y mejorar la
            experiencia de uso. No compartimos tus datos personales con terceros fuera de las herramientas necesarias
            para operar el servicio.
          </p>

          <div className="mt-6 space-y-4 text-sm leading-relaxed text-muted-foreground">
            <p>
              - Recopilamos datos básicos de cuenta (correo, nombre y preferencias).<br />
              - Conservamos contenido de proyectos para que puedas retomarlos cuando quieras.<br />
              - Puedes solicitar eliminación de tu cuenta y datos asociados.
            </p>
            <p>
              Para dudas sobre tratamiento de datos, escríbenos a{' '}
              <a className="font-semibold text-primary hover:underline" href="mailto:soporte@wordy.app">
                soporte@wordy.app
              </a>
              .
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
