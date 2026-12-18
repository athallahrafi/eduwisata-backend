import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import { createTestimonialService } from '../src/services/testimonial.service.js'

function createInMemoryPrismaStub() {
  let idSeq = 1
  const settingsMap = new Map()
  const testimonialsMap = new Map()
  const activityLog = []

  const db = {
    siteSetting: {
      async findUnique({ where }) {
        return settingsMap.get(where.key) || null
      },
      async upsert({ where, update, create }) {
        const existing = settingsMap.get(where.key)
        const now = new Date()
        const record = existing
          ? { ...existing, ...update, updatedAt: now }
          : { ...create, updatedAt: now }
        settingsMap.set(where.key, record)
        return record
      },
    },
    testimonial: {
      async count({ where } = {}) {
        return (await db.testimonial.findMany({ where })).length
      },
      async findMany({ where, skip = 0, take = 100 } = {}) {
        let rows = Array.from(testimonialsMap.values())
        if (where?.OR) {
          const keyword = where.OR[0]?.title?.contains?.toLowerCase() || ''
          if (keyword) {
            rows = rows.filter(
              (r) =>
                r.title.toLowerCase().includes(keyword) ||
                r.author.toLowerCase().includes(keyword) ||
                r.content.toLowerCase().includes(keyword),
            )
          }
        }
        rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        return rows.slice(skip, skip + take)
      },
      async findUnique({ where }) {
        return testimonialsMap.get(where.id) || null
      },
      async create({ data }) {
        const now = new Date(Date.now() + idSeq)
        const record = {
          id: `testi_${idSeq++}`,
          title: data.title,
          author: data.author,
          content: data.content,
          coverImage: data.coverImage ?? null,
          socialUrl: data.socialUrl ?? null,
          createdAt: now,
          updatedAt: now,
        }
        testimonialsMap.set(record.id, record)
        return record
      },
      async update({ where, data }) {
        const existing = testimonialsMap.get(where.id)
        if (!existing) throw new Error('Not found')
        const updated = { ...existing, ...data, updatedAt: new Date() }
        testimonialsMap.set(where.id, updated)
        return updated
      },
      async delete({ where }) {
        const existing = testimonialsMap.get(where.id)
        testimonialsMap.delete(where.id)
        return existing
      },
    },
  }

  const notify = async (entry) => {
    activityLog.push(entry)
    return entry
  }

  return { db, notify, activityLog }
}

describe('Testimonial Service (CRUD, Visibility Toggle & Public Output)', () => {
  it('handles visibility toggle, create, update, search, and delete correctly', async () => {
    const { db, notify, activityLog } = createInMemoryPrismaStub()
    const service = createTestimonialService(db, notify)

    // Default visibility is true, public items empty before any testimonial added
    const initialSettings = await service.getTestimonialSettings()
    assert.equal(initialSettings.visible, true)

    const initialPublic = await service.getPublicTestimonials()
    assert.equal(initialPublic.visible, true)
    assert.deepEqual(initialPublic.items, [])

    const adminUser = { id: 'usr_1', name: 'Admin Belik Ayu', role: 'ADMIN' }

    // Create two testimonials
    const first = await service.createTestimonial(
      {
        title: 'Outing Class Seru',
        author: 'Ibu Sari - SDN 1 Playen',
        content: 'Siswa sangat antusias menanam padi dan belajar ecoprint.',
        coverImage: 'http://localhost:5000/uploads/testi-1.jpg',
        socialUrl: 'https://instagram.com/sdn1playen',
      },
      adminUser,
    )
    assert.equal(first.title, 'Outing Class Seru')
    assert.equal(first.author, 'Ibu Sari - SDN 1 Playen')
    assert.equal(first.coverImage, 'http://localhost:5000/uploads/testi-1.jpg')
    assert.equal(first.socialUrl, 'https://instagram.com/sdn1playen')

    const second = await service.createTestimonial(
      {
        title: 'Jamu Herbal Segar',
        author: 'Budi Santoso',
        content: 'Tempat asri dan minuman kunyit asamnya sangat enak.',
        socialUrl: '',
      },
      adminUser,
    )
    assert.equal(second.socialUrl, null)

    // List & search
    const listed = await service.listTestimonials({ search: 'ecoprint' })
    assert.equal(listed.totalItems, 1)
    assert.equal(listed.items[0].id, first.id)
    assert.equal(listed.visible, true)

    // Public endpoint returns both when visible=true
    const publicShown = await service.getPublicTestimonials()
    assert.equal(publicShown.visible, true)
    assert.equal(publicShown.items.length, 2)

    // Toggle visibility OFF -> public returns visible:false & empty items
    const hiddenSettings = await service.updateTestimonialVisibility(false, adminUser)
    assert.equal(hiddenSettings.visible, false)

    const publicHidden = await service.getPublicTestimonials()
    assert.equal(publicHidden.visible, false)
    assert.deepEqual(publicHidden.items, [])

    // Toggle visibility ON again
    const shownAgain = await service.updateTestimonialVisibility(true, adminUser)
    assert.equal(shownAgain.visible, true)

    const publicShownAgain = await service.getPublicTestimonials()
    assert.equal(publicShownAgain.visible, true)
    assert.equal(publicShownAgain.items.length, 2)

    // Update testimonial
    const updated = await service.updateTestimonial(
      first.id,
      { title: 'Outing Class Terbaik' },
      adminUser,
    )
    assert.equal(updated.title, 'Outing Class Terbaik')

    // Delete testimonial
    const deleted = await service.deleteTestimonial(second.id, adminUser)
    assert.equal(deleted.deleted, true)

    const afterDelete = await service.listTestimonials()
    assert.equal(afterDelete.totalItems, 1)

    await assert.rejects(() => service.deleteTestimonial(second.id, adminUser), {
      httpCode: 404,
      message: 'Testimoni tidak ditemukan.',
    })

    assert.ok(activityLog.some((a) => a.entityType === 'TESTIMONIAL' && a.action === 'CREATE'))
    assert.ok(activityLog.some((a) => a.entityType === 'TESTIMONIAL' && a.action === 'DELETE'))
  })
})

