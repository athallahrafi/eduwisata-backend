import { z } from 'zod'

export const listProductsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(12),
    search: z.string().trim().optional(),
    categoryId: z.string().trim().optional(),
    categorySlug: z.string().trim().optional(),
    status: z.enum(['ACTIVE', 'DRAFT']).optional(),
    featured: z
      .enum(['true', 'false'])
      .transform((val) => val === 'true')
      .optional(),
    sortBy: z.enum(['createdAt', 'price', 'name', 'stock']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
    onlyDeleted: z
      .enum(['true', 'false'])
      .transform((val) => val === 'true')
      .optional(),
  }),
}

export const productIdParamSchema = {
  params: z.object({
    id: z.string().min(1, 'ID produk wajib diisi'),
  }),
}

export const productSlugParamSchema = {
  params: z.object({
    slug: z.string().min(1, 'Slug produk wajib diisi'),
  }),
}

export const createProductSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Nama produk minimal 2 karakter').max(180),
    slug: z.string().trim().max(200).optional(),
    categoryId: z.string().trim().optional().nullable(),
    price: z.coerce.number().int().min(0, 'Harga tidak boleh negatif').default(0),
    unit: z.string().trim().min(1).max(50).default('paket'),
    stock: z.coerce.number().int().min(0, 'Stok tidak boleh negatif').default(0),
    status: z.enum(['ACTIVE', 'DRAFT']).default('ACTIVE'),
    featured: z.boolean().default(false),
    image: z.string().trim().optional().nullable(),
    shortDescription: z.string().trim().max(300).optional().nullable(),
    description: z.string().trim().max(10000).optional().nullable(),
  }),
}

export const updateProductSchema = {
  params: productIdParamSchema.params,
  body: z
    .object({
      name: z.string().trim().min(2, 'Nama produk minimal 2 karakter').max(180).optional(),
      slug: z.string().trim().max(200).optional(),
      categoryId: z.string().trim().optional().nullable(),
      price: z.coerce.number().int().min(0, 'Harga tidak boleh negatif').optional(),
      unit: z.string().trim().min(1).max(50).optional(),
      stock: z.coerce.number().int().min(0, 'Stok tidak boleh negatif').optional(),
      status: z.enum(['ACTIVE', 'DRAFT']).optional(),
      featured: z.boolean().optional(),
      image: z.string().trim().optional().nullable(),
      shortDescription: z.string().trim().max(300).optional().nullable(),
      description: z.string().trim().max(10000).optional().nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu field harus diubah.',
    }),
}

export const updateProductFlagsSchema = {
  params: productIdParamSchema.params,
  body: z
    .object({
      status: z.enum(['ACTIVE', 'DRAFT']).optional(),
      featured: z.boolean().optional(),
    })
    .refine((data) => data.status !== undefined || data.featured !== undefined, {
      message: 'Sertakan status atau featured yang ingin diperbarui.',
    }),
}
