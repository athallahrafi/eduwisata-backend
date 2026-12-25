import sanitizeHtml from 'sanitize-html'
import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'
import { slugify } from '../utils/slugify.js'
import { recordActivity } from './notification.service.js'

const VALID_ARTICLE_IMAGE_ALIGNS = new Set([
  'left',
  'center',
  'right',
  'float-left',
  'float-right',
  'full',
])

const ALLOWED_FIGURE_CLASSES = [
  'edu-article-figure',
  'edu-img-align-left',
  'edu-img-align-center',
  'edu-img-align-right',
  'edu-img-align-float-left',
  'edu-img-align-float-right',
  'edu-img-align-full',
]

const normalizeArticleImageAlign = (rawAlign = '') => {
  const clean = String(rawAlign || '').trim().toLowerCase()
  return VALID_ARTICLE_IMAGE_ALIGNS.has(clean) ? clean : 'center'
}

const clampArticleImageWidth = (rawWidth, align = 'center') => {
  if (align === 'full') return 100
  const parsed = Number.parseInt(String(rawWidth ?? ''), 10)
  const base = Number.isFinite(parsed) ? parsed : 75
  const max = align === 'float-left' || align === 'float-right' ? 65 : 100
  return Math.min(Math.max(base, 20), max)
}

export const sanitizeArticleHtml = (html = '') =>
  sanitizeHtml(String(html || ''), {
    allowedTags: [
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'p',
      'br',
      'hr',
      'strong',
      'b',
      'em',
      'i',
      'u',
      's',
      'blockquote',
      'pre',
      'code',
      'ul',
      'ol',
      'li',
      'a',
      'img',
      'figure',
      'figcaption',
      'span',
      'div',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
    ],
    allowedAttributes: {
      a: ['href', 'name', 'target', 'rel'],
      figure: ['class', 'style', 'data-align', 'data-width'],
      figcaption: ['class'],
      img: ['src', 'alt', 'title', 'width', 'height', 'loading', 'class', 'style'],
      '*': ['class'],
    },
    allowedClasses: {
      figure: ALLOWED_FIGURE_CLASSES,
      figcaption: ['edu-article-figcaption'],
      img: ['edu-article-img'],
    },
    allowedStyles: {
      figure: {
        width: [/^(?:100|[2-9]\d)%$/],
      },
      img: {
        'max-width': [/^100%$/],
        width: [/^(?:100|[2-9]\d)%$/],
        height: [/^auto$/],
        'border-radius': [/^\d+(?:\.\d+)?(?:px|rem)$/],
        margin: [
          /^(?:0|\d+(?:\.\d+)?(?:px|rem)|auto)(?:\s+(?:0|\d+(?:\.\d+)?(?:px|rem)|auto)){0,3}$/,
        ],
      },
    },
    allowedSchemes: ['http', 'https'],
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          ...(attribs.target === '_blank' ? { rel: 'noopener noreferrer' } : {}),
        },
      }),
      figure: (tagName, attribs) => {
        const alignFromClass = (attribs.class || '')
          .split(/\s+/)
          .find((cls) => cls.startsWith('edu-img-align-'))
          ?.replace('edu-img-align-', '')
        const align = normalizeArticleImageAlign(attribs['data-align'] || alignFromClass)
        const styleWidthMatch = String(attribs.style || '').match(
          /(?:^|;)\s*width\s*:\s*(\d{1,3})%/i,
        )
        const width = clampArticleImageWidth(
          attribs['data-width'] || styleWidthMatch?.[1] || (align === 'full' ? 100 : 75),
          align,
        )
        return {
          tagName,
          attribs: {
            class: `edu-article-figure edu-img-align-${align}`,
            'data-align': align,
            'data-width': String(width),
            style: `width: ${width}%`,
          },
        }
      },
      figcaption: (tagName) => ({
        tagName,
        attribs: { class: 'edu-article-figcaption' },
      }),
      img: (tagName, attribs) => {
        const next = { ...attribs }
        if (next.loading && next.loading !== 'lazy' && next.loading !== 'eager') {
          delete next.loading
        }
        return { tagName, attribs: next }
      },
    },
  })

const stripHtml = (html = '') =>
  String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const ARTICLE_INCLUDE = {
  createdBy: { select: { id: true, name: true } },
  updatedBy: { select: { id: true, name: true } },
  deletedBy: { select: { id: true, name: true } },
}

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
  createdById: art.createdById || art.authorId || null,
  createdByName: art.createdBy?.name || art.createdByName || art.authorName || null,
  updatedById: art.updatedById || null,
  updatedByName: art.updatedBy?.name || art.updatedByName || null,
  deletedById: art.deletedById || null,
  deletedByName: art.deletedBy?.name || art.deletedByName || null,
  deletedAt: art.deletedAt || null,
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
  onlyDeleted = false,
}) => {
  const where = {
    deletedAt: onlyDeleted ? { not: null } : null,
  }

  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { excerpt: { contains: search, mode: 'insensitive' } },
      { authorName: { contains: search, mode: 'insensitive' } },
      { topic: { contains: search, mode: 'insensitive' } },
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
      orderBy: onlyDeleted
        ? { deletedAt: 'desc' }
        : [{ publishedAt: sortOrder }, { createdAt: sortOrder }],
      include: ARTICLE_INCLUDE,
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
  const article = await prisma.article.findUnique({
    where: { id },
    include: ARTICLE_INCLUDE,
  })
  if (!article || article.deletedAt || (publishedOnly && article.status !== 'PUBLISHED')) {
    throw ApiError.notFound('Artikel tidak ditemukan.')
  }
  return formatArticle(article)
}

