import { z } from 'zod'
import { strongPasswordSchema } from '../utils/passwordPolicy.js'

export const loginSchema = {
  body: z
    .object({
      email: z.string().trim().max(191).pipe(z.email('Format email tidak valid')),
      password: z.string().min(1, 'Password wajib diisi').max(100),
    })
    .strict(),
}

export const updateProfileSchema = {
  body: z
    .object({
      name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120).optional(),
      email: z.string().trim().max(191).pipe(z.email('Format email tidak valid')).optional(),
      avatar: z.string().trim().max(2000).optional().nullable(),
      currentPassword: z.string().min(1).max(100).optional(),
    })
    .strict()
    .refine(
      (data) =>
        data.name !== undefined || data.email !== undefined || data.avatar !== undefined,
      {
        message: 'Minimal satu field profil harus diisi.',
      },
    ),
}

export const changePasswordSchema = {
  body: z
    .object({
      currentPassword: z.string().min(1, 'Password saat ini wajib diisi').max(100),
      newPassword: strongPasswordSchema,
    })
    .strict(),
}
