import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { prisma } from '../config/prisma.js'
import { env } from '../config/env.js'
import { isRedisEnabled } from '../config/redis.js'
import { ApiError } from '../utils/ApiError.js'
import { isSessionTimedOut } from '../utils/clientIp.js'
import { BCRYPT_SALT_ROUNDS, DUMMY_PASSWORD_HASH } from '../utils/passwordPolicy.js'
import {
  clearPresence,
  getPresenceDbSyncIntervalMs,
  getPresenceTimestamp,
  mergeLastActiveAt,
  recordPresence,
} from './presence.service.js'
import { formatUserPublic } from './user.service.js'

const isDemoMode = () => env.APP_MODE === 'demo'

const signToken = (user, clientIp = '') => {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      ver: user.tokenVersion ?? 0,
      ip: clientIp || '',
    },
    env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: env.JWT_EXPIRES_IN },
  )
}

export const loginUser = async ({ email, password }, clientIp = '') => {
  const normalizedEmail = email.trim().toLowerCase()
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } })

  const isPasswordValid = await bcrypt.compare(
    password,
    user?.passwordHash || DUMMY_PASSWORD_HASH,
  )

  // Uniform error response to prevent user enumeration (missing vs disabled vs wrong password)
  if (!user || !isPasswordValid || !user.isActive) {
    throw ApiError.unauthorized('Email atau password salah.')
  }

  const now = new Date()
  const demoMode = isDemoMode()
  if (!demoMode) {
    const redisActiveMs = isRedisEnabled() ? await getPresenceTimestamp(user.id) : null
    const effectiveUser = {
      ...user,
      lastActiveAt: mergeLastActiveAt(user.lastActiveAt, redisActiveMs),
    }
    const hasActiveOtherIpSession =
      !isSessionTimedOut(effectiveUser, now.getTime()) &&
      Boolean(user.activeSessionIp) &&
      user.activeSessionIp !== clientIp

    if (hasActiveOtherIpSession) {
      throw ApiError.conflict(
        'Akun ini sedang aktif pada alamat IP lain. Tunggu sesi IP sebelumnya timeout (RTO) atau logout terlebih dahulu.',
        [
          {
            domain: 'auth',
            reason: 'activeSessionElsewhere',
            message: 'Satu akun hanya dapat login dari satu IP pada waktu yang sama.',
          },
        ],
      )
    }
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      isOnline: true,
      lastActiveAt: now,
      activeSessionIp: clientIp || null,
      // In demo mode, keep existing tokenVersion so other devices sharing the account stay logged in
      ...(demoMode ? {} : { tokenVersion: { increment: 1 } }),
    },
  })

  await recordPresence(updated.id, now.getTime())

  const accessToken = signToken(updated, clientIp)
  return {
    kind: 'eduwisata#authSession',
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
    user: formatUserPublic(updated),
  }
}

export const logoutUser = async (userId) => {
  const now = new Date()
  if (isDemoMode()) {
    // In demo mode, one participant logging out must not kick out other devices sharing the account
    return { loggedOut: true, lastActiveAt: now }
  }
  await clearPresence(userId)
  await prisma.user.update({
    where: { id: userId },
    data: {
      isOnline: false,
      activeSessionIp: null,
      lastActiveAt: now,
      tokenVersion: { increment: 1 },
    },
  })
  return { loggedOut: true, lastActiveAt: now }
}

export const pingUser = async (userId) => {
  const now = new Date()
  if (isRedisEnabled()) {
    const storedInRedis = await recordPresence(userId, now.getTime())
    if (storedInRedis) {
      const existing = await prisma.user.findUnique({
        where: { id: userId },
        select: { isOnline: true, lastActiveAt: true },
      })
      const dbStaleMs = existing?.lastActiveAt
        ? now.getTime() - new Date(existing.lastActiveAt).getTime()
        : Infinity
      if (!existing?.isOnline || dbStaleMs > getPresenceDbSyncIntervalMs()) {
        await prisma.user
          .update({
            where: { id: userId },
            data: { isOnline: true, lastActiveAt: now },
          })
          .catch(() => {})
      }
      return { online: true, lastActiveAt: now, source: 'redis' }
    }
  }
  await prisma.user.update({
    where: { id: userId },
    data: {
      isOnline: true,
      lastActiveAt: now,
    },
  })
  return { online: true, lastActiveAt: now }
}

