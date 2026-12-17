import 'dotenv/config'
import { z } from 'zod'

const isSupabasePoolerHost = (hostname) => /\.pooler\.supabase\.com$/i.test(hostname)
const isSupabaseHost = (hostname) => /supabase\.(co|com)$/i.test(hostname)

const validatePostgresUrl = (rawUrl, fieldName, data, ctx) => {
  let parsedUrl
  try {
    parsedUrl = new URL(rawUrl)
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [fieldName],
      message: `${fieldName} harus berupa URI koneksi PostgreSQL yang valid.`,
    })
    return
  }

  if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [fieldName],
      message: `${fieldName} wajib menggunakan skema postgresql:// atau postgres://.`,
    })
    return
  }

  if (
    fieldName === 'DATABASE_URL' &&
    isSupabasePoolerHost(parsedUrl.hostname) &&
    parsedUrl.port === '6543' &&
    parsedUrl.searchParams.get('pgbouncer') !== 'true'
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [fieldName],
      message:
        'DATABASE_URL Supabase Transaction Pooler (port 6543) wajib menyertakan parameter ?pgbouncer=true.',
    })
  }

  if (
    fieldName === 'DIRECT_URL' &&
    isSupabasePoolerHost(parsedUrl.hostname) &&
    parsedUrl.port === '6543'
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [fieldName],
      message:
        'DIRECT_URL untuk migrasi tidak boleh memakai Transaction Pooler port 6543; gunakan Session Pooler port 5432 atau koneksi langsung.',
    })
  }

  if (
    data.NODE_ENV === 'production' &&
    isSupabaseHost(parsedUrl.hostname) &&
    parsedUrl.searchParams.get('sslmode') !== 'require'
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [fieldName],
      message: `${fieldName} produksi ke Supabase wajib menyertakan sslmode=require.`,
    })
  }
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    API_VERSION: z.string().default('1.0'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL wajib diisi'),
    DIRECT_URL: z.string().default(''),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET minimal 32 karakter'),
    JWT_EXPIRES_IN: z.string().default('8h'),
    SESSION_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(5 * 60 * 1000),
    CORS_ORIGINS: z.string().default(''),
    CLIENT_ORIGIN: z.string().default(''),
    ENABLE_DOCS: z.string().default(''),
    MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().default(2),

    // Konfigurasi Storage (local | supabase)
    STORAGE_DRIVER: z.enum(['local', 'supabase']).default('local'),
    STORAGE_LOCAL_ROOT: z.string().default('storage'),
    PUBLIC_MEDIA_BASE_URL: z.string().default(''),
    SUPABASE_URL: z.string().default(''),
    SUPABASE_SERVICE_ROLE_KEY: z.string().default(''),
    STORAGE_BUCKET_PUBLIC: z.string().default('media-public'),
    STORAGE_BUCKET_PRIVATE: z.string().default('docs-private'),

    // Konfigurasi Instagram API with Instagram Login (opsional saat fallback mode contoh)
    IG_APP_ID: z.string().default(''),
    IG_APP_SECRET: z.string().default(''),
    IG_REDIRECT_URI: z.string().default(''),
    IG_ACCESS_TOKEN: z.string().default(''),
    ADMIN_KEY: z.string().default(''),
    IG_CACHE_TTL_MINUTES: z.coerce.number().int().positive().default(60),
    TOKEN_STORE_PATH: z.string().default('data/token.json'),
  })
  .superRefine((data, ctx) => {
    validatePostgresUrl(data.DATABASE_URL, 'DATABASE_URL', data, ctx)
    if (data.DIRECT_URL.trim() !== '') {
      validatePostgresUrl(data.DIRECT_URL.trim(), 'DIRECT_URL', data, ctx)
    }
    if (data.NODE_ENV === 'production' && data.STORAGE_DRIVER === 'supabase') {
      if (!data.SUPABASE_URL.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SUPABASE_URL'],
          message: 'SUPABASE_URL wajib diisi saat NODE_ENV=production dan STORAGE_DRIVER=supabase.',
        })
      }
      if (!data.SUPABASE_SERVICE_ROLE_KEY.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SUPABASE_SERVICE_ROLE_KEY'],
          message:
            'SUPABASE_SERVICE_ROLE_KEY wajib diisi saat NODE_ENV=production dan STORAGE_DRIVER=supabase.',
        })
      }
    }
  })

export const validateEnv = (rawEnv) => envSchema.safeParse(rawEnv)

const parsed = validateEnv(process.env)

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
