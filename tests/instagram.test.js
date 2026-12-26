import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import jwt from 'jsonwebtoken'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import {
  createInstagramService,
  detectInstagramTokenType,
  parseInstagramLimit,
} from '../src/services/instagram.service.js'

function createInMemorySettingStub() {
  const settings = new Map()
  const activityLog = []

  const db = {
    siteSetting: {
      async findUnique({ where }) {
        return settings.get(where.key) || null
      },
      async upsert({ where, update, create }) {
        const existing = settings.get(where.key)
        const now = new Date()
        const record = existing
          ? { ...existing, ...update, updatedAt: now }
          : { ...create, updatedAt: now }
        settings.set(where.key, record)
        return record
      },
    },
  }

  const notify = async (entry) => {
    activityLog.push(entry)
    return entry
  }

  return { db, notify, activityLog }
}

describe('Instagram API Service (OAuth, Refresh, Cache & Sample Fallback)', () => {
  it('parses valid limit 1-5 and defaults invalid values to 5', () => {
    assert.equal(parseInstagramLimit(undefined), 5)
    assert.equal(parseInstagramLimit(''), 5)
    assert.equal(parseInstagramLimit('3'), 3)
    assert.equal(parseInstagramLimit('5'), 5)
    assert.equal(parseInstagramLimit('0'), 5)
    assert.equal(parseInstagramLimit('6'), 5)
    assert.equal(parseInstagramLimit('abc'), 5)
    assert.equal(parseInstagramLimit('-1'), 5)
  })

  it('returns fallback sample feed (max 5, source=contoh) when no token connected', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-sample-'))
    const { db, notify } = createInMemorySettingStub()
    const service = createInstagramService({
      db,
      notify,
      config: {
        IG_APP_ID: '',
        IG_APP_SECRET: '',
        IG_REDIRECT_URI: '',
        IG_ACCESS_TOKEN: '',
        ADMIN_KEY: '',
        IG_CACHE_TTL_MINUTES: 60,
      },
      tokenStorePath: path.join(tmpDir, 'token.json'),
      mediaCacheDir: path.join(tmpDir, 'media'),
    })

    const res = await service.getPosts(5)
    assert.equal(res.source, 'contoh')
    assert.equal(res.posts.length, 5)
    assert.equal(res.total, 5)
    assert.ok(res.posts.every((p) => p.imageUrl.startsWith('data:image/svg+xml')))

    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('fetches Graph API v25.0 feed, caches media locally without CDN hotlink, and enforces 1h cache', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-live-'))
    const tokenPath = path.join(tmpDir, 'token.json')
    const mediaDir = path.join(tmpDir, 'media')
    await fs.writeFile(
      tokenPath,
      JSON.stringify({
        accessToken: 'IG_LIVE_TOKEN',
        obtainedAt: Date.now(),
        refreshedAt: Date.now(),
        expiresAt: Date.now() + 50 * 24 * 60 * 60 * 1000,
      }),
      { mode: 0o600 },
    )

    let graphCallCount = 0
    const mockFetch = async (url) => {
      const target = String(url)
      if (target.startsWith('https://graph.instagram.com/v25.0/me?')) {
        graphCallCount += 1
        return {
          ok: true,
          async json() {
            return {
              user_id: '12345',
              username: 'belikayu.official',
              name: 'Eduwisata Belik Ayu',
              profile_picture_url: 'https://cdn.example.com/avatar.jpg',
            }
          },
        }
      }
      if (target.startsWith('https://graph.instagram.com/v25.0/me/media')) {
        graphCallCount += 1
        return {
          ok: true,
          async json() {
            return {
              data: [
                {
                  id: 'ig_old',
                  caption: 'Post lama',
                  media_type: 'IMAGE',
                  media_url: 'https://cdn.example.com/p1.jpg',
                  permalink: 'https://www.instagram.com/p/old/',
                  timestamp: '2026-12-01T10:00:00+0000',
                },
                {
                  id: 'ig_video',
                  caption: 'Post video terbaru',
                  media_type: 'VIDEO',
                  media_url: 'https://cdn.example.com/video.mp4',
                  thumbnail_url: 'https://cdn.example.com/thumb.jpg',
                  permalink: 'https://www.instagram.com/reel/vid/',
                  timestamp: '2026-12-15T10:00:00+0000',
                },
              ],
            }
          },
        }
      }
      if (target.startsWith('https://cdn.example.com/')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'image/jpeg' }),
          async arrayBuffer() {
            return new Uint8Array([1, 2, 3, 4]).buffer
          },
        }
      }
      throw new Error(`Unexpected fetch URL: ${target}`)
    }

    const { db, notify } = createInMemorySettingStub()
    const service = createInstagramService({
      db,
      notify,
      config: {
        IG_APP_ID: 'app_1',
        IG_APP_SECRET: 'sec_1',
        IG_REDIRECT_URI: 'http://localhost:5000/auth/instagram/callback',
        IG_ACCESS_TOKEN: '',
        ADMIN_KEY: 'secret-key',
        IG_CACHE_TTL_MINUTES: 60,
      },
      fetchFn: mockFetch,
      tokenStorePath: tokenPath,
      mediaCacheDir: mediaDir,
    })

    const first = await service.getPosts(5)
    assert.equal(first.source, 'instagram')
    assert.equal(first.profile.username, 'belikayu.official')
    assert.equal(first.profile.avatarUrl, '/api/instagram/media/avatar-12345.jpg')
    assert.equal(first.posts.length, 2)
    assert.equal(first.posts[0].id, 'ig_video') // sorted newest first
    assert.equal(first.posts[0].mediaType, 'VIDEO')
    assert.equal(first.posts[0].imageUrl, '/api/instagram/media/post-ig_video.jpg') // local proxy/cache, no CDN hotlink
    assert.equal(graphCallCount, 2)

    // Second call uses 1-hour in-memory cache (no new graph calls)
    const cached = await service.getPosts(1)
    assert.equal(cached.posts.length, 1)
    assert.equal(graphCallCount, 2)

    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('auto-refreshes token only when age > 24h and remaining < 15 days, and supports OAuth code exchange', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-oauth-'))
    const tokenPath = path.join(tmpDir, 'token.json')
    const now = Date.now()
    // Obtained 46 days ago, expires in 14 days -> eligible for auto-refresh
    await fs.writeFile(
      tokenPath,
      JSON.stringify({
        accessToken: 'OLD_TOKEN',
        obtainedAt: now - 46 * 24 * 60 * 60 * 1000,
        refreshedAt: now - 46 * 24 * 60 * 60 * 1000,
        expiresAt: now + 14 * 24 * 60 * 60 * 1000,
      }),
      { mode: 0o600 },
    )

    const mockFetch = async (url) => {
      const target = String(url)
      if (target.startsWith('https://graph.instagram.com/refresh_access_token')) {
        return {
          ok: true,
          async json() {
            return { access_token: 'NEW_REFRESHED_TOKEN', expires_in: 5184000 }
          },
        }
      }
      if (target === 'https://api.instagram.com/oauth/access_token') {
        return {
          ok: true,
          async json() {
            return { access_token: 'SHORT_TOKEN', user_id: '999' }
          },
        }
      }
      if (target.startsWith('https://graph.instagram.com/access_token')) {
        return {
          ok: true,
          async json() {
            return { access_token: 'LONG_LIVED_TOKEN', expires_in: 5184000 }
          },
        }
      }
      return { ok: false, status: 404, async json() { return {} } }
    }

    const { db, notify } = createInMemorySettingStub()
    const service = createInstagramService({
      db,
      notify,
      config: {
        IG_APP_ID: 'app_1',
        IG_APP_SECRET: 'sec_1',
        IG_REDIRECT_URI: 'http://localhost:5000/auth/instagram/callback',
        IG_ACCESS_TOKEN: '',
        ADMIN_KEY: 'my-admin-key',
        IG_CACHE_TTL_MINUTES: 60,
      },
      fetchFn: mockFetch,
      tokenStorePath: tokenPath,
      mediaCacheDir: path.join(tmpDir, 'media'),
    })

    const refreshResult = await service.maybeRefreshToken()
    assert.equal(refreshResult.refreshed, true)
    const storedAfterRefresh = JSON.parse(await fs.readFile(tokenPath, 'utf8'))
    assert.equal(storedAfterRefresh.accessToken, 'NEW_REFRESHED_TOKEN')

    // Test OAuth state generation and single-use callback exchange
    assert.throws(() => service.createOAuthAuthorizeUrl({ adminKey: 'wrong' }))
    const { url, state } = service.createOAuthAuthorizeUrl({ adminKey: 'my-admin-key' })
    assert.ok(url.includes('https://www.instagram.com/oauth/authorize'))
    assert.ok(url.includes('instagram_business_basic'))

    const callbackRes = await service.handleOAuthCallback({ code: 'auth_code_123', state })
    assert.equal(callbackRes.connected, true)
    const storedAfterOauth = JSON.parse(await fs.readFile(tokenPath, 'utf8'))
    assert.equal(storedAfterOauth.accessToken, 'LONG_LIVED_TOKEN')

    // Reusing single-use state must fail
    await assert.rejects(() => service.handleOAuthCallback({ code: 'auth_code_123', state }))

    // Manual IG_ACCESS_TOKEN save via dashboard helper
    const manualStatus = await service.saveManualAccessToken(
      { accessToken: 'IG_MANUAL_DASHBOARD_TOKEN_1234567890', expiresInDays: 45 },
      { id: 'usr_admin', name: 'Admin' },
    )
    assert.equal(manualStatus.instagramConnected, true)
    assert.equal(manualStatus.tokenSource, 'manual')
    assert.equal(manualStatus.accessToken, undefined)
    const storedAfterManual = JSON.parse(await fs.readFile(tokenPath, 'utf8'))
    assert.equal(storedAfterManual.accessToken, 'IG_MANUAL_DASHBOARD_TOKEN_1234567890')

    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('detects EAA... (Facebook Graph) vs IG... (Instagram Login) token types accurately', () => {
    assert.equal(detectInstagramTokenType('EAAVtBxOuVs8BTestToken12345'), 'facebook_graph')
    assert.equal(detectInstagramTokenType('IGAA_TestInstagramLoginToken123'), 'instagram_login')
    assert.equal(detectInstagramTokenType('IGQVJ_LegacyFormatToken'), 'instagram_login')
  })

  it('supports EAA... Facebook User Token via /me/accounts discovery and fb_exchange_token refresh', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-fb-user-'))
    const tokenPath = path.join(tmpDir, 'token.json')
    const now = Date.now()
    await fs.writeFile(
      tokenPath,
      JSON.stringify({
        accessToken: 'EAA_MOCK_USER_TOKEN_1234567890',
        obtainedAt: now - 50 * 24 * 60 * 60 * 1000,
        refreshedAt: now - 50 * 24 * 60 * 60 * 1000,
        expiresAt: now + 10 * 24 * 60 * 60 * 1000,
      }),
      { mode: 0o600 },
    )

    const calledUrls = []
    const mockFetch = async (url) => {
      const target = String(url)
      calledUrls.push(target)
      if (target.startsWith('https://graph.facebook.com/v22.0/oauth/access_token')) {
        return {
          ok: true,
          async json() {
            return { access_token: 'EAA_REFRESHED_USER_TOKEN_999999', expires_in: 5184000 }
          },
        }
      }
      if (target.startsWith('https://graph.facebook.com/v22.0/me?')) {
        return { ok: true, async json() { return { id: 'fb_user_1', name: 'Admin' } } }
      }
      if (target.startsWith('https://graph.facebook.com/v22.0/me/accounts?')) {
        return {
          ok: true,
          async json() {
            return {
              data: [
                { id: 'page_empty', name: 'Page Tanpa IG' },
                {
                  id: 'page_belik',
                  name: 'Eduwisata Belik Ayu',
                  instagram_business_account: {
                    id: '17841400000123456',
                    username: 'naraksaberdampak.uad2026',
                    name: 'Eduwisata Belik Ayu',
                    profile_picture_url: '',
                  },
                },
              ],
            }
          },
        }
      }
      if (target.startsWith('https://graph.facebook.com/v22.0/17841400000123456/media?')) {
        return {
          ok: true,
          async json() {
            return {
              data: [
                {
                  id: 'fb_ig_post_1',
                  caption: 'Post dari Facebook Graph',
                  media_type: 'IMAGE',
                  media_url: '',
                  permalink: 'https://www.instagram.com/p/fb1/',
                  timestamp: '2026-12-20T09:00:00+0000',
                },
              ],
            }
          },
        }
      }
      return { ok: false, status: 404, async json() { return {} } }
    }

    const { db, notify } = createInMemorySettingStub()
    const service = createInstagramService({
      db,
      notify,
      config: {
        IG_APP_ID: 'fb_app_1',
        IG_APP_SECRET: 'fb_sec_1',
        FB_GRAPH_API_VERSION: 'v22.0',
        IG_GRAPH_API_VERSION: 'v25.0',
        IG_CACHE_TTL_MINUTES: 60,
        STORAGE_DRIVER: 'local',
      },
      fetchFn: mockFetch,
      tokenStorePath: tokenPath,
      mediaCacheDir: path.join(tmpDir, 'media'),
    })

    const feed = await service.getPosts(5)
    assert.equal(feed.source, 'instagram')
    assert.equal(feed.posts.length, 1)
    assert.equal(feed.posts[0].id, 'fb_ig_post_1')
    assert.ok(calledUrls.some((u) => u.startsWith('https://graph.facebook.com/v22.0/oauth/access_token')))
    assert.equal(calledUrls.some((u) => u.includes('graph.instagram.com')), false)

    const status = await service.getDetailedStatus()
    assert.equal(status.tokenApiType, 'facebook_graph')
    assert.equal(status.liveSyncReady, true)
    assert.equal(status.connectionState, 'live')

    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('supports EAA... Facebook Page Token and explicit igBusinessAccountId, and reports honest error state when missing IG account', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-fb-page-'))
    const { db, notify } = createInMemorySettingStub()

    const mockFetchPage = async (url) => {
      const target = String(url)
      if (target.startsWith('https://graph.facebook.com/v22.0/me?')) {
        return {
          ok: true,
          async json() {
            return {
              id: 'page_1',
              name: 'Page Belik Ayu',
              instagram_business_account: {
                id: '17841499999',
                username: 'belikayu.page',
                name: 'Belik Ayu Page',
                profile_picture_url: '',
              },
            }
          },
        }
      }
      if (target.startsWith('https://graph.facebook.com/v22.0/17841499999/media?')) {
        return {
          ok: true,
          async json() {
            return {
              data: [
                {
                  id: 'page_post_1',
                  caption: 'Post Page Token',
                  media_type: 'CAROUSEL_ALBUM',
                  media_url: '',
                  permalink: 'https://www.instagram.com/p/page1/',
                  timestamp: '2026-12-21T10:00:00+0000',
                },
              ],
            }
          },
        }
      }
      if (target.startsWith('https://graph.facebook.com/v22.0/17841488888?')) {
        return {
          ok: true,
          async json() {
            return { id: '17841488888', username: 'explicit.ig', name: 'Explicit IG' }
          },
        }
      }
      if (target.startsWith('https://graph.facebook.com/v22.0/17841488888/media?')) {
        return { ok: true, async json() { return { data: [] } } }
      }
      return { ok: false, status: 404, async json() { return {} } }
    }

    const pageService = createInstagramService({
      db,
      notify,
      config: { FB_GRAPH_API_VERSION: 'v22.0', IG_CACHE_TTL_MINUTES: 60, STORAGE_DRIVER: 'local' },
      fetchFn: mockFetchPage,
      tokenStorePath: path.join(tmpDir, 'token.json'),
      mediaCacheDir: path.join(tmpDir, 'media'),
    })

    const savedPageStatus = await pageService.saveManualAccessToken(
      { accessToken: 'EAA_MOCK_PAGE_TOKEN_1234567890', expiresInDays: 60 },
      { id: 'usr_admin', name: 'Admin' },
    )
    assert.equal(savedPageStatus.connectionState, 'live')
    assert.equal(savedPageStatus.liveSyncReady, true)
    assert.equal(savedPageStatus.tokenApiType, 'facebook_graph')

    const explicitStatus = await pageService.saveManualAccessToken(
      {
        accessToken: 'EAA_MOCK_EXPLICIT_TOKEN_12345678',
        expiresInDays: 60,
        igBusinessAccountId: '17841488888',
      },
      { id: 'usr_admin', name: 'Admin' },
    )
    assert.equal(explicitStatus.connectionState, 'live')
    assert.equal(explicitStatus.igBusinessAccountId, '17841488888')

    // Token EAA tanpa akun IG terhubung -> status error jujur (bukan live)
    const noIgService = createInstagramService({
      db,
      notify,
      config: { FB_GRAPH_API_VERSION: 'v22.0', IG_CACHE_TTL_MINUTES: 60, STORAGE_DRIVER: 'local' },
      fetchFn: async (url) => {
        if (String(url).includes('/me/accounts')) {
          return { ok: true, async json() { return { data: [] } } }
        }
        return { ok: true, async json() { return { id: 'fb_user_empty' } } }
      },
      tokenStorePath: path.join(tmpDir, 'token-empty.json'),
      mediaCacheDir: path.join(tmpDir, 'media'),
    })

    const badStatus = await noIgService.saveManualAccessToken(
      { accessToken: 'EAA_NO_IG_ACCOUNT_TOKEN_123456', expiresInDays: 60 },
      { id: 'usr_admin', name: 'Admin' },
    )
    assert.equal(badStatus.connectionState, 'error')
    assert.equal(badStatus.liveSyncReady, false)
    assert.equal(badStatus.source, 'contoh')
    assert.match(badStatus.lastRefreshError, /tidak ditemukan akun Instagram profesional/i)

    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('supports Unified Login BISU token (EAA... without Facebook Page) via /me/assigned_instagram_accounts and skips refresh', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-unified-bisu-'))
    const { db, notify } = createInMemorySettingStub()
    const calledUrls = []

    const mockFetch = async (url) => {
      const target = String(url)
      calledUrls.push(target)
      if (target.startsWith('https://graph.facebook.com/v25.0/me/assigned_instagram_accounts')) {
        return {
          ok: true,
          async json() {
            return {
              data: [
                {
                  id: '17841455555',
                  username: 'belikayu.unified',
                  name: 'Eduwisata Belik Ayu Unified',
                  profile_picture_url: '',
                },
              ],
            }
          },
        }
      }
      if (target.startsWith('https://graph.facebook.com/v25.0/17841455555/media')) {
        return {
          ok: true,
          async json() {
            return {
              data: [
                {
                  id: 'unified_post_1',
                  caption: 'Post dari Unified Login BISU',
                  media_type: 'IMAGE',
                  media_url: '',
                  permalink: 'https://www.instagram.com/p/unified1/',
                  timestamp: '2026-12-25T10:00:00+0000',
                },
              ],
            }
          },
        }
      }
      throw new Error(`Unexpected URL: ${target}`)
    }

    const service = createInstagramService({
      db,
      notify,
      config: {
        IG_APP_ID: 'meta_app_1',
        IG_APP_SECRET: 'meta_sec_1',
        FB_GRAPH_API_VERSION: 'v25.0',
        IG_CACHE_TTL_MINUTES: 60,
        STORAGE_DRIVER: 'local',
      },
      fetchFn: mockFetch,
      tokenStorePath: path.join(tmpDir, 'token.json'),
      mediaCacheDir: path.join(tmpDir, 'media'),
    })

    const status = await service.saveManualAccessToken(
      { accessToken: 'EAA_UNIFIED_BISU_MOCK_TOKEN_12345', neverExpires: true },
      { id: 'usr_admin', name: 'Admin' },
    )
    assert.equal(status.liveSyncReady, true)
    assert.equal(status.connectionState, 'live')
    assert.equal(status.tokenApiType, 'facebook_graph')
    assert.equal(status.tokenNeverExpires, true)
    assert.equal(status.tokenExpiresAt, null)
    assert.equal(status.igBusinessAccountId, '17841455555')
    assert.equal(calledUrls.some((u) => u.includes('/me/accounts')), false)

    const refreshRes = await service.maybeRefreshToken()
    assert.equal(refreshRes.refreshed, false)
    assert.equal(refreshRes.reason, 'non_expiring')
    assert.equal(calledUrls.some((u) => u.includes('oauth/access_token')), false)

    const feed = await service.getPosts(5)
    assert.equal(feed.source, 'instagram')
    assert.equal(feed.posts[0].id, 'unified_post_1')

    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('supports Unified Login OAuth flow via facebook.com/dialog/oauth and config_id', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-unified-oauth-'))
    const { db, notify } = createInMemorySettingStub()
    const tokenPath = path.join(tmpDir, 'token.json')
    const calledUrls = []

    const mockFetch = async (url) => {
      const target = String(url)
      calledUrls.push(target)
      if (target.startsWith('https://graph.facebook.com/v25.0/oauth/access_token')) {
        assert.ok(target.includes('client_id=meta_app_99'))
        assert.ok(target.includes('client_secret=meta_sec_99'))
        assert.ok(target.includes('code=unified_code'))
        assert.equal(target.includes('%23_'), false)
        return {
          ok: true,
          async json() {
            return {
              access_token: 'EAA_UNIFIED_OAUTH_TOKEN_987654321',
              token_type: 'bearer',
            }
          },
        }
      }
      if (target.startsWith('https://graph.facebook.com/v25.0/me/assigned_instagram_accounts')) {
        return {
          ok: true,
          async json() {
            return {
              data: [
                {
                  id: '17841466666',
                  username: 'belikayu.oauth',
                  name: 'Belik Ayu OAuth',
                },
              ],
            }
          },
        }
      }
      if (target.startsWith('https://graph.facebook.com/v25.0/17841466666?')) {
        return {
          ok: true,
          async json() {
            return {
              id: '17841466666',
              username: 'belikayu.oauth',
              name: 'Belik Ayu OAuth',
              profile_picture_url: '',
            }
          },
        }
      }
      if (target.startsWith('https://graph.facebook.com/v25.0/17841466666/media')) {
        return { ok: true, async json() { return { data: [] } } }
      }
      throw new Error(`Unexpected URL: ${target}`)
    }

    const service = createInstagramService({
      db,
      notify,
      config: {
        IG_APP_ID: 'meta_app_99',
        IG_APP_SECRET: 'meta_sec_99',
        IG_REDIRECT_URI: 'https://api.example.com/auth/instagram/callback',
        IG_LOGIN_CONFIG_ID: '123456789012345',
        IG_OAUTH_MODE: 'auto',
        FB_GRAPH_API_VERSION: 'v25.0',
        IG_CACHE_TTL_MINUTES: 60,
        STORAGE_DRIVER: 'local',
      },
      fetchFn: mockFetch,
      tokenStorePath: tokenPath,
      mediaCacheDir: path.join(tmpDir, 'media'),
    })

    const auth = service.createOAuthAuthorizeUrl({ bypassAdminKey: true })
    assert.ok(auth.url.startsWith('https://www.facebook.com/dialog/oauth?'))
    assert.ok(auth.url.includes('config_id=123456789012345'))
    assert.ok(auth.url.includes('response_type=code'))
    assert.equal(auth.oauthMode, 'unified')

    const cb = await service.handleOAuthCallback({ code: 'unified_code#_', state: auth.state })
    assert.equal(cb.connected, true)
    assert.equal(cb.neverExpires, true)
    assert.equal(cb.expiresAt, null)
    assert.equal(cb.oauthMode, 'unified')

    const stored = JSON.parse(await fs.readFile(tokenPath, 'utf8'))
    assert.equal(stored.sourceType, 'unified_oauth')
    assert.equal(stored.neverExpires, true)
    assert.equal(stored.apiMode, 'facebook_graph')

    const status = await service.getDetailedStatus()
    assert.equal(status.oauthMode, 'unified')
    assert.equal(status.tokenSource, 'unified_oauth')
    assert.equal(status.tokenNeverExpires, true)
    assert.equal(status.igBusinessAccountId, '17841466666')

    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('uploads Instagram media cache via cloud uploader when provided (no broken Vercel relative path)', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-cloud-cache-'))
    const { db, notify } = createInMemorySettingStub()
    const uploads = []

    const service = createInstagramService({
      db,
      notify,
      config: {
        IG_GRAPH_API_VERSION: 'v25.0',
        IG_CACHE_TTL_MINUTES: 60,
        STORAGE_DRIVER: 'supabase',
      },
      uploadPublicMedia: async ({ key, contentType }) => {
        uploads.push({ key, contentType })
        return { url: `https://example.supabase.co/storage/v1/object/public/media-public/${key}` }
      },
      fetchFn: async (url) => {
        const target = String(url)
        if (target.includes('/me?')) {
          return {
            ok: true,
            async json() {
              return {
                user_id: '42',
                username: 'belikayu',
                name: 'Belik Ayu',
                profile_picture_url: 'https://cdn.example.com/av.jpg',
              }
            },
          }
        }
        if (target.includes('/me/media')) {
          return {
            ok: true,
            async json() {
              return {
                data: [
                  {
                    id: 'p42',
                    caption: 'Cloud cache',
                    media_type: 'IMAGE',
                    media_url: 'https://cdn.example.com/post.jpg',
                    permalink: 'https://www.instagram.com/p/42/',
                    timestamp: '2026-12-22T08:00:00+0000',
                  },
                ],
              }
            },
          }
        }
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'image/jpeg' }),
          async arrayBuffer() {
            return new Uint8Array([1, 2, 3]).buffer
          },
        }
      },
      tokenStorePath: path.join(tmpDir, 'token.json'),
      mediaCacheDir: path.join(tmpDir, 'media'),
    })

    await service.saveManualAccessToken(
      { accessToken: 'IGAA_CLOUD_CACHE_TEST_TOKEN_12345', expiresInDays: 60 },
      { id: 'usr_admin', name: 'Admin' },
    )
    const feed = await service.getPosts(5)
    assert.ok(feed.profile.avatarUrl.startsWith('https://example.supabase.co/'))
    assert.ok(feed.posts[0].imageUrl.startsWith('https://example.supabase.co/'))
    assert.equal(uploads.length, 2)

    await fs.rm(tmpDir, { recursive: true, force: true })
  })
})

