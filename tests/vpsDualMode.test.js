import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import sharp from 'sharp'

import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import { NativeRedisClient, tryParseRespFrame } from '../src/config/redis.js'
import {
  FallbackRedisRateLimitStore,
  createRateLimiter,
} from '../src/middlewares/rateLimiter.js'
import { createInstagramService } from '../src/services/instagram.service.js'
import {
  clearPresence,
  getPresenceTimestamp,
  mergeLastActiveAt,
  recordPresence,
} from '../src/services/presence.service.js'
import {
  createLocalSignedToken,
  localFilePath,
  signedUrl,
  verifyLocalSignedToken,
} from '../src/storage/index.js'
import {
  decryptJsonPayload,
  encryptJsonPayload,
  isEncryptedEnvelope,
} from '../src/utils/tokenCrypto.js'
import { isProductionGuardTriggered } from '../scripts/guard-not-prod.js'

function startMockRedisServer({ requirePassword = '' } = {}) {
  const store = new Map()
  const sockets = new Set()

  const serializeBulk = (val) => {
    if (val === null || val === undefined) return '$-1\r\n'
    const str = String(val)
    return `$${Buffer.byteLength(str, 'utf8')}\r\n${str}\r\n`
  }

  const server = net.createServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    let buf = Buffer.alloc(0)
    let authed = !requirePassword

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk])
      while (true) {
        const frame = tryParseRespFrame(buf, 0)
        if (!frame) break
        buf = buf.subarray(frame.offset)
        const args = Array.isArray(frame.value) ? frame.value : []
        const cmd = String(args[0] || '').toUpperCase()

        if (cmd === 'AUTH') {
          const pass = args.length === 3 ? args[2] : args[1]
          if (!requirePassword || pass === requirePassword) {
            authed = true
            socket.write('+OK\r\n')
          } else {
            socket.write('-ERR invalid password\r\n')
          }
          continue
        }

        if (!authed) {
          socket.write('-NOAUTH Authentication required.\r\n')
          continue
        }

        if (cmd === 'PING') {
          socket.write('+PONG\r\n')
        } else if (cmd === 'SELECT') {
          socket.write('+OK\r\n')
        } else if (cmd === 'GET') {
          const entry = store.get(args[1])
          if (!entry || (entry.expMs && entry.expMs <= Date.now())) {
            store.delete(args[1])
            socket.write('$-1\r\n')
          } else {
            socket.write(serializeBulk(entry.value))
          }
        } else if (cmd === 'SET') {
          const key = args[1]
          const value = args[2]
          let expMs = 0
          if (args[3]?.toUpperCase() === 'PX' && args[4]) {
            expMs = Date.now() + Number(args[4])
          }
          store.set(key, { value, expMs })
          socket.write('+OK\r\n')
        } else if (cmd === 'DEL') {
          let removed = 0
          for (const key of args.slice(1)) {
            if (store.delete(key)) removed += 1
          }
          socket.write(`:${removed}\r\n`)
        } else if (cmd === 'INCR') {
          const key = args[1]
          const existing = store.get(key)
          const expired = existing?.expMs && existing.expMs <= Date.now()
          const next = !existing || expired ? 1 : Number(existing.value) + 1
          store.set(key, { value: String(next), expMs: expired ? 0 : existing?.expMs || 0 })
          socket.write(`:${next}\r\n`)
        } else if (cmd === 'DECR') {
          const key = args[1]
          const existing = store.get(key)
          const next = (existing ? Number(existing.value) : 0) - 1
          store.set(key, { value: String(next), expMs: existing?.expMs || 0 })
          socket.write(`:${next}\r\n`)
        } else if (cmd === 'PEXPIRE') {
          const entry = store.get(args[1])
          if (!entry) {
            socket.write(':0\r\n')
          } else {
            entry.expMs = Date.now() + Number(args[2])
            socket.write(':1\r\n')
          }
        } else if (cmd === 'PTTL') {
          const entry = store.get(args[1])
          if (!entry) {
            socket.write(':-2\r\n')
          } else if (!entry.expMs) {
            socket.write(':-1\r\n')
          } else {
            const rem = entry.expMs - Date.now()
            socket.write(`:${rem > 0 ? rem : -2}\r\n`)
          }
        } else {
          socket.write(`-ERR unknown command ${cmd}\r\n`)
        }
      }
    })
  })

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolve({
        url: `redis://${requirePassword ? `:${requirePassword}@` : ''}127.0.0.1:${port}/0`,
        port,
        store,
        async close() {
          for (const s of sockets) s.destroy()
          await new Promise((res) => server.close(res))
        },
      })
    })
  })
}