export const getArticleBySlug = async (slug, { publishedOnly = false } = {}) => {
  const article = await prisma.article.findUnique({
    where: { slug },
    include: ARTICLE_INCLUDE,
  })
  if (!article || article.deletedAt || (publishedOnly && article.status !== 'PUBLISHED')) {
    throw ApiError.notFound('Artikel tidak ditemukan.')
  }
  return formatArticle(article)
}

export const createArticle = async (payload, user) => {
  const finalSlug = slugify(payload.slug || payload.title)
  if (!finalSlug) {
    throw ApiError.badRequest('Slug artikel tidak valid.')
  }

  const sanitizedContent = sanitizeArticleHtml(payload.content)
  const autoExcerpt =
    payload.excerpt?.trim() || `${stripHtml(sanitizedContent).slice(0, 160)}...`

  const publishedAt =
    payload.publishedAt !== undefined && payload.publishedAt !== null
      ? new Date(payload.publishedAt)
      : payload.status === 'PUBLISHED'
        ? new Date()
        : null

  const actorName = user?.name || 'Admin Eduwisata'
  const created = await prisma.article.create({
    data: {
      title: payload.title,
      slug: finalSlug,
      excerpt: autoExcerpt.slice(0, 400),
      content: sanitizedContent,
      coverImage: payload.coverImage ?? null,
      authorName: payload.authorName || actorName,
      authorId: user?.id || null,
      createdById: user?.id || null,
      createdByName: actorName,
      updatedById: user?.id || null,
      updatedByName: actorName,
      topic: payload.topic || 'Umum',
      tags: payload.tags || [],
      status: payload.status || 'DRAFT',
      publishedAt,
    },
    include: ARTICLE_INCLUDE,
  })

  await recordActivity({
    action: 'CREATE',
    entityType: 'ARTICLE',
    entityId: created.id,
    entityTitle: created.title,
    user,
  })

  return formatArticle(created)
}

export const updateArticle = async (id, payload, user) => {
  const existing = await prisma.article.findUnique({ where: { id } })
  if (!existing || existing.deletedAt) {
    throw ApiError.notFound('Artikel tidak ditemukan.')
  }

  const data = {
    updatedById: user?.id || null,
    updatedByName: user?.name || 'Admin Eduwisata',
  }
  if (payload.title !== undefined) data.title = payload.title
  if (payload.slug !== undefined || payload.title !== undefined) {
    const computed = slugify(payload.slug || payload.title || existing.slug)
    if (!computed) {
      throw ApiError.badRequest('Slug artikel tidak valid.')
    }
    data.slug = computed
  }
  if (payload.excerpt !== undefined) data.excerpt = payload.excerpt
  if (payload.content !== undefined) data.content = sanitizeArticleHtml(payload.content)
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
    include: ARTICLE_INCLUDE,
  })

  await recordActivity({
    action: 'UPDATE',
    entityType: 'ARTICLE',
    entityId: updated.id,
    entityTitle: updated.title,
    user,
  })

  return formatArticle(updated)
}

export const updateArticleStatus = async (id, status, user) => {
  const existing = await prisma.article.findUnique({ where: { id } })
  if (!existing || existing.deletedAt) {
    throw ApiError.notFound('Artikel tidak ditemukan.')
  }

  const updated = await prisma.article.update({
    where: { id },
    data: {
      status,
      ...(status === 'PUBLISHED' && !existing.publishedAt ? { publishedAt: new Date() } : {}),
      updatedById: user?.id || null,
      updatedByName: user?.name || 'Admin Eduwisata',
    },
    include: ARTICLE_INCLUDE,
  })

  await recordActivity({
    action: 'UPDATE',
    entityType: 'ARTICLE',
    entityId: updated.id,
    entityTitle: updated.title,
    message: `${user?.name || 'Sistem'} mengubah status artikel "${updated.title}" menjadi ${status}`,
    user,
  })

  return formatArticle(updated)
}

export const deleteArticle = async (id, user) => {
  const existing = await prisma.article.findUnique({ where: { id } })
  if (!existing || existing.deletedAt) {
    throw ApiError.notFound('Artikel tidak ditemukan.')
  }

  const now = new Date()
  const archivedSlug = `${existing.slug.slice(0, 215)}-del-${Date.now()}`

  await prisma.article.update({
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
    entityType: 'ARTICLE',
    entityId: existing.id,
    entityTitle: existing.title,
    user,
  })

  return {
    deleted: true,
    id,
    deletedByName: user?.name || 'Admin Eduwisata',
    deletedAt: now,
  }
}
