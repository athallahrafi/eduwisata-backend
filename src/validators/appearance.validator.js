import { z } from 'zod'

const imageUrlSchema = z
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
    { message: 'URL gambar harus valid (http://, https://, path /, atau data:image/).' },
  )

const carouselSlideSchema = z
  .object({
    id: z.string().trim().max(80).optional(),
    imageUrl: imageUrlSchema.optional(),
    title: z.string().trim().min(1, 'Judul slide carousel wajib diisi.').max(160),
    description: z.string().trim().max(500).optional().default(''),
    alt: z.string().trim().max(180).optional(),
  })
  .strict()

export const updateCarouselSchema = {
  body: z
    .object({
      items: z
        .array(carouselSlideSchema)
        .max(20, 'Maksimal 20 slide carousel.'),
    })
    .strict(),
}

export const updatePageCoversSchema = {
  body: z
    .object({
      products: imageUrlSchema.optional(),
      articles: imageUrlSchema.optional(),
      about: imageUrlSchema.optional(),
      partnership: imageUrlSchema.optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu sampul halaman harus disertakan.',
    }),
}
