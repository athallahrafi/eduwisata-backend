import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import { DEFAULT_PAGE_TEXTS } from '../src/constants/pageTextDefaults.js'
import { createPageTextService } from '../src/services/pageText.service.js'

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

describe('PageText Service (Get, Partial Update & Reset)', () => {
  it('returns defaults initially, merges partial updates, and resets cleanly', async () => {
    const { db, notify, activityLog } = createInMemorySettingStub()
    const service = createPageTextService(db, notify)

    const initial = await service.getPageTexts()
    assert.deepEqual(initial.texts, DEFAULT_PAGE_TEXTS)

    const adminUser = { id: 'usr_admin', name: 'Admin Belik Ayu', role: 'ADMIN' }

    const updated = await service.updatePageTexts(
      {
        about: {
          profileParagraph1: 'Deskripsi baru tentang kawasan Eduwisata Belik Ayu.',
        },
        footer: {
          tagline: 'Tagline baru Eduwisata Belik Ayu.',
        },
      },
      adminUser,
    )

    assert.equal(
      updated.texts.about.profileParagraph1,
      'Deskripsi baru tentang kawasan Eduwisata Belik Ayu.',
    )
    assert.equal(updated.texts.about.profileParagraph2, DEFAULT_PAGE_TEXTS.about.profileParagraph2)
    assert.equal(updated.texts.footer.tagline, 'Tagline baru Eduwisata Belik Ayu.')
    assert.equal(updated.texts.home.pageTitle, DEFAULT_PAGE_TEXTS.home.pageTitle)

    const fetched = await service.getPageTexts()
    assert.equal(
      fetched.texts.about.profileParagraph1,
      'Deskripsi baru tentang kawasan Eduwisata Belik Ayu.',
    )

    const reset = await service.resetPageTexts(adminUser)
    assert.deepEqual(reset.texts, DEFAULT_PAGE_TEXTS)

    assert.ok(activityLog.some((a) => a.entityType === 'PAGE_TEXT' && a.action === 'UPDATE'))
  })

  it('gracefully falls back to defaults when site_settings table is missing (P2021)', async () => {
    const dbMissingTable = {
      siteSetting: {
        async findUnique() {
          const err = new Error('Table does not exist')
          err.code = 'P2021'
          throw err
        },
      },
    }
    const service = createPageTextService(dbMissingTable, async () => {})
    const res = await service.getPageTexts()
    assert.deepEqual(res.texts, DEFAULT_PAGE_TEXTS)
  })
})

describe('PageText HTTP Routes (Auth, Validation & Swagger)', () => {
  let server
  let baseUrl
  let validAdminToken
  const originalFindUnique = prisma.user.findUnique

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
    prisma.user.findUnique = originalFindUnique
    await new Promise((resolve) => server.close(resolve))
  })

  it('Swagger OpenAPI spec documents page-texts routes', async () => {
    const res = await fetch(`${baseUrl}/api-docs.json`)
    const spec = await res.json()
    assert.equal(res.status, 200)
    assert.ok(spec.paths['/api/v1/page-texts'])
    assert.ok(spec.paths['/api/v1/page-texts/reset'])
    assert.ok(spec.paths['/api/v1/public/page-texts'])
  })

  it('Protected page-texts endpoints reject unauthenticated requests with 401', async () => {
    const putRes = await fetch(`${baseUrl}/api/v1/page-texts`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ footer: { tagline: 'Test' } }),
    })
    assert.equal(putRes.status, 401)
    const putJson = await putRes.json()
    assert.equal(putJson.error.status, 'UNAUTHENTICATED')

    const resetRes = await fetch(`${baseUrl}/api/v1/page-texts/reset`, { method: 'POST' })
    assert.equal(resetRes.status, 401)
  })

  it('PUT /api/v1/page-texts rejects empty payload or blank fields with 400 INVALID_ARGUMENT', async () => {
    const emptyRes = await fetch(`${baseUrl}/api/v1/page-texts`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({}),
    })
    assert.equal(emptyRes.status, 400)
    const emptyJson = await emptyRes.json()
    assert.equal(emptyJson.error.status, 'INVALID_ARGUMENT')

    const blankRes = await fetch(`${baseUrl}/api/v1/page-texts`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        footer: { tagline: '   ' },
      }),
    })
    assert.equal(blankRes.status, 400)
    const blankJson = await blankRes.json()
    assert.equal(blankJson.error.status, 'INVALID_ARGUMENT')
  })
})
