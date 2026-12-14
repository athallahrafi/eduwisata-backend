import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'
import { slugify } from '../utils/slugify.js'
import { recordActivity } from './notification.service.js'

const formatProduct = (prod) => ({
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
        color: prod.category.color,
      }
    : null,
  price: prod.price,
  unit: prod.unit,
  stock: prod.stock,
  status: prod.status,
  featured: prod.featured,
  image: prod.image,
  shortDescription: prod.shortDescription,
  description: prod.description,
  createdById: prod.createdById || null,
  createdByName: prod.createdBy?.name || prod.createdByName || null,
  updatedById: prod.updatedById || null,
  updatedByName: prod.updatedBy?.name || prod.updatedByName || null,
  deletedById: prod.deletedById || null,
  deletedByName: prod.deletedBy?.name || prod.deletedByName || null,
  deletedAt: prod.deletedAt || null,
  createdAt: prod.createdAt,
  updatedAt: prod.updatedAt,
})

const PRODUCT_INCLUDE = {
  category: true,
  createdBy: { select: { id: true, name: true } },
  updatedBy: { select: { id: true, name: true } },
  deletedBy: { select: { id: true, name: true } },
}

const ensureCategoryExistsIfProvided = async (categoryId) => {
  if (!categoryId) return
  const cat = await prisma.category.findUnique({ where: { id: categoryId } })
  if (!cat) {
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

export const listProducts = async ({
  page = 1,
  limit = 12,
  search,
  categoryId,
  categorySlug,
  status,
  featured,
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
  await ensureCategoryExistsIfProvided(payload.categoryId)

  const finalSlug = slugify(payload.slug || payload.name)
  if (!finalSlug) {
    throw ApiError.badRequest('Slug produk tidak valid.')
  }

  const actorName = user?.name || 'Admin Eduwisata'
  const created = await prisma.product.create({
    data: {
      name: payload.name,
      slug: finalSlug,
      categoryId: payload.categoryId || null,
      price: payload.price ?? 0,
      unit: payload.unit || 'paket',
      stock: payload.stock ?? 0,
      status: payload.status || 'ACTIVE',
      featured: Boolean(payload.featured),
      image: payload.image ?? null,
      shortDescription: payload.shortDescription ?? null,
      description: payload.description ?? null,
      createdById: user?.id || null,
      createdByName: actorName,
      updatedById: user?.id || null,
      updatedByName: actorName,
    },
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
  const existing = await prisma.product.findUnique({ where: { id } })
  if (!existing || existing.deletedAt) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }

  if (payload.categoryId !== undefined) {
    await ensureCategoryExistsIfProvided(payload.categoryId)
  }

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
  if (payload.image !== undefined) data.image = payload.image
  if (payload.shortDescription !== undefined) data.shortDescription = payload.shortDescription
  if (payload.description !== undefined) data.description = payload.description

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
