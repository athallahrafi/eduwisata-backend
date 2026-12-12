import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'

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
    payload = jwt.verify(token, env.JWT_SECRET)
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Sesi token sudah kedaluwarsa. Silakan login kembali.')
    }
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
    },
  })

  if (!user || !user.isActive) {
    throw ApiError.unauthorized('Pengguna tidak ditemukan atau akun sedang dinonaktifkan.')
  }

  const isLogoutRoute = req.originalUrl?.includes('/auth/logout')
  const now = new Date()
  const staleMs = user.lastActiveAt ? now.getTime() - new Date(user.lastActiveAt).getTime() : Infinity
  if (!isLogoutRoute && (!user.isOnline || staleMs > 30_000)) {
    await prisma.user
      .update({
        where: { id: user.id },
        data: { isOnline: true, lastActiveAt: now },
      })
      .catch(() => {})
    user.isOnline = true
    user.lastActiveAt = now
  }

  req.user = user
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
