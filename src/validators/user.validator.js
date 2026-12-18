import { z } from 'zod'
import { strongPasswordSchema } from '../utils/passwordPolicy.js'

export const userIdParamSchema = {
  params: z.object({
    id: z.string().min(1, 'ID pengguna wajib diisi'),
  }),
}

export const listUsersSchema = {
  query: z.object({
    search: z.string().trim().max(120).optional(),
    role: z.enum(['ADMIN', 'EDITOR']).optional(),
  }),
}

export const adminCreateUserSchema = {
  body: z
    .object({
      name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120),
      email: z.string().trim().max(191).pipe(z.email('Format email tidak valid')),
      password: strongPasswordSchema,
      role: z.enum(['ADMIN', 'EDITOR']).default('EDITOR'),
      isActive: z.boolean().optional().default(true),
    })
    .strict(),
}

export const adminUpdateUserSchema = {
  params: userIdParamSchema.params,
  body: z
    .object({
      name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120).optional(),
      role: z.enum(['ADMIN', 'EDITOR']).optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu field harus diubah.',
    }),
}

export const adminResetPasswordSchema = {
  params: userIdParamSchema.params,
  body: z
    .object({
      newPassword: strongPasswordSchema,
    })
    .strict(),
}
