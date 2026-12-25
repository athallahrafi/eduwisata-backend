import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { isRedisEnabled } from '../config/redis.js'
import {
  clearPresence,
  getPresenceDbSyncIntervalMs,
  getPresenceTimestamp,
  mergeLastActiveAt,
  recordPresence,
} from '../services/presence.service.js'
import { ApiError } from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { getClientIp, isSessionTimedOut } from '../utils/clientIp.js'

export const authenticate = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization || ''
  if (!authHeader.startsWith('Bearer ')) {
    throw ApiError.unauthorized('Token autentikasi Bearer tidak ditemukan.')
  }

  const token = authHeader.slice(7).trim()
  if (!token) {
    throw ApiError.unauthorized('Token autentikasi tidak boleh kosong.')
  }

  let payload
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] })
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Sesi token sudah kedaluwarsa. Silakan login kembali.')
    }
    throw ApiError.unauthorized('Token autentikasi tidak valid.')
  }

  if (typeof payload?.sub !== 'string' || !payload.sub.trim()) {
    throw ApiError.unauthorized('Token autentikasi tidak valid.')
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      avatar: true,
      isActive: true,
      isOnline: true,
      lastActiveAt: true,
      tokenVersion: true,
      activeSessionIp: true,
    },
  })

  if (!user || !user.isActive) {
    throw ApiError.unauthorized('Pengguna tidak ditemukan atau akun sedang dinonaktifkan.')
  }

  const tokenVersion = user.tokenVersion ?? 0
  if (typeof payload.ver !== 'number' || payload.ver !== tokenVersion) {
    throw ApiError.unauthorized('Sesi token sudah dicabut. Silakan login kembali.')
  }

  const now = new Date()
  const redisActiveMs = isRedisEnabled() ? await getPresenceTimestamp(user.id) : null
  const effectiveLastActiveAt = mergeLastActiveAt(user.lastActiveAt, redisActiveMs)
  const effectiveUser = { ...user, lastActiveAt: effectiveLastActiveAt }

  if (env.APP_MODE !== 'demo') {
    if (!user.isOnline || !user.activeSessionIp) {
      throw ApiError.unauthorized('Sesi login tidak aktif. Silakan login kembali.')
    }

    if (isSessionTimedOut(effectiveUser, now.getTime())) {
      await clearPresence(user.id)
      await prisma.user
        .update({
          where: { id: user.id },
          data: {
            isOnline: false,
            activeSessionIp: null,
            tokenVersion: { increment: 1 },
          },
        })
        .catch(() => {})
      throw ApiError.unauthorized(
        'Sesi Anda telah berakhir karena tidak aktif (RTO). Silakan login kembali.',
      )
    }

    const clientIp = getClientIp(req)
    if (!clientIp || user.activeSessionIp !== clientIp || (payload.ip && payload.ip !== clientIp)) {
      throw ApiError.unauthorized(
        'Sesi tidak valid untuk alamat IP saat ini. Hanya satu IP aktif yang diizinkan.',
      )
    }
  }

  const isLogoutRoute = req.originalUrl?.includes('/auth/logout')
  const staleMs = effectiveLastActiveAt ? now.getTime() - effectiveLastActiveAt.getTime() : Infinity
  const dbStaleMs = user.lastActiveAt ? now.getTime() - new Date(user.lastActiveAt).getTime() : Infinity
  if (!isLogoutRoute && staleMs > 30_000) {
    const storedInRedis = isRedisEnabled() ? await recordPresence(user.id, now.getTime()) : false
    const shouldSyncDb = !storedInRedis || dbStaleMs > getPresenceDbSyncIntervalMs()
    if (shouldSyncDb) {
      await prisma.user
        .update({
          where: { id: user.id },
          data: { isOnline: true, lastActiveAt: now },
        })
        .catch(() => {})
    }
    user.lastActiveAt = now
  } else if (!isLogoutRoute && effectiveLastActiveAt) {
    user.lastActiveAt = effectiveLastActiveAt
  }

  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar: user.avatar,
    isActive: user.isActive,
    isOnline: user.isOnline,
    lastActiveAt: user.lastActiveAt,
  }
  next()
})

export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized('Autentikasi diperlukan.'))
    }
    if (roles.length > 0 && !roles.includes(req.user.role)) {
      return next(
        ApiError.forbidden('Anda tidak memiliki izin untuk mengakses resource ini.'),
      )
    }
    return next()
  }
}
