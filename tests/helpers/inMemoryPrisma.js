import bcrypt from 'bcryptjs'
import { BCRYPT_SALT_ROUNDS } from '../../src/utils/passwordPolicy.js'

const cloneDateSafe = (val) => {
  if (val instanceof Date) return new Date(val.getTime())
  if (Array.isArray(val)) return val.map(cloneDateSafe)
  if (val && typeof val === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(val)) out[k] = cloneDateSafe(v)
    return out
  }
  return val
}

const applySelect = (row, select) => {
  if (!row) return null
  const cloned = cloneDateSafe(row)
  if (!select) return cloned
  const out = {}
  for (const [k, v] of Object.entries(select)) {
    if (v) out[k] = cloned[k]
  }
  return out
}

const matchStringCond = (actual, cond) => {
  if (cond === undefined) return true
  if (cond === null || typeof cond !== 'object') return actual === cond
  if ('contains' in cond) {
    const hay = String(actual || '')
    const needle = String(cond.contains || '')
    return cond.mode === 'insensitive'
      ? hay.toLowerCase().includes(needle.toLowerCase())
      : hay.includes(needle)
  }
  if ('in' in cond && Array.isArray(cond.in)) {
    return cond.in.includes(actual)
  }
  return true
}

const matchDateOrNullCond = (actual, cond) => {
  if (cond === undefined) return true
  if (cond === null) return actual === null || actual === undefined
  if (typeof cond === 'object') {
    if ('not' in cond && cond.not === null) return actual !== null && actual !== undefined
    if ('gte' in cond) {
      if (!actual) return false
      return new Date(actual).getTime() >= new Date(cond.gte).getTime()
    }
    if ('lte' in cond) {
      if (!actual) return false
      return new Date(actual).getTime() <= new Date(cond.lte).getTime()
    }
  }
  return actual === cond
}

