import { z } from 'zod'
import { OUTLET_BRAND_KEYS, isValidOutletUrlForBrand } from '../constants/outletDefaults.js'

const logoUrlSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => (typeof val === 'string' ? val.trim() : ''))
  .refine(
    (val) => {
      if (val === '') return true
      if ((val.startsWith('/') && !val.startsWith('//')) || val.startsWith('data:image/')) {
        return true
      }
      try {
        const parsed = new URL(val)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Logo harus berupa URL valid (http://, https://, path /, atau data:image/).' },
  )

export const outletIdParamSchema = {
  params: z.object({
    id: z.string().trim().min(1, 'ID outlet wajib diisi.'),
  }),
}

export const createOutletSchema = {
  body: z
    .object({
      brand: z.enum(OUTLET_BRAND_KEYS).optional().default('custom'),
      name: z.string().trim().min(1, 'Nama outlet wajib diisi.').max(80),
      url: z.string().trim().min(1, 'Link outlet wajib diisi.').max(500),
      logoUrl: logoUrlSchema.optional().default(''),
      isActive: z.boolean().optional().default(true),
    })
    .strict()
    .superRefine((data, ctx) => {
      if (!isValidOutletUrlForBrand(data.brand, data.url)) {
        ctx.addIssue({
          code: 'custom',
          path: ['url'],
          message:
            data.brand === 'offline_store'
              ? 'Link outlet resmi harus berupa path internal (mis. /alamat) atau URL http(s):// yang valid.'
              : data.brand === 'whatsapp'
                ? 'Masukkan nomor WhatsApp valid (8–15 digit) atau URL https://wa.me/...'
                : 'Link outlet harus berupa URL valid yang diawali http:// atau https://.',
        })
      }
    }),
}

export const updateOutletSchema = {
  params: outletIdParamSchema.params,
  body: z
    .object({
      brand: z.enum(OUTLET_BRAND_KEYS).optional(),
      name: z.string().trim().min(1, 'Nama outlet wajib diisi.').max(80).optional(),
      url: z.string().trim().min(1, 'Link outlet wajib diisi.').max(500).optional(),
      logoUrl: logoUrlSchema.optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu kolom outlet harus diperbarui.',
    })
    .superRefine((data, ctx) => {
      if (data.url !== undefined && data.brand !== undefined) {
        if (!isValidOutletUrlForBrand(data.brand, data.url)) {
          ctx.addIssue({
            code: 'custom',
            path: ['url'],
            message:
              data.brand === 'offline_store'
                ? 'Link outlet resmi harus berupa path internal (mis. /alamat) atau URL http(s):// yang valid.'
                : data.brand === 'whatsapp'
                  ? 'Masukkan nomor WhatsApp valid (8–15 digit) atau URL https://wa.me/...'
                  : 'Link outlet harus berupa URL valid yang diawali http:// atau https://.',
          })
        }
      }
    }),
}

export const reorderOutletsSchema = {
  body: z
    .object({
      orderedIds: z
        .array(z.string().trim().min(1).max(80))
        .min(1, 'Daftar urutan outlet tidak boleh kosong.')
        .max(50, 'Maksimal 50 outlet dalam satu urutan.'),
    })
    .strict(),
}
