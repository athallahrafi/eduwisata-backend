import { prisma } from '../config/prisma.js'
import { getAppearance } from './appearance.service.js'
import { getPageTexts } from './pageText.service.js'
import { getPublicTestimonials } from './testimonial.service.js'
import { ONLINE_TIMEOUT_MS } from './user.service.js'

export const getDashboardSummary = async () => {
  const onlineThreshold = new Date(Date.now() - ONLINE_TIMEOUT_MS)

  const [
    totalProducts,
    activeProducts,
    featuredProducts,
    totalCategories,
    totalArticles,
    publishedArticles,
    totalUsers,
    onlineUsers,
    recentProducts,
    recentArticles,
  ] = await Promise.all([
    prisma.product.count({ where: { deletedAt: null } }),
    prisma.product.count({ where: { status: 'ACTIVE', deletedAt: null } }),
    prisma.product.count({ where: { featured: true, deletedAt: null } }),
    prisma.category.count(),
    prisma.article.count({ where: { deletedAt: null } }),
    prisma.article.count({ where: { status: 'PUBLISHED', deletedAt: null } }),
    prisma.user.count(),
    prisma.user.count({
      where: {
        isOnline: true,
        lastActiveAt: { gte: onlineThreshold },
      },
    }),
    prisma.product.findMany({
      where: { deletedAt: null },
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: { category: true },
    }),
    prisma.article.findMany({
      where: { deletedAt: null },
      take: 5,
      orderBy: { createdAt: 'desc' },
    }),
  ])

  return {
    kind: 'eduwisata#dashboardSummary',
    counts: {
      products: {
        total: totalProducts,
        active: activeProducts,
        draft: totalProducts - activeProducts,
        featured: featuredProducts,
      },
      categories: {
        total: totalCategories,
      },
      articles: {
        total: totalArticles,
        published: publishedArticles,
        draft: totalArticles - publishedArticles,
      },
      users: {
        total: totalUsers,
        online: onlineUsers,
      },
    },
    recentProducts: recentProducts.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      price: p.price,
      status: p.status,
      featured: p.featured,
      category: p.category
        ? { id: p.category.id, name: p.category.name, color: p.category.color }
        : null,
      createdByName: p.createdByName || null,
      updatedByName: p.updatedByName || null,
      createdAt: p.createdAt,
    })),
    recentArticles: recentArticles.map((a) => ({
      id: a.id,
      title: a.title,
      slug: a.slug,
      authorName: a.authorName,
      createdByName: a.createdByName || a.authorName || null,
      updatedByName: a.updatedByName || null,
      topic: a.topic,
      status: a.status,
      publishedAt: a.publishedAt,
      createdAt: a.createdAt,
    })),
  }
}

export const getPublicLandingPayload = async () => {
  const [
    categories,
    featuredProducts,
    latestProducts,
    latestArticles,
    testimonialPayload,
    pageTextPayload,
    appearancePayload,
  ] = await Promise.all([
    prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { products: { where: { status: 'ACTIVE', deletedAt: null } } },
        },
      },
    }),
    prisma.product.findMany({
      where: { status: 'ACTIVE', featured: true, deletedAt: null },
      take: 6,
      orderBy: { createdAt: 'desc' },
      include: { category: true },
    }),
    prisma.product.findMany({
      where: { status: 'ACTIVE', deletedAt: null },
      take: 9,
      orderBy: { createdAt: 'desc' },
      include: { category: true },
    }),
    prisma.article.findMany({
      where: { status: 'PUBLISHED', deletedAt: null },
      take: 4,
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    }),
    getPublicTestimonials().catch((err) => {
      if (err?.code === 'P2021') {
        return { visible: false, items: [] }
      }
      throw err
    }),
    getPageTexts().catch((err) => {
      if (err?.code === 'P2021') {
        return { texts: null }
      }
      throw err
    }),
    getAppearance().catch((err) => {
      if (err?.code === 'P2021') {
        return { carousel: null, covers: null }
      }
      throw err
    }),
  ])

  return {
    kind: 'eduwisata#landingContent',
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      color: c.color,
      description: c.description,
      productCount: c._count.products,
    })),
    featuredProducts,
    latestProducts,
    latestArticles,
    testimonialsVisible: Boolean(testimonialPayload?.visible),
    testimonials: Array.isArray(testimonialPayload?.items) ? testimonialPayload.items : [],
    pageTexts: pageTextPayload?.texts || null,
    appearance: {
      carousel: appearancePayload?.carousel || null,
      covers: appearancePayload?.covers || null,
    },
  }
}
