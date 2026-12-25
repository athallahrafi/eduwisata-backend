import rateLimit from 'express-rate-limit'
import { env } from '../config/env.js'
import { getRedisClient, isRedisEnabled } from '../config/redis.js'
import { GOOGLE_STATUS } from '../constants/googleStatus.js'
import { sendError } from '../utils/apiResponse.js'

const WARN_THROTTLE_MS = 30_000

/**
 * Dual-mode store for express-rate-limit v7:
 * - Primary (Option A2): Redis INCR + PEXPIRE via NativeRedisClient
 * - Fail-open fallback (Option A1): Local in-memory Map when Redis is down or times out
 * Guarantees API requests never return HTTP 500 due to a temporary Redis outage.
 */
export class FallbackRedisRateLimitStore {
  constructor({ prefix = 'eduwisata:rl:', getClient = getRedisClient } = {}) {
    this.prefix = prefix
    this.localKeys = false
    this.windowMs = 60_000
    this.getClient = getClient
    this.fallbackHits = new Map()
    this.lastWarnAt = 0
    this.cleanupTimer = null
  }

  init(options) {
    this.windowMs = options.windowMs
    if (this.cleanupTimer) clearInterval(this.cleanupTimer)
    this.cleanupTimer = setInterval(() => this._pruneExpired(), Math.min(this.windowMs, 60_000))
    if (typeof this.cleanupTimer.unref === 'function') {
      this.cleanupTimer.unref()
    }
  }

  _warnFallback(err) {
    const now = Date.now()
    if (now - this.lastWarnAt > WARN_THROTTLE_MS) {
      this.lastWarnAt = now
      console.warn(
        `[rateLimiter:${this.prefix}] Redis tidak terjangkau (${err?.message || 'unknown'}). Fallback sementara ke memory (Opsi A1).`,
      )
    }
  }

  _pruneExpired() {
    const now = Date.now()
    for (const [key, entry] of this.fallbackHits.entries()) {
      if (entry.resetTimeMs <= now) {
        this.fallbackHits.delete(key)
      }
    }
  }

  _incrementFallback(key) {
    const now = Date.now()
    let entry = this.fallbackHits.get(key)
    if (!entry || entry.resetTimeMs <= now) {
      entry = { totalHits: 0, resetTimeMs: now + this.windowMs }
    }
    entry.totalHits += 1
    this.fallbackHits.set(key, entry)
    return {
      totalHits: entry.totalHits,
      resetTime: new Date(entry.resetTimeMs),
    }
  }

  async get(key) {
    const client = this.getClient()
    if (client) {
      try {
        const raw = await client.get(`${this.prefix}${key}`)
        if (raw === null) return undefined
        return {
          totalHits: Number(raw) || 0,
          resetTime: undefined,
        }
      } catch (err) {
        this._warnFallback(err)
      }
    }
    const entry = this.fallbackHits.get(key)
    if (!entry || entry.resetTimeMs <= Date.now()) return undefined
    return {
      totalHits: entry.totalHits,
      resetTime: new Date(entry.resetTimeMs),
    }
  }

  async increment(key) {
    const client = this.getClient()
    if (client) {
      try {
        const { totalHits, pttlMs } = await client.incrWithExpire(`${this.prefix}${key}`, this.windowMs)
        return {
          totalHits,
          resetTime: new Date(Date.now() + (pttlMs > 0 ? pttlMs : this.windowMs)),
        }
      } catch (err) {
        this._warnFallback(err)
      }
    }
    return this._incrementFallback(key)
  }

  async decrement(key) {
    const client = this.getClient()
    if (client) {
      try {
        await client.decr(`${this.prefix}${key}`)
        return
      } catch (err) {
        this._warnFallback(err)
      }
    }
    const entry = this.fallbackHits.get(key)
    if (entry && entry.totalHits > 0) {
      entry.totalHits -= 1
    }
  }

  async resetKey(key) {
    const client = this.getClient()
    if (client) {
      try {
        await client.del(`${this.prefix}${key}`)
      } catch (err) {
        this._warnFallback(err)
      }
    }
    this.fallbackHits.delete(key)
  }

  shutdown() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer)
      this.cleanupTimer = null
    }
    this.fallbackHits.clear()
  }
}

/**
 * Mode-aware rate limit profiles:
 * - "final": Safe production limits tuned for Render Free Tier with comfortable headroom
 *            above the original strict baseline.
 * - "demo":  Generous limits so many participants sharing a single Wi-Fi IP during
 *            demos/training are never blocked, while keeping a high safety cap.
 */
export const RATE_LIMIT_PROFILES = {
  apiBurst: {
    windowMs: 60 * 1000,
    final: 100,
    demo: 600,
  },
  apiGlobal: {
    windowMs: 15 * 60 * 1000,
    final: 450,
    demo: 3000,
  },
  readyProbe: {
    windowMs: 60 * 1000,
    final: 90,
    demo: 300,
  },
  login: {
    windowMs: 15 * 60 * 1000,
    final: 15,
    demo: 200,
  },
  password: {
    windowMs: 15 * 60 * 1000,
    final: 15,
    demo: 100,
  },
  upload: {
    windowMs: 15 * 60 * 1000,
    final: 40,
    demo: 200,
  },
  instagramOAuth: {
    windowMs: 15 * 60 * 1000,
    final: 25,
    demo: 100,
  },
  messageSend: {
    windowMs: 15 * 60 * 1000,
    final: 50,
    demo: 200,
  },
  userAdminWrite: {
    windowMs: 15 * 60 * 1000,
    final: 40,
    demo: 150,
  },
}

