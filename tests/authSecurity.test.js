import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import { RATE_LIMIT_PROFILES } from '../src/middlewares/rateLimiter.js'

function createInMemoryAuthDb() {
  const users = new Map()
  const categories = new Map()
  const products = new Map()
  const articles = new Map()
  const testimonials = new Map()
  const siteSettings = new Map()
  const notifications = []

  let seq = 1
  const nextId = (prefix) => `${prefix}_${seq++}`

  const applySelect = (row, select) => {
    if (!row) return null
    if (!select) return { ...row }
    const out = {}
    for (const [k, v] of Object.entries(select)) {
      if (v) out[k] = row[k]
    }
    return out
  }

  const applyUpdateData = (existing, data) => {
    const next = { ...existing }
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        if ('increment' in v) {
          next[k] = (next[k] ?? 0) + v.increment
          continue
        }
      }
      next[k] = v
    }
    next.updatedAt = new Date()
    return next
  }

  return {
    users,
    categories,
    products,
    articles,
    testimonials,
    siteSettings,
    notifications,
    install() {
      const originals = {
        userFindUnique: prisma.user.findUnique,
        userFindMany: prisma.user.findMany,
        userCreate: prisma.user.create,
        userUpdate: prisma.user.update,
        userDelete: prisma.user.delete,
        userCount: prisma.user.count,
        catFindUnique: prisma.category.findUnique,
        catFindMany: prisma.category.findMany,
        catCreate: prisma.category.create,
        catCount: prisma.category.count,
        prodFindUnique: prisma.product.findUnique,
        prodFindMany: prisma.product.findMany,
        prodCreate: prisma.product.create,
        prodCount: prisma.product.count,
        artFindUnique: prisma.article.findUnique,
        artFindMany: prisma.article.findMany,
        artCreate: prisma.article.create,
        artCount: prisma.article.count,
        testFindUnique: prisma.testimonial.findUnique,
        testFindMany: prisma.testimonial.findMany,
        testCreate: prisma.testimonial.create,
        testCount: prisma.testimonial.count,
        siteFindUnique: prisma.siteSetting.findUnique,
        siteUpsert: prisma.siteSetting.upsert,
        notifCreate: prisma.notification.create,
      }

      prisma.user.findUnique = async ({ where, select }) => {
        let row = null
        if (where.id) row = users.get(where.id) || null
        else if (where.email) {
          row = [...users.values()].find((u) => u.email === where.email) || null
        }
        return applySelect(row, select)
      }
      prisma.user.findMany = async ({ where = {}, select } = {}) => {
        let rows = [...users.values()]
        if (where.role) rows = rows.filter((u) => u.role === where.role)
        return rows.map((r) => applySelect(r, select))
      }
      prisma.user.create = async ({ data, select }) => {
        const row = {
          id: nextId('usr'),
          role: 'EDITOR',
          avatar: null,
          isActive: true,
          isOnline: false,
          lastActiveAt: null,
          tokenVersion: 0,
          activeSessionIp: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        }
        users.set(row.id, row)
        return applySelect(row, select)
      }
      prisma.user.update = async ({ where, data, select }) => {
        const existing = users.get(where.id)
        if (!existing) throw Object.assign(new Error('Not found'), { code: 'P2025' })
        const updated = applyUpdateData(existing, data)
        users.set(where.id, updated)
        return applySelect(updated, select)
      }
      prisma.user.delete = async ({ where }) => {
        const existing = users.get(where.id)
        users.delete(where.id)
        return existing
      }
      prisma.user.count = async () => users.size

      prisma.category.findUnique = async ({ where }) => {
        if (where.id) return categories.get(where.id) || null
        if (where.slug) return [...categories.values()].find((c) => c.slug === where.slug) || null
        if (where.name) return [...categories.values()].find((c) => c.name === where.name) || null
        return null
      }
      prisma.category.findMany = async () => [...categories.values()]
      prisma.category.count = async () => categories.size
      prisma.category.create = async ({ data }) => {
        const row = { id: nextId('cat'), createdAt: new Date(), updatedAt: new Date(), ...data }
        categories.set(row.id, row)
        return row
      }

      const matchDeleted = (arr, where = {}) => {
        let out = [...arr]
        if (where.deletedAt === null) out = out.filter((x) => !x.deletedAt)
        else if (where.deletedAt && typeof where.deletedAt === 'object' && 'not' in where.deletedAt) {
          out = out.filter((x) => Boolean(x.deletedAt))
        }
        if (where.status) out = out.filter((x) => x.status === where.status)
        return out
      }

      prisma.product.findUnique = async ({ where }) => {
        if (where.id) return products.get(where.id) || null
        if (where.slug) return [...products.values()].find((p) => p.slug === where.slug) || null
        return null
      }
      prisma.product.findMany = async ({ where = {} } = {}) => matchDeleted(products.values(), where)
      prisma.product.count = async ({ where = {} } = {}) => matchDeleted(products.values(), where).length
      prisma.product.create = async ({ data }) => {
        const row = { id: nextId('prod'), deletedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data }
        products.set(row.id, row)
        return row
      }

      prisma.article.findUnique = async ({ where }) => {
        if (where.id) return articles.get(where.id) || null
        if (where.slug) return [...articles.values()].find((a) => a.slug === where.slug) || null
        return null
      }
      prisma.article.findMany = async ({ where = {} } = {}) => matchDeleted(articles.values(), where)
      prisma.article.count = async ({ where = {} } = {}) => matchDeleted(articles.values(), where).length
      prisma.article.create = async ({ data }) => {
        const row = { id: nextId('art'), deletedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data }
        articles.set(row.id, row)
        return row
      }

      prisma.testimonial.findUnique = async ({ where }) => testimonials.get(where.id) || null
      prisma.testimonial.findMany = async () => [...testimonials.values()]
      prisma.testimonial.count = async () => testimonials.size
      prisma.testimonial.create = async ({ data }) => {
        const row = { id: nextId('testi'), createdAt: new Date(), updatedAt: new Date(), ...data }
        testimonials.set(row.id, row)
        return row
      }

      prisma.siteSetting.findUnique = async ({ where }) => siteSettings.get(where.key) || null
      prisma.siteSetting.upsert = async ({ where, update, create }) => {
        const existing = siteSettings.get(where.key)
        const rec = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { ...create, updatedAt: new Date() }
        siteSettings.set(where.key, rec)
        return rec
      }

      prisma.notification.create = async ({ data }) => {
        const rec = { id: nextId('notif'), createdAt: new Date(), ...data }
        notifications.push(rec)
        return rec
      }

      return () => {
        prisma.user.findUnique = originals.userFindUnique
        prisma.user.findMany = originals.userFindMany
        prisma.user.create = originals.userCreate
        prisma.user.update = originals.userUpdate
        prisma.user.delete = originals.userDelete
        prisma.user.count = originals.userCount
        prisma.category.findUnique = originals.catFindUnique
        prisma.category.findMany = originals.catFindMany
        prisma.category.create = originals.catCreate
        prisma.category.count = originals.catCount
        prisma.product.findUnique = originals.prodFindUnique
        prisma.product.findMany = originals.prodFindMany
        prisma.product.create = originals.prodCreate
        prisma.product.count = originals.prodCount
        prisma.article.findUnique = originals.artFindUnique
        prisma.article.findMany = originals.artFindMany
        prisma.article.create = originals.artCreate
        prisma.article.count = originals.artCount
        prisma.testimonial.findUnique = originals.testFindUnique
        prisma.testimonial.findMany = originals.testFindMany
        prisma.testimonial.create = originals.testCreate
        prisma.testimonial.count = originals.testCount
        prisma.siteSetting.findUnique = originals.siteFindUnique
        prisma.siteSetting.upsert = originals.siteUpsert
        prisma.notification.create = originals.notifCreate
      }
    },
  }
}

