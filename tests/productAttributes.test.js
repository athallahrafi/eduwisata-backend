import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'

describe('Product Categories (Anggrek & Madu Lanceng) & Attribute Validation', () => {
  let server
  let baseUrl
  let validAdminToken

  const categoryStore = new Map()
  const productStore = new Map()

  const originalUserFindUnique = prisma.user.findUnique
  const originalCatFindUnique = prisma.category.findUnique
  const originalCatCreate = prisma.category.create
  const originalProdCount = prisma.product.count
  const originalProdFindMany = prisma.product.findMany
  const originalProdFindUnique = prisma.product.findUnique
  const originalProdCreate = prisma.product.create
  const originalProdUpdate = prisma.product.update
  const originalNotifCreate = prisma.notification.create

  before(async () => {
    categoryStore.set('cat_anggrek', {
      id: 'cat_anggrek',
      name: 'Anggrek',
      slug: 'anggrek',
      type: 'anggrek',
      color: 'success',
      description: 'Kategori Anggrek',
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    categoryStore.set('cat_madu', {
      id: 'cat_madu',
      name: 'Madu Lanceng',
      slug: 'madu-lanceng',
      type: 'madu_lanceng',
      color: 'warning',
      description: 'Kategori Madu Lanceng',
      createdAt: new Date(),
      updatedAt: new Date(),
    })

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

    prisma.category.findUnique = async ({ where }) => {
      if (where.id) return categoryStore.get(where.id) || null
      if (where.slug) {
        return [...categoryStore.values()].find((c) => c.slug === where.slug) || null
      }
      return null
    }

    prisma.category.create = async ({ data }) => {
      const created = {
        id: `cat_${Date.now()}`,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      }
      categoryStore.set(created.id, created)
      return created
    }

    const matchWhere = (prod, where = {}) => {
      if (where.deletedAt === null && prod.deletedAt) return false
      if (where.status && prod.status !== where.status) return false
      if (where.categoryId && prod.categoryId !== where.categoryId) return false
      if (where.category?.slug && prod.category?.slug !== where.category.slug) return false
      if (where.price) {
        if (where.price.gte !== undefined && prod.price < where.price.gte) return false
        if (where.price.lte !== undefined && prod.price > where.price.lte) return false
      }
      if (where.stock?.gt !== undefined && !(prod.stock > where.stock.gt)) return false
      if (where.orchidAttribute?.is) {
        const oa = prod.orchidAttribute
        if (!oa) return false
        for (const [k, v] of Object.entries(where.orchidAttribute.is)) {
          if (oa[k] !== v) return false
        }
      }
      if (where.honeyAttribute?.is) {
        const ha = prod.honeyAttribute
        if (!ha) return false
        for (const [k, v] of Object.entries(where.honeyAttribute.is)) {
          if (k === 'nectarSource' && v?.contains) {
            if (!String(ha.nectarSource || '').toLowerCase().includes(v.contains.toLowerCase())) {
              return false
            }
          } else if (ha[k] !== v) {
            return false
          }
        }
      }
      return true
    }

    prisma.product.count = async ({ where } = {}) =>
      [...productStore.values()].filter((p) => matchWhere(p, where)).length

    prisma.product.findMany = async ({ where } = {}) =>
      [...productStore.values()].filter((p) => matchWhere(p, where))

    prisma.product.findUnique = async ({ where }) => {
      if (where.id) return productStore.get(where.id) || null
      if (where.slug) return [...productStore.values()].find((p) => p.slug === where.slug) || null
      return null
    }

    prisma.product.create = async ({ data }) => {
      const id = `prod_${productStore.size + 1}`
      const category = data.categoryId ? categoryStore.get(data.categoryId) || null : null
      const created = {
        ...data,
        id,
        category,
        orchidAttribute: data.orchidAttribute?.create ? { id: `oa_${id}`, productId: id, ...data.orchidAttribute.create } : null,
        honeyAttribute: data.honeyAttribute?.create ? { id: `ha_${id}`, productId: id, ...data.honeyAttribute.create } : null,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      productStore.set(id, created)
      return created
    }

    prisma.product.update = async ({ where, data }) => {
      const prev = productStore.get(where.id)
      const nextCatId = data.categoryId !== undefined ? data.categoryId : prev.categoryId
      const category = nextCatId ? categoryStore.get(nextCatId) || null : null
      let orchidAttribute = prev.orchidAttribute
      let honeyAttribute = prev.honeyAttribute
      if (data.orchidAttribute?.upsert) {
        orchidAttribute = { id: prev.orchidAttribute?.id || `oa_${prev.id}`, productId: prev.id, ...data.orchidAttribute.upsert.update }
      } else if (data.orchidAttribute?.delete) {
        orchidAttribute = null
      }
      if (data.honeyAttribute?.upsert) {
        honeyAttribute = { id: prev.honeyAttribute?.id || `ha_${prev.id}`, productId: prev.id, ...data.honeyAttribute.upsert.update }
      } else if (data.honeyAttribute?.delete) {
        honeyAttribute = null
      }
      const next = {
        ...prev,
        ...data,
        category,
        orchidAttribute,
        honeyAttribute,
        updatedAt: new Date(),
      }
      productStore.set(where.id, next)
      return next
    }

    prisma.notification.create = async ({ data }) => ({ id: 'notif_pa', ...data })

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
        baseUrl = `http://localhost:${server.address().port}`
        resolve()
      })
    })
  })

  after(async () => {
    prisma.user.findUnique = originalUserFindUnique
    prisma.category.findUnique = originalCatFindUnique
    prisma.category.create = originalCatCreate
    prisma.product.count = originalProdCount
    prisma.product.findMany = originalProdFindMany
    prisma.product.findUnique = originalProdFindUnique
    prisma.product.create = originalProdCreate
    prisma.product.update = originalProdUpdate
    prisma.notification.create = originalNotifCreate
    await new Promise((resolve) => server.close(resolve))
  })

  it('rejects mismatched attributes, missing required attributes, and negative price/stock', async () => {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${validAdminToken}`,
    }

    // 1. Negative price / stock
    const negRes = await fetch(`${baseUrl}/api/v1/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Anggrek Uji Negatif',
        categoryId: 'cat_anggrek',
        price: -5000,
        stock: -1,
      }),
    })
    assert.equal(negRes.status, 400)

    // 2. Mismatch: Anggrek category receiving honeyAttribute
    const mismatchRes = await fetch(`${baseUrl}/api/v1/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Anggrek Salah Atribut',
        categoryId: 'cat_anggrek',
        price: 100000,
        stock: 5,
        unit: 'pot',
        honeyAttribute: {
          beeSpecies: 'Heterotrigona itama',
          nectarSource: 'Multiflora',
          color: 'cokelat',
          taste: 'asam_segar',
          packageVolumeMl: 250,
          packageType: 'botol_kaca',
          originLocation: 'Gunungkidul',
          expiryDate: '2028-01-01',
          halalStatus: true,
        },
      }),
    })
    assert.equal(mismatchRes.status, 400)

    // 3. Missing required orchidAttribute for Anggrek category
    const missingOrchidRes = await fetch(`${baseUrl}/api/v1/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Anggrek Tanpa Spesifikasi',
        categoryId: 'cat_anggrek',
        price: 95000,
        stock: 5,
        unit: 'pot',
        image: 'https://example.com/anggrek.jpg',
      }),
    })
    assert.equal(missingOrchidRes.status, 400)

    // 4. Missing required product photo
    const missingPhotoRes = await fetch(`${baseUrl}/api/v1/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Produk Tanpa Foto',
        price: 50000,
        stock: 5,
        unit: 'pot',
      }),
    })
    assert.equal(missingPhotoRes.status, 400)
    const missingPhotoJson = await missingPhotoRes.json()
    assert.ok(
      Array.isArray(missingPhotoJson.error.errors) &&
        missingPhotoJson.error.errors.some((e) => /foto produk wajib/i.test(e.message)),
    )
  })

  it('creates Anggrek and Madu Lanceng products and filters public catalog by category attributes', async () => {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${validAdminToken}`,
    }

    const orchidCreate = await fetch(`${baseUrl}/api/v1/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Anggrek Bulan Putih',
        categoryId: 'cat_anggrek',
        price: 125000,
        unit: 'pot',
        stock: 15,
        images: ['https://example.com/anggrek1.jpg', 'https://example.com/anggrek2.jpg'],
        orchidAttribute: {
          localName: 'Anggrek Bulan',
          scientificName: 'Phalaenopsis amabilis',
          orchidType: 'spesies',
          flowerColor: 'putih',
          flowerPattern: 'polos',
          growthStage: 'dewasa',
          bloomStatus: 'berbunga',
          potSize: 'Pot 12 cm',
          careDifficulty: 'pemula',
          lightRequirement: 'sedang',
          careNotes: 'Siram secukupnya.',
        },
      }),
    })
    assert.equal(orchidCreate.status, 201)
    const orchidJson = await orchidCreate.json()
    assert.equal(orchidJson.data.orchidAttribute.flowerColor, 'putih')
    assert.equal(orchidJson.data.images.length, 2)

    const honeyCreate = await fetch(`${baseUrl}/api/v1/products`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Madu Lanceng Kaliandra 250ml',
        categoryId: 'cat_madu',
        price: 85000,
        unit: 'botol kaca 250ml',
        stock: 20,
        image: 'https://example.com/madu-kaliandra.jpg',
        shortDescription: 'Madu lebah tanpa sengat',
        storageLocation: 'Suhu Ruang Sejuk',
        suitableFor: 'Konsumsi Harian',
        honeyAttribute: {
          beeSpecies: 'Heterotrigona itama',
          nectarSource: 'Bunga Kaliandra',
          color: 'cokelat',
          taste: 'asam_segar',
          packageVolumeMl: 250,
          packageType: 'botol_kaca',
          originLocation: 'Gunungkidul',
          harvestDate: '2026-10-01',
          expiryDate: '2028-10-01',
          halalStatus: true,
        },
      }),
    })
    assert.equal(honeyCreate.status, 201)
    const honeyJson = await honeyCreate.json()
    assert.equal(honeyJson.data.storageLocation, 'Suhu Ruang Sejuk')
    assert.equal(honeyJson.data.suitableFor, 'Konsumsi Harian')
    assert.deepEqual(honeyJson.data.images, ['https://example.com/madu-kaliandra.jpg'])

    // Clearing all product photos on update must be rejected
    const clearPhotoRes = await fetch(`${baseUrl}/api/v1/products/${honeyJson.data.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        image: null,
        images: [],
      }),
    })
    assert.equal(clearPhotoRes.status, 400)

    const honeyUpdate = await fetch(`${baseUrl}/api/v1/products/${honeyJson.data.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        storageLocation: 'Lemari Pendingin / Suhu Ruang',
        suitableFor: 'Konsumsi Harian & Hampers',
      }),
    })
    assert.equal(honeyUpdate.status, 200)
    const updatedHoneyJson = await honeyUpdate.json()
    assert.equal(updatedHoneyJson.data.storageLocation, 'Lemari Pendingin / Suhu Ruang')
    assert.equal(updatedHoneyJson.data.suitableFor, 'Konsumsi Harian & Hampers')

    // Filter Anggrek by flowerColor=putih & careDifficulty=pemula
    const filteredOrchid = await fetch(
      `${baseUrl}/api/v1/public/products?categorySlug=anggrek&flowerColor=putih&careDifficulty=pemula`,
    )
    const filteredOrchidJson = await filteredOrchid.json()
    assert.equal(filteredOrchidJson.data.items.length, 1)
    assert.equal(filteredOrchidJson.data.items[0].name, 'Anggrek Bulan Putih')

    // Filter Madu by nectarSource=Kaliandra & packageVolumeMl=250
    const filteredHoney = await fetch(
      `${baseUrl}/api/v1/public/products?categorySlug=madu-lanceng&nectarSource=Kaliandra&packageVolumeMl=250`,
    )
    const filteredHoneyJson = await filteredHoney.json()
    assert.equal(filteredHoneyJson.data.items.length, 1)
    assert.equal(filteredHoneyJson.data.items[0].honeyAttribute.beeSpecies, 'Heterotrigona itama')
  })
})