describe('Instagram HTTP Endpoints & Deploy CORS Rules', () => {
  let server
  let baseUrl
  let validAdminToken
  const settingsMap = new Map()

  const originalUserFindUnique = prisma.user.findUnique
  const originalSiteFindUnique = prisma.siteSetting.findUnique
  const originalSiteUpsert = prisma.siteSetting.upsert
  const originalNotifCreate = prisma.notification.create

  before(async () => {
    prisma.user.findUnique = async () => ({
      id: 'usr_test_admin',
      name: 'Admin Test',
      email: 'admin@eduwisata.id',
      role: 'ADMIN',
      avatar: null,
      isActive: true,
      isOnline: true,
      lastActiveAt: new Date(),
      tokenVersion: 0,
      activeSessionIp: '127.0.0.1',
    })
    prisma.siteSetting.findUnique = async ({ where }) => settingsMap.get(where.key) || null
    prisma.siteSetting.upsert = async ({ where, update, create }) => {
      const existing = settingsMap.get(where.key)
      const record = existing
        ? { ...existing, ...update, updatedAt: new Date() }
        : { ...create, updatedAt: new Date() }
      settingsMap.set(where.key, record)
      return record
    }
    prisma.notification.create = async ({ data }) => ({ id: 'notif_ig', ...data })

    validAdminToken = jwt.sign(
      {
        sub: 'usr_test_admin',
        email: 'admin@eduwisata.id',
        role: 'ADMIN',
        ver: 0,
        ip: '127.0.0.1',
      },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    )

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address()
        baseUrl = `http://localhost:${port}`
        resolve()
      })
    })
  })

  after(async () => {
    prisma.user.findUnique = originalUserFindUnique
    prisma.siteSetting.findUnique = originalSiteFindUnique
    prisma.siteSetting.upsert = originalSiteUpsert
    prisma.notification.create = originalNotifCreate
    await new Promise((resolve) => server.close(resolve))
  })

  it('GET /api/health returns instagramConnected & oauthConfigured, and unknown path returns 404 JSON', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`)
    assert.equal(healthRes.status, 200)
    const health = await healthRes.json()
    assert.equal(health.ok, true)
    assert.equal(typeof health.instagramConnected, 'boolean')
    assert.equal(typeof health.oauthConfigured, 'boolean')

    const nfRes = await fetch(`${baseUrl}/api/instagram/unknown-endpoint`)
    assert.equal(nfRes.status, 404)
    const nfJson = await nfRes.json()
    assert.ok(nfJson.error)
  })

  it('GET /api/instagram/profile & /api/instagram/posts?limit=3 enforce limit 1-5 cleanly', async () => {
    const profileRes = await fetch(`${baseUrl}/api/instagram/profile`)
    assert.equal(profileRes.status, 200)
    const profile = await profileRes.json()
    assert.equal(profile.username, 'naraksaberdampak.uad2026')

    const limit3Res = await fetch(`${baseUrl}/api/instagram/posts?limit=3`)
    assert.equal(limit3Res.status, 200)
    const limit3 = await limit3Res.json()
    assert.equal(limit3.posts.length, 3)
    assert.equal(limit3.source, 'contoh')

    const invalidLimitRes = await fetch(`${baseUrl}/api/instagram/posts?limit=99`)
    assert.equal(invalidLimitRes.status, 200)
    const invalidLimit = await invalidLimitRes.json()
    assert.equal(invalidLimit.posts.length, 5)
  })

  it('PUT /api/v1/instagram/settings requires auth, validates input, and updates profile override', async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/instagram/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'baru' }),
    })
    assert.equal(unauth.status, 401)

    const okRes = await fetch(`${baseUrl}/api/v1/instagram/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        username: 'eduwisata.belikayu',
        displayName: 'Taman Eduwisata Belik Ayu',
        useCustomProfileLabels: true,
      }),
    })
    assert.equal(okRes.status, 200)

    const profileRes = await fetch(`${baseUrl}/api/instagram/profile`)
    const profile = await profileRes.json()
    assert.equal(profile.username, 'eduwisata.belikayu')
    assert.equal(profile.displayName, 'Taman Eduwisata Belik Ayu')

    // Toggle visibility off -> public feed reflects visible: false
    const hideRes = await fetch(`${baseUrl}/api/v1/instagram/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({ visible: false }),
    })
    assert.equal(hideRes.status, 200)
    const feedHidden = await (await fetch(`${baseUrl}/api/instagram/posts?limit=5`)).json()
    assert.equal(feedHidden.visible, false)

    // Restore visibility on
    const showRes = await fetch(`${baseUrl}/api/v1/instagram/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({ visible: true }),
    })
    assert.equal(showRes.status, 200)
    const feedShown = await (await fetch(`${baseUrl}/api/instagram/posts?limit=5`)).json()
    assert.equal(feedShown.visible, true)
  })

  it('PUT /api/v1/instagram/token validates auth/token format, stores token safely without leaking it, and DELETE removes it', async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/instagram/token`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: 'IG_VALID_LONG_TOKEN_1234567890' }),
    })
    assert.equal(unauth.status, 401)

    const bad = await fetch(`${baseUrl}/api/v1/instagram/token`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({ accessToken: 'short token' }),
    })
    assert.equal(bad.status, 400)

    const ok = await fetch(`${baseUrl}/api/v1/instagram/token`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        accessToken: 'IGAA_TEST_DASHBOARD_ACCESS_TOKEN_123456',
        expiresInDays: 60,
      }),
    })
    assert.equal(ok.status, 200)
    const okJson = await ok.json()
    assert.equal(okJson.data.instagramConnected, true)
    assert.equal(okJson.data.tokenSource, 'manual')
    assert.equal(JSON.stringify(okJson).includes('IGAA_TEST_DASHBOARD_ACCESS_TOKEN_123456'), false)

    const del = await fetch(`${baseUrl}/api/v1/instagram/token`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${validAdminToken}` },
    })
    assert.equal(del.status, 200)
    const delJson = await del.json()
    assert.equal(delJson.data.instagramConnected, false)

    // Non-expiring token (Unified Login / System User) payload
    const perm = await fetch(`${baseUrl}/api/v1/instagram/token`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        accessToken: 'EAA_TEST_PERMANENT_SYSTEM_USER_TOKEN_1234',
        neverExpires: true,
      }),
    })
    assert.equal(perm.status, 200)
    const permJson = await perm.json()
    assert.equal(permJson.data.instagramConnected, true)
    assert.equal(permJson.data.tokenNeverExpires, true)
    assert.equal(permJson.data.tokenExpiresAt, null)
    assert.equal(permJson.data.tokenApiType, 'facebook_graph')
    assert.equal(JSON.stringify(permJson).includes('EAA_TEST_PERMANENT_SYSTEM_USER_TOKEN_1234'), false)

    await fetch(`${baseUrl}/api/v1/instagram/token`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${validAdminToken}` },
    })
  })
})
