import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import { DEFAULT_OUTLETS, normalizeOutletUrl } from '../src/constants/outletDefaults.js'
import { createOutletService } from '../src/services/outlet.service.js'
import { buildActivityMessage } from '../src/services/notification.service.js'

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

describe('Outlet Service (Hybrid Presets, Custom Brands, CRUD, Reorder & Reset)', () => {
  it('returns default WhatsApp and Outlet Belik Ayu initially', async () => {
    const { db, notify } = createInMemorySettingStub()
    const service = createOutletService(db, notify)

    const res = await service.listOutlets({ includeInactive: false })
    assert.equal(res.items.length, 2)
    assert.deepEqual(
      res.items.map((o) => o.name),
      ['WhatsApp', 'Outlet Belik Ayu'],
    )
    assert.equal(res.items[0].external, true)
    assert.equal(res.items[1].external, false)
    assert.ok(Array.isArray(res.presets) && res.presets.length >= 9)
  })

  it('normalizes raw Indonesian WhatsApp phone numbers into https://wa.me/... links', () => {
    assert.equal(normalizeOutletUrl('whatsapp', '0812-3456-7890'), 'https://wa.me/6281234567890')
    assert.equal(normalizeOutletUrl('whatsapp', '+62 812 9999 0000'), 'https://wa.me/6281299990000')
    assert.equal(
      normalizeOutletUrl('whatsapp', 'https://wa.me/6281200000001'),
      'https://wa.me/6281200000001',
    )
  })

  it('creates Shopee, Tokopedia, TikTok Shop, and Custom outlets, toggles, reorders, deletes, and resets', async () => {
    const { db, notify, activityLog } = createInMemorySettingStub()
    const service = createOutletService(db, notify)
    const user = { id: 'usr_editor', name: 'Editor Belik Ayu', role: 'EDITOR' }

    const shopee = await service.createOutlet(
      {
        brand: 'shopee',
        name: 'Shopee Official',
        url: 'https://shopee.co.id/eduwisatabelikayu',
        isActive: true,
      },
      user,
    )
    const tokped = await service.createOutlet(
      {
        brand: 'tokopedia',
        name: 'Tokopedia Belik Ayu',
        url: 'https://www.tokopedia.com/eduwisatabelikayu',
        isActive: false,
      },
      user,
    )
    const tiktok = await service.createOutlet(
      {
        brand: 'tiktok_shop',
        name: 'TikTok Shop',
        url: 'https://www.tiktok.com/@eduwisata.belikayu',
        isActive: true,
      },
      user,
    )
    const custom = await service.createOutlet(
      {
        brand: 'custom',
        name: 'Koperasi Desa Online',
        url: 'https://koperasi.example.com',
        logoUrl: 'https://example.com/koperasi-logo.png',
        isActive: true,
      },
      user,
    )

    assert.equal(shopee.brand, 'shopee')
    assert.equal(custom.logoUrl, 'https://example.com/koperasi-logo.png')

    // Public list excludes inactive Tokopedia outlet
    const publicList = await service.listOutlets({ includeInactive: false })
    assert.equal(publicList.items.length, 5)
    assert.equal(
      publicList.items.some((o) => o.id === tokped.id),
      false,
    )

    // Admin/CMS list includes all 6 outlets
    const cmsList = await service.listOutlets({ includeInactive: true })
    assert.equal(cmsList.items.length, 6)

    // Reorder puts TikTok Shop first
    const reordered = await service.reorderOutlets([tiktok.id, shopee.id], user)
    assert.equal(reordered.items[0].id, tiktok.id)
    assert.equal(reordered.items[1].id, shopee.id)
    assert.equal(reordered.items.length, 6)

    // Update rejects invalid URL for non-offline brand
    await assert.rejects(
      () => service.updateOutlet(shopee.id, { url: '/alamat' }, user),
      (err) => err.httpCode === 400,
    )

    // Delete custom outlet
    const del = await service.deleteOutlet(custom.id, user)
    assert.equal(del.deleted, true)
    const afterDelete = await service.listOutlets({ includeInactive: true })
    assert.equal(afterDelete.items.length, 5)

    // Reset restores defaults
    const resetRes = await service.resetOutlets(user)
    assert.equal(resetRes.items.length, DEFAULT_OUTLETS.length)
    assert.equal(resetRes.items[0].name, 'WhatsApp')
    assert.ok(activityLog.some((a) => a.entityType === 'OUTLET' && a.action === 'CREATE'))
    assert.ok(activityLog.some((a) => a.entityType === 'OUTLET' && a.action === 'DELETE'))
  })

  it('builds readable Indonesian activity notification message for OUTLET', () => {
    const msg = buildActivityMessage({
      actorName: 'Admin',
      action: 'CREATE',
      entityType: 'OUTLET',
      entityTitle: 'Shopee Official',
    })
    assert.equal(msg, 'Admin menambahkan outlet penjualan "Shopee Official"')
  })
})

