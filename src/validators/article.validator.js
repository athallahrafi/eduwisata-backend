import { z } from 'zod'

export const listArticlesSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    search: z.string().trim().optional(),
    status: z.enum(['PUBLISHED', 'DRAFT']).optional(),
    topic: z.string().trim().optional(),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
    onlyDeleted: z
      .enum(['true', 'false'])
      .transform((val) => val === 'true')
      .optional(),
  }),
}

export const articleIdParamSchema = {
  params: z.object({
    id: z.string().min(1, 'ID artikel wajib diisi'),
  }),
}

export const articleSlugParamSchema = {
  params: z.object({
    slug: z.string().min(1, 'Slug artikel wajib diisi'),
  }),
}

export const createArticleSchema = {
  body: z
    .object({
      title: z.string().trim().min(3, 'Judul artikel minimal 3 karakter').max(220),
      slug: z.string().trim().max(240).optional(),
      excerpt: z.string().trim().max(400).optional().nullable(),
      content: z
        .string()
        .trim()
        .min(1, 'Isi artikel tidak boleh kosong')
        .max(100000, 'Isi artikel maksimal 100.000 karakter'),
      coverImage: z.string().trim().max(2000).optional().nullable(),
      authorName: z.string().trim().min(1).max(120).optional(),
      topic: z.string().trim().min(1).max(80).default('Umum'),
      tags: z.array(z.string().trim().min(1).max(50)).max(20).default([]),
      status: z.enum(['PUBLISHED', 'DRAFT']).default('DRAFT'),
      publishedAt: z.string().datetime({ offset: true }).or(z.string().date()).optional().nullable(),
    })
    .strict(),
}

export const updateArticleSchema = {
  params: articleIdParamSchema.params,
  body: z
    .object({
      title: z.string().trim().min(3, 'Judul artikel minimal 3 karakter').max(220).optional(),
      slug: z.string().trim().max(240).optional(),
      excerpt: z.string().trim().max(400).optional().nullable(),
      content: z
        .string()
        .trim()
        .min(1, 'Isi artikel tidak boleh kosong')
        .max(100000, 'Isi artikel maksimal 100.000 karakter')
        .optional(),
      coverImage: z.string().trim().max(2000).optional().nullable(),
      authorName: z.string().trim().min(1).max(120).optional(),
      topic: z.string().trim().min(1).max(80).optional(),
      tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
      status: z.enum(['PUBLISHED', 'DRAFT']).optional(),
      publishedAt: z.string().datetime({ offset: true }).or(z.string().date()).optional().nullable(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu field harus diubah.',
    }),
}

export const updateArticleStatusSchema = {
  params: articleIdParamSchema.params,
  body: z
    .object({
      status: z.enum(['PUBLISHED', 'DRAFT']),
    })
    .strict(),
}
