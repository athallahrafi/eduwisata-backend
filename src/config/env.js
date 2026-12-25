import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { z } from 'zod'

const BACKEND_ROOT = fileURLToPath(new URL('../../', import.meta.url))

const findExistingFile = (filename) => {
  const fromCwd = path.resolve(process.cwd(), filename)
  if (fs.existsSync(fromCwd)) return fromCwd
  const fromRoot = path.resolve(BACKEND_ROOT, filename)
  if (fs.existsSync(fromRoot)) return fromRoot
  return null
}

const resolveEnvFile = () => {
  if (process.env.DOTENV_CONFIG_PATH) {
    return path.resolve(process.cwd(), process.env.DOTENV_CONFIG_PATH)
  }
  if (process.env.NODE_ENV === 'test') {
    const testEnvPath = findExistingFile('.env.test')
    if (testEnvPath) return testEnvPath
    const testExamplePath = findExistingFile('.env.test.example')
    if (testExamplePath) return testExamplePath
  }
  return findExistingFile('.env') || path.resolve(BACKEND_ROOT, '.env')
}

dotenv.config({ path: resolveEnvFile() })

const BUCKET_NAME_REGEX = /^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/

const TRUTHY_ENV_VALUES = new Set(['true', '1', 'yes', 'on'])
const FALSY_ENV_VALUES = new Set(['false', '0', 'no', 'off'])

const booleanEnvSchema = (defaultValue = false, label = 'ENV') =>
  z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val, ctx) => {
      if (typeof val === 'boolean') return val
      const normalized = typeof val === 'string' ? val.trim().toLowerCase() : ''
      if (normalized === '') return defaultValue
      if (TRUTHY_ENV_VALUES.has(normalized)) return true
      if (FALSY_ENV_VALUES.has(normalized)) return false
      ctx.addIssue({
        code: 'custom',
        message: `${label} hanya boleh bernilai true/false (atau 1/0, yes/no, on/off).`,
      })
      return z.NEVER
    })

const bucketNameSchema = (defaultName, label) =>
  z
    .string()
    .optional()
    .transform((val) => {
      const trimmed = typeof val === 'string' ? val.trim() : ''
      return trimmed === '' ? defaultName : trimmed
    })
    .refine((val) => BUCKET_NAME_REGEX.test(val), {
      message: `${label} harus berupa nama bucket valid (3-63 karakter, huruf kecil, angka, titik, garis bawah, atau tanda hubung).`,
    })

const isSupabasePoolerHost = (hostname) => /\.pooler\.supabase\.com$/i.test(hostname)
const isSupabaseHost = (hostname) => /supabase\.(co|com)$/i.test(hostname)

