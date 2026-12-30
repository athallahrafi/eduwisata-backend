import { z } from 'zod'
import {
  BLOOM_STATUSES,
  CARE_DIFFICULTIES,
  FLOWER_COLORS,
  FLOWER_PATTERNS,
  GROWTH_STAGES,
  HONEY_COLORS,
  HONEY_PACKAGE_TYPES,
  HONEY_TASTES,
  LIGHT_REQUIREMENTS,
  ORCHID_TYPES,
} from '../constants/productAttributeOptions.js'

const optionalDateSchema = z
  .union([z.string(), z.date(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === undefined || val === null || val === '') return null
    const parsed = val instanceof Date ? val : new Date(val)
    return parsed
  })
  .refine((val) => val === null || !Number.isNaN(val.getTime()), {
    message: 'Format tanggal tidak valid.',
  })

const requiredDateSchema = z
  .union([z.string().min(1, 'Tanggal kedaluwarsa wajib diisi'), z.date()])
  .transform((val) => (val instanceof Date ? val : new Date(val)))
  .refine((val) => !Number.isNaN(val.getTime()), {
    message: 'Format tanggal kedaluwarsa tidak valid.',
  })

export const orchidAttributeSchema = z
  .object({
    localName: z.string().trim().min(2, 'Nama umum anggrek minimal 2 karakter').max(120),
    scientificName: z.string().trim().max(160).optional().nullable(),
    orchidType: z.enum(ORCHID_TYPES, { message: 'Tipe anggrek tidak valid.' }),
    flowerColor: z.enum(FLOWER_COLORS, { message: 'Warna bunga anggrek tidak valid.' }),
    flowerPattern: z.enum(FLOWER_PATTERNS, { message: 'Corak bunga anggrek tidak valid.' }),
    growthStage: z.enum(GROWTH_STAGES, { message: 'Fase pertumbuhan anggrek tidak valid.' }),
    bloomStatus: z.enum(BLOOM_STATUSES, { message: 'Status mekar anggrek tidak valid.' }),
    potSize: z.string().trim().min(1, 'Ukuran pot wajib diisi').max(60),
    careDifficulty: z.enum(CARE_DIFFICULTIES, {
      message: 'Tingkat kesulitan perawatan tidak valid.',
    }),
    lightRequirement: z.enum(LIGHT_REQUIREMENTS, { message: 'Kebutuhan cahaya tidak valid.' }),
    careNotes: z.string().trim().max(2000).optional().nullable(),
  })
  .strict()

export const honeyAttributeSchema = z
  .object({
    beeSpecies: z.string().trim().min(2, 'Spesies lebah wajib diisi').max(120),
    nectarSource: z.string().trim().min(2, 'Sumber nektar wajib diisi').max(120),
    color: z.enum(HONEY_COLORS, { message: 'Warna madu tidak valid.' }),
    taste: z.enum(HONEY_TASTES, { message: 'Profil rasa madu tidak valid.' }),
    packageVolumeMl: z.coerce
      .number()
      .int('Volume kemasan harus bilangan bulat')
      .min(1, 'Volume kemasan minimal 1 ml')
      .max(100000, 'Volume kemasan terlalu besar'),
    packageType: z.enum(HONEY_PACKAGE_TYPES, { message: 'Jenis kemasan madu tidak valid.' }),
    originLocation: z.string().trim().min(2, 'Daerah atau kebun asal wajib diisi').max(160),
    harvestDate: optionalDateSchema.optional(),
    expiryDate: requiredDateSchema,
    pirtNumber: z.string().trim().max(80).optional().nullable(),
    halalStatus: z.boolean().default(false),
    usageNote: z.string().trim().max(2000).optional().nullable(),
  })
  .strict()
  .refine(
    (data) => !data.harvestDate || data.expiryDate.getTime() >= data.harvestDate.getTime(),
    {
      message: 'Tanggal kedaluwarsa tidak boleh sebelum tanggal panen.',
      path: ['expiryDate'],
    },
  )

