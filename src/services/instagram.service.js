import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { getRedisClient, isRedisEnabled } from '../config/redis.js'
import {
  DEFAULT_INSTAGRAM_AVATAR,
  DEFAULT_INSTAGRAM_SETTINGS,
  SAMPLE_INSTAGRAM_POSTS,
} from '../constants/instagramDefaults.js'
import { ApiError } from '../utils/ApiError.js'
import { decryptJsonPayload, encryptJsonPayload } from '../utils/tokenCrypto.js'
import { recordActivity } from './notification.service.js'

const SETTINGS_KEY = 'instagram_settings'
const TOKEN_SETTING_KEY = 'instagram_oauth_token'
const REDIS_FEED_CACHE_KEY = 'ig:feed:latest'
const REDIS_OAUTH_STATE_PREFIX = 'oauth:ig:'
const MAX_POSTS = 5
const DEFAULT_LIMIT = 5
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000
const REFRESH_MIN_AGE_MS = 24 * 60 * 60 * 1000
const REFRESH_BEFORE_EXPIRY_MS = 15 * 24 * 60 * 60 * 1000
const AUTO_REFRESH_INTERVAL_MS = 12 * 60 * 60 * 1000

const ALLOWED_EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
}

export const parseInstagramLimit = (rawLimit) => {
  if (rawLimit === undefined || rawLimit === null || rawLimit === '') {
    return DEFAULT_LIMIT
  }
  const parsed = Number(rawLimit)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_POSTS) {
    return DEFAULT_LIMIT
  }
  return parsed
}

const sanitizeSettings = (raw = {}) => {
  const username =
    typeof raw.username === 'string' && raw.username.trim()
      ? raw.username.trim().replace(/^@+/, '').slice(0, 60)
      : DEFAULT_INSTAGRAM_SETTINGS.username
  const displayName =
    typeof raw.displayName === 'string' && raw.displayName.trim()
      ? raw.displayName.trim().slice(0, 120)
      : DEFAULT_INSTAGRAM_SETTINGS.displayName
  const profileUrl =
    typeof raw.profileUrl === 'string' && raw.profileUrl.trim()
      ? raw.profileUrl.trim().slice(0, 500)
      : `https://www.instagram.com/${encodeURIComponent(username)}/`
  const useCustomProfileLabels =
    typeof raw.useCustomProfileLabels === 'boolean' ? raw.useCustomProfileLabels : false
  const visible =
    typeof raw.visible === 'boolean' ? raw.visible : DEFAULT_INSTAGRAM_SETTINGS.visible

  return {
    visible,
    username,
    displayName,
    profileUrl,
    useCustomProfileLabels,
  }
}

const resolveDefaultMediaCacheDir = (config) => {
  if (config.IG_MEDIA_CACHE_DIR && String(config.IG_MEDIA_CACHE_DIR).trim()) {
    return path.resolve(process.cwd(), config.IG_MEDIA_CACHE_DIR.trim())
  }
  if (config.STORAGE_DRIVER === 'local' && config.NODE_ENV === 'production') {
    return path.resolve(process.cwd(), config.STORAGE_LOCAL_ROOT || 'storage', 'cache', 'instagram')
  }
  return path.resolve(process.cwd(), 'uploads/instagram')
}

