import { z } from 'zod'

export const nameSchema = z.string().trim().min(20).max(60)
export const addressSchema = z.string().trim().min(1).max(400)
export const emailSchema = z.string().trim().email().max(254).transform((value) => value.toLowerCase())
export const passwordSchema = z.string().min(8).max(16)
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[^A-Za-z0-9]/, 'Password must include a special character')

export const registrationSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  address: addressSchema,
  password: passwordSchema,
})

export const userCreateSchema = registrationSchema.extend({
  role: z.enum(['SYSTEM_ADMIN', 'NORMAL_USER', 'STORE_OWNER']),
})

export const storeCreateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  email: emailSchema,
  address: addressSchema,
  ownerId: z.string().uuid().optional().nullable(),
})