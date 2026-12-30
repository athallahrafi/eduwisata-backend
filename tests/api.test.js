import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import sharp from 'sharp'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import { BUCKETS, deleteObject } from '../src/storage/index.js'
import { installInMemoryApiPrisma } from './helpers/inMemoryPrisma.js'

const isPostgresTcpReachable = (rawDatabaseUrl, timeoutMs = 300) =>
  new Promise((resolve) => {
    let parsed
    try {
      parsed = new URL(rawDatabaseUrl)
    } catch {
      resolve(false)
      return
    }
    const host = parsed.hostname || '127.0.0.1'
    const port = Number(parsed.port || 5432)
    const socket = net.createConnection({ host, port })
    const finish = (ok) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
    socket.once('timeout', () => finish(false))
  })

let server
let baseUrl
let adminToken
let createdCategoryId
let replacementCategoryId
let createdProductId
let createdArticleId
let uploadedKey
let uploadedAssetId
let createdEditorId
let createdMessageIds = []
let restoreMockPrisma = null

before(async () => {
  if (process.env.TEST_REQUIRE_REAL_DB !== 'true') {
    const dbReachable = await isPostgresTcpReachable(env.DATABASE_URL)
    if (!dbReachable) {
      restoreMockPrisma = await installInMemoryApiPrisma(prisma)
    }
  }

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
  if (createdMessageIds.length > 0) {
    await prisma.message.deleteMany({ where: { id: { in: createdMessageIds } } })
  }
  if (createdEditorId) {
    await prisma.user.deleteMany({ where: { id: createdEditorId } })
  }
  if (createdArticleId) {
    await prisma.article.deleteMany({ where: { id: createdArticleId } })
  }
  if (createdProductId) {
    await prisma.product.deleteMany({ where: { id: createdProductId } })
    await prisma.notification.deleteMany({ where: { entityId: createdProductId } })
  }
  if (createdCategoryId) {
    await prisma.category.deleteMany({ where: { id: createdCategoryId } })
  }
  if (replacementCategoryId) {
    await prisma.category.deleteMany({ where: { id: replacementCategoryId } })
  }
  if (uploadedAssetId) {
    await prisma.fileAsset.deleteMany({ where: { id: uploadedAssetId } })
  }
  if (uploadedKey) {
    await deleteObject({ visibility: 'PUBLIC', key: uploadedKey }).catch(() => {})
  }
  if (env.STORAGE_DRIVER === 'local' && env.STORAGE_LOCAL_ROOT === 'storage-test') {
    await fs.rm(path.resolve(process.cwd(), 'storage-test'), { recursive: true, force: true }).catch(() => {})
  }
  await new Promise((resolve) => server.close(resolve))
  if (restoreMockPrisma) {
    restoreMockPrisma()
  } else {
    await prisma.$disconnect()
  }
})

