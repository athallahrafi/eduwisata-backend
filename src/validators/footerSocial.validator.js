import { z } from 'zod'

const safeSocialUrlSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => (typeof val === 'string' ? val.trim() : ''))
  .refine(
    (val) => {
      if (val === '' || (val.startsWith('/') && !val.startsWith('//'))) return true
      if (val.length > 500) return false
      try {
        const parsed = new URL(val)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Link sosial media harus berupa URL valid (http://, https://, atau path /).' },
  )

const footerSocialItemSchema = z
  .object({
    id: z.enum(['instagram', 'tiktok', 'whatsapp', 'youtube', 'facebook']),
    platform: z.enum(['instagram', 'tiktok', 'whatsapp', 'youtube', 'facebook']).optional(),
    label: z.string().trim().min(1).max(60).optional(),
    baseUrl: safeSocialUrlSchema.optional(),
    username: z.string().trim().min(1, 'Username / teks sosial media wajib diisi.').max(100),
    url: safeSocialUrlSchema.optional().default(''),
    enabled: z.boolean(),
  })
  .strict()

const footerLinkSchema = z
  .object({
    label: z.string().trim().min(1, 'Label tautan wajib diisi.').max(60),
    to: safeSocialUrlSchema.refine((val) => val.length > 0, {
      message: 'Tujuan tautan wajib diisi.',
    }),
  })
  .strict()

const footerConfigSchema = z
  .object({
    brandSubtitle: z.string().trim().min(1).max(100).optional(),
    navTitle: z.string().trim().min(1).max(80).optional(),
    navLinks: z.array(footerLinkSchema).min(1).max(8).optional(),
    visitTitle: z.string().trim().min(1).max(80).optional(),
    visitAddress: z.string().trim().max(400).optional(),
    visitHours: z.string().trim().max(200).optional(),
    visitCtaLabel: z.string().trim().min(1).max(80).optional(),
    socialTitle: z.string().trim().min(1).max(80).optional(),
    showSocials: z.boolean().optional(),
    copyrightText: z.string().trim().min(1).max(160).optional(),
    bottomLinks: z.array(footerLinkSchema).min(1).max(8).optional(),
  })
  .strict()
  .optional()

export const updateFooterSocialsSchema = {
  body: z
    .object({
      items: z.array(footerSocialItemSchema).min(1).max(10).optional(),
      config: footerConfigSchema,
    })
    .strict()
    .refine((data) => Boolean(data.items || data.config), {
      message: 'Minimal satu bagian pengaturan footer harus disertakan.',
    }),
}
