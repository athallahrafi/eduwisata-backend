import bcrypt from 'bcryptjs'
import { z } from 'zod'

export const BCRYPT_SALT_ROUNDS = 12

// Pre-computed valid bcrypt hash used to keep login timing uniform when user is missing
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync('EduwisataTimingGuard#2026', BCRYPT_SALT_ROUNDS)

export const strongPasswordSchema = z
  .string()
  .min(10, 'Password minimal 10 karakter')
  .max(100, 'Password maksimal 100 karakter')
  .regex(/[a-z]/, 'Password harus mengandung minimal 1 huruf kecil')
  .regex(/[A-Z]/, 'Password harus mengandung minimal 1 huruf besar')
  .regex(/[0-9]/, 'Password harus mengandung minimal 1 angka')
