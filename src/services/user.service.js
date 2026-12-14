import bcrypt from 'bcryptjs'
import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'

export const ONLINE_TIMEOUT_MS = 5 * 60 * 1000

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
    orderBy: [{ createdAt: 'asc' }],
  })

  const items = rows.map(formatUserPublic)
  const onlineCount = items.filter((u) => u.isCurrentlyOnline).length

  return {
    items,
    totalItems: items.length,
    onlineCount,
  }
}

export const adminUpdateUser = async (adminId, targetId, payload) => {
  const existing = await prisma.user.findUnique({ where: { id: targetId } })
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

  const updated = await prisma.user.update({
    where: { id: targetId },
    data,
  })

  return formatUserPublic(updated)
}

export const adminResetPassword = async (targetId, newPassword) => {
  const existing = await prisma.user.findUnique({ where: { id: targetId } })
  if (!existing) {
    throw ApiError.notFound('Pengguna tidak ditemukan.')
  }

  const passwordHash = await bcrypt.hash(newPassword, 10)
  await prisma.user.update({
    where: { id: targetId },
    data: { passwordHash },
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

  const existing = await prisma.user.findUnique({ where: { id: targetId } })
  if (!existing) {
    throw ApiError.notFound('Pengguna tidak ditemukan.')
  }

  await prisma.user.delete({ where: { id: targetId } })
  return {
    deleted: true,
    id: targetId,
  }
}
