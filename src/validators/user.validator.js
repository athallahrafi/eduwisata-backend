import { z } from 'zod'

export const userIdParamSchema = {
  params: z.object({
    id: z.string().min(1, 'ID pengguna wajib diisi'),
  }),
}

export const listUsersSchema = {
  query: z.object({
    search: z.string().trim().optional(),
    role: z.enum(['ADMIN', 'EDITOR']).optional(),
  }),
}

export const adminUpdateUserSchema = {
  params: userIdParamSchema.params,
  body: z
    .object({
      name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120).optional(),
      role: z.enum(['ADMIN', 'EDITOR']).optional(),
      isActive: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu field harus diubah.',
    }),
}

export const adminResetPasswordSchema = {
  params: userIdParamSchema.params,
  body: z.object({
    newPassword: z.string().min(6, 'Password baru minimal 6 karakter').max(100),
  }),
}
