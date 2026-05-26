'use client'

import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Sun,
  Moon,
  ChevronDown,
  Search,
  Globe,
  ArrowRight,
  Headphones,
  Menu,
  X,
  FileText,
  LayoutTemplate,
  ListTree,
  Cloud,
  MessageSquare,
} from 'lucide-react'
import Image from 'next/image'
import { cn } from '@/lib/utils'
import Link from 'next/link'

import { useAuth } from '@/lib/AuthContext'
import { UserProfileMenu } from '@/components/UserProfileMenu'
import Lottie from 'lottie-react'
import {
 FaAmazon,
 FaDiscord,
 FaGithub,
 FaGoogle,
 FaMicrosoft,
 FaSlack,
} from 'react-icons/fa'
import { SiFigma, SiLinear, SiNotion, SiVercel } from 'react-icons/si'
import introAnimation from '@/public/introsvg.json'
import GranularBackground from '@/components/GranularBackground'

const SCROLL_DOWN_THRESHOLD = 8
const SCROLL_UP_THRESHOLD = 4
const HIDE_AFTER = 72

export default function LandingPage() {
 const [activeExperience, setActiveExperience] = useState<'personal' | 'business'>('personal')
 const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
 const [isNavHidden, setIsNavHidden] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
 const lastYRef = useRef(0)
 const { isAuthenticated, sessionReady } = useAuth()

 useEffect(() => {
  const onScroll = () => {
   if (isMobileMenuOpen) {
    setIsNavHidden(false)
    return
   }
   const y = window.scrollY
   if (y < HIDE_AFTER) {
    setIsNavHidden(false)
    lastYRef.current = y
    return
   }
   const delta = y - lastYRef.current
   if (delta > SCROLL_DOWN_THRESHOLD) setIsNavHidden(true)
   else if (delta < -SCROLL_UP_THRESHOLD) setIsNavHidden(false)
   lastYRef.current = y
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  return () => window.removeEventListener('scroll', onScroll)
 }, [isMobileMenuOpen])

 useEffect(() => {
  if (typeof window === 'undefined') return
  const stored = window.localStorage.getItem('wordy_theme_v1')
  const preferred =
   stored === 'dark' || stored === 'light'
    ? stored
    : window.matchMedia('(prefers-color-scheme: dark)').matches
     ? 'dark'
     : 'light'
  setTheme(preferred)
 }, [])

 useEffect(() => {
  if (typeof window === 'undefined') return
  window.localStorage.setItem('wordy_theme_v1', theme)
  document.documentElement.classList.toggle('dark', theme === 'dark')
 }, [theme])

 const navItems = sessionReady && isAuthenticated
  ? [
    { label: 'Proyectos', href: '/projects' },
    { label: 'Nuevo', href: '/projects/new' },
    { label: 'Cuenta', href: '/account' },
    { label: 'Soporte', href: '/support' },
   ]
  : [
    { label: 'Explorar', href: '/explore' },
    { label: 'Características', href: '#caracteristicas' },
    { label: 'Integraciones', href: '#ecosistema' },
    { label: 'Ayuda', href: '/help' },
   ]

 const partners = [
 { name: 'Google', Icon: FaGoogle, color: '#4285F4' },
 { name: 'Microsoft', Icon: FaMicrosoft, color: '#00A4EF' },
 { name: 'Amazon', Icon: FaAmazon, color: '#FF9900' },
 { name: 'Slack', Icon: FaSlack, color: '#4A154B' },
 { name: 'Notion', Icon: SiNotion, color: '#181818' },
 { name: 'Figma', Icon: SiFigma, color: '#A259FF' },
 { name: 'GitHub', Icon: FaGithub, color: '#181717' },
 { name: 'Discord', Icon: FaDiscord, color: '#5865F2' },
 { name: 'Linear', Icon: SiLinear, color: '#5E6AD2' },
 { name: 'Vercel', Icon: SiVercel, color: '#000000' },
 ]

 const isDark = theme === 'dark'

 return (
  <div
   className={cn(
    'min-h-screen font-poppins selection:bg-primary/30 transition-colors duration-300',
    isDark ? 'bg-slate-950 text-slate-100' : 'bg-white text-slate-900'
   )}
  >
   {/* NAVBAR */}
   <motion.nav
    animate={{ y: isNavHidden ? -88 : 0 }}
    transition={{ type: 'spring', stiffness: 400, damping: 35 }}
    className={cn(
      'fixed top-0 z-50 w-full border-b backdrop-blur-2xl will-change-transform transition-colors duration-300',
      isDark ? 'border-slate-800 bg-slate-950/70' : 'border-slate-100 bg-white/60'
    )}
   >
    <div className="mx-auto flex h-20 items-center justify-between px-6 lg:px-10">
     {/* Floating Logo */}
     <Link href="/" className="group flex items-center gap-2.5 transition-all">
      <motion.div
       whileHover={{ rotate: 12, scale: 1.1 }}
       className="relative h-10 w-10"
      >
       <div className="absolute inset-0 rounded-full bg-primary/10 blur-xl scale-150 animate-pulse" />
       <Image
        src="/wordy-logo.png"
        alt="Logo Wordy"
        width={32}
        height={32}
        className="relative h-8 w-8 rounded-xl object-contain"
        priority
      />
      </motion.div>
      <span className={cn('text-xl font-bold tracking-tighter group-hover:text-primary transition-colors', isDark ? 'text-white' : 'text-slate-900')}>Wordy</span>
     </Link>

     {/* Center: Nav Items */}
     <div className="hidden lg:flex items-center gap-6">
      {navItems.map((item) => (
       <Link
        key={item.label}
        href={item.href}
        className={cn(
          'group flex items-center gap-1 text-sm font-semibold transition-colors',
          isDark ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
        )}
       >
        {item.label}
       </Link>
      ))}
     </div>

     {/* Right: Actions */}
      <div className="hidden lg:flex items-center gap-6">
      <div className={cn('flex items-center gap-4', isDark ? 'text-slate-300' : 'text-slate-500')}>
       <button className="hover:text-slate-900 transition-colors">
        <Search className="h-5 w-5" />
       </button>
       <button className="flex items-center gap-1 text-sm font-medium hover:text-slate-900 transition-colors">
        <Globe className="h-5 w-5" />
        ES
        <ChevronDown className="h-3 w-3" />
       </button>
       <Link href="/support" className="text-sm font-medium hover:text-slate-900 transition-colors">Soporte</Link>
      </div>
      <button
       type="button"
       onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
       className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-full border transition',
        isDark
         ? 'border-slate-700 bg-slate-900 text-amber-300 hover:bg-slate-800'
         : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
       )}
       aria-label="Cambiar tema"
       title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      >
       {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>
      <div className={cn('h-6 w-[1px]', isDark ? 'bg-slate-700' : 'bg-slate-200')} />
      <div className="flex items-center gap-4">
       {sessionReady && isAuthenticated ? (
        <UserProfileMenu variant="landing" />
       ) : (
        <>
         <Link
          href="/login"
            className={cn('relative px-4 py-2 text-sm font-bold transition-all group hover:text-primary', isDark ? 'text-slate-100' : 'text-slate-900')}
         >
          <span className="relative z-10">Iniciar sesión</span>
          <div className="absolute inset-0 scale-75 rounded-xl bg-slate-100 opacity-0 transition-all duration-300 group-hover:scale-100 group-hover:opacity-100" />
         </Link>
         <motion.div whileHover={{ scale: 1.05, y: -1 }} whileTap={{ scale: 0.95 }}>
          <Link
           href="/register"
           className="rounded-full bg-primary px-8 py-3 text-sm font-bold text-white shadow-lg shadow-primary/20 transition-all hover:brightness-105 hover:shadow-primary/40"
          >
           Empezar ahora
          </Link>
         </motion.div>
        </>
       )}
      </div>
     </div>

     {/* Mobile Menu Toggle */}
     <button 
      className={cn('lg:hidden p-2', isDark ? 'text-slate-200' : 'text-slate-600')}
      onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
     >
      {isMobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
     </button>
    </div>
   </motion.nav>

   {/* HERO SECTION */}
   <section className={cn('relative min-h-[90vh] pt-28 lg:pt-32 pb-16 overflow-hidden flex flex-col justify-center transition-colors duration-300', isDark ? 'bg-slate-950' : 'bg-white')}>
    {/* Optimized Canvas Background */}
    <GranularBackground />
    
    <div className="container relative z-10 mx-auto px-6">
     <div className="flex flex-col items-center text-center">
      {/* Lottie Intro Animation with Premium Wrapper */}
      <motion.div 
       initial={{ opacity: 0, y: 20 }}
       animate={{ opacity: 1, y: 0 }}
       transition={{ duration: 1, ease: "circOut" }}
       className="relative mb-6 group"
      >
       <div className="absolute inset-0 bg-primary/20 blur-3xl rounded-full scale-110 opacity-0 group-hover:opacity-100 transition-opacity duration-1000" />
       <div className="relative z-10 w-48 h-48 lg:w-64 lg:h-64 pointer-events-none drop-shadow-[0_0_15px_rgba(66,184,131,0.2)]">
        <Lottie 
         animationData={introAnimation} 
         loop={true} 
         className="w-full h-full"
        />
       </div>
      </motion.div>

      {/* Floating Badge */}
      <motion.div
       initial={{ opacity: 0, scale: 0.9 }}
       animate={{ opacity: 1, scale: 1 }}
       transition={{ delay: 0.2 }}
       className={cn('inline-flex items-center gap-2 px-4 py-2 rounded-full backdrop-blur-md border shadow-sm mb-8 hover:border-primary/30 transition-colors cursor-default', isDark ? 'bg-slate-900/60 border-slate-700' : 'bg-white/40 border-slate-200')}
      >
       <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
        <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
       </span>
       <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">v2.0 Próxima Generación</span>
      </motion.div>

      {/* Experience Toggle - Refined */}
      <motion.div 
       initial={{ opacity: 0, y: 10 }}
       animate={{ opacity: 1, y: 0 }}
       transition={{ delay: 0.3 }}
       className="inline-flex items-center p-1 rounded-2xl bg-slate-100/80 backdrop-blur-sm border border-slate-200/60 mb-12 shadow-inner"
      >
       <button 
        onClick={() => setActiveExperience('personal')}
        className={cn(
         "relative px-8 py-2.5 rounded-xl text-sm font-bold transition-all duration-300",
         activeExperience === 'personal' ? "bg-white text-primary shadow-sm" : "text-slate-500 hover:text-slate-800"
        )}
       >
        Personal
       </button>
       <button 
        onClick={() => setActiveExperience('business')}
        className={cn(
         "relative px-8 py-2.5 rounded-xl text-sm font-bold transition-all duration-300",
         activeExperience === 'business' ? "bg-white text-primary shadow-sm" : "text-slate-500 hover:text-slate-800"
        )}
       >
        Empresas
       </button>
      </motion.div>

      {/* Hero Title - Balanced & Elegant */}
      <div className="max-w-4xl mx-auto mb-8 px-4">
       <motion.h1 
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4, duration: 0.8 }}
        className={cn('text-5xl lg:text-7xl font-black tracking-[-0.03em] leading-[1.1] text-balance', isDark ? 'text-white' : 'text-slate-900')}
       >
        Tus ideas merecen <br/>
        <span className="bg-gradient-to-r from-primary via-[#185abd] to-vue-dark bg-clip-text text-transparent italic font-serif">
         ser extraordinarias.
        </span>
       </motion.h1>
      </div>

      {/* Subtitle - Refined */}
      <motion.p 
       initial={{ opacity: 0 }}
       animate={{ opacity: 1 }}
       transition={{ delay: 0.6 }}
       className={cn('max-w-2xl mx-auto text-lg lg:text-xl font-medium mb-10 leading-relaxed px-6', isDark ? 'text-slate-300' : 'text-slate-500')}
      >
       La navaja suiza para mentes creativas. Gestiona, colabora y escala tus proyectos con una elegancia sin precedentes.
      </motion.p>

      {/* CTAs - Interactive */}
      <motion.div
       initial={{ opacity: 0, y: 20 }}
       animate={{ opacity: 1, y: 0 }}
       transition={{ delay: 0.7 }}
       className="mb-16 flex w-full flex-col items-center justify-center gap-4 px-6 sm:flex-row"
      >
       <motion.div whileHover={{ scale: 1.05, y: -2 }} whileTap={{ scale: 0.98 }} className="w-full sm:w-auto">
        <Link
         href={sessionReady && isAuthenticated ? '/projects/new' : '/register'}
         className="flex w-full items-center justify-center rounded-2xl bg-primary px-10 py-4 text-lg font-bold text-white shadow-xl shadow-primary/20 transition-all sm:w-auto"
        >
         {sessionReady && isAuthenticated ? 'Nuevo proyecto' : 'Empieza gratis'}
        </Link>
       </motion.div>
       <motion.div whileHover={{ scale: 1.05, y: -2 }} whileTap={{ scale: 0.98 }} className="w-full sm:w-auto">
        <Link
         href="#caracteristicas"
         className={cn('flex w-full items-center justify-center rounded-2xl border-2 px-10 py-4 text-lg font-bold shadow-lg transition-all sm:w-auto', isDark ? 'border-slate-200 bg-slate-900 text-slate-100 hover:bg-slate-800' : 'border-slate-900 bg-white text-slate-900 hover:bg-slate-50')}
        >
         Ver qué incluye
        </Link>
       </motion.div>
      </motion.div>

      {/* Bloque editorial destacado */}
      <motion.section
       initial={{ opacity: 0, y: 18 }}
       animate={{ opacity: 1, y: 0 }}
       transition={{ delay: 0.8, duration: 0.5 }}
       className={cn(
        "mx-auto w-full max-w-5xl rounded-3xl p-4 backdrop-blur-sm sm:p-5",
        isDark
         ? "border border-slate-700 bg-slate-900/70 shadow-[0_24px_70px_-30px_rgba(0,0,0,0.6)]"
         : "border border-slate-200 bg-white/85 shadow-[0_24px_70px_-30px_rgba(15,23,42,0.18)]"
       )}
      >
       <div className={cn(
         "overflow-hidden rounded-2xl p-6 sm:p-8",
         isDark
           ? "border border-slate-700 bg-gradient-to-br from-[#020617] via-[#0F172A] to-[#111827] text-white"
           : "border border-slate-200 bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#111827] text-white"
       )}>
        <p className="text-[11px] font-black uppercase tracking-[0.22em] text-white/70">Novedades Wordy</p>
        <h3 className="mt-3 max-w-2xl text-2xl font-black leading-tight sm:text-3xl">
         Editor estructurado para proyectos reales: más orden, menos fricción.
        </h3>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/75 sm:text-base">
         Descubre el flujo con plantillas, apartados reordenables, cinta de inicio y guardado automático en cada
         cambio.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
         <Link
          href={sessionReady && isAuthenticated ? '/projects' : '/register'}
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-slate-900 transition hover:bg-slate-100"
         >
          {sessionReady && isAuthenticated ? 'Abrir proyectos' : 'Probar Wordy'}
          <ArrowRight className="h-4 w-4" />
         </Link>
         <Link
          href="#caracteristicas"
          className="inline-flex items-center gap-2 rounded-xl border border-white/30 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/10"
         >
          Ver funcionalidades
         </Link>
        </div>
       </div>

       <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {[
         { t: 'Plantillas en sidebar', d: 'Genera estructura inicial en segundos.' },
         { t: 'Apartados con título', d: 'Crea y reordena secciones sin perder contexto.' },
         { t: 'Guardado automático', d: 'Todo se persiste sin botón manual.' },
        ].map((item) => (
         <article
          key={item.t}
          className={cn(
           "rounded-xl p-4 text-left",
           isDark ? "border border-slate-700 bg-slate-900/80" : "border border-slate-200 bg-slate-50/70"
          )}
         >
          <p className={cn("text-sm font-bold", isDark ? "text-slate-100" : "text-slate-900")}>{item.t}</p>
          <p className={cn("mt-1 text-xs leading-relaxed", isDark ? "text-slate-300" : "text-slate-600")}>{item.d}</p>
         </article>
        ))}
       </div>
      </motion.section>
     </div>
    </div>
   </section>

   {/* Cinta de confianza */}
   <section
    className={cn(
      "border-y py-14 lg:py-16 transition-colors duration-300",
      isDark
        ? "border-slate-800 bg-gradient-to-b from-slate-900 to-slate-950"
        : "border-slate-200/90 bg-gradient-to-b from-white to-slate-50/90"
    )}
   >
    <div className="container mx-auto px-6">
     <div className="grid grid-cols-2 gap-10 md:grid-cols-4 md:gap-6">
      {[
       { k: 'Rápido', d: 'Empiezas a escribir en minutos' },
       { k: 'Seguro', d: 'Tus cambios quedan guardados automáticamente' },
       { k: 'Orden', d: 'Estructura clara desde la primera sección' },
       { k: 'Flexible', d: 'Edita y adapta tu documento sin fricción' },
      ].map((s) => (
       <div key={s.k} className="text-center md:text-left">
        <p className={cn("text-2xl font-black tracking-tight md:text-3xl", isDark ? "text-slate-100" : "text-slate-900")}>{s.k}</p>
        <p className={cn("mt-1 text-xs font-medium leading-snug md:text-sm", isDark ? "text-slate-300" : "text-slate-500")}>{s.d}</p>
       </div>
      ))}
     </div>
    </div>
   </section>

   {/* Qué hace Wordy hoy */}
   <section id="caracteristicas" className={cn('scroll-mt-24 py-20 lg:py-28 transition-colors duration-300', isDark ? 'bg-slate-950' : 'bg-white')}>
    <div className="container mx-auto px-6 lg:px-12">
     <div className="mx-auto max-w-6xl">
      <div className="grid gap-10 lg:grid-cols-[1.1fr_1.2fr] lg:items-start">
       <div className="lg:sticky lg:top-24">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-primary">Flujo Wordy</p>
        <h2 className={cn("mt-3 text-3xl font-black tracking-tight sm:text-4xl lg:text-5xl", isDark ? "text-slate-100" : "text-slate-900")}>
         Del borrador a un documento claro, sin perder ritmo
        </h2>
        <p className={cn("mt-5 text-base font-medium leading-relaxed sm:text-lg", isDark ? "text-slate-300" : "text-slate-600")}>
         En vez de bloques sueltos, Wordy te guía con una secuencia natural: estructura, desarrollo, edición y
         revisión. Todo dentro de una sola vista de trabajo.
        </p>
        <Lottie animationData={introAnimation} loop className="mt-6 h-[180px] w-full max-w-[320px]" />
        <div className="mt-8">
         <Link
          href={sessionReady && isAuthenticated ? '/projects' : '/register'}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition",
            isDark ? "bg-primary text-white hover:brightness-105" : "bg-slate-900 text-white hover:bg-slate-800"
          )}
         >
          {sessionReady && isAuthenticated ? 'Abrir mis proyectos' : 'Crear mi primer proyecto'}
          <ArrowRight className="h-4 w-4" />
         </Link>
        </div>
       </div>

       <div className="relative">
        <div className="space-y-0">
         {[
          {
           icon: LayoutTemplate,
           step: '01',
           title: 'Define una base',
           body: 'Elige la plantilla que mejor encaja con tu objetivo y arranca con una estructura útil desde el inicio.',
          },
          {
           icon: ListTree,
           step: '02',
           title: 'Ordena el contenido',
           body: 'Crea apartados, cambia su orden y trabaja cada sección como una unidad clara dentro del documento.',
          },
          {
           icon: FileText,
           step: '03',
           title: 'Edita con contexto',
           body: 'Usa la cinta de inicio para formato esencial mientras mantienes visible la navegación de apartados.',
          },
          {
           icon: Cloud,
           step: '04',
           title: 'Guarda sin interrupciones',
           body: 'El autoguardado protege cada cambio para que te enfoques en escribir, no en gestionar estados.',
          },
          {
           icon: MessageSquare,
           step: '05',
           title: 'Escala tu flujo',
           body: 'El espacio queda listo para sumar asistencia contextual y revisiones más inteligentes.',
          },
         ].map((item) => {
          return (
           <div
            key={item.step}
            className={cn(
              "grid gap-3 py-7 first:pt-0 sm:grid-cols-[88px_1fr]",
              isDark ? "border-t border-slate-700 first:border-t-0" : "border-t border-slate-200 first:border-t-0"
            )}
           >
            <p className={cn("text-3xl font-black leading-none tracking-tight sm:text-4xl", isDark ? "text-slate-400" : "text-slate-300")}>{item.step}</p>
            <div>
             <h3 className={cn("text-2xl font-black tracking-tight", isDark ? "text-slate-100" : "text-slate-900")}>{item.title}</h3>
             <p className={cn("mt-2 max-w-2xl text-sm leading-relaxed sm:text-base", isDark ? "text-slate-300" : "text-slate-600")}>{item.body}</p>
            </div>
           </div>
          )
         })}
        </div>
       </div>
      </div>
     </div>
    </div>
   </section>

   {/* ECOSISTEMA DE PARTNERS */}
   <section id="ecosistema" className="relative overflow-hidden bg-[#F1F5F9] py-20 lg:py-28">
    <GranularBackground />
    <div className="pointer-events-none absolute inset-0 bg-white/45" />
    <div className="container relative z-10 mx-auto mb-14 px-6 lg:mb-20 lg:px-20">
     <div className="flex flex-col justify-between gap-10 lg:flex-row lg:items-end">
      <div className="max-w-2xl">
       <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-500">Ecosistema</p>
       <h2 className="mt-3 text-4xl font-black leading-[1.1] tracking-tight text-slate-900 lg:text-5xl">
        Integraciones que potencian tu flujo de trabajo
       </h2>
       <p className="mt-5 text-lg font-medium leading-relaxed text-slate-600">
        Roadmap de conectores con las herramientas que ya usas: control de versiones, nube, mensajería y diseño.
        Hoy verás logos de referencia; mañana, conexiones reales.
       </p>
      </div>
      <Link
       href="/projects"
       className="group inline-flex shrink-0 items-center gap-2 self-start rounded-2xl border border-slate-200 bg-white px-6 py-3.5 text-base font-bold text-slate-900 shadow-sm transition hover:border-primary/30 hover:text-primary lg:self-auto"
      >
       Probar el editor
       <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" />
      </Link>
     </div>
    </div>

    {/* Grilla Escalonada de Partners */}
    <div className="relative z-10 space-y-6">
     {/* Fila Superior - Offset Derecha */}
     <div className="flex gap-5 overflow-hidden group">
      <motion.div 
       animate={{ x: [0, -1000] }}
       transition={{ duration: 30, repeat: Infinity, ease: "linear" }}
       className="flex gap-5 shrink-0 pl-[15%]"
      >
       {[...partners, ...partners].map((partner, i) => (
        <div 
         key={i}
         className="w-[280px] h-[110px] bg-[#EEF0F5] rounded-[16px] flex items-center justify-center opacity-90 hover:opacity-100 transition-all duration-500 cursor-pointer"
        >
         <div className="flex items-center gap-3">
          <partner.Icon className="h-7 w-7" style={{ color: partner.color }} aria-hidden />
          <span className="text-xl font-bold text-slate-500 group-hover:text-slate-700">{partner.name}</span>
         </div>
        </div>
       ))}
      </motion.div>
     </div>

     {/* Fila Inferior - Offset Izquierda */}
     <div className="flex gap-5 overflow-hidden">
      <motion.div 
       animate={{ x: [-1000, 0] }}
       transition={{ duration: 35, repeat: Infinity, ease: "linear" }}
       className="flex gap-5 shrink-0 -ml-[10%]"
      >
       {[...partners, ...partners].map((partner, i) => (
        <div 
         key={i}
         className="w-[280px] h-[110px] bg-[#EEF0F5] rounded-[16px] flex items-center justify-center opacity-90 hover:opacity-100 transition-all duration-500 cursor-pointer"
        >
         <div className="flex items-center gap-3">
          <partner.Icon className="h-7 w-7" style={{ color: partner.color }} aria-hidden />
          <span className="text-xl font-bold text-slate-500">{partner.name}</span>
         </div>
        </div>
       ))}
      </motion.div>
     </div>
    </div>
   </section>

   <footer className={cn('border-t transition-colors duration-300', isDark ? 'border-slate-800 bg-slate-950' : 'border-slate-200 bg-white')}>
      <div className="container mx-auto px-6 py-12 lg:px-10 lg:py-14">
     <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
      <div className="lg:col-span-1">
       <Link href="/" className="inline-flex items-center gap-2 text-slate-900">
        <Image
          src="/wordy-logo.png"
          alt="Logo Wordy"
          width={20}
          height={20}
          className="h-5 w-5 rounded object-contain"
        />
        <span className="text-lg font-black tracking-tight">Wordy</span>
       </Link>
       <p className="mt-3 max-w-xs text-sm leading-relaxed text-slate-600">
        Escribe, estructura y mejora documentos con una experiencia moderna inspirada en Word.
       </p>
      </div>

      <div>
       <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-500">Producto</p>
       <div className="mt-3 flex flex-col gap-2 text-sm font-medium text-slate-700">
        <Link href="/projects" className="hover:text-primary">Proyectos</Link>
        <Link href="/projects/new" className="hover:text-primary">Nuevo proyecto</Link>
        <Link href="/register" className="hover:text-primary">Crear cuenta</Link>
       </div>
      </div>

      <div>
       <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-500">Cuenta</p>
       <div className="mt-3 flex flex-col gap-2 text-sm font-medium text-slate-700">
        <Link href="/login" className="hover:text-primary">Iniciar sesión</Link>
        <Link href="/account" className="hover:text-primary">Perfil</Link>
        <Link href="/account/settings" className="hover:text-primary">Ajustes</Link>
       </div>
      </div>

      <div>
       <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-500">Soporte</p>
       <div className="mt-3 flex flex-col gap-2 text-sm font-medium text-slate-700">
        <Link href="/forgot-password" className="hover:text-primary">Recuperar contraseña</Link>
        <Link href="/" className="hover:text-primary">Centro de ayuda</Link>
        <Link href="/" className="hover:text-primary">Contacto</Link>
       </div>
      </div>
     </div>

     <div className="mt-10 flex flex-col gap-3 border-t border-slate-200 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
      <p>© 2026 Wordy. Todos los derechos reservados.</p>
      <div className="flex items-center gap-4">
       <Link href="/" className="hover:text-slate-700">Privacidad</Link>
       <Link href="/" className="hover:text-slate-700">Términos</Link>
      </div>
     </div>
    </div>
   </footer>

   {/* WIDGET FLOTANTE */}
   <motion.button 
    whileHover={{ scale: 1.1 }} 
    whileTap={{ scale: 0.9 }}
    className="fixed bottom-8 right-8 z-50 h-16 w-16 flex items-center justify-center rounded-full bg-white border border-slate-200 shadow-2xl text-slate-600 hover:text-primary transition-colors"
   >
    <Headphones className="h-7 w-7" />
    <div className="absolute -top-1 -right-1 h-4 w-4 bg-primary rounded-full border-2 border-white" />
   </motion.button>

   {/* Mobile Menu Overlay */}
   <AnimatePresence>
    {isMobileMenuOpen && (
     <motion.div 
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="fixed inset-0 z-[60] bg-white p-6 lg:hidden"
     >
      <div className="mb-8 flex w-full items-start justify-between gap-3">
       <span className="text-xl font-bold text-slate-900">Menú</span>
       <div className="flex shrink-0 items-center gap-2">
        {isAuthenticated && (
         <div className="scale-90 origin-top-right">
          <UserProfileMenu
           variant="landing"
           onItemSelect={() => setIsMobileMenuOpen(false)}
          />
         </div>
        )}
        <button type="button" aria-label="Cerrar menú" onClick={() => setIsMobileMenuOpen(false)}>
         <X className="h-8 w-8 text-slate-900" />
        </button>
       </div>
      </div>
     <div className="flex flex-col gap-6">
      {navItems.map((item) => (
       <Link
        key={item.label}
        href={item.href}
        onClick={() => setIsMobileMenuOpen(false)}
        className="text-2xl font-bold text-slate-900 text-left flex justify-between items-center"
       >
        {item.label}
       </Link>
      ))}
      <div className="grid grid-cols-2 gap-8 mb-12 text-left">
       <div className="space-y-2">
        <p className="text-3xl font-bold text-slate-900">99.9%</p>
        <p className="text-sm text-slate-500">Tiempo de actividad garantizado</p>
       </div>
       <div className="space-y-2">
        <p className="text-3xl font-bold text-slate-900">24/7</p>
        <p className="text-sm text-slate-500">Soporte experto dedicado</p>
       </div>
      </div>
      <div className="h-[1px] bg-slate-100 my-4" />
      {isAuthenticated ? (
       <p className="text-sm text-slate-500">
        Usa el menú de tu perfil arriba para ir a proyectos o cerrar sesión.
       </p>
      ) : (
       <>
        <Link href="/login" className="text-2xl font-bold text-slate-400">Iniciar sesión</Link>
        <Link href="/register" className="w-full py-4 rounded-2xl bg-primary text-white text-center font-bold text-xl">Empezar ahora</Link>
       </>
      )}
     </div>
     </motion.div>
    )}
   </AnimatePresence>
  </div>
 )
}
