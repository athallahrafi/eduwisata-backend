import { z } from 'zod'

const safeHttpUrlSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => (typeof val === 'string' ? val.trim() : ''))
  .refine(
    (val) => {
      if (val === '') return true
      if (val.length > 500) return false
      try {
        const parsed = new URL(val)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Link profil harus berupa URL http:// atau https://.' },
  )

export const updateInstagramSettingsSchema = {
  body: z
    .object({
      username: z
        .string()
        .trim()
        .transform((val) => val.replace(/^@+/, ''))
        .refine((val) => val.length >= 1 && val.length <= 60, {
          message: 'Username Instagram wajib diisi (1–60 karakter).',
        })
        .refine((val) => /^[a-zA-Z0-9._]+$/.test(val), {
          message:
            'Username Instagram hanya boleh berisi huruf, angka, titik (.), dan underscore (_).',
        })
        .optional(),
      displayName: z
        .string()
        .trim()
        .min(1, 'Nama tampilan wajib diisi.')
        .max(120)
        .optional(),
      profileUrl: safeHttpUrlSchema.optional(),
      useCustomProfileLabels: z.boolean().optional(),
      visible: z.boolean().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu pengaturan Instagram harus disertakan.',
    }),
}

export const saveInstagramTokenSchema = {
  body: z
    .object({
      accessToken: z
        .string()
        .trim()
        .min(20, 'IG_ACCESS_TOKEN minimal 20 karakter.')
        .max(1024, 'IG_ACCESS_TOKEN maksimal 1024 karakter.')
        .refine((val) => !/\s/.test(val), {
          message: 'IG_ACCESS_TOKEN tidak boleh mengandung spasi atau baris baru.',
        }),
      expiresInDays: z.coerce.number().int().min(1).max(365).optional().default(60),
      neverExpires: z.boolean().optional().default(false),
      igBusinessAccountId: z
        .union([z.string(), z.null(), z.undefined()])
        .transform((val) => (typeof val === 'string' ? val.trim() : ''))
        .refine((val) => val === '' || /^\d{5,30}$/.test(val), {
          message: 'IG Business Account ID harus berupa angka 5–30 digit.',
        })
        .optional()
        .default(''),
    })
    .strict(),
}
