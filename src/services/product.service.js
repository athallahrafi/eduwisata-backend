import { prisma } from '../config/prisma.js'
import { resolveCategoryType } from '../constants/productAttributeOptions.js'
import { ApiError } from '../utils/ApiError.js'
import { slugify } from '../utils/slugify.js'
import { recordActivity } from './notification.service.js'

const normalizeImages = (images, fallbackImage) => {
  const candidates = []
  if (Array.isArray(images)) candidates.push(...images)
  if (typeof fallbackImage === 'string' && fallbackImage.trim()) {
    candidates.unshift(fallbackImage.trim())
  }
  const unique = []
  for (const src of candidates) {
    if (typeof src === 'string' && src.trim() && !unique.includes(src.trim())) {
      unique.push(src.trim())
    }
    if (unique.length >= 4) break
  }
  return unique
}

const formatProduct = (prod) => {
  const images = normalizeImages(prod.images, prod.image)
  return {
    kind: 'eduwisata#product',
    id: prod.id,
    name: prod.name,
    slug: prod.slug,
    categoryId: prod.categoryId,
    category: prod.category
      ? {
          id: prod.category.id,
          name: prod.category.name,
          slug: prod.category.slug,
          type: resolveCategoryType(prod.category),
          color: prod.category.color,
        }
      : null,
    price: prod.price,
    unit: prod.unit,
    stock: prod.stock,
    status: prod.status,
    featured: prod.featured,
    image: images[0] || prod.image || null,
    images,
    shortDescription: prod.shortDescription,
    description: prod.description,
    storageLocation: prod.storageLocation || null,
    suitableFor: prod.suitableFor || null,
    orchidAttribute: prod.orchidAttribute || null,
    honeyAttribute: prod.honeyAttribute || null,
    createdById: prod.createdById || null,
    createdByName: prod.createdBy?.name || prod.createdByName || null,
    updatedById: prod.updatedById || null,
    updatedByName: prod.updatedBy?.name || prod.updatedByName || null,
    deletedById: prod.deletedById || null,
    deletedByName: prod.deletedBy?.name || prod.deletedByName || null,
    deletedAt: prod.deletedAt || null,
    createdAt: prod.createdAt,
    updatedAt: prod.updatedAt,
  }
}

const PRODUCT_INCLUDE = {
  category: true,
  orchidAttribute: true,
  honeyAttribute: true,
  createdBy: { select: { id: true, name: true } },
  updatedBy: { select: { id: true, name: true } },
  deletedBy: { select: { id: true, name: true } },
}

const resolveCategoryAndValidateAttributes = async (
  categoryId,
  payload,
  { existingProduct = null } = {},
) => {
  let category = null
  if (categoryId) {
    category = await prisma.category.findUnique({ where: { id: categoryId } })
    if (!category) {
      throw ApiError.badRequest('Kategori produk yang dipilih tidak ditemukan.', [
        {
          domain: 'validation',
          reason: 'invalidCategory',
          message: 'categoryId tidak valid.',
          location: 'categoryId',
          locationType: 'body',
        },
      ])
    }
  }

  const categoryType = resolveCategoryType(category)

  if (payload.orchidAttribute && categoryType !== 'anggrek') {
    throw ApiError.badRequest(
      'Atribut spesifik anggrek hanya boleh diisi untuk kategori Anggrek.',
      [{ reason: 'categoryMismatch', location: 'orchidAttribute', locationType: 'body' }],
    )
  }

  if (payload.honeyAttribute && categoryType !== 'madu_lanceng') {
    throw ApiError.badRequest(
      'Atribut spesifik madu lanceng hanya boleh diisi untuk kategori Madu Lanceng.',
      [{ reason: 'categoryMismatch', location: 'honeyAttribute', locationType: 'body' }],
    )
  }

  const hasExistingOrchid = Boolean(existingProduct?.orchidAttribute)
  const hasExistingHoney = Boolean(existingProduct?.honeyAttribute)

  if (categoryType === 'anggrek' && !payload.orchidAttribute && !hasExistingOrchid) {
    throw ApiError.badRequest(
      'Atribut spesifikasi anggrek wajib dilengkapi untuk produk kategori Anggrek.',
      [{ reason: 'requiredOrchidAttributes', location: 'orchidAttribute', locationType: 'body' }],
    )
  }

  if (categoryType === 'madu_lanceng' && !payload.honeyAttribute && !hasExistingHoney) {
    throw ApiError.badRequest(
      'Atribut spesifikasi madu lanceng wajib dilengkapi untuk produk kategori Madu Lanceng.',
      [{ reason: 'requiredHoneyAttributes', location: 'honeyAttribute', locationType: 'body' }],
    )
  }

  return { category, categoryType }
}

