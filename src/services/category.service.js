import { prisma } from '../config/prisma.js'
import { resolveCategoryType } from '../constants/productAttributeOptions.js'
import { ApiError } from '../utils/ApiError.js'
import { slugify } from '../utils/slugify.js'
import { recordActivity } from './notification.service.js'

const formatCategory = (cat) => ({
  kind: 'eduwisata#category',
  id: cat.id,
  name: cat.name,
  slug: cat.slug,
  type: resolveCategoryType(cat),
  color: cat.color,
  description: cat.description,
  productCount: cat._count?.products ?? 0,
  createdAt: cat.createdAt,
  updatedAt: cat.updatedAt,
})

export const listCategories = async ({ page = 1, limit = 20, search, activeProductsOnly = false }) => {
  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { slug: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ],
      }
    : {}

  const skip = (page - 1) * limit
  const [totalItems, rows] = await Promise.all([
    prisma.category.count({ where }),
    prisma.category.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: {
            products: activeProductsOnly
              ? { where: { status: 'ACTIVE', deletedAt: null } }
              : { where: { deletedAt: null } },
          },
        },
      },
    }),
  ])

  return {
    items: rows.map(formatCategory),
    totalItems,
    page,
    limit,
  }
}

export const getCategoryById = async (id) => {
  const category = await prisma.category.findUnique({
    where: { id },
    include: {
      _count: { select: { products: { where: { deletedAt: null } } } },
    },
  })
  if (!category) {
    throw ApiError.notFound('Kategori tidak ditemukan.')
  }
  return formatCategory(category)
}

export const createCategory = async ({ name, slug, type, color, description }, user) => {
  const finalSlug = slugify(slug || name)
  if (!finalSlug) {
    throw ApiError.badRequest('Slug kategori tidak valid.')
  }

  const created = await prisma.category.create({
    data: {
      name,
      slug: finalSlug,
      type: type || resolveCategoryType({ slug: finalSlug }),
      color: color || 'success',
      description: description ?? null,
    },
    include: {
      _count: { select: { products: { where: { deletedAt: null } } } },
    },
  })

  await recordActivity({
    action: 'CREATE',
    entityType: 'CATEGORY',
    entityId: created.id,
    entityTitle: created.name,
    user,
  })

  return formatCategory(created)
}

export const updateCategory = async (id, payload, user) => {
  const existing = await prisma.category.findUnique({ where: { id } })
  if (!existing) {
    throw ApiError.notFound('Kategori tidak ditemukan.')
  }

  const data = {}
  if (payload.name !== undefined) data.name = payload.name
  if (payload.slug !== undefined || payload.name !== undefined) {
    const computed = slugify(payload.slug || payload.name || existing.slug)
    if (!computed) {
      throw ApiError.badRequest('Slug kategori tidak valid.')
    }
    data.slug = computed
  }
  if (payload.type !== undefined) data.type = payload.type || null
  if (payload.color !== undefined) data.color = payload.color
  if (payload.description !== undefined) data.description = payload.description

  const updated = await prisma.category.update({
    where: { id },
    data,
    include: {
      _count: { select: { products: { where: { deletedAt: null } } } },
    },
  })

  await recordActivity({
    action: 'UPDATE',
    entityType: 'CATEGORY',
    entityId: updated.id,
    entityTitle: updated.name,
    user,
  })

  return formatCategory(updated)
}

export const deleteCategory = async (id, replacementCategoryId, user) => {
  const existing = await prisma.category.findUnique({ where: { id } })
  if (!existing) {
    throw ApiError.notFound('Kategori tidak ditemukan.')
  }

  if (replacementCategoryId) {
    if (replacementCategoryId === id) {
      throw ApiError.badRequest('Kategori pengganti tidak boleh sama dengan kategori yang dihapus.')
    }
    const replacement = await prisma.category.findUnique({
      where: { id: replacementCategoryId },
    })
    if (!replacement) {
      throw ApiError.badRequest('Kategori pengganti tidak ditemukan.')
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.product.updateMany({
      where: { categoryId: id },
      data: { categoryId: replacementCategoryId || null },
    })
    await tx.category.delete({ where: { id } })
  })

  await recordActivity({
    action: 'DELETE',
    entityType: 'CATEGORY',
    entityId: id,
    entityTitle: existing.name,
    user,
  })

  return {
    deleted: true,
    id,
    reassignedTo: replacementCategoryId || null,
  }
}