export const createInstagramService = ({
  db = prisma,
  notify = recordActivity,
  config = env,
  fetchFn = globalThis.fetch,
  tokenStorePath = path.resolve(process.cwd(), config.TOKEN_STORE_PATH || 'data/token.json'),
  mediaCacheDir = resolveDefaultMediaCacheDir(config),
  redisClient,
} = {}) => {
  const oauthStates = new Map()
  let memoryCache = null
  let lastRefreshError = ''
  let autoRefreshTimer = null

  const resolveRedis = () => {
    if (redisClient !== undefined) return redisClient
    return isRedisEnabled() ? getRedisClient() : null
  }

  const readSettingsSafe = async () => {
    try {
      const row = await db.siteSetting.findUnique({ where: { key: SETTINGS_KEY } })
      return sanitizeSettings(row?.value)
    } catch (err) {
      if (err?.code === 'P2021') return sanitizeSettings()
      return sanitizeSettings()
    }
  }

  const updateSettings = async (payload, user) => {
    const current = await readSettingsSafe()
    const nextUsername =
      typeof payload.username === 'string' && payload.username.trim()
        ? payload.username.trim().replace(/^@+/, '')
        : current.username

    const nextProfileUrl =
      payload.profileUrl !== undefined
        ? payload.profileUrl || `https://www.instagram.com/${encodeURIComponent(nextUsername)}/`
        : payload.username
          ? `https://www.instagram.com/${encodeURIComponent(nextUsername)}/`
          : current.profileUrl

    const merged = sanitizeSettings({
      ...current,
      ...payload,
      username: nextUsername,
      profileUrl: nextProfileUrl,
    })

    await db.siteSetting.upsert({
      where: { key: SETTINGS_KEY },
      update: { value: merged },
      create: { key: SETTINGS_KEY, value: merged },
    })

    if (notify) {
      await notify({
        action: 'UPDATE',
        entityType: 'INSTAGRAM',
        entityId: SETTINGS_KEY,
        entityTitle: `@${merged.username}`,
        message: `${user?.name || 'Admin'} memperbarui pengaturan Instagram (@${merged.username})`,
        user,
      })
    }

    return merged
  }

  const readTokenFile = async () => {
    const encryptionKey = config.TOKEN_ENCRYPTION_KEY || ''
    const shouldSkipPlaintextFile = config.NODE_ENV === 'production' && Boolean(encryptionKey)

    if (!shouldSkipPlaintextFile) {
      try {
        const raw = await fs.readFile(tokenStorePath, 'utf8')
        const parsed = decryptJsonPayload(JSON.parse(raw), encryptionKey)
        if (parsed && typeof parsed.accessToken === 'string' && parsed.accessToken.trim()) {
          return parsed
        }
      } catch {
        // File belum ada atau tidak valid -> cek database SiteSetting
      }
    }

    try {
      const row = await db.siteSetting.findUnique({ where: { key: TOKEN_SETTING_KEY } })
      const val = decryptJsonPayload(row?.value, encryptionKey)
      if (val && typeof val.accessToken === 'string' && val.accessToken.trim()) {
        return val
      }
    } catch {
      // Database belum siap atau tabel belum tersedia -> fallback ke env
    }

    if (config.IG_ACCESS_TOKEN && config.IG_ACCESS_TOKEN.trim()) {
      const now = Date.now()
      return {
        accessToken: config.IG_ACCESS_TOKEN.trim(),
        tokenType: 'bearer',
        expiresIn: 60 * 24 * 60 * 60,
        obtainedAt: now,
        refreshedAt: null,
        expiresAt: null,
        fromEnv: true,
      }
    }

    return null
  }

  const writeTokenFile = async (tokenData) => {
    const encryptionKey = config.TOKEN_ENCRYPTION_KEY || ''
    const dbPayload = encryptJsonPayload(tokenData, encryptionKey)
    try {
      await db.siteSetting.upsert({
        where: { key: TOKEN_SETTING_KEY },
        update: { value: dbPayload },
        create: { key: TOKEN_SETTING_KEY, value: dbPayload },
      })
    } catch {
      // Jangan gagalkan penulisan lokal bila DB mock tidak aktif
    }
    const skipDiskToken = config.NODE_ENV === 'production' && Boolean(encryptionKey)
    if (!skipDiskToken) {
      try {
        await fs.mkdir(path.dirname(tokenStorePath), { recursive: true })
        await fs.writeFile(tokenStorePath, JSON.stringify(tokenData, null, 2), { mode: 0o600 })
        await fs.chmod(tokenStorePath, 0o600).catch(() => {})
      } catch {
        // Filesystem ephemeral/read-only pada platform cloud tetap aman karena token sudah tersimpan di DB
      }
    }
  }

  const removeTokenFile = async () => {
    await fs.rm(tokenStorePath, { force: true }).catch(() => {})
    const activeRedis = resolveRedis()
    if (activeRedis) {
      await activeRedis.del(REDIS_FEED_CACHE_KEY).catch(() => {})
    }
    try {
      await db.siteSetting.upsert({
        where: { key: TOKEN_SETTING_KEY },
        update: { value: {} },
        create: { key: TOKEN_SETTING_KEY, value: {} },
      })
    } catch {
      // Abaikan jika DB belum tersedia
    }
    memoryCache = null
    lastRefreshError = ''
  }

  const isOauthConfigured = () =>
    Boolean(config.IG_APP_ID && config.IG_APP_SECRET && config.IG_REDIRECT_URI)

  const getTokenHealth = async () => {
    const tokenRecord = await readTokenFile()
    if (!tokenRecord?.accessToken) {
      return { connected: false, expired: false, tokenRecord: null }
    }
    const now = Date.now()
    const expired = Boolean(tokenRecord.expiresAt && tokenRecord.expiresAt <= now)
    return {
      connected: !expired,
      expired,
      tokenRecord,
    }
  }

  const maybeRefreshToken = async () => {
    const { tokenRecord, expired } = await getTokenHealth()
    if (!tokenRecord?.accessToken) {
      return { refreshed: false, reason: 'no_token' }
    }
    if (expired) {
      lastRefreshError =
        'Token akses Instagram sudah kedaluwarsa. Silakan hubungkan ulang lewat OAuth.'
      return { refreshed: false, reason: 'expired' }
    }

    if (!tokenRecord.expiresAt) {
      return { refreshed: false, reason: 'no_expiry_metadata' }
    }

    const now = Date.now()
    const lastActiveTimestamp = tokenRecord.refreshedAt || tokenRecord.obtainedAt || now
    const tokenAgeMs = now - lastActiveTimestamp
    const remainingMs = tokenRecord.expiresAt - now

    if (tokenAgeMs <= REFRESH_MIN_AGE_MS || remainingMs >= REFRESH_BEFORE_EXPIRY_MS) {
      return { refreshed: false, reason: 'not_due' }
    }

    try {
      const url = new URL('https://graph.instagram.com/refresh_access_token')
      url.searchParams.set('grant_type', 'ig_refresh_token')
      url.searchParams.set('access_token', tokenRecord.accessToken)

      const res = await fetchFn(url.toString())
      const data = await res.json().catch(() => null)

      if (!res.ok || !data?.access_token) {
        const errMsg = data?.error?.message || `HTTP ${res.status}`
        lastRefreshError = `Gagal memperbarui token Instagram secara otomatis: ${errMsg}`
        return { refreshed: false, reason: 'error', error: lastRefreshError }
      }

      const expiresIn = Number(data.expires_in) || 60 * 24 * 60 * 60
      const updated = {
        ...tokenRecord,
        accessToken: data.access_token,
        tokenType: data.token_type || 'bearer',
        expiresIn,
        refreshedAt: now,
        expiresAt: now + expiresIn * 1000,
        fromEnv: false,
      }
      await writeTokenFile(updated)
      lastRefreshError = ''
      return { refreshed: true, expiresAt: updated.expiresAt }
    } catch (err) {
      lastRefreshError = `Gagal menghubungi server refresh token Instagram: ${err.message}`
      return { refreshed: false, reason: 'network_error', error: lastRefreshError }
    }
  }

  const cacheMediaLocally = async (remoteUrl, prefix, fallbackUrl) => {
    if (!remoteUrl || typeof remoteUrl !== 'string') return fallbackUrl
    if (remoteUrl.startsWith('/') || remoteUrl.startsWith('data:image/')) {
      return remoteUrl
    }

    try {
      const response = await fetchFn(remoteUrl)
      if (!response.ok) return fallbackUrl

      const contentType = (response.headers?.get?.('content-type') || '').split(';')[0].trim()
      const ext = ALLOWED_EXT_BY_MIME[contentType] || '.jpg'
      const safeName = `${prefix.replace(/[^a-zA-Z0-9_-]/g, '')}${ext}`
      const buffer = Buffer.from(await response.arrayBuffer())

      await fs.mkdir(mediaCacheDir, { recursive: true })
      await fs.writeFile(path.join(mediaCacheDir, safeName), buffer)
      return `/api/instagram/media/${safeName}`
    } catch {
      return fallbackUrl
    }
  }

  const fetchLiveInstagramFeed = async (accessToken, settings) => {
    const headers = { Authorization: `Bearer ${accessToken}` }

    const profileUrl =
      'https://graph.instagram.com/v25.0/me?fields=user_id,username,name,account_type,profile_picture_url'
    const mediaUrl =
      'https://graph.instagram.com/v25.0/me/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp&limit=5'

    const [profileRes, mediaRes] = await Promise.all([
      fetchFn(profileUrl, { headers }),
      fetchFn(mediaUrl, { headers }),
    ])

    const [profileJson, mediaJson] = await Promise.all([
      profileRes.json().catch(() => null),
      mediaRes.json().catch(() => null),
    ])

    if (!profileRes.ok || profileJson?.error) {
      throw new Error(profileJson?.error?.message || `Gagal memuat profil (${profileRes.status})`)
    }
    if (!mediaRes.ok || mediaJson?.error) {
      throw new Error(mediaJson?.error?.message || `Gagal memuat media (${mediaRes.status})`)
    }

    const rawUsername = profileJson.username || settings.username
    const displayUsername = settings.useCustomProfileLabels ? settings.username : rawUsername
    const displayName = settings.useCustomProfileLabels
      ? settings.displayName
      : profileJson.name || rawUsername

    const cachedAvatarUrl = await cacheMediaLocally(
      profileJson.profile_picture_url,
      `avatar-${profileJson.user_id || rawUsername}`,
      DEFAULT_INSTAGRAM_AVATAR,
    )

    const profile = {
      username: displayUsername,
      displayName,
      avatarUrl: cachedAvatarUrl,
      profileUrl: settings.useCustomProfileLabels
        ? settings.profileUrl
        : `https://www.instagram.com/${encodeURIComponent(rawUsername)}/`,
    }

    const rawItems = Array.isArray(mediaJson?.data) ? mediaJson.data : []
    const mapped = await Promise.all(
      rawItems.map(async (item, idx) => {
        const mediaType =
          item.media_type === 'VIDEO' || item.media_type === 'CAROUSEL_ALBUM'
            ? item.media_type
            : 'IMAGE'
        const rawImage =
          mediaType === 'VIDEO'
            ? item.thumbnail_url || item.media_url
            : item.media_url || item.thumbnail_url
        const fallbackSvg = SAMPLE_INSTAGRAM_POSTS[idx % SAMPLE_INSTAGRAM_POSTS.length].imageUrl
        const localImage = await cacheMediaLocally(rawImage, `post-${item.id || idx}`, fallbackSvg)

        return {
          id: String(item.id || `ig-${idx}`),
          imageUrl: localImage,
          caption: typeof item.caption === 'string' ? item.caption : '',
          permalink: item.permalink || profile.profileUrl,
          publishedAt: item.timestamp || new Date().toISOString(),
          mediaType,
        }
      }),
    )

    const posts = mapped
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, MAX_POSTS)

    return {
      profile,
      posts,
      total: posts.length,
      source: 'instagram',
    }
  }

  const buildSampleFeed = (settings, limit) => {
    const profile = {
      username: settings.username,
      displayName: settings.displayName,
      avatarUrl: DEFAULT_INSTAGRAM_AVATAR,
      profileUrl: settings.profileUrl,
    }
    const posts = SAMPLE_INSTAGRAM_POSTS.slice(0, MAX_POSTS).map((post) => ({
      ...post,
      permalink: post.permalink || settings.profileUrl,
    }))
    return {
      visible: settings.visible,
      profile,
      posts: posts.slice(0, limit),
      total: posts.length,
      source: 'contoh',
    }
  }

  const getPosts = async (rawLimit, { forceRefresh = false } = {}) => {
    const limit = parseInstagramLimit(rawLimit)
    const settings = await readSettingsSafe()
    const cacheTtlMs = (Number(config.IG_CACHE_TTL_MINUTES) || 60) * 60 * 1000

    await maybeRefreshToken()
    const { connected, tokenRecord } = await getTokenHealth()

    if (!connected || !tokenRecord?.accessToken) {
      return buildSampleFeed(settings, limit)
    }

    const now = Date.now()
    const activeRedis = resolveRedis()

    if (!forceRefresh && activeRedis) {
      try {
        const redisFeed = await activeRedis.getJson(REDIS_FEED_CACHE_KEY)
        if (redisFeed && redisFeed.source === 'instagram' && Array.isArray(redisFeed.posts)) {
          memoryCache = redisFeed
          const profile = settings.useCustomProfileLabels
            ? {
                ...redisFeed.profile,
                username: settings.username,
                displayName: settings.displayName,
                profileUrl: settings.profileUrl,
              }
            : redisFeed.profile
          return {
            visible: settings.visible,
            profile,
            posts: redisFeed.posts.slice(0, limit),
            total: redisFeed.posts.length,
            source: 'instagram',
          }
        }
      } catch {
        // Fail-open ke memoryCache lokal (Opsi A1)
      }
    }

    if (
      !forceRefresh &&
      memoryCache &&
      memoryCache.source === 'instagram' &&
      now - memoryCache.fetchedAt < cacheTtlMs
    ) {
      const profile = settings.useCustomProfileLabels
        ? {
            ...memoryCache.profile,
            username: settings.username,
            displayName: settings.displayName,
            profileUrl: settings.profileUrl,
          }
        : memoryCache.profile

      return {
        visible: settings.visible,
        profile,
        posts: memoryCache.posts.slice(0, limit),
        total: memoryCache.posts.length,
        source: 'instagram',
      }
    }

    try {
      const fresh = await fetchLiveInstagramFeed(tokenRecord.accessToken, settings)
      memoryCache = {
        ...fresh,
        fetchedAt: Date.now(),
      }
      if (activeRedis) {
        await activeRedis.setJson(REDIS_FEED_CACHE_KEY, memoryCache, cacheTtlMs).catch(() => {})
      }
      return {
        visible: settings.visible,
        profile: fresh.profile,
        posts: fresh.posts.slice(0, limit),
        total: fresh.posts.length,
        source: 'instagram',
      }
    } catch (err) {
      lastRefreshError = `Gagal mengambil feed Instagram terbaru: ${err.message}`
      if (memoryCache && memoryCache.source === 'instagram') {
        return {
          visible: settings.visible,
          profile: memoryCache.profile,
          posts: memoryCache.posts.slice(0, limit),
          total: memoryCache.posts.length,
          source: 'instagram',
        }
      }
      if (forceRefresh) {
        throw ApiError.badRequest(lastRefreshError)
      }
      return buildSampleFeed(settings, limit)
    }
  }

  const getProfile = async () => {
    const res = await getPosts(1)
    return res.profile
  }

  const getHealthInfo = async () => {
    const { connected } = await getTokenHealth()
    return {
      ok: true,
      instagramConnected: connected,
      oauthConfigured: isOauthConfigured(),
    }
  }

  const getDetailedStatus = async () => {
    const [{ connected, expired, tokenRecord }, settings] = await Promise.all([
      getTokenHealth(),
      readSettingsSafe(),
    ])
    return {
      instagramConnected: connected,
      tokenExpired: expired,
      oauthConfigured: isOauthConfigured(),
      source: connected ? 'instagram' : 'contoh',
      tokenSource: tokenRecord
        ? tokenRecord.fromEnv
          ? 'env'
          : tokenRecord.sourceType || 'oauth'
        : null,
      tokenExpiresAt: tokenRecord?.expiresAt ? new Date(tokenRecord.expiresAt).toISOString() : null,
      cacheFetchedAt: memoryCache?.fetchedAt ? new Date(memoryCache.fetchedAt).toISOString() : null,
      cacheTtlMinutes: Number(config.IG_CACHE_TTL_MINUTES) || 60,
      lastRefreshError: lastRefreshError || null,
      settings,
    }
  }

  const saveManualAccessToken = async ({ accessToken, expiresInDays = 60 }, user) => {
    const cleanToken = typeof accessToken === 'string' ? accessToken.trim() : ''
    if (!cleanToken) {
      throw ApiError.badRequest('IG_ACCESS_TOKEN wajib diisi.')
    }

    const now = Date.now()
    const days = Math.min(365, Math.max(1, Number(expiresInDays) || 60))
    const expiresIn = days * 24 * 60 * 60
    const tokenPayload = {
      accessToken: cleanToken,
      tokenType: 'bearer',
      expiresIn,
      obtainedAt: now,
      refreshedAt: now,
      expiresAt: now + expiresIn * 1000,
      sourceType: 'manual',
    }

    await writeTokenFile(tokenPayload)
    memoryCache = null
    lastRefreshError = ''
    const activeRedis = resolveRedis()
    if (activeRedis) {
      await activeRedis.del(REDIS_FEED_CACHE_KEY).catch(() => {})
    }

    if (notify) {
      await notify({
        action: 'UPDATE',
        entityType: 'INSTAGRAM',
        entityId: SETTINGS_KEY,
        entityTitle: 'IG_ACCESS_TOKEN',
        message: `${user?.name || 'Admin'} menyimpan IG_ACCESS_TOKEN Instagram baru`,
        user,
      })
    }

    await getPosts(MAX_POSTS, { forceRefresh: true }).catch(() => {})

    return getDetailedStatus()
  }

  const createOAuthAuthorizeUrl = ({ adminKey, bypassAdminKey = false } = {}) => {
    if (!isOauthConfigured()) {
      throw ApiError.badRequest(
        'Kredensial Meta OAuth (IG_APP_ID, IG_APP_SECRET, IG_REDIRECT_URI) belum dikonfigurasi di backend.',
      )
    }
    if (!bypassAdminKey) {
      if (!config.ADMIN_KEY || adminKey !== config.ADMIN_KEY) {
        throw ApiError.unauthorized('ADMIN_KEY tidak valid atau tidak disertakan.')
      }
    }

    const now = Date.now()
    for (const [key, entry] of oauthStates.entries()) {
      if (entry.expiresAt <= now) oauthStates.delete(key)
    }

    const state = crypto.randomBytes(24).toString('hex')
    oauthStates.set(state, { expiresAt: now + OAUTH_STATE_TTL_MS })
    const activeRedis = resolveRedis()
    if (activeRedis) {
      // Best-effort sync ke Redis (Opsi A2) sambil menjaga fungsi tetap sinkron
      activeRedis.set(`${REDIS_OAUTH_STATE_PREFIX}${state}`, '1', OAUTH_STATE_TTL_MS).catch(() => {})
    }

    const authUrl = new URL('https://www.instagram.com/oauth/authorize')
    authUrl.searchParams.set('enable_fb_login', '0')
    authUrl.searchParams.set('force_authentication', '1')
    authUrl.searchParams.set('client_id', config.IG_APP_ID)
    authUrl.searchParams.set('redirect_uri', config.IG_REDIRECT_URI)
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('scope', 'instagram_business_basic')
    authUrl.searchParams.set('state', state)

    return { url: authUrl.toString(), state }
  }

  const handleOAuthCallback = async ({ code, state }) => {
    if (!isOauthConfigured()) {
      throw ApiError.badRequest('Konfigurasi Meta OAuth belum lengkap.')
    }
    if (!state) {
      throw ApiError.badRequest('State OAuth tidak valid atau sudah digunakan.')
    }

    let validState = false
    if (oauthStates.has(state)) {
      const stateRecord = oauthStates.get(state)
      oauthStates.delete(state) // sekali pakai
      if (stateRecord.expiresAt <= Date.now()) {
        throw ApiError.badRequest('State OAuth sudah kedaluwarsa (lebih dari 10 menit).')
      }
      validState = true
    }

    const activeRedis = resolveRedis()
    if (activeRedis) {
      try {
        const redisKey = `${REDIS_OAUTH_STATE_PREFIX}${state}`
        if (!validState) {
          const found = await activeRedis.get(redisKey)
          if (found) {
            await activeRedis.del(redisKey)
            validState = true
          }
        } else {
          await activeRedis.del(redisKey)
        }
      } catch {
        // Fail-open ke hasil validasi Map lokal (Opsi A1)
      }
    }

    if (!validState) {
      throw ApiError.badRequest('State OAuth tidak valid atau sudah digunakan.')
    }

    if (!code) {
      throw ApiError.badRequest('Kode otorisasi OAuth tidak ditemukan.')
    }

    const formBody = new URLSearchParams({
      client_id: config.IG_APP_ID,
      client_secret: config.IG_APP_SECRET,
      grant_type: 'authorization_code',
      redirect_uri: config.IG_REDIRECT_URI,
      code,
    })

    const shortRes = await fetchFn('https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody.toString(),
    })
    const shortJson = await shortRes.json().catch(() => null)

    if (!shortRes.ok || !shortJson?.access_token) {
      throw ApiError.badRequest(
        shortJson?.error_message || 'Gagal menukar code OAuth menjadi access token.',
      )
    }

    const longUrl = new URL('https://graph.instagram.com/access_token')
    longUrl.searchParams.set('grant_type', 'ig_exchange_token')
    longUrl.searchParams.set('client_secret', config.IG_APP_SECRET)
    longUrl.searchParams.set('access_token', shortJson.access_token)

    const longRes = await fetchFn(longUrl.toString())
    const longJson = await longRes.json().catch(() => null)

    if (!longRes.ok || !longJson?.access_token) {
      throw ApiError.badRequest(
        longJson?.error?.message || 'Gagal menukar short-lived token ke long-lived token.',
      )
    }

    const now = Date.now()
    const expiresIn = Number(longJson.expires_in) || 60 * 24 * 60 * 60
    const tokenPayload = {
      accessToken: longJson.access_token,
      tokenType: longJson.token_type || 'bearer',
      expiresIn,
      obtainedAt: now,
      refreshedAt: now,
      expiresAt: now + expiresIn * 1000,
      userId: shortJson.user_id || null,
    }
    await writeTokenFile(tokenPayload)
    memoryCache = null
    lastRefreshError = ''
    if (activeRedis) {
      await activeRedis.del(REDIS_FEED_CACHE_KEY).catch(() => {})
    }

    await getPosts(MAX_POSTS, { forceRefresh: true }).catch(() => {})

    return {
      connected: true,
      expiresAt: new Date(tokenPayload.expiresAt).toISOString(),
    }
  }

  const initInstagramAutoRefresh = () => {
    maybeRefreshToken().catch(() => {})
    if (autoRefreshTimer) {
      clearInterval(autoRefreshTimer)
    }
    autoRefreshTimer = setInterval(() => {
      maybeRefreshToken().catch(() => {})
    }, AUTO_REFRESH_INTERVAL_MS)
    if (typeof autoRefreshTimer.unref === 'function') {
      autoRefreshTimer.unref()
    }
    return autoRefreshTimer
  }

  return {
    getProfile,
    getPosts,
    getHealthInfo,
    getDetailedStatus,
    updateSettings,
    saveManualAccessToken,
    createOAuthAuthorizeUrl,
    handleOAuthCallback,
    maybeRefreshToken,
    removeTokenFile,
    initInstagramAutoRefresh,
    mediaCacheDir,
  }
}

const defaultInstagramService = createInstagramService()

export const getProfile = defaultInstagramService.getProfile
export const getPosts = defaultInstagramService.getPosts
export const getHealthInfo = defaultInstagramService.getHealthInfo
export const getDetailedStatus = defaultInstagramService.getDetailedStatus
export const updateSettings = defaultInstagramService.updateSettings
export const saveManualAccessToken = defaultInstagramService.saveManualAccessToken
export const createOAuthAuthorizeUrl = defaultInstagramService.createOAuthAuthorizeUrl
export const handleOAuthCallback = defaultInstagramService.handleOAuthCallback
export const maybeRefreshToken = defaultInstagramService.maybeRefreshToken
export const removeTokenFile = defaultInstagramService.removeTokenFile
export const initInstagramAutoRefresh = defaultInstagramService.initInstagramAutoRefresh
export const instagramMediaCacheDir = defaultInstagramService.mediaCacheDir
