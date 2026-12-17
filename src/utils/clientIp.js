import { env } from '../config/env.js'

/**
 * Normalize raw IPv4/IPv6 client addresses into a consistent string (max 64 chars).
 */
export const normalizeIp = (rawIp = '') => {
  const raw = String(rawIp || '').trim()
  if (!raw) return ''
  const withoutMappedPrefix = raw.startsWith('::ffff:') ? raw.slice(7) : raw
  const normalized = withoutMappedPrefix === '::1' ? '127.0.0.1' : withoutMappedPrefix
  return normalized.slice(0, 64)
}

/**
 * Extract normalized client IP from an Express request (relies on `trust proxy`).
 */
export const getClientIp = (req) => {
  return normalizeIp(req?.ip || req?.socket?.remoteAddress || '')
}

/**
 * Return true if the user's active session has expired/timed out (RTO) or is inactive.
 */
export const isSessionTimedOut = (
  user,
  nowMs = Date.now(),
  idleTimeoutMs = env.SESSION_IDLE_TIMEOUT_MS,
) => {
  if (!user?.isOnline || !user?.activeSessionIp || !user?.lastActiveAt) {
    return true
  }
  const elapsed = nowMs - new Date(user.lastActiveAt).getTime()
  return elapsed < 0 || elapsed > idleTimeoutMs
}
