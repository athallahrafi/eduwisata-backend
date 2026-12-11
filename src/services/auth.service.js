import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { prisma } from '../config/prisma.js'
import { env } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'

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

const formatUser = (user) => ({
  kind: 'eduwisata#user',
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  isActive: user.isActive,
  createdAt: user.createdAt,
})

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

  const passwordHash = await bcrypt.hash(password, 10)
  const user = await prisma.user.create({
    data: {
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: 'EDITOR',
    },
  })

  const accessToken = signToken(user)
  return {
    kind: 'eduwisata#authSession',
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
    user: formatUser(user),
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

  const accessToken = signToken(user)
  return {
    kind: 'eduwisata#authSession',
    accessToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_EXPIRES_IN,
    user: formatUser(user),
  }
}

export const getProfile = async (userId) => {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) {
    throw ApiError.notFound('Pengguna tidak ditemukan.')
  }
  return formatUser(user)
}