const imagesArraySchema = z
  .array(z.string().trim().min(1, 'URL foto tidak boleh kosong').max(2000))
  .max(4, 'Maksimal 4 foto per produk')
  .optional()
  .nullable()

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
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    inStock: z
      .enum(['true', 'false'])
      .transform((val) => val === 'true')
      .optional(),
    flowerColor: z.enum(FLOWER_COLORS).optional(),
    growthStage: z.enum(GROWTH_STAGES).optional(),
    careDifficulty: z.enum(CARE_DIFFICULTIES).optional(),
    bloomStatus: z.enum(BLOOM_STATUSES).optional(),
    orchidType: z.enum(ORCHID_TYPES).optional(),
    nectarSource: z.string().trim().optional(),
    packageVolumeMl: z.coerce.number().int().min(1).optional(),
    taste: z.enum(HONEY_TASTES).optional(),
    halalStatus: z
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
  body: z
    .object({
      name: z.string().trim().min(2, 'Nama produk minimal 2 karakter').max(180),
      slug: z.string().trim().max(200).optional(),
      categoryId: z.string().trim().optional().nullable(),
      price: z.coerce.number().int().min(0, 'Harga tidak boleh negatif').default(0),
      unit: z.string().trim().min(1, 'Satuan wajib diisi').max(50).default('paket'),
      stock: z.coerce.number().int().min(0, 'Stok tidak boleh negatif').default(0),
      status: z.enum(['ACTIVE', 'DRAFT']).default('ACTIVE'),
      featured: z.boolean().default(false),
      image: z.string().trim().max(2000).optional().nullable(),
      images: imagesArraySchema,
      shortDescription: z.string().trim().max(300).optional().nullable(),
      description: z.string().trim().max(10000).optional().nullable(),
      storageLocation: z.string().trim().max(160).optional().nullable(),
      suitableFor: z.string().trim().max(160).optional().nullable(),
      orchidAttribute: orchidAttributeSchema.optional().nullable(),
      honeyAttribute: honeyAttributeSchema.optional().nullable(),
    })
    .strict()
    .refine(
      (data) =>
        Boolean(data.image && data.image.trim()) ||
        (Array.isArray(data.images) && data.images.some((item) => Boolean(item && item.trim()))),
      {
        message: 'Foto produk wajib diunggah minimal 1 foto.',
        path: ['image'],
      },
    ),
}

export const updateProductSchema = {
  params: productIdParamSchema.params,
  body: z
    .object({
      name: z.string().trim().min(2, 'Nama produk minimal 2 karakter').max(180).optional(),
      slug: z.string().trim().max(200).optional(),
      categoryId: z.string().trim().optional().nullable(),
      price: z.coerce.number().int().min(0, 'Harga tidak boleh negatif').optional(),
      unit: z.string().trim().min(1, 'Satuan wajib diisi').max(50).optional(),
      stock: z.coerce.number().int().min(0, 'Stok tidak boleh negatif').optional(),
      status: z.enum(['ACTIVE', 'DRAFT']).optional(),
      featured: z.boolean().optional(),
      image: z.string().trim().max(2000).optional().nullable(),
      images: imagesArraySchema,
      shortDescription: z.string().trim().max(300).optional().nullable(),
      description: z.string().trim().max(10000).optional().nullable(),
      storageLocation: z.string().trim().max(160).optional().nullable(),
      suitableFor: z.string().trim().max(160).optional().nullable(),
      orchidAttribute: orchidAttributeSchema.optional().nullable(),
      honeyAttribute: honeyAttributeSchema.optional().nullable(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Minimal satu field harus diubah.',
    })
    .refine(
      (data) => {
        if (data.image === undefined && data.images === undefined) return true
        const hasPrimary = Boolean(data.image && data.image.trim())
        const hasArrayPhoto =
          Array.isArray(data.images) && data.images.some((item) => Boolean(item && item.trim()))
        if (data.images !== undefined) {
          return hasPrimary || hasArrayPhoto
        }
        return hasPrimary
      },
      {
        message: 'Produk wajib memiliki minimal 1 foto produk.',
        path: ['image'],
      },
    ),
}

export const updateProductFlagsSchema = {
  params: productIdParamSchema.params,
  body: z
    .object({
      status: z.enum(['ACTIVE', 'DRAFT']).optional(),
      featured: z.boolean().optional(),
    })
    .strict()
    .refine((data) => data.status !== undefined || data.featured !== undefined, {
      message: 'Sertakan status atau featured yang ingin diperbarui.',
    }),
}
