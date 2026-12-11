import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'
import { slugify } from '../utils/slugify.js'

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
  createdAt: prod.createdAt,
  updatedAt: prod.updatedAt,
})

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
}) => {
  const where = {}

  if (search) {
    where.OR = [
      { name: { contains: search } },
      { shortDescription: { contains: search } },
      { description: { contains: search } },
      { slug: { contains: search } },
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
      orderBy: { [sortBy]: sortOrder },
      include: { category: true },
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
    include: { category: true },
  })
  if (!product || (activeOnly && product.status !== 'ACTIVE')) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }
  return formatProduct(product)
}

export const getProductBySlug = async (slug, { activeOnly = false } = {}) => {
  const product = await prisma.product.findUnique({
    where: { slug },
    include: { category: true },
  })
  if (!product || (activeOnly && product.status !== 'ACTIVE')) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }
  return formatProduct(product)
}

export const createProduct = async (payload) => {
  await ensureCategoryExistsIfProvided(payload.categoryId)

  const finalSlug = slugify(payload.slug || payload.name)
  if (!finalSlug) {
    throw ApiError.badRequest('Slug produk tidak valid.')
  }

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
    },
    include: { category: true },
  })

  return formatProduct(created)
}

export const updateProduct = async (id, payload) => {
  const existing = await prisma.product.findUnique({ where: { id } })
  if (!existing) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }

  if (payload.categoryId !== undefined) {
    await ensureCategoryExistsIfProvided(payload.categoryId)
  }

  const data = {}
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
    include: { category: true },
  })

  return formatProduct(updated)
}

export const updateProductFlags = async (id, { status, featured }) => {
  const existing = await prisma.product.findUnique({ where: { id } })
  if (!existing) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }

  const updated = await prisma.product.update({
    where: { id },
    data: {
      ...(status !== undefined ? { status } : {}),
      ...(featured !== undefined ? { featured } : {}),
    },
    include: { category: true },
  })

  return formatProduct(updated)
}

export const deleteProduct = async (id) => {
  const existing = await prisma.product.findUnique({ where: { id } })
  if (!existing) {
    throw ApiError.notFound('Produk tidak ditemukan.')
  }

  await prisma.product.delete({ where: { id } })
  return { deleted: true, id }
}
