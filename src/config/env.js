import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  API_VERSION: z.string().default('1.0'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL wajib diisi'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET minimal 16 karakter'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGINS: z.string().default(''),
  CLIENT_ORIGIN: z.string().default(''),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().default(2),

  // Konfigurasi Instagram API with Instagram Login (opsional saat fallback mode contoh)
  IG_APP_ID: z.string().default(''),
  IG_APP_SECRET: z.string().default(''),
  IG_REDIRECT_URI: z.string().default(''),
  IG_ACCESS_TOKEN: z.string().default(''),
  ADMIN_KEY: z.string().default(''),
  IG_CACHE_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  TOKEN_STORE_PATH: z.string().default('data/token.json'),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Konfigurasi environment tidak valid:', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

const parseOriginList = (raw) =>
  String(raw || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

export const env = {
  ...parsed.data,
  corsOriginList: parseOriginList(parsed.data.CORS_ORIGINS),
  clientOriginList: parseOriginList(parsed.data.CLIENT_ORIGIN),
}