describe('Eduwisata Belik Ayu RESTful API', () => {
  it('GET /api/v1/health returns Google JSON response with PostgreSQL status UP', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`)
    const json = await res.json()

    assert.equal(res.status, 200)
    assert.equal(json.apiVersion, '1.0')
    assert.equal(json.context, 'eduwisata.system.health')
    assert.equal(json.data.status, 'UP')
    assert.equal(json.data.database, 'PostgreSQL Connected')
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
        email: process.env.SEED_ADMIN_EMAIL || 'admin@eduwisata.id',
        password: process.env.SEED_ADMIN_PASSWORD || 'AdminEduwisata#2026',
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
        image: 'https://example.com/produk-uji-relasi.webp',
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
    const getProdRes = await fetch(`${baseUrl}/api/v1/products/${createdProductId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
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

  it('POST /api/v1/uploads/image rejects SVG (415), stores WebP image, records FileAsset, and serves it', async () => {
    const svgForm = new FormData()
    const svgBlob = new Blob(
      ['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'],
      { type: 'image/svg+xml' },
    )
    svgForm.append('image', svgBlob, 'rejected-upload.svg')
    const svgRes = await fetch(`${baseUrl}/api/v1/uploads/image?entity=products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: svgForm,
    })
    assert.equal(svgRes.status, 415)

    const pngBuffer = await sharp({
      create: { width: 24, height: 24, channels: 3, background: { r: 30, g: 150, b: 80 } },
    })
      .png()
      .toBuffer()

    const form = new FormData()
    form.append('image', new Blob([pngBuffer], { type: 'image/png' }), 'test-upload.png')

    const uploadRes = await fetch(`${baseUrl}/api/v1/uploads/image?entity=products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: form,
    })
    const uploadJson = await uploadRes.json()
    if (uploadJson?.data?.key) {
      uploadedKey = uploadJson.data.key
    }
    if (uploadJson?.data?.assetId) {
      uploadedAssetId = uploadJson.data.assetId
    }
    assert.equal(uploadRes.status, 201)
    assert.equal(uploadJson.data.bucket, BUCKETS.PUBLIC)
    assert.equal(uploadJson.data.mimeType, 'image/webp')
    assert.ok(uploadJson.data.key.startsWith('products/'))

    const fetchUrl = uploadJson.data.url.startsWith('http')
      ? uploadJson.data.url
      : `${baseUrl}${uploadJson.data.path}`
    const staticRes = await fetch(fetchUrl)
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
    assert.equal(dashJson.data.counts.categories.total, 2)
    assert.ok(landingJson.data.categories.some((c) => c.slug === 'anggrek'))
    assert.ok(landingJson.data.categories.some((c) => c.slug === 'madu-lanceng'))
    assert.ok(dashJson.data.counts.products.total >= 5)
    assert.ok(dashJson.data.counts.users.total >= 1)
    assert.ok(dashJson.data.counts.users.online >= 1)
  })

  it('User profile, avatar, online/logout status, admin management, notifications, and messaging work', async () => {
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    }

    // 1. Public register is disabled (404); Admin creates second user (EDITOR) via /api/v1/users
    const testEmail = `editor.test.${Date.now()}@eduwisata.id`
    const pubRegRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Editor Publik',
        email: testEmail,
        password: 'Password#1234',
      }),
    })
    assert.equal(pubRegRes.status, 404)

    const createRes = await fetch(`${baseUrl}/api/v1/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        name: 'Editor Uji',
        email: testEmail,
        password: 'Password#1234',
        role: 'EDITOR',
      }),
    })
    const createJson = await createRes.json()
    assert.equal(createRes.status, 201)
    createdEditorId = createJson.data.id
    assert.equal(createJson.data.role, 'EDITOR')

    const editorLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        password: 'Password#1234',
      }),
    })
    const editorLoginJson = await editorLoginRes.json()
    assert.equal(editorLoginRes.status, 200)
    const editorToken = editorLoginJson.data.accessToken
    assert.equal(editorLoginJson.data.user.isCurrentlyOnline, true)

    // 2. Editor updates profile & avatar
    const editorHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${editorToken}`,
    }
    const profRes = await fetch(`${baseUrl}/api/v1/auth/profile`, {
      method: 'PUT',
      headers: editorHeaders,
      body: JSON.stringify({
        name: 'Editor Uji Diperbarui',
        avatar: 'http://localhost:5000/uploads/avatar-test.png',
      }),
    })
    const profJson = await profRes.json()
    assert.equal(profRes.status, 200)
    assert.equal(profJson.data.name, 'Editor Uji Diperbarui')
    assert.equal(profJson.data.avatar, 'http://localhost:5000/uploads/avatar-test.png')

    // 3. Editor creates a product -> createdByName & notification created
    const prodRes = await fetch(`${baseUrl}/api/v1/products`, {
      method: 'POST',
      headers: editorHeaders,
      body: JSON.stringify({
        name: 'Produk Audit Test',
        price: 25000,
        status: 'ACTIVE',
        image: 'https://example.com/produk-audit-test.webp',
      }),
    })
    const prodJson = await prodRes.json()
    assert.equal(prodRes.status, 201)
    createdProductId = prodJson.data.id
    assert.equal(prodJson.data.createdByName, 'Editor Uji Diperbarui')

    // Admin updates product -> updatedByName tracked
    const updProdRes = await fetch(`${baseUrl}/api/v1/products/${createdProductId}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ price: 30000 }),
    })
    const updProdJson = await updProdRes.json()
    assert.equal(updProdRes.status, 200)
    assert.equal(updProdJson.data.createdByName, 'Editor Uji Diperbarui')
    assert.equal(updProdJson.data.updatedByName, 'Admin Eduwisata Belik Ayu')

    // Admin soft-deletes product -> deletedByName tracked & visible in onlyDeleted=true
    const delProdRes = await fetch(`${baseUrl}/api/v1/products/${createdProductId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    })
    const delProdJson = await delProdRes.json()
    assert.equal(delProdRes.status, 200)
    assert.equal(delProdJson.data.deletedByName, 'Admin Eduwisata Belik Ayu')

    const deletedListRes = await fetch(`${baseUrl}/api/v1/products?onlyDeleted=true`, {
      headers: adminHeaders,
    })
    const deletedListJson = await deletedListRes.json()
    assert.equal(deletedListRes.status, 200)
    const deletedItem = deletedListJson.data.items.find((p) => p.id === createdProductId)
    assert.ok(deletedItem)
    assert.equal(deletedItem.deletedByName, 'Admin Eduwisata Belik Ayu')

    // 4. Notifications list includes activity and mark-all-read works
    const notifRes = await fetch(`${baseUrl}/api/v1/notifications`, {
      headers: adminHeaders,
    })
    const notifJson = await notifRes.json()
    assert.equal(notifRes.status, 200)
    assert.ok(notifJson.data.items.length >= 3)
    assert.ok(notifJson.data.items.some((n) => n.entityTitle === 'Produk Audit Test'))

    const readAllRes = await fetch(`${baseUrl}/api/v1/notifications/read-all`, {
      method: 'PATCH',
      headers: adminHeaders,
    })
    assert.equal(readAllRes.status, 200)

    // 5. Messaging between editor and admin
    const msgRes = await fetch(`${baseUrl}/api/v1/messages`, {
      method: 'POST',
      headers: editorHeaders,
      body: JSON.stringify({
        recipientId: updProdJson.data.updatedById,
        subject: 'Halo Admin',
        body: 'Mohon cek produk baru.',
      }),
    })
    const msgJson = await msgRes.json()
    assert.equal(msgRes.status, 201)
    createdMessageIds.push(msgJson.data.id)

    const inboxRes = await fetch(`${baseUrl}/api/v1/messages?box=inbox`, {
      headers: adminHeaders,
    })
    const inboxJson = await inboxRes.json()
    assert.equal(inboxRes.status, 200)
    assert.ok(inboxJson.data.items.some((m) => m.id === msgJson.data.id))

    // 6. Editor cannot perform admin actions while active (403)
    const forbiddenRes = await fetch(`${baseUrl}/api/v1/users/${createdEditorId}`, {
      method: 'PUT',
      headers: editorHeaders,
      body: JSON.stringify({ role: 'ADMIN' }),
    })
    assert.equal(forbiddenRes.status, 403)

    // 7. Editor logs out -> isCurrentlyOnline becomes false and old JWT is revoked (401)
    const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: editorHeaders,
    })
    assert.equal(logoutRes.status, 200)

    const postLogoutRes = await fetch(`${baseUrl}/api/v1/users/${createdEditorId}`, {
      method: 'PUT',
      headers: editorHeaders,
      body: JSON.stringify({ role: 'ADMIN' }),
    })
    assert.equal(postLogoutRes.status, 401)

    const usersRes = await fetch(`${baseUrl}/api/v1/users`, {
      headers: adminHeaders,
    })
    const usersJson = await usersRes.json()
    assert.equal(usersRes.status, 200)
    const editorUser = usersJson.data.items.find((u) => u.id === createdEditorId)
    assert.ok(editorUser)
    assert.equal(editorUser.isCurrentlyOnline, false)
    assert.ok(editorUser.lastActiveAt)

    // 8. Admin can change role, reset password, and delete user

    const roleRes = await fetch(`${baseUrl}/api/v1/users/${createdEditorId}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ role: 'ADMIN' }),
    })
    const roleJson = await roleRes.json()
    assert.equal(roleRes.status, 200)
    assert.equal(roleJson.data.role, 'ADMIN')

    const resetRes = await fetch(`${baseUrl}/api/v1/users/${createdEditorId}/reset-password`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ newPassword: 'NewPassword#1234' }),
    })
    assert.equal(resetRes.status, 200)

    const delUserRes = await fetch(`${baseUrl}/api/v1/users/${createdEditorId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    })
    assert.equal(delUserRes.status, 200)
    createdEditorId = null
  })
})
