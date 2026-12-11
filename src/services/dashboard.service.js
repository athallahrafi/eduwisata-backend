import { prisma } from '../config/prisma.js'

export const getDashboardSummary = async () => {
  const [
    totalProducts,
    activeProducts,
    featuredProducts,
    totalCategories,
    totalArticles,
    publishedArticles,
    recentProducts,
    recentArticles,
  ] = await Promise.all([
    prisma.product.count(),
    prisma.product.count({ where: { status: 'ACTIVE' } }),
    prisma.product.count({ where: { featured: true } }),
    prisma.category.count(),
    prisma.article.count(),
    prisma.article.count({ where: { status: 'PUBLISHED' } }),
    prisma.product.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: { category: true },
    }),
    prisma.article.findMany({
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
    },
    recentProducts: recentProducts.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      price: p.price,
      status: p.status,
      featured: p.featured,
      category: p.category ? { id: p.category.id, name: p.category.name, color: p.category.color } : null,
      createdAt: p.createdAt,
    })),
    recentArticles: recentArticles.map((a) => ({
      id: a.id,
      title: a.title,
      slug: a.slug,
      authorName: a.authorName,
      topic: a.topic,
      status: a.status,
      publishedAt: a.publishedAt,
      createdAt: a.createdAt,
    })),
  }
}

export const getPublicLandingPayload = async () => {
  const [categories, featuredProducts, latestProducts, latestArticles] = await Promise.all([
    prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { products: { where: { status: 'ACTIVE' } } },
        },
      },
    }),
    prisma.product.findMany({
      where: { status: 'ACTIVE', featured: true },
      take: 6,
      orderBy: { createdAt: 'desc' },
      include: { category: true },
    }),
    prisma.product.findMany({
      where: { status: 'ACTIVE' },
      take: 9,
      orderBy: { createdAt: 'desc' },
      include: { category: true },
    }),
    prisma.article.findMany({
      where: { status: 'PUBLISHED' },
      take: 4,
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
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
  }
}
