import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import {
  DEFAULT_CAROUSEL_SLIDES,
  DEFAULT_PAGE_COVERS,
} from '../src/constants/appearanceDefaults.js'
import { createAppearanceService } from '../src/services/appearance.service.js'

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

describe('Appearance Service (Carousel Add/Remove/Edit & Page Covers)', () => {
  it('returns default 3 carousel slides and 4 page covers initially', async () => {
    const { db, notify } = createInMemorySettingStub()
    const service = createAppearanceService(db, notify)

    const initial = await service.getAppearance()
    assert.equal(initial.carousel.length, DEFAULT_CAROUSEL_SLIDES.length)
    assert.deepEqual(initial.covers, DEFAULT_PAGE_COVERS)
  })

  it('adds, updates, deletes, and resets carousel slides cleanly', async () => {
    const { db, notify, activityLog } = createInMemorySettingStub()
    const service = createAppearanceService(db, notify)
    const adminUser = { id: 'usr_admin', name: 'Admin Belik Ayu', role: 'ADMIN' }

    // Add a 4th slide & update slide 1
    const fourSlides = [
      {
        id: 'slide-1',
        imageUrl: 'http://localhost:5000/uploads/banner-baru.jpg',
        title: 'Suasana Baru Belik Ayu',
        description: 'Keterangan terbaru untuk slide pertama.',
        alt: 'Suasana Baru Belik Ayu',
      },
      ...DEFAULT_CAROUSEL_SLIDES.slice(1),
      {
        id: 'slide-4',
        imageUrl: 'https://example.com/slide4.jpg',
        title: 'Panen Organik',
        description: 'Aktivitas panen sayuran bersama siswa.',
        alt: 'Panen Organik',
      },
    ]

    const addedRes = await service.updateCarousel(fourSlides, adminUser)
    assert.equal(addedRes.carousel.length, 4)
    assert.equal(addedRes.carousel[0].imageUrl, 'http://localhost:5000/uploads/banner-baru.jpg')
    assert.equal(addedRes.carousel[3].title, 'Panen Organik')

    // Reduce to 2 slides
    const reducedRes = await service.updateCarousel(addedRes.carousel.slice(0, 2), adminUser)
    assert.equal(reducedRes.carousel.length, 2)

    const current = await service.getAppearance()
    assert.equal(current.carousel.length, 2)

    // Reset carousel
    const resetRes = await service.resetCarousel(adminUser)
    assert.equal(resetRes.carousel.length, 3)
    assert.equal(resetRes.carousel[0].title, DEFAULT_CAROUSEL_SLIDES[0].title)
    assert.ok(activityLog.some((a) => a.entityType === 'APPEARANCE' && a.action === 'UPDATE'))
  })

  it('updates and resets page covers for Produk, Artikel, Tentang, and Kemitraan', async () => {
    const { db, notify } = createInMemorySettingStub()
    const service = createAppearanceService(db, notify)
    const adminUser = { id: 'usr_admin', name: 'Admin Belik Ayu', role: 'ADMIN' }

    const partial = await service.updatePageCovers(
      {
        products: 'http://localhost:5000/uploads/cover-produk.jpg',
        about: 'http://localhost:5000/uploads/cover-tentang.jpg',
      },
      adminUser,
    )

    assert.equal(partial.covers.products, 'http://localhost:5000/uploads/cover-produk.jpg')
    assert.equal(partial.covers.about, 'http://localhost:5000/uploads/cover-tentang.jpg')
    assert.equal(partial.covers.articles, '')
    assert.equal(partial.covers.partnership, '')

    const secondUpdate = await service.updatePageCovers(
      {
        articles: 'https://example.com/artikel.jpg',
        partnership: 'https://example.com/kemitraan.jpg',
      },
      adminUser,
    )
    assert.equal(secondUpdate.covers.products, 'http://localhost:5000/uploads/cover-produk.jpg')
    assert.equal(secondUpdate.covers.articles, 'https://example.com/artikel.jpg')
    assert.equal(secondUpdate.covers.partnership, 'https://example.com/kemitraan.jpg')

    const reset = await service.resetPageCovers(adminUser)
    assert.deepEqual(reset.covers, DEFAULT_PAGE_COVERS)
  })
})

describe('Appearance HTTP Routes (Auth, Validation & Swagger)', () => {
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

  it('Swagger OpenAPI spec documents appearance routes', async () => {
    const res = await fetch(`${baseUrl}/api-docs.json`)
    const spec = await res.json()
    assert.equal(res.status, 200)
    assert.ok(spec.paths['/api/v1/appearance'])
    assert.ok(spec.paths['/api/v1/appearance/carousel'])
    assert.ok(spec.paths['/api/v1/appearance/covers'])
    assert.ok(spec.paths['/api/v1/public/appearance'])
  })

  it('Protected appearance endpoints reject unauthenticated requests with 401', async () => {
    const carouselRes = await fetch(`${baseUrl}/api/v1/appearance/carousel`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ title: 'Test', description: 'Desc' }] }),
    })
    assert.equal(carouselRes.status, 401)

    const coversRes = await fetch(`${baseUrl}/api/v1/appearance/covers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ products: 'https://example.com/p.jpg' }),
    })
    assert.equal(coversRes.status, 401)

    const resetRes = await fetch(`${baseUrl}/api/v1/appearance/covers/reset`, { method: 'POST' })
    assert.equal(resetRes.status, 401)
  })

  it('Zod validators reject invalid carousel slides and invalid cover URLs with 400', async () => {
    const badCarouselRes = await fetch(`${baseUrl}/api/v1/appearance/carousel`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        items: [{ title: '', imageUrl: 'javascript:alert(1)' }],
      }),
    })
    assert.equal(badCarouselRes.status, 400)
    const badCarouselJson = await badCarouselRes.json()
    assert.equal(badCarouselJson.error.status, 'INVALID_ARGUMENT')

    const badCoverRes = await fetch(`${baseUrl}/api/v1/appearance/covers`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        products: 'javascript:alert(1)',
      }),
    })
    assert.equal(badCoverRes.status, 400)
    const badCoverJson = await badCoverRes.json()
    assert.equal(badCoverJson.error.status, 'INVALID_ARGUMENT')
  })
})