const sanitizeOrchidData = (raw) => ({
  localName: raw.localName,
  scientificName: raw.scientificName || null,
  orchidType: raw.orchidType,
  flowerColor: raw.flowerColor,
  flowerPattern: raw.flowerPattern,
  growthStage: raw.growthStage,
  bloomStatus: raw.bloomStatus,
  potSize: raw.potSize,
  careDifficulty: raw.careDifficulty,
  lightRequirement: raw.lightRequirement,
  careNotes: raw.careNotes || null,
})

const sanitizeHoneyData = (raw) => ({
  beeSpecies: raw.beeSpecies,
  nectarSource: raw.nectarSource,
  color: raw.color,
  taste: raw.taste,
  packageVolumeMl: Number(raw.packageVolumeMl),
  packageType: raw.packageType,
  originLocation: raw.originLocation,
  harvestDate: raw.harvestDate || null,
  expiryDate: raw.expiryDate,
  pirtNumber: raw.pirtNumber || null,
  halalStatus: Boolean(raw.halalStatus),
  usageNote: raw.usageNote || null,
})

export const listProducts = async ({
  page = 1,
  limit = 12,
  search,
  categoryId,
  categorySlug,
  status,
  featured,
  minPrice,
  maxPrice,
  inStock,
  flowerColor,
  growthStage,
  careDifficulty,
  bloomStatus,
  orchidType,
  nectarSource,
  packageVolumeMl,
  taste,
  halalStatus,
  sortBy = 'createdAt',
  sortOrder = 'desc',
  onlyDeleted = false,
}) => {
  const where = {
    deletedAt: onlyDeleted ? { not: null } : null,
  }

  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { shortDescription: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
      { slug: { contains: search, mode: 'insensitive' } },
      { orchidAttribute: { is: { localName: { contains: search, mode: 'insensitive' } } } },
      { honeyAttribute: { is: { nectarSource: { contains: search, mode: 'insensitive' } } } },
    ]
  }

  if (categoryId) {
    where.categoryId = categoryId === 'uncategorized' ? null : categoryId
  }

  if (categorySlug) {
    where.category = { slug: categorySlug }
  }

  if (status) {
    where.status = status
  }

  if (featured !== undefined) {
    where.featured = featured
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    where.price = {}
    if (minPrice !== undefined) where.price.gte = minPrice
    if (maxPrice !== undefined) where.price.lte = maxPrice
  }

  if (inStock === true) {
    where.stock = { gt: 0 }
  } else if (inStock === false) {
    where.stock = { lte: 0 }
  }

  const orchidFilter = {}
  if (flowerColor) orchidFilter.flowerColor = flowerColor
  if (growthStage) orchidFilter.growthStage = growthStage
  if (careDifficulty) orchidFilter.careDifficulty = careDifficulty
  if (bloomStatus) orchidFilter.bloomStatus = bloomStatus
  if (orchidType) orchidFilter.orchidType = orchidType
  if (Object.keys(orchidFilter).length > 0) {
    where.orchidAttribute = { is: orchidFilter }
  }

  const honeyFilter = {}
  if (nectarSource) honeyFilter.nectarSource = { contains: nectarSource, mode: 'insensitive' }
  if (packageVolumeMl !== undefined) honeyFilter.packageVolumeMl = packageVolumeMl
  if (taste) honeyFilter.taste = taste
  if (halalStatus !== undefined) honeyFilter.halalStatus = halalStatus
  if (Object.keys(honeyFilter).length > 0) {
    where.honeyAttribute = { is: honeyFilter }
  }

  const skip = (page - 1) * limit
  const [totalItems, rows] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      skip,
      take: limit,
      orderBy: onlyDeleted ? { deletedAt: 'desc' } : { [sortBy]: sortOrder },
      include: PRODUCT_INCLUDE,
    }),
  ])

  return {
    items: rows.map(formatProduct),
    totalItems,
    page,
    limit,
  }
}