/**
 * Factory for Google-JSON-compliant rate limiters.
 * When demoMax is provided, limits switch dynamically based on APP_MODE ("final" | "demo").
 */
export const createRateLimiter = ({
  name = 'default',
  windowMs,
  max,
  demoMax,
  message,
  skipSuccessfulRequests = false,
  getMode = () => env.APP_MODE,
  store,
}) => {
  const resolvedStore =
    store ||
    (isRedisEnabled()
      ? new FallbackRedisRateLimitStore({
          prefix: `${env.REDIS_KEY_PREFIX || 'eduwisata:'}rl:${name}:`,
        })
      : undefined)

  return rateLimit({
    windowMs,
    limit: typeof demoMax === 'number' ? () => (getMode() === 'demo' ? demoMax : max) : max,
    skipSuccessfulRequests,
    standardHeaders: true,
    legacyHeaders: false,
    ...(resolvedStore ? { store: resolvedStore } : {}),
    skip: (req) => req.method === 'OPTIONS',
    handler: (_req, res) =>
      sendError(res, {
        httpCode: GOOGLE_STATUS.RESOURCE_EXHAUSTED.httpCode,
        status: GOOGLE_STATUS.RESOURCE_EXHAUSTED.status,
        message,
      }),
  })
}

// Burst guard to prevent short spikes from exhausting CPU or DB connections
export const apiBurstLimiter = createRateLimiter({
  name: 'apiBurst',
  windowMs: RATE_LIMIT_PROFILES.apiBurst.windowMs,
  max: RATE_LIMIT_PROFILES.apiBurst.final,
  demoMax: RATE_LIMIT_PROFILES.apiBurst.demo,
  message: 'Terlalu banyak permintaan dalam 1 menit. Silakan jeda beberapa detik.',
})

// Sustained window cap across /api/*
export const apiGlobalLimiter = createRateLimiter({
  name: 'apiGlobal',
  windowMs: RATE_LIMIT_PROFILES.apiGlobal.windowMs,
  max: RATE_LIMIT_PROFILES.apiGlobal.final,
  demoMax: RATE_LIMIT_PROFILES.apiGlobal.demo,
  message: 'Terlalu banyak permintaan. Silakan coba beberapa saat lagi.',
})

// Protects DB-backed GET /ready probe from health-check flooding
export const readyProbeLimiter = createRateLimiter({
  name: 'readyProbe',
  windowMs: RATE_LIMIT_PROFILES.readyProbe.windowMs,
  max: RATE_LIMIT_PROFILES.readyProbe.final,
  demoMax: RATE_LIMIT_PROFILES.readyProbe.demo,
  message: 'Terlalu banyak permintaan pemeriksaan kesiapan server.',
})

// Auth brute-force protection (only failed attempts count)
export const loginLimiter = createRateLimiter({
  name: 'login',
  windowMs: RATE_LIMIT_PROFILES.login.windowMs,
  max: RATE_LIMIT_PROFILES.login.final,
  demoMax: RATE_LIMIT_PROFILES.login.demo,
  skipSuccessfulRequests: true,
  message: 'Terlalu banyak percobaan login gagal. Silakan coba kembali dalam 15 menit.',
})

export const passwordLimiter = createRateLimiter({
  name: 'password',
  windowMs: RATE_LIMIT_PROFILES.password.windowMs,
  max: RATE_LIMIT_PROFILES.password.final,
  demoMax: RATE_LIMIT_PROFILES.password.demo,
  skipSuccessfulRequests: true,
  message: 'Terlalu banyak percobaan perubahan password. Silakan coba kembali beberapa saat lagi.',
})

// Protects sharp WebP image normalization RAM/CPU on VPS 2 GB RAM / Render 512 MB
export const uploadLimiter = createRateLimiter({
  name: 'upload',
  windowMs: RATE_LIMIT_PROFILES.upload.windowMs,
  max: RATE_LIMIT_PROFILES.upload.final,
  demoMax: RATE_LIMIT_PROFILES.upload.demo,
  message: 'Terlalu banyak unggahan dalam waktu singkat. Coba beberapa saat lagi.',
})

// Protects Instagram OAuth callback, Meta Graph refresh, and token updates
export const instagramOAuthLimiter = createRateLimiter({
  name: 'instagramOAuth',
  windowMs: RATE_LIMIT_PROFILES.instagramOAuth.windowMs,
  max: RATE_LIMIT_PROFILES.instagramOAuth.final,
  demoMax: RATE_LIMIT_PROFILES.instagramOAuth.demo,
  message: 'Terlalu banyak permintaan otorisasi/sinkronisasi Instagram. Coba beberapa saat lagi.',
})

// Protects internal messaging write endpoint
export const messageSendLimiter = createRateLimiter({
  name: 'messageSend',
  windowMs: RATE_LIMIT_PROFILES.messageSend.windowMs,
  max: RATE_LIMIT_PROFILES.messageSend.final,
  demoMax: RATE_LIMIT_PROFILES.messageSend.demo,
  message: 'Terlalu banyak pengiriman pesan dalam waktu singkat. Coba beberapa saat lagi.',
})

// Protects bcrypt-heavy admin user creation & password reset endpoints
export const userAdminWriteLimiter = createRateLimiter({
  name: 'userAdminWrite',
  windowMs: RATE_LIMIT_PROFILES.userAdminWrite.windowMs,
  max: RATE_LIMIT_PROFILES.userAdminWrite.final,
  demoMax: RATE_LIMIT_PROFILES.userAdminWrite.demo,
  message: 'Terlalu banyak operasi manajemen pengguna. Coba beberapa saat lagi.',
})