export async function installInMemoryApiPrisma(prisma, options = {}) {
  const adminEmail = (
    options.adminEmail ||
    process.env.SEED_ADMIN_EMAIL ||
    'admin@eduwisata.id'
  )
    .trim()
    .toLowerCase()
  const adminPassword =
    options.adminPassword || process.env.SEED_ADMIN_PASSWORD || 'AdminEduwisata#2026'

  const users = new Map()
  const categories = new Map()
  const products = new Map()
  const articles = new Map()
  const testimonials = new Map()
  const siteSettings = new Map()
  const notifications = new Map()
  const notificationReads = new Map()
  const messages = new Map()
  const fileAssets = new Map()

  let seq = 100
  const nextId = (prefix) => `${prefix}_${++seq}`

  // Seed admin user, 2 categories, and 5 sample products (matching prisma/seed.js)
  const adminId = 'usr_seed_admin'
  const adminHash = await bcrypt.hash(adminPassword, BCRYPT_SALT_ROUNDS)
  const now = new Date()
  users.set(adminId, {
    id: adminId,
    name: 'Admin Eduwisata Belik Ayu',
    email: adminEmail,
    passwordHash: adminHash,
    role: 'ADMIN',
    avatar: null,
    isActive: true,
    isOnline: false,
    lastActiveAt: null,
    tokenVersion: 0,
    activeSessionIp: null,
    createdAt: now,
    updatedAt: now,
  })

  const catAnggrek = {
    id: 'cat_seed_anggrek',
    name: 'Anggrek',
    slug: 'anggrek',
    type: 'anggrek',
    color: 'success',
    description: 'Koleksi anggrek spesies dan hibrida hasil budidaya kebun Eduwisata Belik Ayu.',
    createdAt: now,
    updatedAt: now,
  }
  const catMadu = {
    id: 'cat_seed_madu',
    name: 'Madu Lanceng',
    slug: 'madu-lanceng',
    type: 'madu_lanceng',
    color: 'warning',
    description: 'Madu murni lebah tanpa sengat panen lokal Eduwisata Belik Ayu.',
    createdAt: now,
    updatedAt: now,
  }
  categories.set(catAnggrek.id, catAnggrek)
  categories.set(catMadu.id, catMadu)

  const seedProducts = [
    {
      id: 'prod_seed_1',
      name: 'Anggrek Bulan Putih (Contoh)',
      slug: 'contoh-anggrek-bulan-putih',
      categoryId: catAnggrek.id,
      price: 125000,
      unit: 'pot',
      stock: 18,
      status: 'ACTIVE',
      featured: true,
    },
    {
      id: 'prod_seed_2',
      name: 'Anggrek Dendrobium Ungu (Contoh)',
      slug: 'contoh-anggrek-dendrobium-ungu',
      categoryId: catAnggrek.id,
      price: 95000,
      unit: 'pot',
      stock: 12,
      status: 'ACTIVE',
      featured: true,
    },
    {
      id: 'prod_seed_3',
      name: 'Anggrek Cattleya Kuning (Contoh)',
      slug: 'contoh-anggrek-cattleya-kuning',
      categoryId: catAnggrek.id,
      price: 140000,
      unit: 'pot',
      stock: 8,
      status: 'ACTIVE',
      featured: false,
    },
    {
      id: 'prod_seed_4',
      name: 'Madu Lanceng Murni 250ml (Contoh)',
      slug: 'contoh-madu-lanceng-250ml',
      categoryId: catMadu.id,
      price: 85000,
      unit: 'botol',
      stock: 25,
      status: 'ACTIVE',
      featured: true,
    },
    {
      id: 'prod_seed_5',
      name: 'Madu Lanceng Murni 500ml (Contoh)',
      slug: 'contoh-madu-lanceng-500ml',
      categoryId: catMadu.id,
      price: 160000,
      unit: 'botol',
      stock: 15,
      status: 'ACTIVE',
      featured: false,
    },
  ]
  for (const sp of seedProducts) {
    products.set(sp.id, {
      image: null,
      images: [],
      shortDescription: null,
      description: null,
      storageLocation: null,
      suitableFor: null,
      orchidAttribute: null,
      honeyAttribute: null,
      createdById: adminId,
      createdByName: 'Admin Eduwisata Belik Ayu',
      updatedById: adminId,
      updatedByName: 'Admin Eduwisata Belik Ayu',
      deletedById: null,
      deletedByName: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      ...sp,
    })
  }

  const saved = {
    queryRaw: prisma.$queryRaw,
    transaction: prisma.$transaction,
    disconnect: prisma.$disconnect,
    user: { ...prisma.user },
    category: { ...prisma.category },
    product: { ...prisma.product },
    article: { ...prisma.article },
    testimonial: { ...prisma.testimonial },
    siteSetting: { ...prisma.siteSetting },
    notification: { ...prisma.notification },
    notificationRead: { ...prisma.notificationRead },
    message: { ...prisma.message },
    fileAsset: { ...prisma.fileAsset },
  }

  const briefUser = (id, select) => {
    if (!id) return null
    const u = users.get(id)
    if (!u) return null
    return applySelect(u, select || { id: true, name: true })
  }

  const hydrateCategory = (cat, include) => {
    if (!cat) return null
    const out = cloneDateSafe(cat)
    if (include?._count?.select?.products) {
      const prodWhere = include._count.select.products?.where || {}
      out._count = {
        products: [...products.values()].filter((p) => {
          if (p.categoryId !== cat.id) return false
          if ('deletedAt' in prodWhere && !matchDateOrNullCond(p.deletedAt, prodWhere.deletedAt)) {
            return false
          }
          if (prodWhere.status && p.status !== prodWhere.status) return false
          return true
        }).length,
      }
    }
    return out
  }

  const hydrateProduct = (prod, include) => {
    if (!prod) return null
    const out = cloneDateSafe(prod)
    if (include?.category) {
      out.category = prod.categoryId ? cloneDateSafe(categories.get(prod.categoryId) || null) : null
    }
    if (include?.createdBy) out.createdBy = briefUser(prod.createdById, include.createdBy.select)
    if (include?.updatedBy) out.updatedBy = briefUser(prod.updatedById, include.updatedBy.select)
    if (include?.deletedBy) out.deletedBy = briefUser(prod.deletedById, include.deletedBy.select)
    return out
  }

  const hydrateArticle = (art, include) => {
    if (!art) return null
    const out = cloneDateSafe(art)
    if (include?.createdBy) out.createdBy = briefUser(art.createdById, include.createdBy.select)
    if (include?.updatedBy) out.updatedBy = briefUser(art.updatedById, include.updatedBy.select)
    if (include?.deletedBy) out.deletedBy = briefUser(art.deletedById, include.deletedBy.select)
    return out
  }

  const matchProductWhere = (p, where = {}) => {
    if ('deletedAt' in where && !matchDateOrNullCond(p.deletedAt, where.deletedAt)) return false
    if (where.status && p.status !== where.status) return false
    if (where.featured !== undefined && Boolean(p.featured) !== Boolean(where.featured)) return false
    if (where.categoryId && p.categoryId !== where.categoryId) return false
    if (where.OR) {
      return where.OR.some((clause) =>
        Object.entries(clause).every(([k, cond]) => matchStringCond(p[k], cond)),
      )
    }
    return true
  }

  const matchArticleWhere = (a, where = {}) => {
    if ('deletedAt' in where && !matchDateOrNullCond(a.deletedAt, where.deletedAt)) return false
    if (where.status && a.status !== where.status) return false
    if (where.topic && a.topic !== where.topic) return false
    if (where.OR) {
      return where.OR.some((clause) =>
        Object.entries(clause).every(([k, cond]) => matchStringCond(a[k], cond)),
      )
    }
    return true
  }

  prisma.$queryRaw = async () => [{ '?column?': 1 }]
  prisma.$disconnect = async () => {}
  prisma.$transaction = async (fnOrOps) => {
    if (typeof fnOrOps === 'function') return fnOrOps(prisma)
    return Promise.all(fnOrOps)
  }

  // USER
  prisma.user.findUnique = async ({ where, select }) => {
    let row = null
    if (where?.id) row = users.get(where.id) || null
    else if (where?.email) row = [...users.values()].find((u) => u.email === where.email) || null
    return applySelect(row, select)
  }
  prisma.user.findMany = async ({ where = {}, select, take } = {}) => {
    let rows = [...users.values()].filter((u) => {
      if (where.role && u.role !== where.role) return false
      if (where.OR) {
        return where.OR.some((clause) =>
          Object.entries(clause).every(([k, cond]) => matchStringCond(u[k], cond)),
        )
      }
      return true
    })
    if (take) rows = rows.slice(0, take)
    return rows.map((r) => applySelect(r, select))
  }
  prisma.user.count = async ({ where = {} } = {}) =>
    [...users.values()].filter((u) => {
      if (where.isOnline !== undefined && Boolean(u.isOnline) !== Boolean(where.isOnline)) {
        return false
      }
      if ('lastActiveAt' in where && !matchDateOrNullCond(u.lastActiveAt, where.lastActiveAt)) {
        return false
      }
      return true
    }).length
  prisma.user.create = async ({ data, select }) => {
    const row = {
      id: nextId('usr'),
      avatar: null,
      isActive: true,
      isOnline: false,
      lastActiveAt: null,
      tokenVersion: 0,
      activeSessionIp: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
    }
    users.set(row.id, row)
    return applySelect(row, select)
  }
  prisma.user.update = async ({ where, data, select }) => {
    const existing = users.get(where.id)
    if (!existing) throw Object.assign(new Error('User not found'), { code: 'P2025' })
    const next = { ...existing }
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && !(v instanceof Date) && 'increment' in v) {
        next[k] = (next[k] ?? 0) + v.increment
      } else {
        next[k] = v
      }
    }
    next.updatedAt = new Date()
    users.set(where.id, next)
    return applySelect(next, select)
  }
  prisma.user.delete = async ({ where }) => {
    const existing = users.get(where.id)
    users.delete(where.id)
    return existing || null
  }
  prisma.user.deleteMany = async ({ where = {} } = {}) => {
    let count = 0
    for (const [id, u] of users.entries()) {
      if (!where.id || u.id === where.id) {
        users.delete(id)
        count += 1
      }
    }
    return { count }
  }

  // CATEGORY
  prisma.category.count = async ({ where = {} } = {}) =>
    [...categories.values()].filter((c) => {
      if (where.OR) {
        return where.OR.some((clause) =>
          Object.entries(clause).every(([k, cond]) => matchStringCond(c[k], cond)),
        )
      }
      return true
    }).length
  prisma.category.findMany = async ({ where = {}, skip = 0, take, include } = {}) => {
    let rows = [...categories.values()].filter((c) => {
      if (where.OR) {
        return where.OR.some((clause) =>
          Object.entries(clause).every(([k, cond]) => matchStringCond(c[k], cond)),
        )
      }
      return true
    })
    rows = rows.slice(skip, take ? skip + take : undefined)
    return rows.map((c) => hydrateCategory(c, include))
  }
  prisma.category.findUnique = async ({ where, include }) => {
    let row = null
    if (where?.id) row = categories.get(where.id) || null
    else if (where?.slug) row = [...categories.values()].find((c) => c.slug === where.slug) || null
    return hydrateCategory(row, include)
  }
  prisma.category.create = async ({ data, include }) => {
    const row = {
      id: nextId('cat'),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
    }
    categories.set(row.id, row)
    return hydrateCategory(row, include)
  }
  prisma.category.update = async ({ where, data, include }) => {
    const existing = categories.get(where.id)
    if (!existing) throw Object.assign(new Error('Category not found'), { code: 'P2025' })
    const next = { ...existing, ...data, updatedAt: new Date() }
    categories.set(where.id, next)
    return hydrateCategory(next, include)
  }
  prisma.category.delete = async ({ where }) => {
    const existing = categories.get(where.id)
    categories.delete(where.id)
    return existing || null
  }
  prisma.category.deleteMany = async ({ where = {} } = {}) => {
    let count = 0
    for (const [id] of categories.entries()) {
      if (!where.id || id === where.id) {
        categories.delete(id)
        count += 1
      }
    }
    return { count }
  }

  // PRODUCT
  prisma.product.count = async ({ where = {} } = {}) =>
    [...products.values()].filter((p) => matchProductWhere(p, where)).length
  prisma.product.findMany = async ({ where = {}, skip = 0, take, include } = {}) => {
    let rows = [...products.values()].filter((p) => matchProductWhere(p, where))
    rows = rows.slice(skip, take ? skip + take : undefined)
    return rows.map((p) => hydrateProduct(p, include))
  }
  prisma.product.findUnique = async ({ where, include }) => {
    let row = null
    if (where?.id) row = products.get(where.id) || null
    else if (where?.slug) row = [...products.values()].find((p) => p.slug === where.slug) || null
    return hydrateProduct(row, include)
  }
  prisma.product.create = async ({ data, include }) => {
    const { orchidAttribute, honeyAttribute, ...rest } = data
    const row = {
      id: nextId('prod'),
      orchidAttribute: orchidAttribute?.create ? { id: nextId('oa'), ...orchidAttribute.create } : null,
      honeyAttribute: honeyAttribute?.create ? { id: nextId('ha'), ...honeyAttribute.create } : null,
      deletedAt: null,
      deletedById: null,
      deletedByName: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...rest,
    }
    products.set(row.id, row)
    return hydrateProduct(row, include)
  }
  prisma.product.update = async ({ where, data, include }) => {
    const existing = products.get(where.id)
    if (!existing) throw Object.assign(new Error('Product not found'), { code: 'P2025' })
    const { orchidAttribute, honeyAttribute, ...rest } = data
    const next = { ...existing, ...rest, updatedAt: new Date() }
    if (orchidAttribute?.upsert) {
      next.orchidAttribute = { id: existing.orchidAttribute?.id || nextId('oa'), ...orchidAttribute.upsert.update }
    } else if (orchidAttribute?.delete) {
      next.orchidAttribute = null
    }
    if (honeyAttribute?.upsert) {
      next.honeyAttribute = { id: existing.honeyAttribute?.id || nextId('ha'), ...honeyAttribute.upsert.update }
    } else if (honeyAttribute?.delete) {
      next.honeyAttribute = null
    }
    products.set(where.id, next)
    return hydrateProduct(next, include)
  }
  prisma.product.updateMany = async ({ where = {}, data }) => {
    let count = 0
    for (const [id, p] of products.entries()) {
      if (matchProductWhere(p, where)) {
        products.set(id, { ...p, ...data, updatedAt: new Date() })
        count += 1
      }
    }
    return { count }
  }
  prisma.product.deleteMany = async ({ where = {} } = {}) => {
    let count = 0
    for (const [id] of products.entries()) {
      if (!where.id || id === where.id) {
        products.delete(id)
        count += 1
      }
    }
    return { count }
  }

  // ARTICLE
  prisma.article.count = async ({ where = {} } = {}) =>
    [...articles.values()].filter((a) => matchArticleWhere(a, where)).length
  prisma.article.findMany = async ({ where = {}, skip = 0, take, include } = {}) => {
    let rows = [...articles.values()].filter((a) => matchArticleWhere(a, where))
    rows = rows.slice(skip, take ? skip + take : undefined)
    return rows.map((a) => hydrateArticle(a, include))
  }
  prisma.article.findUnique = async ({ where, include }) => {
    let row = null
    if (where?.id) row = articles.get(where.id) || null
    else if (where?.slug) row = [...articles.values()].find((a) => a.slug === where.slug) || null
    return hydrateArticle(row, include)
  }
  prisma.article.create = async ({ data, include }) => {
    const row = {
      id: nextId('art'),
      deletedAt: null,
      deletedById: null,
      deletedByName: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
    }
    articles.set(row.id, row)
    return hydrateArticle(row, include)
  }
  prisma.article.update = async ({ where, data, include }) => {
    const existing = articles.get(where.id)
    if (!existing) throw Object.assign(new Error('Article not found'), { code: 'P2025' })
    const next = { ...existing, ...data, updatedAt: new Date() }
    articles.set(where.id, next)
    return hydrateArticle(next, include)
  }
  prisma.article.deleteMany = async ({ where = {} } = {}) => {
    let count = 0
    for (const [id] of articles.entries()) {
      if (!where.id || id === where.id) {
        articles.delete(id)
        count += 1
      }
    }
    return { count }
  }

  // TESTIMONIAL & SITE SETTING
  prisma.testimonial.findMany = async () => [...testimonials.values()]
  prisma.testimonial.count = async () => testimonials.size
  prisma.siteSetting.findUnique = async ({ where }) => siteSettings.get(where.key) || null
  prisma.siteSetting.upsert = async ({ where, create, update }) => {
    const existing = siteSettings.get(where.key)
    const row = existing
      ? { ...existing, ...update, updatedAt: new Date() }
      : { key: where.key, ...create, updatedAt: new Date() }
    siteSettings.set(where.key, row)
    return row
  }

  // NOTIFICATION & NOTIFICATION READ
  const isUnreadBy = (notifId, userId) =>
    ![...notificationReads.values()].some(
      (r) => r.notificationId === notifId && r.userId === userId,
    )

  prisma.notification.create = async ({ data }) => {
    const row = { id: nextId('ntf'), createdAt: new Date(), ...data }
    notifications.set(row.id, row)
    return row
  }
  prisma.notification.count = async ({ where = {} } = {}) => {
    const noneUserId = where?.reads?.none?.userId
    return [...notifications.values()].filter((n) =>
      noneUserId ? isUnreadBy(n.id, noneUserId) : true,
    ).length
  }
  prisma.notification.findMany = async ({ where = {}, skip = 0, take = 50, include, select } = {}) => {
    const noneUserId = where?.reads?.none?.userId
    let rows = [...notifications.values()]
      .filter((n) => (noneUserId ? isUnreadBy(n.id, noneUserId) : true))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(skip, skip + take)

    if (select) return rows.map((r) => applySelect(r, select))
    return rows.map((r) => {
      const out = cloneDateSafe(r)
      if (include?.actor) {
        out.actor = briefUser(r.actorId, include.actor.select)
      }
      if (include?.reads) {
        const filterUserId = include.reads.where?.userId
        out.reads = [...notificationReads.values()]
          .filter((rd) => rd.notificationId === r.id && (!filterUserId || rd.userId === filterUserId))
          .map((rd) => applySelect(rd, include.reads.select))
      }
      return out
    })
  }
  prisma.notification.findUnique = async ({ where }) => notifications.get(where.id) || null
  prisma.notification.deleteMany = async ({ where = {} } = {}) => {
    let count = 0
    for (const [id, n] of notifications.entries()) {
      if (!where.entityId || n.entityId === where.entityId) {
        notifications.delete(id)
        count += 1
      }
    }
    return { count }
  }
  prisma.notificationRead.upsert = async ({ where, create, update }) => {
    const { notificationId, userId } = where.notificationId_userId
    const key = `${notificationId}::${userId}`
    const existing = notificationReads.get(key)
    const row = existing
      ? { ...existing, ...update }
      : { id: nextId('nrd'), readAt: new Date(), ...create }
    notificationReads.set(key, row)
    return row
  }
  prisma.notificationRead.createMany = async ({ data = [] }) => {
    let count = 0
    for (const item of data) {
      const key = `${item.notificationId}::${item.userId}`
      if (!notificationReads.has(key)) {
        notificationReads.set(key, { id: nextId('nrd'), readAt: new Date(), ...item })
        count += 1
      }
    }
    return { count }
  }

  // MESSAGE
  const matchMsgWhere = (m, where = {}) => {
    if (where.senderId && m.senderId !== where.senderId) return false
    if (where.recipientId && m.recipientId !== where.recipientId) return false
    if (where.isRead !== undefined && Boolean(m.isRead) !== Boolean(where.isRead)) return false
    if (where.OR) return where.OR.some((cl) => matchMsgWhere(m, cl))
    return true
  }
  const hydrateMsg = (m, include) => {
    if (!m) return null
    const out = cloneDateSafe(m)
    if (include?.sender) out.sender = briefUser(m.senderId, include.sender.select)
    if (include?.recipient) out.recipient = briefUser(m.recipientId, include.recipient.select)
    return out
  }
  prisma.message.count = async ({ where = {} } = {}) =>
    [...messages.values()].filter((m) => matchMsgWhere(m, where)).length
  prisma.message.findMany = async ({ where = {}, skip = 0, take = 50, include } = {}) =>
    [...messages.values()]
      .filter((m) => matchMsgWhere(m, where))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(skip, skip + take)
      .map((m) => hydrateMsg(m, include))
  prisma.message.findUnique = async ({ where }) => messages.get(where.id) || null
  prisma.message.create = async ({ data, include }) => {
    const row = {
      id: nextId('msg'),
      isRead: false,
      readAt: null,
      createdAt: new Date(),
      ...data,
    }
    messages.set(row.id, row)
    return hydrateMsg(row, include)
  }
  prisma.message.update = async ({ where, data, include }) => {
    const existing = messages.get(where.id)
    if (!existing) throw Object.assign(new Error('Message not found'), { code: 'P2025' })
    const next = { ...existing, ...data }
    messages.set(where.id, next)
    return hydrateMsg(next, include)
  }
  prisma.message.updateMany = async ({ where = {}, data }) => {
    let count = 0
    for (const [id, m] of messages.entries()) {
      if (matchMsgWhere(m, where)) {
        messages.set(id, { ...m, ...data })
        count += 1
      }
    }
    return { count }
  }
  prisma.message.deleteMany = async ({ where = {} } = {}) => {
    let count = 0
    const ids = where?.id?.in || (where?.id ? [where.id] : null)
    for (const [id] of messages.entries()) {
      if (!ids || ids.includes(id)) {
        messages.delete(id)
        count += 1
      }
    }
    return { count }
  }

  // FILE ASSET
  prisma.fileAsset.create = async ({ data }) => {
    const row = { id: nextId('ast'), createdAt: new Date(), deletedAt: null, ...data }
    fileAssets.set(row.id, row)
    return row
  }
  prisma.fileAsset.deleteMany = async ({ where = {} } = {}) => {
    let count = 0
    for (const [id] of fileAssets.entries()) {
      if (!where.id || id === where.id) {
        fileAssets.delete(id)
        count += 1
      }
    }
    return { count }
  }

  return function restore() {
    prisma.$queryRaw = saved.queryRaw
    prisma.$transaction = saved.transaction
    prisma.$disconnect = saved.disconnect
    Object.assign(prisma.user, saved.user)
    Object.assign(prisma.category, saved.category)
    Object.assign(prisma.product, saved.product)
    Object.assign(prisma.article, saved.article)
    Object.assign(prisma.testimonial, saved.testimonial)
    Object.assign(prisma.siteSetting, saved.siteSetting)
    Object.assign(prisma.notification, saved.notification)
    Object.assign(prisma.notificationRead, saved.notificationRead)
    Object.assign(prisma.message, saved.message)
    Object.assign(prisma.fileAsset, saved.fileAsset)
  }
}
