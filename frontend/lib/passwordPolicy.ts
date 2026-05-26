import * as z from 'zod'

/** Basic security requirements (local). */
export const securePasswordSchema = z
 .string()
 .min(8, 'Mínimo 8 caracteres')
 .regex(/[A-Za-zÀ-ÿÑñ]/, 'Incluye al menos una letra')
 .regex(/\d/, 'Incluye al menos un número')

export type SecurePassword = z.infer<typeof securePasswordSchema>
