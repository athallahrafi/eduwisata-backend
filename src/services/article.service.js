import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'
import { slugify } from '../utils/slugify.js'

const stripHtml = (html = '') =>
  String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const formatArticle = (art) => ({
  kind: 'eduwisata#article',
  id: art.id,
  title: art.title,
  slug: art.slug,
  excerpt: art.excerpt,
  content: art.content,
  coverImage: art.coverImage,
  authorName: art.authorName,
  authorId: art.authorId,
  topic: art.topic,
  tags: Array.isArray(art.tags) ? art.tags : [],
  status: art.status,
  publishedAt: art.publishedAt,
  createdAt: art.createdAt,
  updatedAt: art.updatedAt,
})

export const listArticles = async ({
  page = 1,
  limit = 10,
  search,
  status,
  topic,
  sortOrder = 'desc',
}) => {
  const where = {}

  if (search) {
    where.OR = [
      { title: { contains: search } },
      { excerpt: { contains: search } },
      { authorName: { contains: search } },
      { topic: { contains: search } },
    ]
  }

  if (status) {
    where.status = status
  }

  if (topic) {
    where.topic = topic
  }

  const skip = (page - 1) * limit
  const [totalItems, rows] = await Promise.all([
    prisma.article.count({ where }),
    prisma.article.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ publishedAt: sortOrder }, { createdAt: sortOrder }],
    }),
  ])

  return {
    items: rows.map(formatArticle),
    totalItems,
    page,
    limit,
  }
}

export const getArticleById = async (id, { publishedOnly = false } = {}) => {
  const article = await prisma.article.findUnique({ where: { id } })
  if (!article || (publishedOnly && article.status !== 'PUBLISHED')) {
    throw ApiError.notFound('Artikel tidak ditemukan.')
  }
  return formatArticle(article)
}

export const getArticleBySlug = async (slug, { publishedOnly = false } = {}) => {
  const article = await prisma.article.findUnique({ where: { slug } })
  if (!article || (publishedOnly && article.status !== 'PUBLISHED')) {
    throw ApiError.notFound('Artikel tidak ditemukan.')
  }
  return formatArticle(article)
}

export const createArticle = async (payload, user) => {
  const finalSlug = slugify(payload.slug || payload.title)
  if (!finalSlug) {
    throw ApiError.badRequest('Slug artikel tidak valid.')
  }

  const autoExcerpt =
    payload.excerpt?.trim() || `${stripHtml(payload.content).slice(0, 160)}...`

  const publishedAt =
    payload.publishedAt !== undefined && payload.publishedAt !== null
      ? new Date(payload.publishedAt)
      : payload.status === 'PUBLISHED'
        ? new Date()
        : null

  const created = await prisma.article.create({
    data: {
      title: payload.title,
      slug: finalSlug,
      excerpt: autoExcerpt.slice(0, 400),
      content: payload.content,
      coverImage: payload.coverImage ?? null,
      authorName: payload.authorName || user?.name || 'Admin Eduwisata',
      authorId: user?.id || null,
      topic: payload.topic || 'Umum',
      tags: payload.tags || [],
      status: payload.status || 'DRAFT',
      publishedAt,
    },
  })

  return formatArticle(created)
}

export const updateArticle = async (id, payload) => {
  const existing = await prisma.article.findUnique({ where: { id } })
  if (!existing) {
    throw ApiError.notFound('Artikel tidak ditemukan.')
  }

  const data = {}
  if (payload.title !== undefined) data.title = payload.title
  if (payload.slug !== undefined || payload.title !== undefined) {
    const computed = slugify(payload.slug || payload.title || existing.slug)
    if (!computed) {
      throw ApiError.badRequest('Slug artikel tidak valid.')
    }
    data.slug = computed
  }
  if (payload.excerpt !== undefined) data.excerpt = payload.excerpt
  if (payload.content !== undefined) data.content = payload.content
  if (payload.coverImage !== undefined) data.coverImage = payload.coverImage
  if (payload.authorName !== undefined) data.authorName = payload.authorName
  if (payload.topic !== undefined) data.topic = payload.topic
  if (payload.tags !== undefined) data.tags = payload.tags
  if (payload.status !== undefined) {
    data.status = payload.status
    if (payload.status === 'PUBLISHED' && !existing.publishedAt && payload.publishedAt === undefined) {
      data.publishedAt = new Date()
    }
  }
  if (payload.publishedAt !== undefined) {
    data.publishedAt = payload.publishedAt ? new Date(payload.publishedAt) : null
  }

  const updated = await prisma.article.update({
    where: { id },
    data,
  })

  return formatArticle(updated)
}

export const updateArticleStatus = async (id, status) => {
  const existing = await prisma.article.findUnique({ where: { id } })
  if (!existing) {
    throw ApiError.notFound('Artikel tidak ditemukan.')
  }

  const updated = await prisma.article.update({
    where: { id },
    data: {
      status,
      ...(status === 'PUBLISHED' && !existing.publishedAt ? { publishedAt: new Date() } : {}),
    },
  })

  return formatArticle(updated)
}

export const deleteArticle = async (id) => {
  const existing = await prisma.article.findUnique({ where: { id } })
  if (!existing) {
    throw ApiError.notFound('Artikel tidak ditemukan.')
  }

  await prisma.article.delete({ where: { id } })
  return { deleted: true, id }
}