describe('Registration, Authentication, Single-IP RTO & Authorization Controls', () => {
  const db = createInMemoryAuthDb()
  let restoreDb
  let server
  let baseUrl
  let adminToken
  let editorToken

  const callApi = async (path, { method = 'GET', token = '', body, ip = '203.0.113.10' } = {}) => {
    const headers = {}
    if (ip) headers['X-Forwarded-For'] = ip
    if (token) headers.Authorization = `Bearer ${token}`
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    let json = null
    try {
      json = JSON.parse(text)
    } catch {
      json = text
    }
    return { status: res.status, json }
  }

  before(async () => {
    restoreDb = db.install()
    const now = new Date()
    db.users.set('usr_admin', {
      id: 'usr_admin',
      name: 'Admin Utama',
      email: 'admin@eduwisata.id',
      passwordHash: await bcrypt.hash('AdminStrong#2026', 12),
      role: 'ADMIN',
      avatar: null,
      isActive: true,
      isOnline: false,
      lastActiveAt: null,
      tokenVersion: 0,
      activeSessionIp: null,
      createdAt: now,
      updatedAt: now,
    })
    db.users.set('usr_inactive', {
      id: 'usr_inactive',
      name: 'Akun Nonaktif',
      email: 'nonaktif@eduwisata.id',
      passwordHash: await bcrypt.hash('InactiveStrong#2026', 12),
      role: 'EDITOR',
      avatar: null,
      isActive: false,
      isOnline: false,
      lastActiveAt: null,
      tokenVersion: 0,
      activeSessionIp: null,
      createdAt: now,
      updatedAt: now,
    })
    db.articles.set('art_deleted', {
      id: 'art_deleted',
      title: 'Artikel Terhapus',
      slug: 'artikel-terhapus',
      content: '<p>Secret</p>',
      status: 'PUBLISHED',
      deletedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    db.products.set('prod_deleted', {
      id: 'prod_deleted',
      name: 'Produk Terhapus',
      slug: 'produk-terhapus',
      price: 10000,
      status: 'ACTIVE',
      deletedAt: now,
      createdAt: now,
      updatedAt: now,
    })

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`
        resolve()
      })
    })
  })

  after(async () => {
    await new Promise((resolve) => server.close(resolve))
    restoreDb()
  })

  it('closes public registration & /auth/instagram backdoor and allows ADMIN-only user creation with strong passwords', async () => {
    const pubReg = await callApi('/api/v1/auth/register', {
      method: 'POST',
      body: { name: 'Public User', email: 'pub@example.com', password: 'Password#1234' },
    })
    assert.equal(pubReg.status, 404)
    assert.equal((await callApi('/api/v1/auth/register')).status, 404)
    assert.equal(
      (
        await callApi('/api/v1/auth/register', {
          method: 'PUT',
          body: { email: 'pub@example.com', password: 'Password#1234' },
        })
      ).status,
      404,
    )
    assert.equal(
      (
        await callApi('/api/v1/register', {
          method: 'POST',
          body: { name: 'Pub', email: 'pub@example.com', password: 'Password#1234' },
        })
      ).status,
      404,
    )
    assert.equal(
      (
        await callApi('/api/v1/users/register', {
          method: 'POST',
          body: { name: 'Pub', email: 'pub@example.com', password: 'Password#1234' },
        })
      ).status,
      404,
    )

    const igBackdoor = await callApi('/auth/instagram?key=anything')
    assert.equal(igBackdoor.status, 404)

    const unauthCreate = await callApi('/api/v1/users', {
      method: 'POST',
      body: { name: 'No Auth', email: 'noauth@example.com', password: 'Password#1234', role: 'EDITOR' },
    })
    assert.equal(unauthCreate.status, 401)

    const adminLogin = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: '203.0.113.10',
      body: { email: 'admin@eduwisata.id', password: 'AdminStrong#2026' },
    })
    assert.equal(adminLogin.status, 200)
    adminToken = adminLogin.json.data.accessToken

    const weakCreate = await callApi('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      ip: '203.0.113.10',
      body: { name: 'Weak Pass', email: 'weak@eduwisata.id', password: 'password123', role: 'EDITOR' },
    })
    assert.equal(weakCreate.status, 400)

    const createEditor = await callApi('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      ip: '203.0.113.10',
      body: {
        name: 'Editor Resmi',
        email: 'editor@eduwisata.id',
        password: 'EditorStrong#2026',
        role: 'EDITOR',
      },
    })
    assert.equal(createEditor.status, 201)
    assert.equal(createEditor.json.data.role, 'EDITOR')
    const savedEditor = [...db.users.values()].find((u) => u.email === 'editor@eduwisata.id')
    assert.ok(savedEditor.passwordHash.startsWith('$2b$12$') || savedEditor.passwordHash.startsWith('$2a$12$'))
  })

  it('enforces single-IP session until logout or RTO timeout and prevents IP hijacking', async () => {
    const editorLoginIpA = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: '203.0.113.50',
      body: { email: 'editor@eduwisata.id', password: 'EditorStrong#2026' },
    })
    assert.equal(editorLoginIpA.status, 200)
    const tokenIpA = editorLoginIpA.json.data.accessToken

    // Same user cannot login from IP B while IP A is active (not timed out / not logged out)
    const editorLoginIpB = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: '198.51.100.77',
      body: { email: 'editor@eduwisata.id', password: 'EditorStrong#2026' },
    })
    assert.equal(editorLoginIpB.status, 409)

    // Wrong password from IP B must return 401 (no session/account enumeration)
    const wrongPwIpB = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: '198.51.100.77',
      body: { email: 'editor@eduwisata.id', password: 'WrongPassword#99' },
    })
    assert.equal(wrongPwIpB.status, 401)

    // Stolen token from IP A cannot be used from IP B, and IP A remains valid
    const stolenUseIpB = await callApi('/api/v1/auth/me', {
      token: tokenIpA,
      ip: '198.51.100.77',
    })
    assert.equal(stolenUseIpB.status, 401)
    const legitUseIpA = await callApi('/api/v1/auth/me', {
      token: tokenIpA,
      ip: '203.0.113.50',
    })
    assert.equal(legitUseIpA.status, 200)

    // Simulate IP A going RTO (idle longer than SESSION_IDLE_TIMEOUT_MS)
    const editorRecord = [...db.users.values()].find((u) => u.email === 'editor@eduwisata.id')
    editorRecord.lastActiveAt = new Date(Date.now() - env.SESSION_IDLE_TIMEOUT_MS - 10_000)

    // IP A's timed-out token is rejected on next call
    const timedOutUse = await callApi('/api/v1/auth/me', {
      token: tokenIpA,
      ip: '203.0.113.50',
    })
    assert.equal(timedOutUse.status, 401)

    // Now IP B is allowed to log in after IP A RTO!
    const editorLoginAfterRto = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: '198.51.100.77',
      body: { email: 'editor@eduwisata.id', password: 'EditorStrong#2026' },
    })
    assert.equal(editorLoginAfterRto.status, 200)
    editorToken = editorLoginAfterRto.json.data.accessToken

    // Old IP A token stays permanently invalid
    const oldTokenStillDead = await callApi('/api/v1/auth/me', {
      token: tokenIpA,
      ip: '203.0.113.50',
    })
    assert.equal(oldTokenStillDead.status, 401)

    // Logout immediately revokes token and frees user to log in from IP A again
    const logoutRes = await callApi('/api/v1/auth/logout', {
      method: 'POST',
      token: editorToken,
      ip: '198.51.100.77',
    })
    assert.equal(logoutRes.status, 200)

    const afterLogoutMe = await callApi('/api/v1/auth/me', {
      token: editorToken,
      ip: '198.51.100.77',
    })
    assert.equal(afterLogoutMe.status, 401)

    const reloginIpA = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: '203.0.113.50',
      body: { email: 'editor@eduwisata.id', password: 'EditorStrong#2026' },
    })
    assert.equal(reloginIpA.status, 200)
    editorToken = reloginIpA.json.data.accessToken
  })

  it('enforces JWT HS256 pinning, password change rotation, profile email verification, uniform login errors, and rate limits', async () => {
    // HS512 and alg:none tokens rejected
    const editorRecord = [...db.users.values()].find((u) => u.email === 'editor@eduwisata.id')
    const hs512Token = jwt.sign(
      {
        sub: editorRecord.id,
        email: editorRecord.email,
        role: editorRecord.role,
        ver: editorRecord.tokenVersion,
        ip: '203.0.113.50',
      },
      env.JWT_SECRET,
      { algorithm: 'HS512', expiresIn: '1h' },
    )
    const hs512Res = await callApi('/api/v1/auth/me', { token: hs512Token, ip: '203.0.113.50' })
    assert.equal(hs512Res.status, 401)

    const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
    const algNoneToken = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({
      sub: editorRecord.id,
      email: editorRecord.email,
      role: 'ADMIN',
      ver: editorRecord.tokenVersion,
      ip: '203.0.113.50',
    })}.`
    assert.equal((await callApi('/api/v1/auth/me', { token: algNoneToken, ip: '203.0.113.50' })).status, 401)

    const missingSubToken = jwt.sign(
      { email: editorRecord.email, role: 'ADMIN', ver: 0, ip: '203.0.113.50' },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    )
    assert.equal((await callApi('/api/v1/auth/me', { token: missingSubToken, ip: '203.0.113.50' })).status, 401)

    const ghostAdminToken = jwt.sign(
      { sub: 'usr_unregistered_admin', email: 'ghost@eduwisata.id', role: 'ADMIN', ver: 0, ip: '203.0.113.50' },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    )
    assert.equal(
      (
        await callApi('/api/v1/users', {
          method: 'POST',
          token: ghostAdminToken,
          ip: '203.0.113.50',
          body: { name: 'Ghost Created', email: 'ghostcreated@eduwisata.id', password: 'Password#1234', role: 'EDITOR' },
        })
      ).status,
      401,
    )

    // Uniform 401 for disabled vs missing user
    const disabledRes = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: '203.0.113.99',
      body: { email: 'nonaktif@eduwisata.id', password: 'InactiveStrong#2026' },
    })
    const missingRes = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: '203.0.113.99',
      body: { email: 'missing@eduwisata.id', password: 'InactiveStrong#2026' },
    })
    assert.equal(disabledRes.status, 401)
    assert.equal(missingRes.status, 401)
    assert.equal(disabledRes.json.error.message, missingRes.json.error.message)

    // Changing email via /auth/profile requires currentPassword (400 on missing or wrong password)
    const emailNoPw = await callApi('/api/v1/auth/profile', {
      method: 'PUT',
      token: editorToken,
      ip: '203.0.113.50',
      body: { email: 'neweditor@eduwisata.id' },
    })
    assert.equal(emailNoPw.status, 400)

    const emailWrongPw = await callApi('/api/v1/auth/profile', {
      method: 'PUT',
      token: editorToken,
      ip: '203.0.113.50',
      body: { email: 'neweditor@eduwisata.id', currentPassword: 'WrongPassword#999' },
    })
    assert.equal(emailWrongPw.status, 400)

    // Heartbeat /auth/ping succeeds for authenticated user
    const pingRes = await callApi('/api/v1/auth/ping', {
      method: 'POST',
      token: editorToken,
      ip: '203.0.113.50',
    })
    assert.equal(pingRes.status, 200)

    // Updating name without email change works without currentPassword
    const nameOnly = await callApi('/api/v1/auth/profile', {
      method: 'PUT',
      token: editorToken,
      ip: '203.0.113.50',
      body: { name: 'Editor Resmi Baru' },
    })
    assert.equal(nameOnly.status, 200)

    // Password change revokes old JWT and issues rotated JWT
    const oldToken = editorToken
    const pwChange = await callApi('/api/v1/auth/password', {
      method: 'PUT',
      token: oldToken,
      ip: '203.0.113.50',
      body: { currentPassword: 'EditorStrong#2026', newPassword: 'EditorStrong#2027' },
    })
    assert.equal(pwChange.status, 200)
    assert.ok(pwChange.json.data.accessToken)
    editorToken = pwChange.json.data.accessToken

    const oldTokenUse = await callApi('/api/v1/auth/me', { token: oldToken, ip: '203.0.113.50' })
    assert.equal(oldTokenUse.status, 401)
    const newTokenUse = await callApi('/api/v1/auth/me', { token: editorToken, ip: '203.0.113.50' })
    assert.equal(newTokenUse.status, 200)

    // Login brute-force rate limiter triggers 429 after final profile max failures from same IP
    const bfIp = '198.51.100.200'
    for (let i = 0; i < RATE_LIMIT_PROFILES.login.final; i += 1) {
      const attempt = await callApi('/api/v1/auth/login', {
        method: 'POST',
        ip: bfIp,
        body: { email: 'admin@eduwisata.id', password: `WrongPass#${i}` },
      })
      assert.equal(attempt.status, 401)
    }
    const blockedAttempt = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: bfIp,
      body: { email: 'admin@eduwisata.id', password: 'WrongPass#final' },
    })
    assert.equal(blockedAttempt.status, 429)
  })

  it('enforces exact EDITOR vs ADMIN authorization boundaries and blocks unauthenticated CMS/onlyDeleted leaks', async () => {
    const editorIp = '203.0.113.50'

    // EDITOR can view users read-only (no passwordHash leaked), but cannot add/edit/reset/delete users
    const editorListUsers = await callApi('/api/v1/users', { token: editorToken, ip: editorIp })
    assert.equal(editorListUsers.status, 200)
    assert.equal(JSON.stringify(editorListUsers.json).includes('passwordHash'), false)

    assert.equal(
      (
        await callApi('/api/v1/users', {
          method: 'POST',
          token: editorToken,
          ip: editorIp,
          body: { name: 'Illegal', email: 'ill@eduwisata.id', password: 'StrongPass#1234', role: 'ADMIN' },
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await callApi('/api/v1/users/usr_admin', {
          method: 'PUT',
          token: editorToken,
          ip: editorIp,
          body: { role: 'EDITOR' },
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await callApi('/api/v1/users/usr_admin/reset-password', {
          method: 'POST',
          token: editorToken,
          ip: editorIp,
          body: { newPassword: 'HackedPass#1234' },
        })
      ).status,
      403,
    )
    assert.equal(
      (await callApi('/api/v1/users/usr_admin', { method: 'DELETE', token: editorToken, ip: editorIp })).status,
      403,
    )

    // EDITOR CAN manage: pages/carousel, covers, page-texts, categories, products, articles
    assert.equal(
      (
        await callApi('/api/v1/appearance/carousel', {
          method: 'PUT',
          token: editorToken,
          ip: editorIp,
          body: { items: [{ title: 'Slide Editor', imageUrl: 'https://example.com/a.jpg' }] },
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await callApi('/api/v1/appearance/covers', {
          method: 'PUT',
          token: editorToken,
          ip: editorIp,
          body: { products: 'https://example.com/p.jpg' },
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await callApi('/api/v1/page-texts', {
          method: 'PUT',
          token: editorToken,
          ip: editorIp,
          body: { home: { pageTitle: 'Belik Ayu Editor' } },
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await callApi('/api/v1/categories', {
          method: 'POST',
          token: editorToken,
          ip: editorIp,
          body: { name: 'Kategori Editor' },
        })
      ).status,
      201,
    )
    assert.equal(
      (
        await callApi('/api/v1/products', {
          method: 'POST',
          token: editorToken,
          ip: editorIp,
          body: {
            name: 'Produk Editor',
            price: 25000,
            status: 'DRAFT',
            image: 'https://example.com/produk-editor.webp',
          },
        })
      ).status,
      201,
    )
    assert.equal(
      (
        await callApi('/api/v1/articles', {
          method: 'POST',
          token: editorToken,
          ip: editorIp,
          body: { title: 'Artikel Editor', content: '<p>Konten</p>' },
        })
      ).status,
      201,
    )
    assert.equal(
      (await callApi('/api/v1/uploads/image', { method: 'POST', token: editorToken, ip: editorIp })).status,
      400,
    )

    // EDITOR CANNOT access/modify testimonials, partners, footer-socials, or instagram
    assert.equal((await callApi('/api/v1/testimonials', { token: editorToken, ip: editorIp })).status, 403)
    assert.equal(
      (
        await callApi('/api/v1/testimonials', {
          method: 'POST',
          token: editorToken,
          ip: editorIp,
          body: { title: 'Testi', author: 'Editor', content: 'Konten testimoni panjang.' },
        })
      ).status,
      403,
    )
    assert.equal((await callApi('/api/v1/partners', { token: editorToken, ip: editorIp })).status, 403)
    assert.equal(
      (
        await callApi('/api/v1/partners', {
          method: 'POST',
          token: editorToken,
          ip: editorIp,
          body: { name: 'Mitra', cooperationField: 'CSR', cooperationScope: 'Edukasi' },
        })
      ).status,
      403,
    )
    assert.equal((await callApi('/api/v1/footer-socials', { token: editorToken, ip: editorIp })).status, 403)
    assert.equal((await callApi('/api/v1/instagram/status', { token: editorToken, ip: editorIp })).status, 403)
    assert.equal(
      (
        await callApi('/api/v1/instagram/token', {
          method: 'PUT',
          token: editorToken,
          ip: editorIp,
          body: { accessToken: 'IGAA_TEST_BLOCKED_TOKEN_123456' },
        })
      ).status,
      403,
    )

    // ADMIN CAN access testimonials, partners, footer-socials, instagram
    const adminIp = '203.0.113.10'
    assert.equal((await callApi('/api/v1/testimonials', { token: adminToken, ip: adminIp })).status, 200)
    assert.equal((await callApi('/api/v1/partners', { token: adminToken, ip: adminIp })).status, 200)
    assert.equal((await callApi('/api/v1/footer-socials', { token: adminToken, ip: adminIp })).status, 200)
    assert.equal((await callApi('/api/v1/instagram/status', { token: adminToken, ip: adminIp })).status, 200)

    // Unauthenticated CMS GET endpoints return 401 and public endpoints never leak onlyDeleted=true
    assert.equal((await callApi('/api/v1/articles')).status, 401)
    assert.equal((await callApi('/api/v1/products')).status, 401)
    assert.equal((await callApi('/api/v1/categories')).status, 401)
    assert.equal((await callApi('/api/v1/testimonials')).status, 401)
    assert.equal((await callApi('/api/v1/page-texts')).status, 401)
    assert.equal((await callApi('/api/v1/appearance')).status, 401)

    const pubDelArt = await callApi('/api/v1/public/articles?onlyDeleted=true')
    assert.equal(pubDelArt.status, 200)
    assert.equal(pubDelArt.json.data.items.length, 0)

    const pubDelProd = await callApi('/api/v1/public/products?onlyDeleted=true')
    assert.equal(pubDelProd.status, 200)
    assert.equal(pubDelProd.json.data.items.length, 0)

    // ADMIN role change / deactivation / password reset immediately revokes target user's JWT
    const editorUserRecord = [...db.users.values()].find((u) => u.email === 'editor@eduwisata.id')
    const resetRes = await callApi(`/api/v1/users/${editorUserRecord.id}/reset-password`, {
      method: 'POST',
      token: adminToken,
      ip: adminIp,
      body: { newPassword: 'AdminResetPass#2026' },
    })
    assert.equal(resetRes.status, 200)
    const editorAfterAdminReset = await callApi('/api/v1/auth/me', {
      token: editorToken,
      ip: editorIp,
    })
    assert.equal(editorAfterAdminReset.status, 401)

    // Article HTML content is sanitized server-side (strips <script>, on* handlers, javascript: links)
    const xssArticleRes = await callApi('/api/v1/articles', {
      method: 'POST',
      token: adminToken,
      ip: adminIp,
      body: {
        title: 'Artikel Uji Sanitasi XSS',
        content:
          '<p>Paragraf aman</p><script>alert(1)</script><img src="https://example.com/pic.webp" onerror="alert(2)"><a href="javascript:alert(3)" target="_blank">Link</a>',
      },
    })
    assert.equal(xssArticleRes.status, 201)
    assert.ok(xssArticleRes.json.data.content.includes('<p>Paragraf aman</p>'))
    assert.equal(xssArticleRes.json.data.content.includes('<script'), false)
    assert.equal(xssArticleRes.json.data.content.includes('onerror'), false)
    assert.equal(xssArticleRes.json.data.content.includes('javascript:'), false)

    // Logged-out, demoted, or deleted ADMIN immediately loses user-creation rights; /profile wrong-password hits 429
    const secondAdminCreate = await callApi('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      ip: adminIp,
      body: {
        name: 'Admin Kedua',
        email: 'admin2@eduwisata.id',
        password: 'AdminTwo#2026',
        role: 'ADMIN',
      },
    })
    assert.equal(secondAdminCreate.status, 201)
    const admin2Id = secondAdminCreate.json.data.id

    const admin2Ip = '198.51.100.201'
    const admin2Login1 = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: admin2Ip,
      body: { email: 'admin2@eduwisata.id', password: 'AdminTwo#2026' },
    })
    assert.equal(admin2Login1.status, 200)
    const admin2Token1 = admin2Login1.json.data.accessToken

    // Registered ADMIN2 can create an EDITOR user
    const createdByAdmin2 = await callApi('/api/v1/users', {
      method: 'POST',
      token: admin2Token1,
      ip: admin2Ip,
      body: {
        name: 'Editor Dari Admin2',
        email: 'editor-from-a2@eduwisata.id',
        password: 'EditorFromA2#2026',
        role: 'EDITOR',
      },
    })
    assert.equal(createdByAdmin2.status, 201)

    // Profile passwordLimiter blocks repeated wrong currentPassword attempts from admin2Ip (429 after final profile max)
    for (let i = 0; i < RATE_LIMIT_PROFILES.password.final; i += 1) {
      const failProfile = await callApi('/api/v1/auth/profile', {
        method: 'PUT',
        token: admin2Token1,
        ip: admin2Ip,
        body: { email: 'admin2-new@eduwisata.id', currentPassword: `WrongCurrent#${i}` },
      })
      assert.equal(failProfile.status, 400)
    }
    const profileRateLimited = await callApi('/api/v1/auth/profile', {
      method: 'PUT',
      token: admin2Token1,
      ip: admin2Ip,
      body: { email: 'admin2-new@eduwisata.id', currentPassword: 'WrongCurrent#final' },
    })
    assert.equal(profileRateLimited.status, 429)

    // Logout immediately invalidates ADMIN2 token
    assert.equal((await callApi('/api/v1/auth/logout', { method: 'POST', token: admin2Token1, ip: admin2Ip })).status, 200)
    assert.equal(
      (
        await callApi('/api/v1/users', {
          method: 'POST',
          token: admin2Token1,
          ip: admin2Ip,
          body: { name: 'Post Logout', email: 'postlogout@eduwisata.id', password: 'Password#1234', role: 'EDITOR' },
        })
      ).status,
      401,
    )

    // Re-login ADMIN2, then demote to EDITOR via ADMIN1 -> old ADMIN2 token returns 401 and new EDITOR login returns 403
    const admin2Login2 = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: '198.51.100.202',
      body: { email: 'admin2@eduwisata.id', password: 'AdminTwo#2026' },
    })
    assert.equal(admin2Login2.status, 200)
    const demoteRes = await callApi(`/api/v1/users/${admin2Id}`, {
      method: 'PUT',
      token: adminToken,
      ip: adminIp,
      body: { role: 'EDITOR' },
    })
    assert.equal(demoteRes.status, 200)
    assert.equal(
      (
        await callApi('/api/v1/users', {
          method: 'POST',
          token: admin2Login2.json.data.accessToken,
          ip: '198.51.100.202',
          body: { name: 'After Demote', email: 'demote@eduwisata.id', password: 'Password#1234', role: 'EDITOR' },
        })
      ).status,
      401,
    )
    const demotedLogin = await callApi('/api/v1/auth/login', {
      method: 'POST',
      ip: '198.51.100.202',
      body: { email: 'admin2@eduwisata.id', password: 'AdminTwo#2026' },
    })
    assert.equal(demotedLogin.status, 200)
    assert.equal(
      (
        await callApi('/api/v1/users', {
          method: 'POST',
          token: demotedLogin.json.data.accessToken,
          ip: '198.51.100.202',
          body: { name: 'Demoted Editor', email: 'demote2@eduwisata.id', password: 'Password#1234', role: 'EDITOR' },
        })
      ).status,
      403,
    )

    // Delete user -> active JWT immediately returns 401
    assert.equal(
      (await callApi(`/api/v1/users/${admin2Id}`, { method: 'DELETE', token: adminToken, ip: adminIp })).status,
      200,
    )
    assert.equal(
      (await callApi('/api/v1/auth/me', { token: demotedLogin.json.data.accessToken, ip: '198.51.100.202' })).status,
      401,
    )
  })

  it('allows unlimited concurrent multi-device logins without cross-logout kickout when APP_MODE=demo, while preserving admin revocation', async () => {
    const adminIp = '203.0.113.10'
    const demoEmail = 'demo.peserta@eduwisata.id'
    const demoPassword = 'DemoPeserta#2026'

    const createDemoUser = await callApi('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      ip: adminIp,
      body: {
        name: 'Akun Demo Pelatihan',
        email: demoEmail,
        password: demoPassword,
        role: 'EDITOR',
      },
    })
    assert.equal(createDemoUser.status, 201)
    const demoUserId = createDemoUser.json.data.id

    const originalMode = env.APP_MODE
    try {
      env.APP_MODE = 'demo'

      const ip1 = '198.51.100.10'
      const ip2 = '198.51.100.20'
      const ip3 = '198.51.100.30'

      const login1 = await callApi('/api/v1/auth/login', {
        method: 'POST',
        ip: ip1,
        body: { email: demoEmail, password: demoPassword },
      })
      const login2 = await callApi('/api/v1/auth/login', {
        method: 'POST',
        ip: ip2,
        body: { email: demoEmail, password: demoPassword },
      })
      const login3 = await callApi('/api/v1/auth/login', {
        method: 'POST',
        ip: ip3,
        body: { email: demoEmail, password: demoPassword },
      })

      assert.equal(login1.status, 200)
      assert.equal(login2.status, 200)
      assert.equal(login3.status, 200)

      const token1 = login1.json.data.accessToken
      const token2 = login2.json.data.accessToken
      const token3 = login3.json.data.accessToken

      // All 3 devices stay valid concurrently
      assert.equal((await callApi('/api/v1/auth/me', { token: token1, ip: ip1 })).status, 200)
      assert.equal((await callApi('/api/v1/auth/me', { token: token2, ip: ip2 })).status, 200)
      assert.equal((await callApi('/api/v1/auth/me', { token: token3, ip: ip3 })).status, 200)

      // Idle beyond SESSION_IDLE_TIMEOUT_MS does not expire tokens in demo mode
      const demoUserRecord = db.users.get(demoUserId)
      demoUserRecord.lastActiveAt = new Date(Date.now() - 10 * 60 * 1000)
      assert.equal((await callApi('/api/v1/auth/me', { token: token2, ip: ip2 })).status, 200)

      // Device 1 logging out does not kick out Device 2 or Device 3
      const logout1 = await callApi('/api/v1/auth/logout', {
        method: 'POST',
        token: token1,
        ip: ip1,
      })
      assert.equal(logout1.status, 200)
      assert.equal((await callApi('/api/v1/auth/me', { token: token2, ip: ip2 })).status, 200)
      assert.equal((await callApi('/api/v1/auth/me', { token: token3, ip: ip3 })).status, 200)

      // Admin password reset still revokes all active demo tokens immediately
      const resetDemo = await callApi(`/api/v1/users/${demoUserId}/reset-password`, {
        method: 'POST',
        token: adminToken,
        ip: adminIp,
        body: { newPassword: 'DemoReset#2026' },
      })
      assert.equal(resetDemo.status, 200)
      assert.equal((await callApi('/api/v1/auth/me', { token: token2, ip: ip2 })).status, 401)
      assert.equal((await callApi('/api/v1/auth/me', { token: token3, ip: ip3 })).status, 401)

      // Switching back to final mode restores 409 single-IP enforcement
      env.APP_MODE = 'final'
      const finalLoginA = await callApi('/api/v1/auth/login', {
        method: 'POST',
        ip: ip1,
        body: { email: demoEmail, password: 'DemoReset#2026' },
      })
      assert.equal(finalLoginA.status, 200)

      const finalLoginB = await callApi('/api/v1/auth/login', {
        method: 'POST',
        ip: ip2,
        body: { email: demoEmail, password: 'DemoReset#2026' },
      })
      assert.equal(finalLoginB.status, 409)
    } finally {
      env.APP_MODE = originalMode
    }
  })
})