describe('VPS Dual-Mode (Option A1 Memory & Option A2 Redis with Fail-Open)', () => {
  it('supports NativeRedisClient RESP2 commands including AUTH, UTF-8, TTL, and INCR+PEXPIRE', async () => {
    const mock = await startMockRedisServer({ requirePassword: 'secret-pass' })
    const client = new NativeRedisClient(mock.url, { commandTimeoutMs: 1000, keyPrefix: 'test:' })
    try {
      assert.equal(await client.ping(), 'PONG')
      await client.set('greeting', 'Halo Eduwisata — Anggrek 🌸', 5000)
      assert.equal(await client.get('greeting'), 'Halo Eduwisata — Anggrek 🌸')

      await client.setJson('obj', { ok: true, label: 'Madu Lanceng' }, 5000)
      assert.deepEqual(await client.getJson('obj'), { ok: true, label: 'Madu Lanceng' })

      const hit1 = await client.incrWithExpire('rl:ip1', 60_000)
      const hit2 = await client.incrWithExpire('rl:ip1', 60_000)
      assert.equal(hit1.totalHits, 1)
      assert.equal(hit2.totalHits, 2)
      assert.ok(hit2.pttlMs > 0)

      await client.decr('rl:ip1')
      assert.equal(await client.get('rl:ip1'), '1')
      assert.equal(await client.del('rl:ip1'), 1)
      assert.equal(await client.get('rl:ip1'), null)
    } finally {
      await client.disconnect()
      await mock.close()
    }
  })

  it('uses Redis in Option A2 rate limiter and fails open to Option A1 memory when Redis stops', async () => {
    const mock = await startMockRedisServer()
    let activeClient = new NativeRedisClient(mock.url, { commandTimeoutMs: 500 })
    const store = new FallbackRedisRateLimitStore({
      prefix: 'dual:rl:',
      getClient: () => activeClient,
    })
    const testApp = express()
    testApp.use(
      '/check',
      createRateLimiter({
        name: 'dualTest',
        windowMs: 60_000,
        max: 2,
        store,
        message: 'Terbatas.',
      }),
    )
    testApp.get('/check', (_req, res) => res.json({ ok: true }))

    const server = testApp.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const baseUrl = `http://127.0.0.1:${server.address().port}`

    try {
      // Redis hidup (Opsi A2)
      assert.equal((await fetch(`${baseUrl}/check`)).status, 200)
      assert.equal((await fetch(`${baseUrl}/check`)).status, 200)
      assert.equal((await fetch(`${baseUrl}/check`)).status, 429)

      // Simulasikan Redis mati -> wajib fail-open ke memory (Opsi A1), TIDAK BOLEH HTTP 500
      await activeClient.disconnect()
      await mock.close()
      const r1 = await fetch(`${baseUrl}/check`)
      const r2 = await fetch(`${baseUrl}/check`)
      const r3 = await fetch(`${baseUrl}/check`)
      assert.equal(r1.status, 200)
      assert.equal(r2.status, 200)
      assert.equal(r3.status, 429)
    } finally {
      store.shutdown()
      await new Promise((resolve) => server.close(resolve))
    }
  })

  it('handles AES-256-GCM token encryption and backward-compatible plaintext read', () => {
    const key = 'b'.repeat(64)
    const payload = { accessToken: 'IG_SECRET_TOKEN_XYZ', expiresAt: 1234567890 }
    const encrypted = encryptJsonPayload(payload, key)

    assert.equal(isEncryptedEnvelope(encrypted), true)
    assert.equal(JSON.stringify(encrypted).includes('IG_SECRET_TOKEN_XYZ'), false)
    assert.deepEqual(decryptJsonPayload(encrypted, key), payload)
    // Legacy plaintext tetap terbaca agar migrasi mulus
    assert.deepEqual(decryptJsonPayload(payload, key), payload)
    assert.throws(() => decryptJsonPayload(encrypted, ''), /TOKEN_ENCRYPTION_KEY/)
  })

  it('supports Option A2 Instagram encrypted token storage, Redis OAuth state, and Redis feed cache', async () => {
    const mock = await startMockRedisServer()
    const redis = new NativeRedisClient(mock.url, { commandTimeoutMs: 1000, keyPrefix: 'igtest:' })
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-dual-'))
    const settings = new Map()
    const encKey = 'c'.repeat(64)

    const db = {
      siteSetting: {
        async findUnique({ where }) {
          return settings.get(where.key) || null
        },
        async upsert({ where, update, create }) {
          const prev = settings.get(where.key)
          const next = prev ? { ...prev, ...update } : { ...create }
          settings.set(where.key, next)
          return next
        },
      },
    }

    let graphCalls = 0
    const mockFetch = async (url) => {
      const target = String(url)
      if (target.startsWith('https://graph.instagram.com/v25.0/me?')) {
        graphCalls += 1
        return {
          ok: true,
          async json() {
            return { user_id: '1', username: 'belikayu', name: 'Belik Ayu', profile_picture_url: '' }
          },
        }
      }
      if (target.startsWith('https://graph.instagram.com/v25.0/me/media')) {
        graphCalls += 1
        return {
          ok: true,
          async json() {
            return {
              data: [
                {
                  id: 'p1',
                  caption: 'Hello',
                  media_type: 'IMAGE',
                  media_url: '',
                  permalink: 'https://instagram.com/p/1',
                  timestamp: '2026-12-20T10:00:00+0000',
                },
              ],
            }
          },
        }
      }
      if (target === 'https://api.instagram.com/oauth/access_token') {
        return { ok: true, async json() { return { access_token: 'SHORT', user_id: '1' } } }
      }
      if (target.startsWith('https://graph.instagram.com/access_token')) {
        return { ok: true, async json() { return { access_token: 'LONG_ENC_TOKEN', expires_in: 5184000 } } }
      }
      return { ok: false, status: 404, async json() { return {} } }
    }

    const baseConfig = {
      NODE_ENV: 'production',
      IG_APP_ID: 'app_1',
      IG_APP_SECRET: 'sec_1',
      IG_REDIRECT_URI: 'https://api.eduwisatabelikayu.id/auth/instagram/callback',
      IG_ACCESS_TOKEN: '',
      IG_CACHE_TTL_MINUTES: 60,
      TOKEN_ENCRYPTION_KEY: encKey,
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_ROOT: tmpDir,
    }

    const serviceA = createInstagramService({
      db,
      notify: null,
      config: baseConfig,
      fetchFn: mockFetch,
      tokenStorePath: path.join(tmpDir, 'token.json'),
      redisClient: redis,
    })

    // Service B merepresentasikan instance baru setelah restart / worker berbeda
    const serviceB = createInstagramService({
      db,
      notify: null,
      config: baseConfig,
      fetchFn: mockFetch,
      tokenStorePath: path.join(tmpDir, 'token.json'),
      redisClient: redis,
    })

    try {
      const { state } = serviceA.createOAuthAuthorizeUrl({ bypassAdminKey: true })
      // Beri waktu singkat agar set best-effort masuk Redis
      await new Promise((res) => setTimeout(res, 30))

      const cb = await serviceB.handleOAuthCallback({ code: 'abc', state })
      assert.equal(cb.connected, true)

      // Token di DB wajib terenkripsi & tidak menulis file plaintext di mode production + key
      const storedRow = settings.get('instagram_oauth_token')
      assert.equal(isEncryptedEnvelope(storedRow.value), true)
      assert.equal(JSON.stringify(storedRow.value).includes('LONG_ENC_TOKEN'), false)
      await assert.rejects(() => fs.access(path.join(tmpDir, 'token.json')))

      // Feed yang di-cache oleh serviceA saat callback langsung terbaca serviceB dari Redis tanpa hit Graph API lagi
      const callsBefore = graphCalls
      const feedFromB = await serviceB.getPosts(5)
      assert.equal(feedFromB.source, 'instagram')
      assert.equal(graphCalls, callsBefore)
    } finally {
      await redis.disconnect()
      await mock.close()
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })

  it('offloads presence heartbeat to Redis (Option A2) and clears cleanly on logout', async () => {
    const mock = await startMockRedisServer()
    const redis = new NativeRedisClient(mock.url, { commandTimeoutMs: 1000, keyPrefix: 'pres:' })
    try {
      const t0 = Date.now()
      assert.equal(await recordPresence('usr_1', t0, redis), true)
      assert.equal(await getPresenceTimestamp('usr_1', redis), t0)
      assert.equal(mergeLastActiveAt(new Date(t0 - 120_000), t0).getTime(), t0)
      assert.equal(await clearPresence('usr_1', redis), true)
      assert.equal(await getPresenceTimestamp('usr_1', redis), null)
      // Fallback A1 (no client)
      assert.equal(await recordPresence('usr_1', t0, null), false)
      assert.equal(await getPresenceTimestamp('usr_1', null), null)
    } finally {
      await redis.disconnect()
      await mock.close()
    }
  })

  it('detects production environments in guard-not-prod.js including local VPS DB names', () => {
    assert.ok(isProductionGuardTriggered({ NODE_ENV: 'production' }))
    assert.ok(isProductionGuardTriggered({ APP_ENV: 'production' }))
    assert.ok(isProductionGuardTriggered({ PROD_DB_GUARD: 'true' }))
    assert.ok(
      isProductionGuardTriggered({
        DATABASE_URL: 'postgresql://eduwisata_app:pwd@127.0.0.1:5432/eduwisata_prod?schema=public',
      }),
    )
    assert.ok(
      isProductionGuardTriggered({
        DATABASE_URL: 'postgresql://user:pwd@aws-1.pooler.supabase.com:5432/postgres',
      }),
    )
    assert.equal(
      isProductionGuardTriggered({
        NODE_ENV: 'development',
        APP_ENV: 'local',
        DATABASE_URL: 'postgresql://postgres:pwd@127.0.0.1:5432/eduwisata_cms?schema=public',
      }),
      null,
    )
  })
})

describe('Local Private Signed URL (X-Accel-Redirect / Express) & SHA-256 Dedup', () => {
  const ip = '203.0.113.77'
  const privateKey = 'reports/usr_priv_admin/2026/12/sample-report.pdf'
  const fileAssets = []
  let seq = 1
  let server
  let baseUrl
  let adminToken

  const originals = {
    userFindUnique: prisma.user.findUnique,
    fileAssetCreate: prisma.fileAsset.create,
    fileAssetFindFirst: prisma.fileAsset.findFirst,
  }

  before(async () => {
    prisma.user.findUnique = async () => ({
      id: 'usr_priv_admin',
      name: 'Priv Admin',
      email: 'priv@eduwisata.id',
      role: 'ADMIN',
      avatar: null,
      isActive: true,
      isOnline: true,
      lastActiveAt: new Date(),
      tokenVersion: 0,
      activeSessionIp: ip,
    })
    prisma.fileAsset.create = async ({ data }) => {
      const row = { id: `dedup_${seq++}`, createdAt: new Date(), deletedAt: null, ...data }
      fileAssets.push(row)
      return row
    }
    prisma.fileAsset.findFirst = async ({ where }) => {
      return (
        fileAssets.find(
          (item) =>
            item.deletedAt === null &&
            item.bucket === where.bucket &&
            item.visibility === where.visibility &&
            item.sha256 === where.sha256,
        ) || null
      )
    }

    adminToken = jwt.sign(
      { sub: 'usr_priv_admin', email: 'priv@eduwisata.id', role: 'ADMIN', ver: 0, ip },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    )

    const target = localFilePath('PRIVATE', privateKey)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, Buffer.from('%PDF-1.4 mock report'))

    server = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    baseUrl = `http://127.0.0.1:${server.address().port}`
  })

  after(async () => {
    await fs.rm(localFilePath('PRIVATE', privateKey), { force: true }).catch(() => {})
    for (const asset of fileAssets) {
      await fs.rm(localFilePath('PUBLIC', asset.key), { force: true }).catch(() => {})
    }
    prisma.user.findUnique = originals.userFindUnique
    prisma.fileAsset.create = originals.fileAssetCreate
    prisma.fileAsset.findFirst = originals.fileAssetFindFirst
    await new Promise((resolve) => server.close(resolve))
  })

  it('generates and verifies HMAC signed URLs and serves PDF via express and x-accel modes', async () => {
    const origMode = env.LOCAL_PRIVATE_DELIVERY_MODE
    const origSecret = env.STORAGE_SIGNED_URL_SECRET
    try {
      env.STORAGE_SIGNED_URL_SECRET = 'local-test-signing-secret-123456'
      const tok = createLocalSignedToken(privateKey, 60)
      assert.equal(verifyLocalSignedToken(tok), true)
      assert.equal(verifyLocalSignedToken({ ...tok, sig: 'invalid-sig' }), false)
      assert.equal(verifyLocalSignedToken({ ...tok, exp: Math.floor(Date.now() / 1000) - 5 }), false)

      const url = await signedUrl(privateKey, 60, { baseUrl })
      assert.ok(url.startsWith(`${baseUrl}/api/v1/uploads/private?`))

      // Mode express (dev/default)
      env.LOCAL_PRIVATE_DELIVERY_MODE = 'express'
      const expressRes = await fetch(url)
      assert.equal(expressRes.status, 200)
      assert.equal(expressRes.headers.get('content-type'), 'application/pdf')
      assert.equal(expressRes.headers.get('x-content-type-options'), 'nosniff')
      assert.equal(await expressRes.text(), '%PDF-1.4 mock report')

      // Mode x-accel (VPS Nginx)
      env.LOCAL_PRIVATE_DELIVERY_MODE = 'x-accel'
      const accelRes = await fetch(url)
      assert.equal(accelRes.status, 200)
      assert.equal(accelRes.headers.get('x-accel-redirect'), `/_internal_private/${privateKey}`)

      // Invalid signature rejected with 403
      const badRes = await fetch(`${baseUrl}/api/v1/uploads/private?key=${encodeURIComponent(privateKey)}&exp=${tok.exp}&sig=bad`)
      assert.equal(badRes.status, 403)
    } finally {
      env.LOCAL_PRIVATE_DELIVERY_MODE = origMode
      env.STORAGE_SIGNED_URL_SECRET = origSecret
    }
  })

  it('deduplicates identical uploaded images by SHA-256 when UPLOAD_DEDUP_ENABLED=true', async () => {
    const origDedup = env.UPLOAD_DEDUP_ENABLED
    env.UPLOAD_DEDUP_ENABLED = true
    try {
      const pngBuffer = await sharp({
        create: { width: 24, height: 24, channels: 3, background: { r: 10, g: 180, b: 120 } },
      })
        .png()
        .toBuffer()

      const makeForm = () => {
        const form = new FormData()
        form.append('image', new Blob([pngBuffer], { type: 'image/png' }), 'dup.png')
        return form
      }

      const firstRes = await fetch(`${baseUrl}/api/v1/uploads/image?entity=products`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'X-Forwarded-For': ip },
        body: makeForm(),
      })
      const firstJson = await firstRes.json()
      assert.equal(firstRes.status, 201)
      assert.equal(Boolean(firstJson.data.deduplicated), false)

      const secondRes = await fetch(`${baseUrl}/api/v1/uploads/image?entity=products`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'X-Forwarded-For': ip },
        body: makeForm(),
      })
      const secondJson = await secondRes.json()
      assert.equal(secondRes.status, 201)
      assert.equal(secondJson.data.deduplicated, true)
      assert.equal(secondJson.data.key, firstJson.data.key)
      assert.equal(secondJson.data.assetId, firstJson.data.assetId)
      assert.equal(fileAssets.length, 1)
    } finally {
      env.UPLOAD_DEDUP_ENABLED = origDedup
    }
  })
})