export const getProfile = async (userId) => {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) {
    throw ApiError.notFound('Pengguna tidak ditemukan.')
  }
  if (isRedisEnabled()) {
    const redisActiveMs = await getPresenceTimestamp(user.id)
    user.lastActiveAt = mergeLastActiveAt(user.lastActiveAt, redisActiveMs)
  }
  return formatUserPublic(user)
}

export const updateProfile = async (userId, { name, email, avatar, currentPassword }) => {
  const existing = await prisma.user.findUnique({ where: { id: userId } })
  if (!existing) {
    throw ApiError.notFound('Pengguna tidak ditemukan.')
  }

  const data = {}
  if (name !== undefined) {
    data.name = name.trim()
  }
  if (email !== undefined) {
    const normalizedEmail = email.trim().toLowerCase()
    if (normalizedEmail !== existing.email) {
      if (!currentPassword) {
        throw ApiError.badRequest('Password saat ini wajib diisi untuk mengubah alamat email.', [
          {
            domain: 'auth',
            reason: 'currentPasswordRequired',
            message: 'Masukkan password saat ini untuk verifikasi perubahan email.',
            location: 'currentPassword',
            locationType: 'body',
          },
        ])
      }
      const passwordOk = await bcrypt.compare(currentPassword, existing.passwordHash)
      if (!passwordOk) {
        throw ApiError.badRequest('Password saat ini tidak sesuai.', [
          {
            domain: 'auth',
            reason: 'invalidPassword',
            message: 'Password saat ini salah.',
            location: 'currentPassword',
            locationType: 'body',
          },
        ])
      }

      const taken = await prisma.user.findUnique({ where: { email: normalizedEmail } })
      if (taken) {
        throw ApiError.conflict('Email sudah digunakan oleh pengguna lain.', [
          {
            domain: 'auth',
            reason: 'duplicateEmail',
            message: 'Gunakan alamat email lain.',
            location: 'email',
            locationType: 'body',
          },
        ])
      }
      data.email = normalizedEmail
    }
  }
  if (avatar !== undefined) {
    data.avatar = avatar ? avatar.trim() : null
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data,
  })

  return formatUserPublic(updated)
}

export const changeOwnPassword = async (
  userId,
  { currentPassword, newPassword },
  clientIp = '',
) => {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) {
    throw ApiError.notFound('Pengguna tidak ditemukan.')
  }

  const valid = await bcrypt.compare(currentPassword, user.passwordHash)
  if (!valid) {
    throw ApiError.badRequest('Password saat ini tidak sesuai.', [
      {
        domain: 'auth',
        reason: 'invalidPassword',
        message: 'Password saat ini salah.',
        location: 'currentPassword',
        locationType: 'body',
      },
    ])
  }

  if (currentPassword === newPassword) {
    throw ApiError.badRequest('Password baru tidak boleh sama dengan password saat ini.', [
      {
        domain: 'auth',
        reason: 'samePassword',
        message: 'Gunakan password baru yang berbeda.',
        location: 'newPassword',
        locationType: 'body',
      },
    ])
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS)
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash,
      tokenVersion: { increment: 1 },
      lastActiveAt: new Date(),
    },
  })

  // Issue rotated token bound to current IP so older tokens are invalidated immediately
  const accessToken = signToken(updated, clientIp || updated.activeSessionIp || '')
  return {
    passwordChanged: true,
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
  }
}