const validatePostgresUrl = (rawUrl, fieldName, data, ctx) => {
  let parsedUrl
  try {
    parsedUrl = new URL(rawUrl)
  } catch {
    ctx.addIssue({
      code: 'custom',
      path: [fieldName],
      message: `${fieldName} harus berupa URI koneksi PostgreSQL yang valid.`,
    })
    return
  }

  if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol)) {
    ctx.addIssue({
      code: 'custom',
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
      code: 'custom',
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
      code: 'custom',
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
      code: 'custom',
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
    // Mode aplikasi (sesi login & rate limit):
    APP_MODE: z
      .string()
      .optional()
      .transform((val) => {
        const normalized = typeof val === 'string' ? val.trim().toLowerCase() : ''
        return normalized === '' ? 'final' : normalized
      })
      .pipe(
        z.enum(['final', 'demo'], {
          error: 'APP_MODE hanya boleh bernilai "final" atau "demo".',
        }),
      ),
    APP_ENV: z
      .string()
      .optional()
      .transform((val) => {
        const normalized = typeof val === 'string' ? val.trim().toLowerCase() : ''
        return normalized === '' ? 'local' : normalized
      })
      .pipe(
        z.enum(['local', 'development', 'staging', 'production'], {
          error: 'APP_ENV hanya boleh bernilai local, development, staging, atau production.',
        }),
      ),
    SESSION_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(5 * 60 * 1000),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
    CORS_ORIGINS: z.string().default(''),
    CLIENT_ORIGIN: z.string().default(''),
    DASHBOARD_ORIGIN: z.string().default(''),
    ENABLE_DOCS: z.string().default(''),
    MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().default(2),

    // Mode Pemeliharaan (Server is Under Maintenance)
    MAINTENANCE_MODE: booleanEnvSchema(false, 'MAINTENANCE_MODE'),
    MAINTENANCE_MESSAGE: z.string().default(''),
    MAINTENANCE_ESTIMATE: z.string().default(''),
    MAINTENANCE_RETRY_AFTER_SECONDS: z.coerce.number().int().positive().default(300),

    // Konfigurasi Storage (local | supabase) & optimasi VPS 2GB/30GB NVMe
    STORAGE_DRIVER: z.enum(['local', 'supabase']).default('local'),
    STORAGE_LOCAL_ROOT: z.string().default('storage'),
    PUBLIC_MEDIA_BASE_URL: z.string().default(''),
    SERVE_LOCAL_MEDIA_VIA_EXPRESS: booleanEnvSchema(true, 'SERVE_LOCAL_MEDIA_VIA_EXPRESS'),
    LOCAL_PRIVATE_DELIVERY_MODE: z.enum(['express', 'x-accel']).default('express'),
    STORAGE_SIGNED_URL_SECRET: z.string().default(''),
    UPLOAD_DEDUP_ENABLED: booleanEnvSchema(false, 'UPLOAD_DEDUP_ENABLED'),
    IMAGE_MAX_DIMENSION: z.coerce.number().int().min(400).max(4000).default(1600),
    IMAGE_WEBP_QUALITY: z.coerce.number().int().min(50).max(95).default(78),
    SHARP_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(1),
    SUPABASE_URL: z.string().default(''),
    SUPABASE_SERVICE_ROLE_KEY: z.string().default(''),
    STORAGE_BUCKET_PUBLIC: bucketNameSchema('media-public', 'STORAGE_BUCKET_PUBLIC'),
    STORAGE_BUCKET_PRIVATE: bucketNameSchema('docs-private', 'STORAGE_BUCKET_PRIVATE'),

    // Dual-mode Cache / Rate Limit / Presence:
    // - "memory" (Opsi A1): tanpa Redis, hemat RAM, cocok untuk 1 worker PM2
    // - "redis"  (Opsi A2): Redis 7 lokal (maxmemory 64mb) dengan automatic fail-open fallback ke memory
    CACHE_DRIVER: z
      .string()
      .optional()
      .transform((val) => {
        const normalized = typeof val === 'string' ? val.trim().toLowerCase() : ''
        return normalized === '' ? 'memory' : normalized
      })
      .pipe(
        z.enum(['memory', 'redis'], {
          error: 'CACHE_DRIVER hanya boleh bernilai "memory" (Opsi A1) atau "redis" (Opsi A2).',
        }),
      ),
    REDIS_URL: z.string().default(''),
    REDIS_KEY_PREFIX: z.string().default('eduwisata:'),
    REDIS_COMMAND_TIMEOUT_MS: z.coerce.number().int().min(100).max(10000).default(1500),

    // Konfigurasi Instagram API with Instagram Login (opsional saat fallback mode contoh)
    IG_APP_ID: z.string().default(''),
    IG_APP_SECRET: z.string().default(''),
    IG_REDIRECT_URI: z.string().default(''),
    IG_ACCESS_TOKEN: z.string().default(''),
    ADMIN_KEY: z.string().default(''),
    IG_CACHE_TTL_MINUTES: z.coerce.number().int().positive().default(60),
    IG_MEDIA_CACHE_DIR: z.string().default(''),
    TOKEN_STORE_PATH: z.string().default('data/token.json'),
    TOKEN_ENCRYPTION_KEY: z.string().default(''),
  })
  .superRefine((data, ctx) => {
    validatePostgresUrl(data.DATABASE_URL, 'DATABASE_URL', data, ctx)
    if (data.DIRECT_URL.trim() !== '') {
      validatePostgresUrl(data.DIRECT_URL.trim(), 'DIRECT_URL', data, ctx)
    }

    if (data.STORAGE_BUCKET_PUBLIC === data.STORAGE_BUCKET_PRIVATE) {
      ctx.addIssue({
        code: 'custom',
        path: ['STORAGE_BUCKET_PRIVATE'],
        message:
          'STORAGE_BUCKET_PUBLIC dan STORAGE_BUCKET_PRIVATE harus menggunakan dua bucket yang berbeda.',
      })
    }

    if (data.STORAGE_DRIVER === 'supabase') {
      const rawSupabaseUrl = data.SUPABASE_URL.trim()
      if (!rawSupabaseUrl) {
        ctx.addIssue({
          code: 'custom',
          path: ['SUPABASE_URL'],
          message: 'SUPABASE_URL wajib diisi saat STORAGE_DRIVER=supabase.',
        })
      } else {
        try {
          const parsedSupabaseUrl = new URL(rawSupabaseUrl)
          const allowedProtocols =
            data.NODE_ENV === 'production' ? ['https:'] : ['http:', 'https:']
          if (!allowedProtocols.includes(parsedSupabaseUrl.protocol)) {
            ctx.addIssue({
              code: 'custom',
              path: ['SUPABASE_URL'],
              message:
                data.NODE_ENV === 'production'
                  ? 'SUPABASE_URL pada mode production wajib menggunakan https://.'
                  : 'SUPABASE_URL wajib menggunakan http:// atau https://.',
            })
          }
        } catch {
          ctx.addIssue({
            code: 'custom',
            path: ['SUPABASE_URL'],
            message: 'SUPABASE_URL harus berupa URL yang valid.',
          })
        }
      }

      if (!data.SUPABASE_SERVICE_ROLE_KEY.trim()) {
        ctx.addIssue({
          code: 'custom',
          path: ['SUPABASE_SERVICE_ROLE_KEY'],
          message: 'SUPABASE_SERVICE_ROLE_KEY wajib diisi saat STORAGE_DRIVER=supabase.',
        })
      }
    }

    if (data.TOKEN_ENCRYPTION_KEY.trim() !== '' && !/^[0-9a-fA-F]{64}$/.test(data.TOKEN_ENCRYPTION_KEY.trim())) {
      ctx.addIssue({
        code: 'custom',
        path: ['TOKEN_ENCRYPTION_KEY'],
        message: 'TOKEN_ENCRYPTION_KEY wajib berupa 64 karakter heksadesimal (32 byte AES-256).',
      })
    }

    if (data.CACHE_DRIVER === 'redis') {
      const rawRedisUrl = data.REDIS_URL.trim()
      if (!rawRedisUrl) {
        ctx.addIssue({
          code: 'custom',
          path: ['REDIS_URL'],
          message: 'REDIS_URL wajib diisi saat CACHE_DRIVER=redis (Opsi A2).',
        })
      } else {
        try {
          const parsedRedis = new URL(rawRedisUrl)
          if (!['redis:', 'rediss:'].includes(parsedRedis.protocol)) {
            ctx.addIssue({
              code: 'custom',
              path: ['REDIS_URL'],
              message: 'REDIS_URL wajib menggunakan skema redis:// atau rediss://.',
            })
          }
        } catch {
          ctx.addIssue({
            code: 'custom',
            path: ['REDIS_URL'],
            message: 'REDIS_URL harus berupa URL Redis yang valid.',
          })
        }
      }
    }

    if (data.NODE_ENV === 'production' && data.STORAGE_DRIVER === 'local') {
      const rawMediaBase = data.PUBLIC_MEDIA_BASE_URL.trim()
      if (!data.SERVE_LOCAL_MEDIA_VIA_EXPRESS && !rawMediaBase) {
        ctx.addIssue({
          code: 'custom',
          path: ['PUBLIC_MEDIA_BASE_URL'],
          message:
            'PUBLIC_MEDIA_BASE_URL wajib diisi saat produksi dengan STORAGE_DRIVER=local dan SERVE_LOCAL_MEDIA_VIA_EXPRESS=false.',
        })
      }
      if (rawMediaBase && !rawMediaBase.startsWith('/')) {
        try {
          const parsedMedia = new URL(rawMediaBase)
          if (parsedMedia.protocol !== 'https:') {
            ctx.addIssue({
              code: 'custom',
              path: ['PUBLIC_MEDIA_BASE_URL'],
              message: 'PUBLIC_MEDIA_BASE_URL absolut pada mode production wajib menggunakan https://.',
            })
          }
        } catch {
          ctx.addIssue({
            code: 'custom',
            path: ['PUBLIC_MEDIA_BASE_URL'],
            message: 'PUBLIC_MEDIA_BASE_URL harus berupa URL HTTPS valid atau path relatif diawali "/".',
          })
        }
      }
    }

    const rawDashboardOrigin = data.DASHBOARD_ORIGIN.trim()
    if (rawDashboardOrigin !== '') {
      try {
        const parsedDash = new URL(rawDashboardOrigin)
        const allowedDashProtocols =
          data.NODE_ENV === 'production' ? ['https:'] : ['http:', 'https:']
        if (!allowedDashProtocols.includes(parsedDash.protocol)) {
          ctx.addIssue({
            code: 'custom',
            path: ['DASHBOARD_ORIGIN'],
            message:
              data.NODE_ENV === 'production'
                ? 'DASHBOARD_ORIGIN pada mode production wajib menggunakan https://.'
                : 'DASHBOARD_ORIGIN wajib menggunakan http:// atau https://.',
          })
        }
      } catch {
        ctx.addIssue({
          code: 'custom',
          path: ['DASHBOARD_ORIGIN'],
          message: 'DASHBOARD_ORIGIN harus berupa URL yang valid.',
        })
      }
    }
  })

export const validateEnv = (rawEnv) => envSchema.safeParse(rawEnv)

const parsed = validateEnv(process.env)

if (!parsed.success) {
  console.error('Konfigurasi environment tidak valid:', z.flattenError(parsed.error).fieldErrors)
  process.exit(1)
}

export const parseOriginList = (raw) =>
  String(raw || '')
    .split(',')
    .map((entry) => entry.trim().replace(/^["']+|["']+$/g, '').trim())
    .filter(Boolean)
    .map((cleaned) => {
      try {
        const parsedUrl = new URL(cleaned)
        if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
          return parsedUrl.origin
        }
      } catch {
        // Fallback for non-URL entries
      }
      return cleaned.replace(/\/+$/, '')
    })
    .filter(Boolean)

export const env = {
  ...parsed.data,
  corsOriginList: parseOriginList(parsed.data.CORS_ORIGINS),
  clientOriginList: parseOriginList(parsed.data.CLIENT_ORIGIN),
  dashboardOriginNormalized: (() => {
    const raw = (parsed.data.DASHBOARD_ORIGIN || '').trim()
    if (!raw) return ''
    try {
      return new URL(raw).origin
    } catch {
      return raw.replace(/\/+$/, '')
    }
  })(),
}
