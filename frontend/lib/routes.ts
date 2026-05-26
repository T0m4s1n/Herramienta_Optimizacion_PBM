/**
 * Application routes (English paths). Use these helpers instead of hardcoded strings.
 */

export const routes = {
  home: '/',
  login: '/login',
  register: '/register',
  explore: '/explore',
  legal: '/legal',
  help: '/help',
  support: '/support',
  sandboxEditor: '/sandbox-editor',
  projects: {
    list: '/projects',
    new: '/projects/new',
    templateNew: '/projects/templates/new',
    detail: (id: string) => `/projects/${id}`,
    edit: (id: string) => `/projects/${id}/edit`,
    preparing: (id: string) => `/projects/${id}/preparing`,
    requirements: (id: string) => `/projects/${id}/requirements`,
    styles: (id: string) => `/projects/${id}/styles`,
  },
  account: {
    root: '/account',
    security: '/account/security',
    password: '/account/password',
    settings: '/account/settings',
    language: '/account/language',
    activity: '/account/activity',
    learning: '/account/learning',
  },
} as const

/** Legacy Spanish paths → English (for redirects and media URL repair). */
export const LEGACY_ROUTE_REDIRECTS: Array<{ source: string; destination: string }> = [
  { source: '/proyectos', destination: '/projects' },
  { source: '/proyectos/nuevo', destination: '/projects/new' },
  { source: '/proyectos/plantilla/nueva', destination: '/projects/templates/new' },
  { source: '/proyectos/:id', destination: '/projects/:id' },
  { source: '/proyectos/:id/editar', destination: '/projects/:id/edit' },
  { source: '/proyectos/:id/preparando', destination: '/projects/:id/preparing' },
  { source: '/proyectos/:id/requisitos', destination: '/projects/:id/requirements' },
  { source: '/proyectos/:id/estilos', destination: '/projects/:id/styles' },
  { source: '/cuenta', destination: '/account' },
  { source: '/cuenta/seguridad', destination: '/account/security' },
  { source: '/cuenta/contrasena', destination: '/account/password' },
  { source: '/cuenta/ajustes', destination: '/account/settings' },
  { source: '/cuenta/idioma', destination: '/account/language' },
  { source: '/cuenta/actividad', destination: '/account/activity' },
  { source: '/cuenta/aprendizaje', destination: '/account/learning' },
  { source: '/explorar', destination: '/explore' },
]
