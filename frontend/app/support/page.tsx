import Link from 'next/link'
import { LifeBuoy, Mail, MessageCircleQuestion } from 'lucide-react'

const supportOptions = [
  {
    title: 'Centro de ayuda',
    description: 'Guías rápidas para iniciar sesión, gestionar cuenta y crear proyectos.',
    cta: 'Ir al inicio',
    href: '/',
    icon: MessageCircleQuestion,
  },
  {
    title: 'Soporte por correo',
    description: 'Escríbenos para reportar errores o pedir ayuda con tu flujo de trabajo.',
    cta: 'Enviar correo',
    href: 'mailto:soporte@wordy.app',
    icon: Mail,
  },
]

export default function SupportPage() {
  return (
    <div className="min-h-[calc(100vh-5rem)] bg-background">
      <section className="mx-auto w-full max-w-4xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-border bg-card p-6 sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-primary">
            <LifeBuoy className="h-3.5 w-3.5" />
            Soporte
          </div>
          <h1 className="mt-4 text-3xl font-black tracking-tight text-foreground sm:text-4xl">
            Te ayudamos a seguir avanzando
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Si tienes dudas de acceso, cuenta o edición de proyectos, usa los recursos disponibles
            abajo y te orientamos.
          </p>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {supportOptions.map((item) => (
            <article key={item.title} className="rounded-2xl border border-border bg-card p-5">
              <item.icon className="h-5 w-5 text-primary" />
              <h2 className="mt-3 text-lg font-bold text-foreground">{item.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{item.description}</p>
              <Link
                href={item.href}
                className="mt-4 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:brightness-110"
              >
                {item.cta}
              </Link>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}
