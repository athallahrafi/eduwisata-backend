import { z } from 'zod'

export const registerSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120),
    email: z.string().trim().email('Format email tidak valid').max(191),
    password: z.string().min(6, 'Password minimal 6 karakter').max(100),
  }),
}

export const loginSchema = {
  body: z.object({
    email: z.string().trim().email('Format email tidak valid'),
    password: z.string().min(1, 'Password wajib diisi'),
  }),
}

export const updateProfileSchema = {
  body: z
    .object({
      name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120).optional(),
      email: z.string().trim().email('Format email tidak valid').max(191).optional(),
      avatar: z.string().trim().max(2000).optional().nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu field profil harus diisi.',
    }),
}

export const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1, 'Password saat ini wajib diisi'),
    newPassword: z.string().min(6, 'Password baru minimal 6 karakter').max(100),
  }),
}
