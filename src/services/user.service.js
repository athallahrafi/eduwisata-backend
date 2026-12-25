import bcrypt from 'bcryptjs'
import { prisma } from '../config/prisma.js'
import { isRedisEnabled } from '../config/redis.js'
import { ApiError } from '../utils/ApiError.js'
import { BCRYPT_SALT_ROUNDS } from '../utils/passwordPolicy.js'
import { getPresenceTimestamp, mergeLastActiveAt } from './presence.service.js'

export const ONLINE_TIMEOUT_MS = 5 * 60 * 1000

const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  avatar: true,
  isActive: true,
  isOnline: true,
  lastActiveAt: true,
  createdAt: true,
  updatedAt: true,
}

export const isUserCurrentlyOnline = (user) => {
  if (!user?.isOnline || !user?.lastActiveAt) return false
  const elapsed = Date.now() - new Date(user.lastActiveAt).getTime()
  return elapsed >= 0 && elapsed <= ONLINE_TIMEOUT_MS
}

export const formatUserPublic = (user) => ({
  kind: 'eduwisata#user',
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  avatar: user.avatar || null,
  isActive: user.isActive,
  isOnline: Boolean(user.isOnline),
  isCurrentlyOnline: isUserCurrentlyOnline(user),
  lastActiveAt: user.lastActiveAt || null,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
})

export const listUsers = async ({ search, role } = {}) => {
  const where = {}
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
    ]
  }
  if (role) {
    where.role = role
  }

  const rows = await prisma.user.findMany({
    where,
    take: 200,
    orderBy: [{ createdAt: 'asc' }],
    select: SAFE_USER_SELECT,
  })

  if (isRedisEnabled() && rows.length > 0) {
    const timestamps = await Promise.all(rows.map((u) => getPresenceTimestamp(u.id)))
    for (let i = 0; i < rows.length; i += 1) {
      if (timestamps[i]) {
        rows[i] = { ...rows[i], lastActiveAt: mergeLastActiveAt(rows[i].lastActiveAt, timestamps[i]) }
      }
    }
  }

  const items = rows.map(formatUserPublic)
  const onlineCount = items.filter((u) => u.isCurrentlyOnline).length

  return {
    items,
    totalItems: items.length,
    onlineCount,
  }
}

export const adminCreateUser = async ({ name, email, password, role = 'EDITOR', isActive = true }) => {
  const normalizedEmail = email.trim().toLowerCase()
  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  })
  if (existing) {
    throw ApiError.conflict('Email sudah terdaftar.', [
      {
        domain: 'users',
        reason: 'duplicateEmail',
        message: 'Gunakan alamat email lain.',
        location: 'email',
        locationType: 'body',
      },
    ])
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS)
  const created = await prisma.user.create({
    data: {
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role,
      isActive: Boolean(isActive),
      isOnline: false,
      lastActiveAt: null,
      tokenVersion: 0,
      activeSessionIp: null,
    },
    select: SAFE_USER_SELECT,
  })

  return formatUserPublic(created)
}

export const adminUpdateUser = async (adminId, targetId, payload) => {
  const existing = await prisma.user.findUnique({
    where: { id: targetId },
    select: SAFE_USER_SELECT,
  })
  if (!existing) {
    throw ApiError.notFound('Pengguna tidak ditemukan.')
  }

  if (targetId === adminId && payload.role && payload.role !== existing.role) {
    throw ApiError.badRequest('Anda tidak dapat mengubah role akun Anda sendiri.')
  }

  if (targetId === adminId && payload.isActive === false) {
    throw ApiError.badRequest('Anda tidak dapat menonaktifkan akun Anda sendiri.')
  }

  const data = {}
  if (payload.name !== undefined) data.name = payload.name.trim()
  if (payload.role !== undefined) data.role = payload.role
  if (payload.isActive !== undefined) data.isActive = payload.isActive

  const roleChanged = payload.role !== undefined && payload.role !== existing.role
  const deactivated = payload.isActive === false
  if (roleChanged || deactivated) {
    data.isOnline = false
    data.activeSessionIp = null
    data.tokenVersion = { increment: 1 }
  }

  const updated = await prisma.user.update({
    where: { id: targetId },
    data,
    select: SAFE_USER_SELECT,
  })

  return formatUserPublic(updated)
}

export const adminResetPassword = async (targetId, newPassword) => {
  const existing = await prisma.user.findUnique({
    where: { id: targetId },
    select: { id: true },
  })
  if (!existing) {
    throw ApiError.notFound('Pengguna tidak ditemukan.')
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS)
  await prisma.user.update({
    where: { id: targetId },
    data: {
      passwordHash,
      isOnline: false,
      activeSessionIp: null,
      tokenVersion: { increment: 1 },
    },
    select: { id: true },
  })

  return {
    reset: true,
    userId: targetId,
  }
}

export const adminDeleteUser = async (adminId, targetId) => {
  if (targetId === adminId) {
    throw ApiError.badRequest('Anda tidak dapat menghapus akun Anda sendiri.')
  }

  const existing = await prisma.user.findUnique({
    where: { id: targetId },
    select: { id: true },
  })
  if (!existing) {
    throw ApiError.notFound('Pengguna tidak ditemukan.')
  }

  await prisma.user.delete({ where: { id: targetId } })
  return {
    deleted: true,
    id: targetId,
  }
}
