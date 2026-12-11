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
