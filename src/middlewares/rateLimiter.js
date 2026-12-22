import rateLimit from 'express-rate-limit'
import { env } from '../config/env.js'
import { GOOGLE_STATUS } from '../constants/googleStatus.js'
import { sendError } from '../utils/apiResponse.js'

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
  windowMs,
  max,
  demoMax,
  message,
  skipSuccessfulRequests = false,
  getMode = () => env.APP_MODE,
}) =>
  rateLimit({
    windowMs,
    limit: typeof demoMax === 'number' ? () => (getMode() === 'demo' ? demoMax : max) : max,
    skipSuccessfulRequests,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.method === 'OPTIONS',
    handler: (_req, res) =>
      sendError(res, {
        httpCode: GOOGLE_STATUS.RESOURCE_EXHAUSTED.httpCode,
        status: GOOGLE_STATUS.RESOURCE_EXHAUSTED.status,
        message,
      }),
  })

// Burst guard to prevent short spikes from exhausting 0.1 CPU or 5 DB pooler connections
export const apiBurstLimiter = createRateLimiter({
  windowMs: RATE_LIMIT_PROFILES.apiBurst.windowMs,
  max: RATE_LIMIT_PROFILES.apiBurst.final,
  demoMax: RATE_LIMIT_PROFILES.apiBurst.demo,
  message: 'Terlalu banyak permintaan dalam 1 menit. Silakan jeda beberapa detik.',
})

// Sustained window cap across /api/*
export const apiGlobalLimiter = createRateLimiter({
  windowMs: RATE_LIMIT_PROFILES.apiGlobal.windowMs,
  max: RATE_LIMIT_PROFILES.apiGlobal.final,
  demoMax: RATE_LIMIT_PROFILES.apiGlobal.demo,
  message: 'Terlalu banyak permintaan. Silakan coba beberapa saat lagi.',
})

// Protects DB-backed GET /ready probe from health-check flooding
export const readyProbeLimiter = createRateLimiter({
  windowMs: RATE_LIMIT_PROFILES.readyProbe.windowMs,
  max: RATE_LIMIT_PROFILES.readyProbe.final,
  demoMax: RATE_LIMIT_PROFILES.readyProbe.demo,
  message: 'Terlalu banyak permintaan pemeriksaan kesiapan server.',
})

// Auth brute-force protection (only failed attempts count)
export const loginLimiter = createRateLimiter({
  windowMs: RATE_LIMIT_PROFILES.login.windowMs,
  max: RATE_LIMIT_PROFILES.login.final,
  demoMax: RATE_LIMIT_PROFILES.login.demo,
  skipSuccessfulRequests: true,
  message: 'Terlalu banyak percobaan login gagal. Silakan coba kembali dalam 15 menit.',
})

export const passwordLimiter = createRateLimiter({
  windowMs: RATE_LIMIT_PROFILES.password.windowMs,
  max: RATE_LIMIT_PROFILES.password.final,
  demoMax: RATE_LIMIT_PROFILES.password.demo,
  skipSuccessfulRequests: true,
  message: 'Terlalu banyak percobaan perubahan password. Silakan coba kembali beberapa saat lagi.',
})

// Protects sharp WebP image normalization RAM/CPU on Render 512 MB Free Tier
export const uploadLimiter = createRateLimiter({
  windowMs: RATE_LIMIT_PROFILES.upload.windowMs,
  max: RATE_LIMIT_PROFILES.upload.final,
  demoMax: RATE_LIMIT_PROFILES.upload.demo,
  message: 'Terlalu banyak unggahan dalam waktu singkat. Coba beberapa saat lagi.',
})

// Protects Instagram OAuth callback, Meta Graph refresh, and token updates
export const instagramOAuthLimiter = createRateLimiter({
  windowMs: RATE_LIMIT_PROFILES.instagramOAuth.windowMs,
  max: RATE_LIMIT_PROFILES.instagramOAuth.final,
  demoMax: RATE_LIMIT_PROFILES.instagramOAuth.demo,
  message: 'Terlalu banyak permintaan otorisasi/sinkronisasi Instagram. Coba beberapa saat lagi.',
})

// Protects internal messaging write endpoint
export const messageSendLimiter = createRateLimiter({
  windowMs: RATE_LIMIT_PROFILES.messageSend.windowMs,
  max: RATE_LIMIT_PROFILES.messageSend.final,
  demoMax: RATE_LIMIT_PROFILES.messageSend.demo,
  message: 'Terlalu banyak pengiriman pesan dalam waktu singkat. Coba beberapa saat lagi.',
})

// Protects bcrypt-heavy admin user creation & password reset endpoints
export const userAdminWriteLimiter = createRateLimiter({
  windowMs: RATE_LIMIT_PROFILES.userAdminWrite.windowMs,
  max: RATE_LIMIT_PROFILES.userAdminWrite.final,
  demoMax: RATE_LIMIT_PROFILES.userAdminWrite.demo,
  message: 'Terlalu banyak operasi manajemen pengguna. Coba beberapa saat lagi.',
})
