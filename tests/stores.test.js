import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/app.js'
import { prisma } from '../src/config/prisma.js'
import { isValidStore } from '../src/services/store.service.js'

let server
let baseUrl
const originalSiteSettingFindUnique = prisma.siteSetting.findUnique

before(async () => {
  prisma.siteSetting.findUnique = async () => null
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address()
      baseUrl = `http://localhost:${port}`
      resolve()
    })
  })
})

after(async () => {
  prisma.siteSetting.findUnique = originalSiteSettingFindUnique
  await new Promise((resolve) => server.close(resolve))
})

describe('Stores Maps API (/api/health, /api/stores)', () => {
  it('GET /api/health returns ok: true with Instagram connection status', async () => {
    const res = await fetch(`${baseUrl}/api/health`)
    const json = await res.json()
    assert.equal(res.status, 200)
    assert.equal(json.ok, true)
    assert.equal(typeof json.instagramConnected, 'boolean')
    assert.equal(typeof json.oauthConfigured, 'boolean')
  })

  it('GET /api/stores returns single Eduwisata location without mitra/type schema and supports city, q filters', async () => {
    const res = await fetch(`${baseUrl}/api/stores`)
    const json = await res.json()
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(json.data))
    assert.equal(json.total, 1)
    assert.equal(json.data.length, 1)

    const first = json.data[0]
    assert.equal(first.name, 'Eduwisata Belik Ayu')
    assert.equal('type' in first, false)
    assert.ok(first.lat >= -90 && first.lat <= 90)
    assert.ok(first.lng >= -180 && first.lng <= 180)

    const cityRes = await fetch(
      `${baseUrl}/api/stores?city=${encodeURIComponent('Kabupaten Gunungkidul')}`,
    )
    const cityJson = await cityRes.json()
    assert.equal(cityRes.status, 200)
    assert.equal(cityJson.total, 1)
    assert.equal(cityJson.data[0].city, 'Kabupaten Gunungkidul')

    const qRes = await fetch(`${baseUrl}/api/stores?q=${encodeURIComponent('Belik Ayu')}`)
    const qJson = await qRes.json()
    assert.equal(qRes.status, 200)
    assert.equal(qJson.total, 1)

    const missQRes = await fetch(`${baseUrl}/api/stores?q=${encodeURIComponent('mitra-tidak-ada')}`)
    const missQJson = await missQRes.json()
    assert.equal(missQRes.status, 200)
    assert.equal(missQJson.total, 0)
  })

  it('GET /api/stores/:id returns store or 404 JSON', async () => {
    const okRes = await fetch(`${baseUrl}/api/stores/1`)
    const okJson = await okRes.json()
    assert.equal(okRes.status, 200)
    assert.equal(okJson.id, 1)
    assert.equal(okJson.name, 'Eduwisata Belik Ayu')
    assert.equal('type' in okJson, false)

    const missRes = await fetch(`${baseUrl}/api/stores/999999`)
    const missJson = await missRes.json()
    assert.equal(missRes.status, 404)
    assert.ok(missJson.error)
  })

  it('isValidStore rejects invalid coordinates and missing names', () => {
    assert.equal(isValidStore({ name: 'Valid', lat: -7.78, lng: 110.23 }), true)
    assert.equal(isValidStore({ name: '', lat: -7.78, lng: 110.23 }), false)
    assert.equal(isValidStore({ name: 'Bad Lat', lat: -95, lng: 110.23 }), false)
    assert.equal(isValidStore({ name: 'Bad Lng', lat: -7.78, lng: 185 }), false)
    assert.equal(isValidStore({ name: 'String Lat', lat: '-7.78', lng: 110.23 }), false)
  })
})