describe('Testimonials HTTP Routes (Auth, Validation & Swagger)', () => {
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

  it('Swagger OpenAPI spec documents testimonial routes', async () => {
    const res = await fetch(`${baseUrl}/api-docs.json`)
    const spec = await res.json()
    assert.equal(res.status, 200)
    assert.ok(spec.paths['/api/v1/testimonials'])
    assert.ok(spec.paths['/api/v1/testimonials/settings'])
    assert.ok(spec.paths['/api/v1/public/testimonials'])
  })

  it('Protected testimonial endpoints reject unauthenticated requests with 401', async () => {
    const postRes = await fetch(`${baseUrl}/api/v1/testimonials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Test',
        author: 'User',
        content: 'Isi testimoni cukup panjang',
      }),
    })
    assert.equal(postRes.status, 401)
    const postJson = await postRes.json()
    assert.equal(postJson.error.status, 'UNAUTHENTICATED')

    const putSettingRes = await fetch(`${baseUrl}/api/v1/testimonials/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visible: false }),
    })
    assert.equal(putSettingRes.status, 401)

    const delRes = await fetch(`${baseUrl}/api/v1/testimonials/sample_id`, {
      method: 'DELETE',
    })
    assert.equal(delRes.status, 401)
  })

  it('Zod validators reject invalid testimonial fields and invalid socialUrl protocol with 400', async () => {
    const badBodyRes = await fetch(`${baseUrl}/api/v1/testimonials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        title: 'A',
        author: 'B',
        content: 'abc',
        coverImage: 'javascript:alert(1)',
        socialUrl: 'javascript:alert(1)',
      }),
    })
    assert.equal(badBodyRes.status, 400)
    const badBodyJson = await badBodyRes.json()
    assert.equal(badBodyJson.error.status, 'INVALID_ARGUMENT')
    assert.ok(badBodyJson.error.errors.length >= 4)

    const badSettingRes = await fetch(`${baseUrl}/api/v1/testimonials/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({ visible: 'yes' }),
    })
    assert.equal(badSettingRes.status, 400)
    const badSettingJson = await badSettingRes.json()
    assert.equal(badSettingJson.error.status, 'INVALID_ARGUMENT')
    assert.equal(
      badSettingJson.error.errors[0]?.message,
      'Status tampil testimoni wajib berupa boolean.',
    )

    const missingSettingRes = await fetch(`${baseUrl}/api/v1/testimonials/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({}),
    })
    assert.equal(missingSettingRes.status, 400)
    const missingSettingJson = await missingSettingRes.json()
    assert.equal(missingSettingJson.error.status, 'INVALID_ARGUMENT')
    assert.equal(
      missingSettingJson.error.errors[0]?.message,
      'Status tampil testimoni wajib berupa boolean.',
    )
  })
})
