import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import {
  DEFAULT_INSTAGRAM_AVATAR,
  DEFAULT_INSTAGRAM_SETTINGS,
  SAMPLE_INSTAGRAM_POSTS,
} from '../constants/instagramDefaults.js'
import { upsertPublicObject } from '../storage/index.js'
import { ApiError } from '../utils/ApiError.js'
import { recordActivity } from './notification.service.js'

const SETTINGS_KEY = 'instagram_settings'
const TOKEN_SETTING_KEY = 'instagram_oauth_token'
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

/**
 * Detects Meta access token family:
 * - "facebook_graph": tokens starting with EAA (Graph API / Facebook Login)
 * - "instagram_login": tokens for graph.instagram.com (Instagram Login, e.g. IGAA...)
 */
export const detectInstagramTokenType = (accessToken = '') => {
  const clean = String(accessToken || '').trim()
  if (/^EAA/i.test(clean)) return 'facebook_graph'
  return 'instagram_login'
}

const formatMetaGraphError = (rawMessage = '', tokenApiType = 'instagram_login') => {
  const msg = String(rawMessage || '').trim()
  if (/cannot parse access token/i.test(msg)) {
    return tokenApiType === 'facebook_graph'
      ? `${msg} — Token EAA... terdeteksi untuk graph.facebook.com, tetapi formatnya tidak valid atau sudah dicabut.`
      : `${msg} — Pastikan menggunakan token Instagram Login (IGAA...) atau token Facebook Graph API (EAA...) yang valid.`
  }
  if (/invalid oauth access token/i.test(msg) || /error validating access token/i.test(msg)) {
    return `${msg} — Token kemungkinan kedaluwarsa, salah salin, atau sudah di-revoke di Meta App Dashboard.`
  }
  return msg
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

export const createInstagramService = ({
  db = prisma,
  notify = recordActivity,
  config = env,
  fetchFn = globalThis.fetch,
  uploadPublicMedia,
  tokenStorePath = path.resolve(process.cwd(), config.TOKEN_STORE_PATH || 'data/token.json'),
  mediaCacheDir = path.resolve(process.cwd(), 'uploads/instagram'),
} = {}) => {
  const oauthStates = new Map()
  let memoryCache = null
  let lastRefreshError = ''
  let autoRefreshTimer = null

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
    try {
      const raw = await fs.readFile(tokenStorePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed.accessToken === 'string' && parsed.accessToken.trim()) {
        return parsed
      }
    } catch {
      // File belum ada atau tidak valid -> cek database SiteSetting
    }

    try {
      const row = await db.siteSetting.findUnique({ where: { key: TOKEN_SETTING_KEY } })
      const val = row?.value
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
    try {
      await db.siteSetting.upsert({
        where: { key: TOKEN_SETTING_KEY },
        update: { value: tokenData },
        create: { key: TOKEN_SETTING_KEY, value: tokenData },
      })
    } catch {
      // Jangan gagalkan penulisan lokal bila DB mock tidak aktif
    }
    try {
      await fs.mkdir(path.dirname(tokenStorePath), { recursive: true })
      await fs.writeFile(tokenStorePath, JSON.stringify(tokenData, null, 2), { mode: 0o600 })
      await fs.chmod(tokenStorePath, 0o600).catch(() => {})
    } catch {
      // Filesystem ephemeral/read-only pada platform cloud tetap aman karena token sudah tersimpan di DB
    }
  }

  const removeTokenFile = async () => {
    await fs.rm(tokenStorePath, { force: true }).catch(() => {})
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

  const resolveOAuthMode = () => {
    const raw = String(config.IG_OAUTH_MODE || 'auto').trim().toLowerCase()
    if (raw === 'unified') return 'unified'
    if (raw === 'instagram_login') return 'instagram_login'
    return String(config.IG_LOGIN_CONFIG_ID || '').trim() ? 'unified' : 'instagram_login'
  }

  const isOauthConfigured = () => {
    const baseReady = Boolean(config.IG_APP_ID && config.IG_APP_SECRET && config.IG_REDIRECT_URI)
    if (resolveOAuthMode() === 'unified') {
      return baseReady && Boolean(String(config.IG_LOGIN_CONFIG_ID || '').trim())
    }
    return baseReady
  }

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

    if (tokenRecord.neverExpires === true || !tokenRecord.expiresAt) {
      return { refreshed: false, reason: 'non_expiring' }
    }

    const now = Date.now()
    const lastActiveTimestamp = tokenRecord.refreshedAt || tokenRecord.obtainedAt || now
    const tokenAgeMs = now - lastActiveTimestamp
    const remainingMs = tokenRecord.expiresAt - now

    if (tokenAgeMs <= REFRESH_MIN_AGE_MS || remainingMs >= REFRESH_BEFORE_EXPIRY_MS) {
      return { refreshed: false, reason: 'not_due' }
    }

    const tokenApiType = detectInstagramTokenType(tokenRecord.accessToken)
    const fbVer = config.FB_GRAPH_API_VERSION || 'v25.0'

    try {
      let url
      if (tokenApiType === 'facebook_graph') {
        if (!config.IG_APP_ID || !config.IG_APP_SECRET) {
          return { refreshed: false, reason: 'facebook_manual_token' }
        }
        url = new URL(`https://graph.facebook.com/${fbVer}/oauth/access_token`)
        url.searchParams.set('grant_type', 'fb_exchange_token')
        url.searchParams.set('client_id', config.IG_APP_ID)
        url.searchParams.set('client_secret', config.IG_APP_SECRET)
        url.searchParams.set('fb_exchange_token', tokenRecord.accessToken)
      } else {
        url = new URL('https://graph.instagram.com/refresh_access_token')
        url.searchParams.set('grant_type', 'ig_refresh_token')
        url.searchParams.set('access_token', tokenRecord.accessToken)
      }

      const res = await fetchFn(url.toString())
      const data = await res.json().catch(() => null)

      if (!res.ok || !data?.access_token) {
        const errMsg = formatMetaGraphError(data?.error?.message || `HTTP ${res.status}`, tokenApiType)
        lastRefreshError = `Gagal memperbarui token Instagram secara otomatis: ${errMsg}`
        return { refreshed: false, reason: 'error', error: lastRefreshError }
      }

      const expiresIn = Number(data.expires_in) || 60 * 24 * 60 * 60
      const updated = {
        ...tokenRecord,
        accessToken: data.access_token,
        tokenType: data.token_type || 'bearer',
        apiMode: tokenApiType,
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

      // Pada produksi Render + Supabase Storage, simpan cache ke bucket publik agar tidak hilang saat restart
      // dan URL gambar dapat langsung diakses browser di Vercel tanpa proxy /api/instagram/media.
      const shouldUseCloudStorage =
        typeof uploadPublicMedia === 'function' || config.STORAGE_DRIVER === 'supabase'
      if (shouldUseCloudStorage) {
        try {
          const uploader = uploadPublicMedia || upsertPublicObject
          const uploaded = await uploader({
            key: `instagram/cache/${safeName}`,
            buffer,
            contentType: contentType || 'image/jpeg',
            cacheControl: '3600',
          })
          if (uploaded?.url) {
            return uploaded.url
          }
        } catch {
          // Fallback ke disk lokal bila upload ke storage publik sementara gagal
        }
      }

      await fs.mkdir(mediaCacheDir, { recursive: true })
      await fs.writeFile(path.join(mediaCacheDir, safeName), buffer)
      return `/api/instagram/media/${safeName}`
    } catch {
      return fallbackUrl
    }
  }

  const mapMediaItems = async (rawItems, profile) => {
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

    return mapped
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, MAX_POSTS)
  }

  const fetchFacebookGraphInstagramFeed = async (accessToken, settings, tokenRecord = null) => {
    const headers = { Authorization: `Bearer ${accessToken}` }
    const fbVer = config.FB_GRAPH_API_VERSION || 'v25.0'
    const explicitIgId = String(
      tokenRecord?.igBusinessAccountId || config.IG_BUSINESS_ACCOUNT_ID || '',
    ).trim()
    const targetUsername = String(settings.username || '').toLowerCase()

    let igAccount = null

    if (explicitIgId) {
      const acctUrl = `https://graph.facebook.com/${fbVer}/${encodeURIComponent(explicitIgId)}?fields=id,username,name,profile_picture_url`
      const acctRes = await fetchFn(acctUrl, { headers })
      const acctJson = await acctRes.json().catch(() => null)
      if (!acctRes.ok || acctJson?.error) {
        throw new Error(
          formatMetaGraphError(
            acctJson?.error?.message || `Gagal memuat akun IG Business (${acctRes.status})`,
            'facebook_graph',
          ),
        )
      }
      igAccount = acctJson
    } else {
      // 1) Unified Login / Business Integration System User (/me/assigned_instagram_accounts tanpa Facebook Page)
      try {
        const assignedUrl = `https://graph.facebook.com/${fbVer}/me/assigned_instagram_accounts?fields=id,username,name,profile_picture_url&limit=25`
        const assignedRes = await fetchFn(assignedUrl, { headers })
        const assignedJson = await assignedRes.json().catch(() => null)
        if (assignedRes.ok && !assignedJson?.error && Array.isArray(assignedJson?.data)) {
          const validAssigned = assignedJson.data.filter((item) => item?.id)
          if (validAssigned.length > 0) {
            const matched = validAssigned.find(
              (item) => String(item.username || '').toLowerCase() === targetUsername,
            )
            igAccount = matched || validAssigned[0]
            if (!igAccount.username || !igAccount.profile_picture_url) {
              try {
                const detailUrl = `https://graph.facebook.com/${fbVer}/${encodeURIComponent(igAccount.id)}?fields=id,username,name,profile_picture_url`
                const detailRes = await fetchFn(detailUrl, { headers })
                const detailJson = await detailRes.json().catch(() => null)
                if (detailRes.ok && detailJson?.id && !detailJson?.error) {
                  igAccount = { ...igAccount, ...detailJson }
                }
              } catch {
                // Best-effort enrichment; lanjutkan dengan data dari assigned_instagram_accounts
              }
            }
          }
        }
      } catch {
        // Edge assigned_instagram_accounts tidak selalu tersedia untuk User/Page token klasik -> lanjut fallback
      }

      // 2) Facebook Page Access Token (langsung punya instagram_business_account di /me)
      if (!igAccount?.id) {
        const meUrl = `https://graph.facebook.com/${fbVer}/me?fields=id,name,username,profile_picture_url,instagram_business_account{id,username,name,profile_picture_url}`
        const meRes = await fetchFn(meUrl, { headers })
        const meJson = await meRes.json().catch(() => null)
        if (!meRes.ok || meJson?.error) {
          throw new Error(
            formatMetaGraphError(
              meJson?.error?.message ||
                `Gagal memverifikasi token Facebook Graph (${meRes.status})`,
              'facebook_graph',
            ),
          )
        }
        if (meJson?.instagram_business_account?.id) {
          igAccount = meJson.instagram_business_account
        }
      }

      // 3) Facebook User Access Token klasik (/me/accounts -> cari Facebook Page yang terhubung ke IG)
      if (!igAccount?.id) {
        const accountsUrl = `https://graph.facebook.com/${fbVer}/me/accounts?fields=id,name,instagram_business_account{id,username,name,profile_picture_url}&limit=25`
        const accountsRes = await fetchFn(accountsUrl, { headers })
        const accountsJson = await accountsRes.json().catch(() => null)
        if (!accountsRes.ok || accountsJson?.error) {
          const errCode = Number(accountsJson?.error?.code)
          const errType = String(accountsJson?.error?.type || '')
          if (errCode === 190 || (errType === 'OAuthException' && !errCode)) {
            throw new Error(
              formatMetaGraphError(
                accountsJson?.error?.message ||
                  `Gagal membaca daftar Facebook Page (${accountsRes.status})`,
                'facebook_graph',
              ),
            )
          }
        } else {
          const pagesWithIg = (Array.isArray(accountsJson?.data) ? accountsJson.data : []).filter(
            (page) => page?.instagram_business_account?.id,
          )
          if (pagesWithIg.length > 0) {
            const matched = pagesWithIg.find(
              (page) =>
                String(page.instagram_business_account.username || '').toLowerCase() ===
                targetUsername,
            )
            igAccount = (matched || pagesWithIg[0]).instagram_business_account
          }
        }
      }
    }

    if (!igAccount?.id) {
      throw new Error(
        'Token Graph API (EAA...) terbaca, tetapi tidak ditemukan akun Instagram profesional yang dapat diakses. Untuk Unified Login, pastikan akun IG sudah dibagikan ke Business Portfolio (cek /me/assigned_instagram_accounts) atau isi IG Account ID secara manual. Untuk Facebook Login lama, pastikan akun IG terhubung ke Facebook Page dengan izin pages_show_list & instagram_basic.',
      )
    }

    const mediaUrl = `https://graph.facebook.com/${fbVer}/${encodeURIComponent(igAccount.id)}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp&limit=5`
    const mediaRes = await fetchFn(mediaUrl, { headers })
    const mediaJson = await mediaRes.json().catch(() => null)
    if (!mediaRes.ok || mediaJson?.error) {
      throw new Error(
        formatMetaGraphError(
          mediaJson?.error?.message || `Gagal memuat media Instagram (${mediaRes.status})`,
          'facebook_graph',
        ),
      )
    }

    const rawUsername = igAccount.username || settings.username
    const displayUsername = settings.useCustomProfileLabels ? settings.username : rawUsername
    const displayName = settings.useCustomProfileLabels
      ? settings.displayName
      : igAccount.name || rawUsername

    const cachedAvatarUrl = await cacheMediaLocally(
      igAccount.profile_picture_url,
      `avatar-${igAccount.id || rawUsername}`,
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
    const posts = await mapMediaItems(rawItems, profile)

    return {
      profile,
      posts,
      total: posts.length,
      source: 'instagram',
      igAccountId: String(igAccount.id),
    }
  }

  const fetchLiveInstagramFeed = async (accessToken, settings, tokenRecord = null) => {
    const tokenApiType = detectInstagramTokenType(accessToken)
    if (tokenApiType === 'facebook_graph') {
      return fetchFacebookGraphInstagramFeed(accessToken, settings, tokenRecord)
    }

    const headers = { Authorization: `Bearer ${accessToken}` }
    const igVer = config.IG_GRAPH_API_VERSION || 'v25.0'

    const profileUrl = `https://graph.instagram.com/${igVer}/me?fields=user_id,username,name,account_type,profile_picture_url`
    const mediaUrl = `https://graph.instagram.com/${igVer}/me/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp&limit=5`

    const [profileRes, mediaRes] = await Promise.all([
      fetchFn(profileUrl, { headers }),
      fetchFn(mediaUrl, { headers }),
    ])

    const [profileJson, mediaJson] = await Promise.all([
      profileRes.json().catch(() => null),
      mediaRes.json().catch(() => null),
    ])

    if (!profileRes.ok || profileJson?.error) {
      throw new Error(
        formatMetaGraphError(
          profileJson?.error?.message || `Gagal memuat profil (${profileRes.status})`,
          'instagram_login',
        ),
      )
    }
    if (!mediaRes.ok || mediaJson?.error) {
      throw new Error(
        formatMetaGraphError(
          mediaJson?.error?.message || `Gagal memuat media (${mediaRes.status})`,
          'instagram_login',
        ),
      )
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
    const posts = await mapMediaItems(rawItems, profile)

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
      const fresh = await fetchLiveInstagramFeed(tokenRecord.accessToken, settings, tokenRecord)
      memoryCache = {
        ...fresh,
        fetchedAt: Date.now(),
      }
      lastRefreshError = ''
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
    const tokenApiType = tokenRecord?.accessToken
      ? detectInstagramTokenType(tokenRecord.accessToken)
      : null
    const liveSyncReady = Boolean(
      connected && memoryCache?.source === 'instagram' && !lastRefreshError,
    )
    const connectionState = expired
      ? 'expired'
      : !connected
        ? 'disconnected'
        : lastRefreshError
          ? 'error'
          : memoryCache?.source === 'instagram'
            ? 'live'
            : 'pending'

    return {
      instagramConnected: connected,
      liveSyncReady,
      connectionState,
      tokenApiType,
      tokenNeverExpires: Boolean(
        tokenRecord?.neverExpires || (tokenRecord && !tokenRecord.expiresAt && !tokenRecord.fromEnv),
      ),
      oauthMode: resolveOAuthMode(),
      igBusinessAccountId:
        tokenRecord?.igBusinessAccountId ||
        config.IG_BUSINESS_ACCOUNT_ID ||
        memoryCache?.igAccountId ||
        null,
      tokenExpired: expired,
      oauthConfigured: isOauthConfigured(),
      source: liveSyncReady ? 'instagram' : 'contoh',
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

  const saveManualAccessToken = async (
    { accessToken, expiresInDays = 60, igBusinessAccountId = '', neverExpires = false },
    user,
  ) => {
    const cleanToken = typeof accessToken === 'string' ? accessToken.trim() : ''
    if (!cleanToken) {
      throw ApiError.badRequest('IG_ACCESS_TOKEN wajib diisi.')
    }

    const cleanIgId = typeof igBusinessAccountId === 'string' ? igBusinessAccountId.trim() : ''
    const apiMode = detectInstagramTokenType(cleanToken)
    const isNonExpiring = Boolean(neverExpires)
    const now = Date.now()
    const days = Math.min(365, Math.max(1, Number(expiresInDays) || 60))
    const expiresIn = isNonExpiring ? null : days * 24 * 60 * 60
    const tokenPayload = {
      accessToken: cleanToken,
      tokenType: 'bearer',
      apiMode,
      neverExpires: isNonExpiring,
      ...(cleanIgId ? { igBusinessAccountId: cleanIgId } : {}),
      expiresIn,
      obtainedAt: now,
      refreshedAt: now,
      expiresAt: isNonExpiring ? null : now + expiresIn * 1000,
      sourceType: 'manual',
    }

    await writeTokenFile(tokenPayload)
    memoryCache = null
    lastRefreshError = ''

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
    const oauthMode = resolveOAuthMode()
    if (!isOauthConfigured()) {
      throw ApiError.badRequest(
        oauthMode === 'unified'
          ? 'Kredensial Meta Unified Login OAuth (IG_APP_ID, IG_APP_SECRET, IG_REDIRECT_URI, IG_LOGIN_CONFIG_ID) belum dikonfigurasi di backend.'
          : 'Kredensial Meta OAuth (IG_APP_ID, IG_APP_SECRET, IG_REDIRECT_URI) belum dikonfigurasi di backend.',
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
    oauthStates.set(state, { expiresAt: now + OAUTH_STATE_TTL_MS, oauthMode })

    if (oauthMode === 'unified') {
      const authUrl = new URL('https://www.facebook.com/dialog/oauth')
      authUrl.searchParams.set('client_id', config.IG_APP_ID)
      authUrl.searchParams.set('config_id', String(config.IG_LOGIN_CONFIG_ID).trim())
      authUrl.searchParams.set('redirect_uri', config.IG_REDIRECT_URI)
      authUrl.searchParams.set('response_type', 'code')
      authUrl.searchParams.set('state', state)
      return { url: authUrl.toString(), state, oauthMode }
    }

    const authUrl = new URL('https://www.instagram.com/oauth/authorize')
    authUrl.searchParams.set('enable_fb_login', '0')
    authUrl.searchParams.set('force_authentication', '1')
    authUrl.searchParams.set('client_id', config.IG_APP_ID)
    authUrl.searchParams.set('redirect_uri', config.IG_REDIRECT_URI)
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('scope', 'instagram_business_basic')
    authUrl.searchParams.set('state', state)

    return { url: authUrl.toString(), state, oauthMode }
  }

  const handleOAuthCallback = async ({ code, state }) => {
    if (!isOauthConfigured()) {
      throw ApiError.badRequest('Konfigurasi Meta OAuth belum lengkap.')
    }
    if (!state || !oauthStates.has(state)) {
      throw ApiError.badRequest('State OAuth tidak valid atau sudah digunakan.')
    }

    const stateRecord = oauthStates.get(state)
    oauthStates.delete(state) // sekali pakai
    if (stateRecord.expiresAt <= Date.now()) {
      throw ApiError.badRequest('State OAuth sudah kedaluwarsa (lebih dari 10 menit).')
    }

    const cleanCode = String(code || '')
      .replace(/#_$/, '')
      .trim()
    if (!cleanCode) {
      throw ApiError.badRequest('Kode otorisasi OAuth tidak ditemukan.')
    }

    const now = Date.now()
    if (stateRecord.oauthMode === 'unified') {
      const fbVer = config.FB_GRAPH_API_VERSION || 'v25.0'
      const exchangeUrl = new URL(`https://graph.facebook.com/${fbVer}/oauth/access_token`)
      exchangeUrl.searchParams.set('client_id', config.IG_APP_ID)
      exchangeUrl.searchParams.set('client_secret', config.IG_APP_SECRET)
      exchangeUrl.searchParams.set('redirect_uri', config.IG_REDIRECT_URI)
      exchangeUrl.searchParams.set('code', cleanCode)

      const res = await fetchFn(exchangeUrl.toString())
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.access_token) {
        throw ApiError.badRequest(
          formatMetaGraphError(
            data?.error?.message ||
              data?.error_message ||
              'Gagal menukar code OAuth Unified Login menjadi access token.',
            'facebook_graph',
          ),
        )
      }

      const rawExpiresIn = Number(data.expires_in)
      const hasExpiry = Number.isFinite(rawExpiresIn) && rawExpiresIn > 0
      const tokenPayload = {
        accessToken: data.access_token,
        tokenType: data.token_type || 'bearer',
        apiMode: 'facebook_graph',
        neverExpires: !hasExpiry,
        expiresIn: hasExpiry ? rawExpiresIn : null,
        obtainedAt: now,
        refreshedAt: now,
        expiresAt: hasExpiry ? now + rawExpiresIn * 1000 : null,
        sourceType: 'unified_oauth',
      }
      await writeTokenFile(tokenPayload)
      memoryCache = null
      lastRefreshError = ''

      await getPosts(MAX_POSTS, { forceRefresh: true }).catch(() => {})

      return {
        connected: true,
        expiresAt: tokenPayload.expiresAt ? new Date(tokenPayload.expiresAt).toISOString() : null,
        neverExpires: tokenPayload.neverExpires,
        oauthMode: 'unified',
      }
    }

    const formBody = new URLSearchParams({
      client_id: config.IG_APP_ID,
      client_secret: config.IG_APP_SECRET,
      grant_type: 'authorization_code',
      redirect_uri: config.IG_REDIRECT_URI,
      code: cleanCode,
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

    const expiresIn = Number(longJson.expires_in) || 60 * 24 * 60 * 60
    const tokenPayload = {
      accessToken: longJson.access_token,
      tokenType: longJson.token_type || 'bearer',
      apiMode: 'instagram_login',
      expiresIn,
      obtainedAt: now,
      refreshedAt: now,
      expiresAt: now + expiresIn * 1000,
      userId: shortJson.user_id || null,
      sourceType: 'oauth',
    }
    await writeTokenFile(tokenPayload)
    memoryCache = null
    lastRefreshError = ''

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
