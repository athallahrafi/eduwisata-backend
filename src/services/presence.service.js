import { env } from '../config/env.js'
import { getRedisClient, isRedisEnabled } from '../config/redis.js'

const PRESENCE_KEY = (userId) => `presence:${userId}`
const PRESENCE_TTL_BUFFER_MS = 60_000
const DB_SYNC_INTERVAL_WHEN_REDIS_MS = 4 * 60 * 1000

export const getPresenceDbSyncIntervalMs = () => DB_SYNC_INTERVAL_WHEN_REDIS_MS

/**
 * Records a user's heartbeat timestamp in Redis when Option A2 (CACHE_DRIVER=redis) is active.
 * Returns true if stored in Redis, false in Option A1 or when Redis is unavailable (fail-open).
 */
export const recordPresence = async (userId, nowMs = Date.now(), clientOverride = undefined) => {
  if (!userId) return false
  const client = clientOverride !== undefined ? clientOverride : isRedisEnabled() ? getRedisClient() : null
  if (!client) return false

  try {
    const ttlMs = (Number(env.SESSION_IDLE_TIMEOUT_MS) || 300_000) + PRESENCE_TTL_BUFFER_MS
    await client.set(PRESENCE_KEY(userId), String(Math.trunc(nowMs)), ttlMs)
    return true
  } catch {
    return false
  }
}

/**
 * Reads a user's latest heartbeat epoch ms from Redis (Option A2).
 * Returns null in Option A1 or on Redis failure so callers fall back to PostgreSQL lastActiveAt.
 */
export const getPresenceTimestamp = async (userId, clientOverride = undefined) => {
  if (!userId) return null
  const client = clientOverride !== undefined ? clientOverride : isRedisEnabled() ? getRedisClient() : null
  if (!client) return null

  try {
    const raw = await client.get(PRESENCE_KEY(userId))
    if (!raw) return null
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  } catch {
    return null
  }
}

export const clearPresence = async (userId, clientOverride = undefined) => {
  if (!userId) return false
  const client = clientOverride !== undefined ? clientOverride : isRedisEnabled() ? getRedisClient() : null
  if (!client) return false

  try {
    await client.del(PRESENCE_KEY(userId))
    return true
  } catch {
    return false
  }
}

/**
 * Returns the freshest Date between DB lastActiveAt and Redis presence timestamp.
 */
export const mergeLastActiveAt = (dbLastActiveAt, redisTimestampMs) => {
  const dbMs = dbLastActiveAt ? new Date(dbLastActiveAt).getTime() : 0
  const redisMs = Number.isFinite(redisTimestampMs) && redisTimestampMs > 0 ? redisTimestampMs : 0
  const best = Math.max(dbMs, redisMs)
  return best > 0 ? new Date(best) : null
}
