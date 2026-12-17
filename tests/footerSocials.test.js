import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import { DEFAULT_FOOTER_SOCIALS } from '../src/constants/footerSocialDefaults.js'
import { createFooterSocialService } from '../src/services/footerSocial.service.js'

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

describe('Footer Socials Service (Usernames, Enable/Disable & Reset)', () => {
  it('returns default socials, filters disabled items for public, and resets cleanly', async () => {
    const { db, notify, activityLog } = createInMemorySettingStub()
    const service = createFooterSocialService(db, notify)

    const initialAll = await service.getFooterSocials({ onlyEnabled: false })
    assert.equal(initialAll.items.length, DEFAULT_FOOTER_SOCIALS.length)

    const initialPublic = await service.getFooterSocials({ onlyEnabled: true })
    assert.equal(initialPublic.items.length, 3) // instagram, tiktok, whatsapp enabled by default

    const updated = await service.updateFooterSocials(
      initialAll.items.map((item) =>
        item.id === 'tiktok'
          ? { ...item, enabled: false }
          : item.id === 'instagram'
            ? { ...item, username: '@belikayu.jogja', enabled: true }
            : item,
      ),
      { id: 'usr_admin', name: 'Admin' },
    )
    assert.equal(updated.items.find((i) => i.id === 'instagram').username, '@belikayu.jogja')
    assert.equal(
      updated.items.find((i) => i.id === 'instagram').url,
      'https://instagram.com/belikayu.jogja',
    )
    assert.equal(
      updated.items.find((i) => i.id === 'whatsapp').url,
      'https://wa.me/6281200000001',
    )

    const publicAfter = await service.getFooterSocials({ onlyEnabled: true })
    assert.equal(publicAfter.items.some((i) => i.id === 'tiktok'), false)
    assert.equal(publicAfter.items.find((i) => i.id === 'instagram').username, '@belikayu.jogja')
    assert.equal(
      publicAfter.items.find((i) => i.id === 'instagram').url,
      'https://instagram.com/belikayu.jogja',
    )
    assert.ok(activityLog.some((a) => a.entityType === 'FOOTER_SOCIAL'))

    const reset = await service.resetFooterSocials({ id: 'usr_admin', name: 'Admin' })
    assert.equal(reset.items.find((i) => i.id === 'tiktok').enabled, true)
  })
})

describe('Footer Socials HTTP Routes (Public, Auth & Validation)', () => {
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
    prisma.notification.create = async ({ data }) => ({ id: 'notif_fs', ...data })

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

  it('GET /api/v1/public/footer-socials returns only enabled items', async () => {
    const res = await fetch(`${baseUrl}/api/v1/public/footer-socials`)
    const json = await res.json()
    assert.equal(res.status, 200)
    assert.ok(json.data.items.every((item) => item.enabled === true))
  })

  it('PUT /api/v1/footer-socials enforces auth, validates input, and updates enabled states', async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/footer-socials`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: DEFAULT_FOOTER_SOCIALS }),
    })
    assert.equal(unauth.status, 401)

    const bad = await fetch(`${baseUrl}/api/v1/footer-socials`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        items: [{ id: 'instagram', username: '', url: 'javascript:alert(1)', enabled: true }],
      }),
    })
    assert.equal(bad.status, 400)

    const ok = await fetch(`${baseUrl}/api/v1/footer-socials`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        items: DEFAULT_FOOTER_SOCIALS.map((item) =>
          item.id === 'instagram'
            ? { ...item, enabled: false }
            : item.id === 'youtube'
              ? { ...item, username: 'Belik Ayu Channel', enabled: true }
              : item,
        ),
      }),
    })
    assert.equal(ok.status, 200)

    const pub = await fetch(`${baseUrl}/api/v1/public/footer-socials`)
    const pubJson = await pub.json()
    assert.equal(pubJson.data.items.some((i) => i.id === 'instagram'), false)
    assert.equal(pubJson.data.items.some((i) => i.id === 'youtube' && i.username === 'Belik Ayu Channel'), true)
    assert.equal(
      pubJson.data.items.find((i) => i.id === 'youtube').url,
      'https://youtube.com/@BelikAyuChannel',
    )
    assert.equal(
      pubJson.data.items.find((i) => i.id === 'tiktok').url,
      'https://tiktok.com/@eduwisata.belikayu',
    )

    // Master switch showSocials = false hides all social items + custom config updates
    const hideAll = await fetch(`${baseUrl}/api/v1/footer-socials`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validAdminToken}`,
      },
      body: JSON.stringify({
        config: {
          showSocials: false,
          brandSubtitle: 'Agrowisata & Pemberdayaan',
          navTitle: 'Tautan',
          copyrightText: 'Hak cipta Eduwisata.',
        },
      }),
    })
    assert.equal(hideAll.status, 200)
    const pubHidden = await fetch(`${baseUrl}/api/v1/public/footer-socials`)
    const pubHiddenJson = await pubHidden.json()
    assert.equal(pubHiddenJson.data.items.length, 0)
    assert.equal(pubHiddenJson.data.config.brandSubtitle, 'Agrowisata & Pemberdayaan')
    assert.equal(pubHiddenJson.data.config.navTitle, 'Tautan')
    assert.equal(pubHiddenJson.data.config.copyrightText, 'Hak cipta Eduwisata.')
  })
})
