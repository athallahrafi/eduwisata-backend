import { z } from 'zod'

const socialUrlSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== 'string') return null
    const trimmed = val.trim()
    return trimmed === '' ? null : trimmed
  })
  .refine(
    (val) => {
      if (val === null) return true
      if (val.length > 500) return false
      try {
        const parsed = new URL(val)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Link sosial media harus berupa URL valid (http:// atau https://).' },
  )

const coverImageSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== 'string') return null
    const trimmed = val.trim()
    return trimmed === '' ? null : trimmed
  })
  .refine(
    (val) => {
      if (val === null) return true
      if ((val.startsWith('/') && !val.startsWith('//')) || val.startsWith('data:image/')) return true
      try {
        const parsed = new URL(val)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Sampul foto harus berupa URL valid atau hasil unggahan gambar.' },
  )

export const listTestimonialsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    search: z.string().trim().optional(),
  }),
}

export const testimonialIdParamSchema = {
  params: z.object({
    id: z.string().min(1, 'ID testimoni wajib diisi'),
  }),
}

export const createTestimonialSchema = {
  body: z
    .object({
      title: z.string().trim().min(2, 'Nama testimoni minimal 2 karakter').max(160),
      author: z.string().trim().min(2, 'Nama pemberi testimoni minimal 2 karakter').max(120),
      content: z.string().trim().min(5, 'Isi singkat testimoni minimal 5 karakter').max(500),
      coverImage: coverImageSchema.optional(),
      socialUrl: socialUrlSchema.optional(),
    })
    .strict(),
}

export const updateTestimonialSchema = {
  params: testimonialIdParamSchema.params,
  body: z
    .object({
      title: z.string().trim().min(2, 'Nama testimoni minimal 2 karakter').max(160).optional(),
      author: z
        .string()
        .trim()
        .min(2, 'Nama pemberi testimoni minimal 2 karakter')
        .max(120)
        .optional(),
      content: z
        .string()
        .trim()
        .min(5, 'Isi singkat testimoni minimal 5 karakter')
        .max(500)
        .optional(),
      coverImage: coverImageSchema.optional(),
      socialUrl: socialUrlSchema.optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu field harus diubah.',
    }),
}

export const updateTestimonialVisibilitySchema = {
  body: z
    .object({
      visible: z.boolean({ required_error: 'Status tampil testimoni wajib berupa boolean.' }),
    })
    .strict(),
}
