import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { prisma } from '../config/prisma.js'
import { env } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'
import { formatUserPublic } from './user.service.js'

const signToken = (user) => {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN },
  )
}

export const registerUser = async ({ name, email, password }) => {
  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } })
  if (existing) {
    throw ApiError.conflict('Email sudah terdaftar.', [
      {
        domain: 'auth',
        reason: 'duplicateEmail',
        message: 'Gunakan alamat email lain.',
        location: 'email',
        locationType: 'body',
      },
    ])
  }

  const now = new Date()
  const passwordHash = await bcrypt.hash(password, 10)
  const user = await prisma.user.create({
    data: {
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: 'EDITOR',
      isOnline: true,
      lastActiveAt: now,
    },
  })

  const accessToken = signToken(user)
  return {
    kind: 'eduwisata#authSession',
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
    user: formatUserPublic(user),
  }
}

export const loginUser = async ({ email, password }) => {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } })
  if (!user) {
    throw ApiError.unauthorized('Email atau password salah.')
  }

  if (!user.isActive) {
    throw ApiError.forbidden('Akun Anda sedang dinonaktifkan.')
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash)
  if (!isPasswordValid) {
    throw ApiError.unauthorized('Email atau password salah.')
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      isOnline: true,
      lastActiveAt: new Date(),
    },
  })

  const accessToken = signToken(updated)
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
  await prisma.user.update({
    where: { id: userId },
    data: {
      isOnline: false,
      lastActiveAt: now,
    },
  })
  return { loggedOut: true, lastActiveAt: now }
}

export const pingUser = async (userId) => {
  const now = new Date()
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
  return formatUserPublic(user)
}

export const updateProfile = async (userId, { name, email, avatar }) => {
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

export const changeOwnPassword = async (userId, { currentPassword, newPassword }) => {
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

  const passwordHash = await bcrypt.hash(newPassword, 10)
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash },
  })

  return { passwordChanged: true }
}
