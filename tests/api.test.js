import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import app from '../src/app.js'
import { prisma } from '../src/config/prisma.js'

let server
let baseUrl
let adminToken
let createdCategoryId
let replacementCategoryId
let createdProductId
let createdArticleId
let uploadedFilename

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
  // Clean up any leftover test records safely
  if (createdArticleId) {
    await prisma.article.deleteMany({ where: { id: createdArticleId } })
  }
  if (createdProductId) {
    await prisma.product.deleteMany({ where: { id: createdProductId } })
  }
  if (createdCategoryId) {
    await prisma.category.deleteMany({ where: { id: createdCategoryId } })
  }
  if (replacementCategoryId) {
    await prisma.category.deleteMany({ where: { id: replacementCategoryId } })
  }
  if (uploadedFilename) {
    const filePath = path.resolve(process.cwd(), 'uploads', uploadedFilename)
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath)
    }
  }
  await new Promise((resolve) => server.close(resolve))
  await prisma.$disconnect()
})

describe('Eduwisata Belik Ayu RESTful API', () => {
  it('GET /api/v1/health returns Google JSON response with MySQL status UP', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`)
    const json = await res.json()

    assert.equal(res.status, 200)
    assert.equal(json.apiVersion, '1.0')
    assert.equal(json.context, 'eduwisata.system.health')
    assert.equal(json.data.status, 'UP')
    assert.equal(json.data.database, 'MySQL Connected')
  })

  it('GET /api-docs.json & /api-docs/ serve valid OpenAPI 3.0.3 Swagger documentation', async () => {
    const specRes = await fetch(`${baseUrl}/api-docs.json`)
    const spec = await specRes.json()
    assert.equal(specRes.status, 200)
    assert.equal(spec.openapi, '3.0.3')
    assert.ok(spec.paths['/api/v1/products'])
    assert.ok(spec.paths['/api/v1/categories'])
    assert.ok(spec.paths['/api/v1/articles'])
    assert.ok(spec.paths['/api/v1/public/landing'])

    const uiRes = await fetch(`${baseUrl}/api-docs/`)
    assert.equal(uiRes.status, 200)
  })

  it('POST /api/v1/categories without token returns 401 UNAUTHENTICATED in Google format', async () => {
    const res = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unauthorized Test' }),
    })
    const json = await res.json()

    assert.equal(res.status, 401)
    assert.equal(json.apiVersion, '1.0')
    assert.equal(json.error.code, 401)
    assert.equal(json.error.status, 'UNAUTHENTICATED')
  })

  it('POST /api/v1/auth/login authenticates seeded admin and GET /api/v1/auth/me returns profile', async () => {
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@eduwisata.id',
        password: 'admin123',
      }),
    })
    const loginJson = await loginRes.json()
    assert.equal(loginRes.status, 200)
    assert.equal(loginJson.data.tokenType, 'Bearer')
    assert.ok(loginJson.data.accessToken)
    adminToken = loginJson.data.accessToken

    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    const meJson = await meRes.json()
    assert.equal(meRes.status, 200)
    assert.equal(meJson.data.email, 'admin@eduwisata.id')
    assert.equal(meJson.data.role, 'ADMIN')
  })

  it('Validation errors follow Google INVALID_ARGUMENT schema', async () => {
    const res = await fetch(`${baseUrl}/api/v1/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ price: -100 }),
    })
    const json = await res.json()

    assert.equal(res.status, 400)
    assert.equal(json.error.code, 400)
    assert.equal(json.error.status, 'INVALID_ARGUMENT')
    assert.ok(Array.isArray(json.error.errors))
    assert.ok(json.error.errors.length >= 1)
    assert.equal(json.error.errors[0].domain, 'validation')
  })

  it('Category CRUD + safe product reassignment on delete', async () => {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    }

    // Create two categories
    const createRes = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Kategori Uji Coba',
        color: 'info',
        description: 'Deskripsi uji coba',
      }),
    })
    const createJson = await createRes.json()
    assert.equal(createRes.status, 201)
    assert.equal(createJson.data.slug, 'kategori-uji-coba')
    createdCategoryId = createJson.data.id

    const replRes = await fetch(`${baseUrl}/api/v1/categories`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Kategori Pengganti Uji',
        color: 'success',
      }),
    })
    const replJson = await replRes.json()
    assert.equal(replRes.status, 201)
    replacementCategoryId = replJson.data.id

    // Update category
    const updateRes = await fetch(`${baseUrl}/api/v1/categories/${createdCategoryId}`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ name: 'Kategori Uji Diubah', color: 'warning' }),
    })
    const updateJson = await updateRes.json()
    assert.equal(updateRes.status, 200)
    assert.equal(updateJson.data.name, 'Kategori Uji Diubah')
    assert.equal(updateJson.data.slug, 'kategori-uji-diubah')

    // Create product inside createdCategoryId
    const prodRes = await fetch(`${baseUrl}/api/v1/products`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: 'Produk Uji Relasi',
        categoryId: createdCategoryId,
        price: 35000,
        unit: 'paket',
        stock: 15,
        status: 'ACTIVE',
        featured: true,
        shortDescription: 'Produk singkat uji coba',
      }),
    })
    const prodJson = await prodRes.json()
    assert.equal(prodRes.status, 201)
    createdProductId = prodJson.data.id

    // Delete createdCategoryId with reassignment to replacementCategoryId
    const delCatRes = await fetch(
      `${baseUrl}/api/v1/categories/${createdCategoryId}?replacementCategoryId=${replacementCategoryId}`,
      { method: 'DELETE', headers: authHeaders },
    )
    const delCatJson = await delCatRes.json()
    assert.equal(delCatRes.status, 200)
    assert.equal(delCatJson.data.deleted, true)
    assert.equal(delCatJson.data.reassignedTo, replacementCategoryId)
    createdCategoryId = null

    // Verify product now points to replacementCategoryId
    const getProdRes = await fetch(`${baseUrl}/api/v1/products/${createdProductId}`)
    const getProdJson = await getProdRes.json()
    assert.equal(getProdRes.status, 200)
    assert.equal(getProdJson.data.categoryId, replacementCategoryId)
  })

  it('Product update, status patch, and public visibility filtering', async () => {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    }

    // Verify active product appears on public products endpoint
    const pubBefore = await fetch(`${baseUrl}/api/v1/public/products/produk-uji-relasi`)
    assert.equal(pubBefore.status, 200)

    // Switch product to DRAFT
    const patchRes = await fetch(`${baseUrl}/api/v1/products/${createdProductId}/status`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ status: 'DRAFT', featured: false }),
    })
    const patchJson = await patchRes.json()
    assert.equal(patchRes.status, 200)
    assert.equal(patchJson.data.status, 'DRAFT')
    assert.equal(patchJson.data.featured, false)

    // Draft product must NOT appear on public slug endpoint
    const pubAfter = await fetch(`${baseUrl}/api/v1/public/products/produk-uji-relasi`)
    const pubAfterJson = await pubAfter.json()
    assert.equal(pubAfter.status, 404)
    assert.equal(pubAfterJson.error.status, 'NOT_FOUND')

    // Cleanup product & replacement category
    const delProd = await fetch(`${baseUrl}/api/v1/products/${createdProductId}`, {
      method: 'DELETE',
      headers: authHeaders,
    })
    assert.equal(delProd.status, 200)
    createdProductId = null

    const delReplCat = await fetch(`${baseUrl}/api/v1/categories/${replacementCategoryId}`, {
      method: 'DELETE',
      headers: authHeaders,
    })
    assert.equal(delReplCat.status, 200)
    replacementCategoryId = null
  })

  it('Article CRUD, draft/published toggle, and public landing feed', async () => {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    }

    const createArt = await fetch(`${baseUrl}/api/v1/articles`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Artikel Uji Integrasi',
        content: '<h2>Judul</h2><p>Isi artikel uji integrasi.</p>',
        topic: 'Edukasi',
        tags: ['uji', 'api'],
        status: 'DRAFT',
      }),
    })
    const createArtJson = await createArt.json()
    assert.equal(createArt.status, 201)
    assert.equal(createArtJson.data.status, 'DRAFT')
    createdArticleId = createArtJson.data.id

    // Draft article is hidden from public
    const hiddenRes = await fetch(`${baseUrl}/api/v1/public/articles/artikel-uji-integrasi`)
    assert.equal(hiddenRes.status, 404)

    // Publish article
    const pubRes = await fetch(`${baseUrl}/api/v1/articles/${createdArticleId}/status`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ status: 'PUBLISHED' }),
    })
    const pubJson = await pubRes.json()
    assert.equal(pubRes.status, 200)
    assert.equal(pubJson.data.status, 'PUBLISHED')

    // Published article is now accessible via public slug
    const visibleRes = await fetch(`${baseUrl}/api/v1/public/articles/artikel-uji-integrasi`)
    const visibleJson = await visibleRes.json()
    assert.equal(visibleRes.status, 200)
    assert.equal(visibleJson.data.title, 'Artikel Uji Integrasi')

    // Delete test article
    const delArt = await fetch(`${baseUrl}/api/v1/articles/${createdArticleId}`, {
      method: 'DELETE',
      headers: authHeaders,
    })
    assert.equal(delArt.status, 200)
    createdArticleId = null
  })

  it('POST /api/v1/uploads/image stores SVG image and serves it statically', async () => {
    const form = new FormData()
    const svgBlob = new Blob(
      ['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'],
      { type: 'image/svg+xml' },
    )
    form.append('image', svgBlob, 'test-upload.svg')

    const uploadRes = await fetch(`${baseUrl}/api/v1/uploads/image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: form,
    })
    const uploadJson = await uploadRes.json()
    assert.equal(uploadRes.status, 201)
    assert.ok(uploadJson.data.url.includes('/uploads/'))
    uploadedFilename = uploadJson.data.filename

    const staticRes = await fetch(`${baseUrl}/uploads/${uploadedFilename}`)
    assert.equal(staticRes.status, 200)
  })

  it('GET /api/v1/public/landing and /api/v1/dashboard/summary return complete CMS payloads', async () => {
    const landingRes = await fetch(`${baseUrl}/api/v1/public/landing`)
    const landingJson = await landingRes.json()
    assert.equal(landingRes.status, 200)
    assert.equal(landingJson.data.kind, 'eduwisata#landingContent')
    assert.ok(Array.isArray(landingJson.data.categories))
    assert.ok(Array.isArray(landingJson.data.latestProducts))
    assert.ok(Array.isArray(landingJson.data.latestArticles))
    assert.ok(landingJson.data.latestArticles.every((a) => a.status === 'PUBLISHED'))

    const dashRes = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    const dashJson = await dashRes.json()
    assert.equal(dashRes.status, 200)
    assert.equal(dashJson.data.kind, 'eduwisata#dashboardSummary')
    assert.equal(dashJson.data.counts.categories.total, 4)
  })
})