export const getProductById = async (id, { activeOnly = false } = {}) => {
  const product = await prisma.product.findUnique({
    where: { id },
    include: PRODUCT_INCLUDE,
  })
  if (!product || product.deletedAt || (activeOnly && product.status !== 'ACTIVE')) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }
  return formatProduct(product)
}

export const getProductBySlug = async (slug, { activeOnly = false } = {}) => {
  const product = await prisma.product.findUnique({
    where: { slug },
    include: PRODUCT_INCLUDE,
  })
  if (!product || product.deletedAt || (activeOnly && product.status !== 'ACTIVE')) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }
  return formatProduct(product)
}

export const createProduct = async (payload, user) => {
  const { categoryType } = await resolveCategoryAndValidateAttributes(payload.categoryId, payload)

  const finalSlug = slugify(payload.slug || payload.name)
  if (!finalSlug) {
    throw ApiError.badRequest('Slug produk tidak valid.')
  }

  const cleanImages = normalizeImages(payload.images, payload.image)
  if (cleanImages.length === 0) {
    throw ApiError.badRequest('Foto produk wajib diunggah minimal 1 foto.', [
      {
        domain: 'validation',
        reason: 'requiredProductImage',
        message: 'Foto produk wajib diunggah minimal 1 foto.',
        location: 'image',
        locationType: 'body',
      },
    ])
  }
  const actorName = user?.name || 'Admin Eduwisata'

  const createData = {
    name: payload.name,
    slug: finalSlug,
    categoryId: payload.categoryId || null,
    price: payload.price ?? 0,
    unit: payload.unit || (categoryType === 'anggrek' ? 'pot' : categoryType === 'madu_lanceng' ? 'botol' : 'paket'),
    stock: payload.stock ?? 0,
    status: payload.status || 'ACTIVE',
    featured: Boolean(payload.featured),
    image: cleanImages[0] ?? null,
    images: cleanImages,
    shortDescription: payload.shortDescription ?? null,
    description: payload.description ?? null,
    storageLocation: payload.storageLocation || null,
    suitableFor: payload.suitableFor || null,
    createdById: user?.id || null,
    createdByName: actorName,
    updatedById: user?.id || null,
    updatedByName: actorName,
  }

  if (categoryType === 'anggrek' && payload.orchidAttribute) {
    createData.orchidAttribute = {
      create: sanitizeOrchidData(payload.orchidAttribute),
    }
  }
  if (categoryType === 'madu_lanceng' && payload.honeyAttribute) {
    createData.honeyAttribute = {
      create: sanitizeHoneyData(payload.honeyAttribute),
    }
  }

  const created = await prisma.product.create({
    data: createData,
    include: PRODUCT_INCLUDE,
  })

  await recordActivity({
    action: 'CREATE',
    entityType: 'PRODUCT',
    entityId: created.id,
    entityTitle: created.name,
    user,
  })

  return formatProduct(created)
}

