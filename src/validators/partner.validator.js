import { z } from 'zod'

const logoUrlSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => (typeof val === 'string' ? val.trim() : ''))
  .refine(
    (val) => {
      if (val === '') return true
      if ((val.startsWith('/') && !val.startsWith('//')) || val.startsWith('data:image/')) return true
      try {
        const parsed = new URL(val)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Logo harus berupa URL valid (http://, https://, path /, atau data:image/).' },
  )

const websiteUrlSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => (typeof val === 'string' ? val.trim() : ''))
  .refine(
    (val) => {
      if (val === '') return true
      if (val.length > 300) return false
      try {
        const parsed = new URL(val)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Link website mitra harus berupa URL valid (http:// atau https://).' },
  )

export const partnerIdParamSchema = {
  params: z.object({
    id: z.string().trim().min(1, 'ID mitra wajib diisi.'),
  }),
}

export const createPartnerSchema = {
  body: z
    .object({
      name: z.string().trim().min(1, 'Nama perusahaan wajib diisi.').max(140),
      logoUrl: logoUrlSchema.optional().default(''),
      sector: z.string().trim().max(120).optional().default('Mitra Strategis'),
      cooperationField: z
        .string()
        .trim()
        .min(1, 'Bidang kerja sama wajib diisi.')
        .max(120),
      cooperationScope: z
        .string()
        .trim()
        .min(3, 'Bentuk kerja sama wajib diisi minimal 3 karakter.')
        .max(320),
      story: z.string().trim().max(2000).optional().default(''),
      impactMetric: z.string().trim().max(140).optional().default(''),
      period: z.string().trim().max(80).optional().default(''),
      websiteUrl: websiteUrlSchema.optional().default(''),
      isActive: z.boolean().optional().default(true),
    })
    .strict(),
}

export const updatePartnerSchema = {
  params: partnerIdParamSchema.params,
  body: z
    .object({
      name: z.string().trim().min(1, 'Nama perusahaan wajib diisi.').max(140).optional(),
      logoUrl: logoUrlSchema.optional(),
      sector: z.string().trim().max(120).optional(),
      cooperationField: z.string().trim().min(1).max(120).optional(),
      cooperationScope: z.string().trim().min(3).max(320).optional(),
      story: z.string().trim().max(2000).optional(),
      impactMetric: z.string().trim().max(140).optional(),
      period: z.string().trim().max(80).optional(),
      websiteUrl: websiteUrlSchema.optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu kolom mitra harus diperbarui.',
    }),
}

export const reorderPartnersSchema = {
  body: z
    .object({
      orderedIds: z
        .array(z.string().trim().min(1).max(80))
        .min(1, 'Daftar urutan mitra tidak boleh kosong.')
        .max(100, 'Maksimal 100 mitra dalam satu urutan.'),
    })
    .strict(),
}
