import { z } from 'zod'
import { CATEGORY_TYPES } from '../constants/productAttributeOptions.js'

const ALLOWED_COLORS = ['success', 'primary', 'warning', 'info', 'danger', 'secondary']

export const listCategoriesSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().optional(),
  }),
}

export const categoryIdParamSchema = {
  params: z.object({
    id: z.string().min(1, 'ID kategori wajib diisi'),
  }),
}

export const createCategorySchema = {
  body: z
    .object({
      name: z.string().trim().min(2, 'Nama kategori minimal 2 karakter').max(120),
      slug: z.string().trim().max(140).optional(),
      type: z.enum(CATEGORY_TYPES).optional().nullable(),
      color: z.enum(ALLOWED_COLORS).default('success'),
      description: z.string().trim().max(2000).optional().nullable(),
    })
    .strict(),
}

export const updateCategorySchema = {
  params: categoryIdParamSchema.params,
  body: z
    .object({
      name: z.string().trim().min(2, 'Nama kategori minimal 2 karakter').max(120).optional(),
      slug: z.string().trim().max(140).optional(),
      type: z.enum(CATEGORY_TYPES).optional().nullable(),
      color: z.enum(ALLOWED_COLORS).optional(),
      description: z.string().trim().max(2000).optional().nullable(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu field harus diubah.',
    }),
}

export const deleteCategorySchema = {
  params: categoryIdParamSchema.params,
  query: z.object({
    replacementCategoryId: z.string().trim().optional(),
  }),
}
