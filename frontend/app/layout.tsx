import type { Metadata } from "next"
import { Poppins, Source_Serif_4 } from "next/font/google"

import "./globals.css"
import { ClientLayout } from "@/components/ClientLayout"
import { AuthProvider } from "@/lib/AuthContext"

/** Origen: Google Fonts, importación optimizada vía next/font (self-host en build). */
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "600", "700", "800", "900"],
  display: "swap",
})

/** Serif para acentos, hero y zonas que usan font-serif — Source Serif 4 (GF). */
const sourceSerif4 = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
})

const fontVars = `${poppins.variable} ${sourceSerif4.variable}`

export const metadata: Metadata = {
  title: "Wordy",
  description: "Una plataforma inteligente para gestionar tus proyectos",
  icons: {
    icon: [
      { url: "/icon.png?v=2", type: "image/png", sizes: "32x32" },
      { url: "/icon.png?v=2", type: "image/png", sizes: "192x192" },
    ],
    shortcut: "/icon.png?v=2",
    apple: "/apple-icon.png?v=2",
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es" className={`${fontVars} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-poppins">
        <AuthProvider>
          <ClientLayout>{children}</ClientLayout>
        </AuthProvider>
      </body>
    </html>
  )
}