describe('Outlet HTTP Routes (Public, Auth, Validation & CRUD)', () => {
  let server
  let baseUrl
  let validEditorToken
  const settingsMap = new Map()

  const originalUserFindUnique = prisma.user.findUnique
  const originalSiteFindUnique = prisma.siteSetting.findUnique
  const originalSiteUpsert = prisma.siteSetting.upsert
  const originalNotifCreate = prisma.notification.create

  before(async () => {
    prisma.user.findUnique = async () => ({
      id: 'usr_test_editor',
      name: 'Editor Test',
      email: 'editor@eduwisata.id',
      role: 'EDITOR',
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
    prisma.notification.create = async ({ data }) => ({ id: 'notif_outlet', ...data })

    validEditorToken = jwt.sign(
      {
        sub: 'usr_test_editor',
        email: 'editor@eduwisata.id',
        role: 'EDITOR',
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

  it('GET /api/v1/public/outlets returns default active outlets', async () => {
    const res = await fetch(`${baseUrl}/api/v1/public/outlets`)
    const json = await res.json()
    assert.equal(res.status, 200)
    assert.equal(json.data.items.length, 2)
    assert.equal(json.data.items[0].brand, 'whatsapp')
  })

  it('POST /api/v1/outlets rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/outlets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: 'shopee',
        name: 'Shopee Test',
        url: 'https://shopee.co.id/test',
      }),
    })
    assert.equal(res.status, 401)
  })

  it('POST /api/v1/outlets rejects javascript: URL or logoUrl with 400 INVALID_ARGUMENT', async () => {
    const res = await fetch(`${baseUrl}/api/v1/outlets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validEditorToken}`,
      },
      body: JSON.stringify({
        brand: 'custom',
        name: 'Bad Outlet',
        url: 'javascript:alert(1)',
        logoUrl: 'javascript:alert(2)',
      }),
    })
    assert.equal(res.status, 400)
    const json = await res.json()
    assert.equal(json.error.status, 'INVALID_ARGUMENT')
  })

  it('Authenticated EDITOR can create, toggle, reorder, delete, and reset outlets via HTTP', async () => {
    const createRes = await fetch(`${baseUrl}/api/v1/outlets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validEditorToken}`,
      },
      body: JSON.stringify({
        brand: 'shopee',
        name: 'Shopee Belik Ayu',
        url: 'https://shopee.co.id/eduwisatabelikayu',
        isActive: true,
      }),
    })
    assert.equal(createRes.status, 201)
    const created = (await createRes.json()).data

    // Public reflects newly created active outlet
    const pubAfterCreate = (await (await fetch(`${baseUrl}/api/v1/public/outlets`)).json()).data
    assert.equal(pubAfterCreate.items.length, 3)

    // Reorder puts Shopee first
    const reorderRes = await fetch(`${baseUrl}/api/v1/outlets/reorder`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validEditorToken}`,
      },
      body: JSON.stringify({ orderedIds: [created.id] }),
    })
    assert.equal(reorderRes.status, 200)
    const pubAfterReorder = (await (await fetch(`${baseUrl}/api/v1/public/outlets`)).json()).data
    assert.equal(pubAfterReorder.items[0].id, created.id)

    // Toggle inactive hides from public
    const updateRes = await fetch(`${baseUrl}/api/v1/outlets/${created.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validEditorToken}`,
      },
      body: JSON.stringify({ isActive: false }),
    })
    assert.equal(updateRes.status, 200)
    const pubAfterHide = (await (await fetch(`${baseUrl}/api/v1/public/outlets`)).json()).data
    assert.equal(pubAfterHide.items.length, 2)

    // Delete & reset
    const delRes = await fetch(`${baseUrl}/api/v1/outlets/${created.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${validEditorToken}` },
    })
    assert.equal(delRes.status, 200)

    const resetRes = await fetch(`${baseUrl}/api/v1/outlets/reset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${validEditorToken}` },
    })
    assert.equal(resetRes.status, 200)
  })
})
