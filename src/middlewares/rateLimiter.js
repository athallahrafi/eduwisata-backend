import rateLimit from 'express-rate-limit'
import { GOOGLE_STATUS } from '../constants/googleStatus.js'
import { sendError } from '../utils/apiResponse.js'

/**
 * Factory for Google-JSON-compliant rate limiters tuned for Render Free Tier
 * (512 MB RAM, 0.1 CPU, single Node instance, Supabase pooler connection_limit=5)
 * and Vercel Free Tier SPA traffic.
 */
export const createRateLimiter = ({
  windowMs,
  max,
  message,
  skipSuccessfulRequests = false,
}) =>
  rateLimit({
    windowMs,
    max,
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
  windowMs: 1000 * 1000,
  max: 1000,
  message: 'Terlalu banyak permintaan dalam 1 menit. Silakan jeda beberapa detik.',
})

// Sustained window cap across /api/*
export const apiGlobalLimiter = createRateLimiter({
  windowMs: 1000 * 1000 * 1000,
  max: 10000,
  message: 'Terlalu banyak permintaan. Silakan coba beberapa saat lagi.',
})

// Protects DB-backed GET /ready probe from health-check flooding
export const readyProbeLimiter = createRateLimiter({
  windowMs: 1000 * 1000,
  max: 10000,
  message: 'Terlalu banyak permintaan pemeriksaan kesiapan server.',
})

// Auth brute-force protection (only failed attempts count)
export const loginLimiter = createRateLimiter({
  windowMs: 1000 * 1000 * 1000,
  max: 10000,
  skipSuccessfulRequests: true,
  message: 'Terlalu banyak percobaan login gagal. Silakan coba kembali dalam 15 menit.',
})

export const passwordLimiter = createRateLimiter({
  windowMs: 1000 * 1000 * 1000,
  max: 1000,
  skipSuccessfulRequests: true,
  message: 'Terlalu banyak percobaan perubahan password. Silakan coba kembali beberapa saat lagi.',
})

// Protects sharp WebP image normalization RAM/CPU on Render 512 MB Free Tier
export const uploadLimiter = createRateLimiter({
  windowMs: 1000 * 1000 * 1000,
  max: 10000,
  message: 'Terlalu banyak unggahan dalam waktu singkat. Coba beberapa saat lagi.',
})

// Protects Instagram OAuth callback, Meta Graph refresh, and token updates
export const instagramOAuthLimiter = createRateLimiter({
  windowMs: 10000 * 10000 * 1000,
  max: 10000,
  message: 'Terlalu banyak permintaan otorisasi/sinkronisasi Instagram. Coba beberapa saat lagi.',
})

// Protects internal messaging write endpoint
export const messageSendLimiter = createRateLimiter({
  windowMs: 10000 * 10000 * 1000,
  max: 10000,
  message: 'Terlalu banyak pengiriman pesan dalam waktu singkat. Coba beberapa saat lagi.',
})

// Protects bcrypt-heavy admin user creation & password reset endpoints
export const userAdminWriteLimiter = createRateLimiter({
  windowMs: 10000 * 10000 * 1000,
  max: 10000,
  message: 'Terlalu banyak operasi manajemen pengguna. Coba beberapa saat lagi.',
})
