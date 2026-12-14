import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/app.js'
import { isValidStore } from '../src/services/store.service.js'

let server
let baseUrl

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address()
      baseUrl = `http://localhost:${port}`
      resolve()
    })
  })
})

after(async () => {
  await new Promise((resolve) => server.close(resolve))
})

describe('Stores Maps API (/api/health, /api/stores)', () => {
  it('GET /api/health returns { ok: true }', async () => {
    const res = await fetch(`${baseUrl}/api/health`)
    const json = await res.json()
    assert.equal(res.status, 200)
    assert.deepEqual(json, { ok: true })
  })

  it('GET /api/stores returns validated stores and supports type, city, q filters', async () => {
    const res = await fetch(`${baseUrl}/api/stores`)
    const json = await res.json()
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(json.data))
    assert.equal(json.total, json.data.length)
    assert.ok(json.total >= 11)

    const first = json.data[0]
    assert.equal(first.name, 'Eduwisata Belik Ayu')
    assert.equal(first.type, 'brand')
    assert.ok(first.lat >= -90 && first.lat <= 90)
    assert.ok(first.lng >= -180 && first.lng <= 180)

    const mitraRes = await fetch(`${baseUrl}/api/stores?type=mitra`)
    const mitraJson = await mitraRes.json()
    assert.equal(mitraRes.status, 200)
    assert.ok(mitraJson.total > 0)
    assert.ok(mitraJson.data.every((s) => s.type === 'mitra'))

    const cityRes = await fetch(
      `${baseUrl}/api/stores?city=${encodeURIComponent('Kota Yogyakarta')}`,
    )
    const cityJson = await cityRes.json()
    assert.equal(cityRes.status, 200)
    assert.ok(cityJson.total > 0)
    assert.ok(cityJson.data.every((s) => s.city === 'Kota Yogyakarta'))

    const qRes = await fetch(`${baseUrl}/api/stores?q=${encodeURIComponent('Belik Ayu')}`)
    const qJson = await qRes.json()
    assert.equal(qRes.status, 200)
    assert.ok(qJson.total >= 1)
  })

  it('GET /api/stores/:id returns store or 404 JSON', async () => {
    const okRes = await fetch(`${baseUrl}/api/stores/1`)
    const okJson = await okRes.json()
    assert.equal(okRes.status, 200)
    assert.equal(okJson.id, 1)
    assert.equal(okJson.name, 'Eduwisata Belik Ayu')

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
