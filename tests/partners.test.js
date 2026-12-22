import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import { DEFAULT_PARTNERS } from '../src/constants/partnerDefaults.js'
import { createPartnerService } from '../src/services/partner.service.js'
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

describe('Partner Service (Empty Default, CRUD, Reorder & Reset)', () => {
  it('returns empty partner list initially without template defaults', async () => {
    const { db, notify } = createInMemorySettingStub()
    const service = createPartnerService(db, notify)

    const res = await service.listPartners({ includeInactive: false })
    assert.deepEqual(res.items, [])
    assert.equal(res.totalItems, 0)
  })

  it('creates, updates, toggles visibility, reorders, deletes, and resets partners cleanly', async () => {
    const { db, notify, activityLog } = createInMemorySettingStub()
    const service = createPartnerService(db, notify)
    const adminUser = { id: 'usr_admin', name: 'Admin Belik Ayu', role: 'ADMIN' }

    const uad = await service.createPartner(
      {
        name: 'Universitas Ahmad Dahlan',
        logoUrl: 'https://example.com/uad.png',
        sector: 'Perguruan Tinggi',
        cooperationField: 'KKN & Pengabdian',
        cooperationScope: 'Pendampingan digitalisasi UMKM dan wisata edukasi.',
        story: 'Kolaborasi pengabdian masyarakat berkelanjutan.',
        impactMetric: '20 Mahasiswa KKN',
        period: '2026',
        isActive: true,
      },
      adminUser,
    )
    const created = await service.createPartner(
      {
        name: 'Universitas Gadjah Mada',
        logoUrl: 'https://example.com/ugm.png',
        sector: 'Perguruan Tinggi & Riset',
        cooperationField: 'Riset & Pengabdian',
        cooperationScope: 'Riset pengembangan varietas tanaman buah dan KKN pemberdayaan desa.',
        story: 'Mahasiswa dan dosen mendampingi warga dalam budidaya organik.',
        impactMetric: '60+ Mahasiswa KKN & Riset',
        period: '2025 – Sekarang',
        isActive: true,
      },
      adminUser,
    )
    assert.equal(created.name, 'Universitas Gadjah Mada')
    assert.equal(created.order, 2)

    const updated = await service.updatePartner(
      created.id,
      {
        isActive: false,
        impactMetric: '75+ Mahasiswa Riset',
      },
      adminUser,
    )
    assert.equal(updated.isActive, false)
    assert.equal(updated.impactMetric, '75+ Mahasiswa Riset')

    // Public list should exclude inactive partner
    const publicList = await service.listPartners({ includeInactive: false })
    assert.equal(publicList.items.length, 1)
    assert.equal(publicList.items[0].id, uad.id)

    // Admin list should still include inactive partner (2 total)
    const adminList = await service.listPartners({ includeInactive: true })
    assert.equal(adminList.items.length, 2)

    // Reorder: move UGM to first
    const reordered = await service.reorderPartners([created.id, uad.id], adminUser)
    assert.equal(reordered.items[0].id, created.id)
    assert.equal(reordered.items[1].id, uad.id)
    assert.equal(reordered.items.length, 2)

    // Delete newly created partner
    const del = await service.deletePartner(created.id, adminUser)
    assert.equal(del.deleted, true)
    const afterDelete = await service.listPartners({ includeInactive: true })
    assert.equal(afterDelete.items.length, 1)

    // Reset clears partner list back to empty DEFAULT_PARTNERS
    const resetRes = await service.resetPartners(adminUser)
    assert.equal(resetRes.items.length, DEFAULT_PARTNERS.length)
    assert.equal(resetRes.items.length, 0)
    assert.ok(activityLog.some((a) => a.entityType === 'PARTNER' && a.action === 'CREATE'))
    assert.ok(activityLog.some((a) => a.entityType === 'PARTNER' && a.action === 'DELETE'))
  })

  it('builds readable Indonesian activity notification message for PARTNER', () => {
    const msg = buildActivityMessage({
      actorName: 'Admin',
      action: 'CREATE',
      entityType: 'PARTNER',
      entityTitle: 'Google',
    })
    assert.equal(msg, 'Admin menambahkan mitra "Google"')
  })
})

describe('Partner HTTP Routes (Public, Auth, Validation & CRUD)', () => {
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
    prisma.notification.create = async ({ data }) => ({ id: 'notif_test', ...data })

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

  it('GET /api/v1/public/partners returns empty array when no partners exist', async () => {
    const res = await fetch(`${baseUrl}/api/v1/public/partners`)
    const json = await res.json()
    assert.equal(res.status, 200)
    assert.deepEqual(json.data.items, [])
  })

  it('Protected partner endpoints reject unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/partners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Mitra Test',
        cooperationField: 'CSR',
        cooperationScope: 'Program kerja sama test',
      }),
    })
    assert.equal(res.status, 401)
  })

  it('Zod validator rejects invalid logoUrl or missing required fields with 400', async () => {
    const res = await fetch(`${baseUrl}/api/v1/partners`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        name: '',
        logoUrl: 'javascript:alert(1)',
        cooperationField: 'CSR',
        cooperationScope: 'ab',
      }),
    })
    assert.equal(res.status, 400)
    const json = await res.json()
    assert.equal(json.error.status, 'INVALID_ARGUMENT')
  })

  it('Admin can create, update, reorder, and delete a partner via HTTP', async () => {
    const createRes = await fetch(`${baseUrl}/api/v1/partners`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        name: 'Mitra CSR Nusantara',
        logoUrl: 'https://example.com/logo.png',
        cooperationField: 'CSR Lingkungan',
        cooperationScope: 'Penanaman bibit buah lokal dan pendampingan kebun.',
        impactMetric: '500 Bibit Buah',
        period: '2025 – Sekarang',
      }),
    })
    assert.equal(createRes.status, 201)
    const createdJson = await createRes.json()
    const createdId = createdJson.data.id

    const updateRes = await fetch(`${baseUrl}/api/v1/partners/${createdId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        impactMetric: '750 Bibit Buah',
      }),
    })
    assert.equal(updateRes.status, 200)
    const updateJson = await updateRes.json()
    assert.equal(updateJson.data.impactMetric, '750 Bibit Buah')

    const delRes = await fetch(`${baseUrl}/api/v1/partners/${createdId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${validAdminToken}`,
      },
    })
    assert.equal(delRes.status, 200)
  })
})
