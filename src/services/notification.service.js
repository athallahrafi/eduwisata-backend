import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'

const ACTION_VERB = {
  CREATE: 'menambahkan',
  UPDATE: 'mengubah',
  DELETE: 'menghapus',
}

const ENTITY_LABEL = {
  PRODUCT: 'produk',
  ARTICLE: 'artikel',
  CATEGORY: 'kategori',
  TESTIMONIAL: 'testimoni',
  PAGE_TEXT: 'teks halaman',
  APPEARANCE: 'tampilan',
  PARTNER: 'mitra',
  OUTLET: 'outlet penjualan',
  INSTAGRAM: 'galeri Instagram',
  FOOTER_SOCIAL: 'sosial media footer',
  USER: 'pengguna',
}

export const buildActivityMessage = ({ actorName, action, entityType, entityTitle }) => {
  const verb = ACTION_VERB[action] || 'memproses'
  const label = ENTITY_LABEL[entityType] || 'data'
  return `${actorName} ${verb} ${label} "${entityTitle}"`
}

export const recordActivity = async ({
  action,
  entityType,
  entityId = null,
  entityTitle,
  message,
  user,
}) => {
  const actorName = user?.name || 'Sistem'
  const finalMessage =
    message ||
    buildActivityMessage({
      actorName,
      action,
      entityType,
      entityTitle: entityTitle || '-',
    })

  return prisma.notification.create({
    data: {
      action,
      entityType,
      entityId,
      entityTitle: String(entityTitle || '-').slice(0, 255),
      message: finalMessage.slice(0, 500),
      actorId: user?.id || null,
      actorName: actorName.slice(0, 120),
    },
  })
}

export const listNotifications = async (userId, { page = 1, limit = 20 } = {}) => {
  const skip = (page - 1) * limit
  const [totalItems, rows, unreadCount] = await Promise.all([
    prisma.notification.count(),
    prisma.notification.findMany({
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        actor: {
          select: { id: true, name: true, avatar: true, role: true },
        },
        reads: {
          where: { userId },
          select: { id: true, readAt: true },
        },
      },
    }),
    prisma.notification.count({
      where: {
        reads: {
          none: { userId },
        },
      },
    }),
  ])

  const items = rows.map((row) => ({
    kind: 'eduwisata#notification',
    id: row.id,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    entityTitle: row.entityTitle,
    message: row.message,
    actorId: row.actorId,
    actorName: row.actorName,
    actor: row.actor || null,
    isRead: row.reads.length > 0,
    readAt: row.reads[0]?.readAt || null,
    createdAt: row.createdAt,
  }))

  return {
    items,
    totalItems,
    unreadCount,
    page,
    limit,
  }
}

export const markNotificationRead = async (notificationId, userId) => {
  const existing = await prisma.notification.findUnique({ where: { id: notificationId } })
  if (!existing) {
    throw ApiError.notFound('Notifikasi tidak ditemukan.')
  }

  await prisma.notificationRead.upsert({
    where: {
      notificationId_userId: {
        notificationId,
        userId,
      },
    },
    update: { readAt: new Date() },
    create: {
      notificationId,
      userId,
    },
  })

  return { id: notificationId, isRead: true }
}

export const markAllNotificationsRead = async (userId) => {
  const unread = await prisma.notification.findMany({
    where: {
      reads: {
        none: { userId },
      },
    },
    select: { id: true },
  })

  if (unread.length > 0) {
    await prisma.notificationRead.createMany({
      data: unread.map((n) => ({
        notificationId: n.id,
        userId,
      })),
      skipDuplicates: true,
    })
  }

  return { markedCount: unread.length }
}
