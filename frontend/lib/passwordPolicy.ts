import * as z from 'zod'

/** Requisitos seguridad básica (local). */
export const securePasswordSchema = z
 .string()
 .min(8, 'Mínimo 8 caracteres')
 .regex(/[A-Za-zÀ-ÿÑñ]/, 'Incluye al menos una letra')
 .regex(/\d/, 'Incluye al menos un número')

export type SecurePassword = z.infer<typeof securePasswordSchema>