export const updateProduct = async (id, payload, user) => {
  const existing = await prisma.product.findUnique({
    where: { id },
    include: {
      category: true,
      orchidAttribute: true,
      honeyAttribute: true,
    },
  })
  if (!existing || existing.deletedAt) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }

  const targetCategoryId =
    payload.categoryId !== undefined ? payload.categoryId : existing.categoryId

  const { categoryType } = await resolveCategoryAndValidateAttributes(targetCategoryId, payload, {
    existingProduct: existing,
  })

  const data = {
    updatedById: user?.id || null,
    updatedByName: user?.name || 'Admin Eduwisata',
  }
  if (payload.name !== undefined) data.name = payload.name
  if (payload.slug !== undefined || payload.name !== undefined) {
    const computed = slugify(payload.slug || payload.name || existing.slug)
    if (!computed) {
      throw ApiError.badRequest('Slug produk tidak valid.')
    }
    data.slug = computed
  }
  if (payload.categoryId !== undefined) data.categoryId = payload.categoryId || null
  if (payload.price !== undefined) data.price = payload.price
  if (payload.unit !== undefined) data.unit = payload.unit
  if (payload.stock !== undefined) data.stock = payload.stock
  if (payload.status !== undefined) data.status = payload.status
  if (payload.featured !== undefined) data.featured = payload.featured

  if (payload.images !== undefined || payload.image !== undefined) {
    const cleanImages = normalizeImages(
      payload.images !== undefined ? payload.images : existing.images,
      payload.image !== undefined ? payload.image : undefined,
    )
    if (cleanImages.length === 0) {
      throw ApiError.badRequest('Produk wajib memiliki minimal 1 foto produk.', [
        {
          domain: 'validation',
          reason: 'requiredProductImage',
          message: 'Produk wajib memiliki minimal 1 foto produk.',
          location: 'image',
          locationType: 'body',
        },
      ])
    }
    data.images = cleanImages
    data.image = cleanImages[0] ?? null
  }

  if (payload.shortDescription !== undefined) data.shortDescription = payload.shortDescription
  if (payload.description !== undefined) data.description = payload.description
  if (payload.storageLocation !== undefined) data.storageLocation = payload.storageLocation || null
  if (payload.suitableFor !== undefined) data.suitableFor = payload.suitableFor || null

  if (categoryType === 'anggrek') {
    if (payload.orchidAttribute) {
      const orchidFields = sanitizeOrchidData(payload.orchidAttribute)
      data.orchidAttribute = {
        upsert: {
          create: orchidFields,
          update: orchidFields,
        },
      }
    }
    if (existing.honeyAttribute) {
      data.honeyAttribute = { delete: true }
    }
  } else if (categoryType === 'madu_lanceng') {
    if (payload.honeyAttribute) {
      const honeyFields = sanitizeHoneyData(payload.honeyAttribute)
      data.honeyAttribute = {
        upsert: {
          create: honeyFields,
          update: honeyFields,
        },
      }
    }
    if (existing.orchidAttribute) {
      data.orchidAttribute = { delete: true }
    }
  } else if (payload.categoryId !== undefined) {
    if (existing.orchidAttribute) data.orchidAttribute = { delete: true }
    if (existing.honeyAttribute) data.honeyAttribute = { delete: true }
  }

  const updated = await prisma.product.update({
    where: { id },
    data,
    include: PRODUCT_INCLUDE,
  })

  await recordActivity({
    action: 'UPDATE',
    entityType: 'PRODUCT',
    entityId: updated.id,
    entityTitle: updated.name,
    user,
  })

  return formatProduct(updated)
}

export const updateProductFlags = async (id, { status, featured }, user) => {
  const existing = await prisma.product.findUnique({ where: { id } })
  if (!existing || existing.deletedAt) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }

  const updated = await prisma.product.update({
    where: { id },
    data: {
      ...(status !== undefined ? { status } : {}),
      ...(featured !== undefined ? { featured } : {}),
      updatedById: user?.id || null,
      updatedByName: user?.name || 'Admin Eduwisata',
    },
    include: PRODUCT_INCLUDE,
  })

  await recordActivity({
    action: 'UPDATE',
    entityType: 'PRODUCT',
    entityId: updated.id,
    entityTitle: updated.name,
    message: `${user?.name || 'Sistem'} memperbarui status produk "${updated.name}"`,
    user,
  })

  return formatProduct(updated)
}

export const deleteProduct = async (id, user) => {
  const existing = await prisma.product.findUnique({ where: { id } })
  if (!existing || existing.deletedAt) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }

  const now = new Date()
  const archivedSlug = `${existing.slug.slice(0, 175)}-del-${Date.now()}`

  await prisma.product.update({
    where: { id },
    data: {
      slug: archivedSlug,
      deletedAt: now,
      deletedById: user?.id || null,
      deletedByName: user?.name || 'Admin Eduwisata',
    },
  })

  await recordActivity({
    action: 'DELETE',
    entityType: 'PRODUCT',
    entityId: existing.id,
    entityTitle: existing.name,
    user,
  })

  return {
    deleted: true,
    id,
    deletedByName: user?.name || 'Admin Eduwisata',
    deletedAt: now,
  }
}
