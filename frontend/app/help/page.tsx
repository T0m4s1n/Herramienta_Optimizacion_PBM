import Link from 'next/link'
import { BookOpenText, LifeBuoy, ShieldCheck } from 'lucide-react'

const blocks = [
  {
    title: 'Cuenta y acceso',
    description:
      'Si no puedes entrar, usa recuperar contraseña o revisa tu correo al registrarte para completar el acceso.',
    icon: ShieldCheck,
    href: '/forgot-password',
    cta: 'Recuperar contraseña',
  },
  {
    title: 'Uso de proyectos',
    description:
      'Crea proyectos nuevos, edita apartados y vuelve a tu panel para continuar donde lo dejaste.',
    icon: BookOpenText,
    href: '/proyectos',
    cta: 'Ir a proyectos',
  },
  {
    title: 'Soporte directo',
    description: 'Si necesitas acompañamiento, escríbenos y te ayudamos a resolverlo paso a paso.',
    icon: LifeBuoy,
    href: '/support',
    cta: 'Abrir soporte',
  },
]

export default function HelpPage() {
  return (
    <div className="min-h-screen bg-background">
      <section className="mx-auto w-full max-w-5xl px-4 pb-16 pt-10 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-border bg-card p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Ayuda</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-foreground sm:text-4xl">
            Centro de ayuda Wordy
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Encuentra respuestas rápidas para cuenta, acceso y edición de proyectos. Si no ves lo que necesitas, pasa
            al canal de soporte.
          </p>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {blocks.map((block) => (
            <article key={block.title} className="rounded-2xl border border-border bg-card p-5">
              <block.icon className="h-5 w-5 text-primary" />
              <h2 className="mt-3 text-lg font-bold text-foreground">{block.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{block.description}</p>
              <Link
                href={block.href}
                className="mt-4 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:brightness-110"
              >
                {block.cta}
              </Link>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}
