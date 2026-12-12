import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'

const USER_BRIEF_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  avatar: true,
}

const formatMessage = (msg) => ({
  kind: 'eduwisata#message',
  id: msg.id,
  senderId: msg.senderId,
  recipientId: msg.recipientId,
  subject: msg.subject,
  body: msg.body,
  isRead: msg.isRead,
  readAt: msg.readAt,
  sender: msg.sender || null,
  recipient: msg.recipient || null,
  createdAt: msg.createdAt,
})

export const listMessages = async (userId, { box = 'inbox', page = 1, limit = 30 } = {}) => {
  const where =
    box === 'sent'
      ? { senderId: userId }
      : box === 'all'
        ? { OR: [{ recipientId: userId }, { senderId: userId }] }
        : { recipientId: userId }

  const skip = (page - 1) * limit
  const [totalItems, rows, unreadCount] = await Promise.all([
    prisma.message.count({ where }),
    prisma.message.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        sender: { select: USER_BRIEF_SELECT },
        recipient: { select: USER_BRIEF_SELECT },
      },
    }),
    prisma.message.count({
      where: {
        recipientId: userId,
        isRead: false,
      },
    }),
  ])

  return {
    items: rows.map(formatMessage),
    totalItems,
    unreadCount,
    page,
    limit,
  }
}

export const getConversation = async (userId, peerId) => {
  const peer = await prisma.user.findUnique({
    where: { id: peerId },
    select: USER_BRIEF_SELECT,
  })
  if (!peer) {
    throw ApiError.notFound('Pengguna tujuan tidak ditemukan.')
  }

  // Mark incoming messages from peer as read
  await prisma.message.updateMany({
    where: {
      senderId: peerId,
      recipientId: userId,
      isRead: false,
    },
    data: {
      isRead: true,
      readAt: new Date(),
    },
  })

  const rows = await prisma.message.findMany({
    where: {
      OR: [
        { senderId: userId, recipientId: peerId },
        { senderId: peerId, recipientId: userId },
      ],
    },
    orderBy: { createdAt: 'asc' },
    include: {
      sender: { select: USER_BRIEF_SELECT },
      recipient: { select: USER_BRIEF_SELECT },
    },
  })

  return {
    peer,
    items: rows.map(formatMessage),
  }
}

export const sendMessage = async (senderId, { recipientId, subject, body }) => {
  if (recipientId === senderId) {
    throw ApiError.badRequest('Anda tidak dapat mengirim pesan ke diri sendiri.')
  }

  const recipient = await prisma.user.findUnique({
    where: { id: recipientId },
    select: { id: true, isActive: true },
  })
  if (!recipient) {
    throw ApiError.notFound('Pengguna penerima tidak ditemukan.')
  }
  if (!recipient.isActive) {
    throw ApiError.badRequest('Akun penerima sedang tidak aktif.')
  }

  const created = await prisma.message.create({
    data: {
      senderId,
      recipientId,
      subject: subject?.trim() || null,
      body: body.trim(),
    },
    include: {
      sender: { select: USER_BRIEF_SELECT },
      recipient: { select: USER_BRIEF_SELECT },
    },
  })

  return formatMessage(created)
}

export const markMessageRead = async (messageId, userId) => {
  const msg = await prisma.message.findUnique({ where: { id: messageId } })
  if (!msg) {
    throw ApiError.notFound('Pesan tidak ditemukan.')
  }
  if (msg.recipientId !== userId) {
    throw ApiError.forbidden('Anda hanya dapat menandai pesan yang ditujukan kepada Anda.')
  }

  const updated = await prisma.message.update({
    where: { id: messageId },
    data: {
      isRead: true,
      readAt: msg.readAt || new Date(),
    },
    include: {
      sender: { select: USER_BRIEF_SELECT },
      recipient: { select: USER_BRIEF_SELECT },
    },
  })

  return formatMessage(updated)
}
