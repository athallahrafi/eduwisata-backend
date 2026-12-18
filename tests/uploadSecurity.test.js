import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, describe, it } from 'node:test'
import jwt from 'jsonwebtoken'
import sharp from 'sharp'

import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/prisma.js'
import {
  BUCKETS,
  bucketOf,
  buildKey,
  deleteObject,
  localFilePath,
  publicUrl,
  signedUrl,
} from '../src/storage/index.js'
import { inspectFile } from '../src/storage/policy.js'

describe('Upload Security, Storage Policy, Magic Bytes & Health Probes', () => {
  const ip = '203.0.113.88'
  const createdKeys = []
  const fileAssets = new Map()
  let assetSeq = 1
  let shouldFailAssetCreate = false

  const users = new Map([
    [
      'usr_upload_admin',
      {
        id: 'usr_upload_admin',
        name: 'Upload Admin',
        email: 'upload-admin@eduwisata.id',
        role: 'ADMIN',
        avatar: null,
        isActive: true,
        isOnline: true,
        lastActiveAt: new Date(),
        tokenVersion: 0,
        activeSessionIp: ip,
      },
    ],
    [
      'usr_upload_editor',
      {
        id: 'usr_upload_editor',
        name: 'Upload Editor',
        email: 'upload-editor@eduwisata.id',
        role: 'EDITOR',
        avatar: null,
        isActive: true,
        isOnline: true,
        lastActiveAt: new Date(),
        tokenVersion: 0,
        activeSessionIp: ip,
      },
    ],
  ])

  const originals = {
    userFindUnique: prisma.user.findUnique,
    fileAssetCreate: prisma.fileAsset.create,
    queryRaw: prisma.$queryRaw,
  }

  let server
  let baseUrl
  let adminToken
  let editorToken
  let readyShouldFail = false

  before(async () => {
    prisma.user.findUnique = async ({ where }) => {
      if (where?.id) return users.get(where.id) || null
      if (where?.email) return [...users.values()].find((u) => u.email === where.email) || null
      return null
    }

    prisma.fileAsset.create = async ({ data }) => {
      if (shouldFailAssetCreate) {
        throw new Error('Simulated DB write failure during upload')
      }
      const row = {
        id: `ast_${assetSeq++}`,
        createdAt: new Date(),
        ...data,
      }
      fileAssets.set(row.id, row)
      return row
    }

    prisma.$queryRaw = async () => {
      if (readyShouldFail) {
        throw new Error('Simulated DB outage')
      }
      return [{ '?column?': 1 }]
    }

    adminToken = jwt.sign(
      { sub: 'usr_upload_admin', email: 'upload-admin@eduwisata.id', role: 'ADMIN', ver: 0, ip },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    )
    editorToken = jwt.sign(
      { sub: 'usr_upload_editor', email: 'upload-editor@eduwisata.id', role: 'EDITOR', ver: 0, ip },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    )

    server = app.listen(0)
    await new Promise((resolve) => server.once('listening', resolve))
    baseUrl = `http://127.0.0.1:${server.address().port}`
  })

  after(async () => {
    for (const key of createdKeys) {
      await deleteObject({ visibility: 'PUBLIC', key }).catch(() => {})
    }
    if (env.STORAGE_DRIVER === 'local' && env.STORAGE_LOCAL_ROOT === 'storage-test') {
      fs.rmSync(localFilePath('PUBLIC', 'products/probe.webp').replace(/\/public\/products\/probe\.webp$/, ''), {
        recursive: true,
        force: true,
      })
    }
    prisma.user.findUnique = originals.userFindUnique
    prisma.fileAsset.create = originals.fileAssetCreate
    prisma.$queryRaw = originals.queryRaw
    await new Promise((resolve) => server.close(resolve))
  })

  const uploadForm = async ({ token, entity = 'general', blob, filename, omitFile = false }) => {
    const form = new FormData()
    if (!omitFile) {
      form.append('image', blob, filename)
    }
    const headers = { 'X-Forwarded-For': ip }
    if (token) headers.Authorization = `Bearer ${token}`
    const query = entity ? `?entity=${encodeURIComponent(entity)}` : ''
    const res = await fetch(`${baseUrl}/api/v1/uploads/image${query}`, {
      method: 'POST',
      headers,
      body: form,
    })
    const json = await res.json().catch(() => null)
    return { status: res.status, json }
  }

  it('serves shallow /health ok and DB-backed /ready (200 healthy, 503 when DB fails)', async () => {
    const healthRes = await fetch(`${baseUrl}/health`)
    assert.equal(healthRes.status, 200)
    assert.equal(await healthRes.text(), 'ok')

    readyShouldFail = false
    const readyOk = await fetch(`${baseUrl}/ready`)
    assert.equal(readyOk.status, 200)
    assert.equal(await readyOk.text(), 'ready')

    readyShouldFail = true
    const readyFail = await fetch(`${baseUrl}/ready`)
    assert.equal(readyFail.status, 503)
    readyShouldFail = false
  })

  it('requires authentication on POST /api/v1/uploads/image (401)', async () => {
    const pngBuffer = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 20, g: 140, b: 90 } },
    })
      .png()
      .toBuffer()

    const unauth = await uploadForm({
      token: '',
      entity: 'products',
      blob: new Blob([pngBuffer], { type: 'image/png' }),
      filename: 'valid.png',
    })
    assert.equal(unauth.status, 401)
  })

  it('converts valid PNG to WebP, defeats path traversal filenames, records FileAsset, and serves /media with nosniff', async () => {
    const pngBuffer = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 40, g: 110, b: 200 } },
    })
      .png()
      .toBuffer()

    const res = await uploadForm({
      token: adminToken,
      entity: 'products',
      blob: new Blob([pngBuffer], { type: 'image/png' }),
      filename: '../../etc/passwd.png',
    })
    if (res.json?.data?.key) {
      createdKeys.push(res.json.data.key)
    }

    assert.equal(res.status, 201)
    assert.equal(res.json.apiVersion, env.API_VERSION)
    assert.equal(res.json.context, 'eduwisata.uploads.image')
    assert.equal(res.json.data.kind, 'eduwisata#uploadedFile')
    assert.equal(res.json.data.bucket, BUCKETS.PUBLIC)
    assert.equal(res.json.data.mimeType, 'image/webp')
    assert.match(res.json.data.key, /^products\/\d{4}\/\d{2}\/[0-9a-f-]+\.webp$/)
    assert.equal(res.json.data.key.includes('..'), false)
    if (env.STORAGE_DRIVER === 'supabase') {
      assert.ok(
        res.json.data.url.includes(`/storage/v1/object/public/${BUCKETS.PUBLIC}/products/`),
      )
    } else {
      assert.ok(res.json.data.url.includes('/media/products/'))
    }
    assert.ok(res.json.data.assetId)

    const savedAsset = fileAssets.get(res.json.data.assetId)
    assert.ok(savedAsset)
    assert.equal(savedAsset.bucket, BUCKETS.PUBLIC)
    assert.equal(savedAsset.ownerId, 'usr_upload_admin')
    assert.equal(savedAsset.visibility, 'PUBLIC')
    assert.equal(savedAsset.entity, 'products')
    assert.match(savedAsset.sha256, /^[0-9a-f]{64}$/)

    if (env.STORAGE_DRIVER === 'local') {
      const diskPath = localFilePath('PUBLIC', res.json.data.key)
      assert.equal(fs.existsSync(diskPath), true)
      const diskBuffer = fs.readFileSync(diskPath)
      const detectedMime = await inspectFile({ buffer: diskBuffer, size: diskBuffer.length }, 'image')
      assert.equal(detectedMime, 'image/webp')

      const staticRes = await fetch(`${baseUrl}/media/${res.json.data.key}`)
      assert.equal(staticRes.status, 200)
      assert.equal(staticRes.headers.get('x-content-type-options'), 'nosniff')
    }
  })

  it('rejects SVG, spoofed HTML-as-PNG, missing files, and oversized uploads', async () => {
    const svgRes = await uploadForm({
      token: adminToken,
      entity: 'products',
      blob: new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], {
        type: 'image/svg+xml',
      }),
      filename: 'xss.svg',
    })
    assert.equal(svgRes.status, 415)

    const spoofedRes = await uploadForm({
      token: adminToken,
      entity: 'products',
      blob: new Blob(['<html><body><script>alert(1)</script></body></html>'], { type: 'image/png' }),
      filename: 'spoof.png',
    })
    assert.equal(spoofedRes.status, 415)

    const missingRes = await uploadForm({
      token: adminToken,
      omitFile: true,
    })
    assert.equal(missingRes.status, 400)

    const maxBytes = Math.min(env.MAX_UPLOAD_SIZE_MB, 5) * 1024 * 1024
    const oversizedBuffer = Buffer.alloc(maxBytes + 1024, 0xff)
    const oversizedRes = await uploadForm({
      token: adminToken,
      entity: 'products',
      blob: new Blob([oversizedBuffer], { type: 'image/png' }),
      filename: 'huge.png',
    })
    assert.equal(oversizedRes.status, 413)
  })

  it('restricts admin-only upload entities for EDITOR while allowing articles/products', async () => {
    const pngBuffer = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 220, g: 90, b: 30 } },
    })
      .png()
      .toBuffer()

    for (const restrictedEntity of ['partners', 'testimonials', 'instagram']) {
      const denied = await uploadForm({
        token: editorToken,
        entity: restrictedEntity,
        blob: new Blob([pngBuffer], { type: 'image/png' }),
        filename: 'test.png',
      })
      assert.equal(denied.status, 403)
    }

    const allowed = await uploadForm({
      token: editorToken,
      entity: 'articles',
      blob: new Blob([pngBuffer], { type: 'image/png' }),
      filename: 'article-cover.png',
    })
    if (allowed.json?.data?.key) {
      createdKeys.push(allowed.json.data.key)
    }
    assert.equal(allowed.status, 201)
    assert.equal(allowed.json.data.bucket, BUCKETS.PUBLIC)
  })

  it('compensates by deleting written object if prisma.fileAsset.create fails', async () => {
    const pngBuffer = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 90, g: 20, b: 140 } },
    })
      .png()
      .toBuffer()

    const monthFolder = `${new Date().getUTCFullYear()}/${String(new Date().getUTCMonth() + 1).padStart(2, '0')}`
    const dir = localFilePath('PUBLIC', `covers/${monthFolder}/probe.webp`).replace(/\/probe\.webp$/, '')
    const beforeFiles =
      env.STORAGE_DRIVER === 'local' && fs.existsSync(dir) ? new Set(fs.readdirSync(dir)) : new Set()

    shouldFailAssetCreate = true
    const failed = await uploadForm({
      token: adminToken,
      entity: 'covers',
      blob: new Blob([pngBuffer], { type: 'image/png' }),
      filename: 'compensate.png',
    })
    shouldFailAssetCreate = false

    assert.equal(failed.status, 500)
    if (env.STORAGE_DRIVER === 'local') {
      const afterFiles = fs.existsSync(dir) ? new Set(fs.readdirSync(dir)) : new Set()
      assert.deepEqual([...afterFiles], [...beforeFiles])
    }
  })

  it('validates PRIVATE storage ownerId cuid format and rejects invalid keys', () => {
    const validPrivateKey = buildKey({
      visibility: 'PRIVATE',
      entity: 'reports',
      ownerId: 'cm1234567890abcdef',
      ext: 'pdf',
    })
    assert.match(validPrivateKey, /^reports\/cm1234567890abcdef\/\d{4}\/\d{2}\/[0-9a-f-]+\.pdf$/)

    assert.throws(() =>
      buildKey({ visibility: 'PRIVATE', entity: 'reports', ownerId: '../admin', ext: 'pdf' }),
    )
    assert.throws(() => buildKey({ visibility: 'PRIVATE', entity: 'reports', ownerId: '', ext: 'pdf' }))
    assert.throws(() => buildKey({ visibility: 'PUBLIC', entity: 'invalid_entity', ext: 'webp' }))
    assert.throws(() => buildKey({ visibility: 'PUBLIC', entity: 'products', ext: 'svg' }))
    assert.throws(() => buildKey({ visibility: 'public', entity: 'products', ext: 'webp' }))
    assert.throws(() => localFilePath('PUBLIC', '../../etc/passwd'))
    assert.throws(() => localFilePath('UNKNOWN', 'products/2026/12/a.webp'))
  })

  it('enforces PUBLIC vs PRIVATE bucket separation and builds driver-specific URLs accurately', async () => {
    assert.notEqual(BUCKETS.PUBLIC, BUCKETS.PRIVATE)
    assert.equal(bucketOf('PUBLIC'), BUCKETS.PUBLIC)
    assert.equal(bucketOf('PRIVATE'), BUCKETS.PRIVATE)
    assert.throws(() => bucketOf('public'))

    const origDriver = env.STORAGE_DRIVER
    const origBaseUrl = env.PUBLIC_MEDIA_BASE_URL
    const origSupaUrl = env.SUPABASE_URL
    const origSupaKey = env.SUPABASE_SERVICE_ROLE_KEY
    const origPrivBucket = env.STORAGE_BUCKET_PRIVATE

    try {
      env.STORAGE_DRIVER = 'local'
      env.PUBLIC_MEDIA_BASE_URL = ''
      assert.equal(
        publicUrl('products/2026/12/sample.webp', 'http://127.0.0.1:45555'),
        'http://127.0.0.1:45555/media/products/2026/12/sample.webp',
      )
      assert.equal(await signedUrl('reports/usr_1/2026/12/report.pdf', 60), null)

      env.PUBLIC_MEDIA_BASE_URL = 'https://cdn.eduwisata.id/media/'
      assert.equal(
        publicUrl('/products/2026/12/sample.webp'),
        'https://cdn.eduwisata.id/media/products/2026/12/sample.webp',
      )

      env.STORAGE_DRIVER = 'supabase'
      env.SUPABASE_URL = 'https://example-project.supabase.co'
      env.SUPABASE_SERVICE_ROLE_KEY = 'dummy-service-role-key-for-url-construction'
      assert.equal(
        publicUrl('products/2026/12/sample.webp'),
        `https://example-project.supabase.co/storage/v1/object/public/${BUCKETS.PUBLIC}/products/2026/12/sample.webp`,
      )

      // Collision guard if PUBLIC and PRIVATE buckets are forced equal at runtime
      env.STORAGE_BUCKET_PRIVATE = BUCKETS.PUBLIC
      assert.throws(() => bucketOf('PRIVATE'), /tidak boleh sama/)
    } finally {
      env.STORAGE_DRIVER = origDriver
      env.PUBLIC_MEDIA_BASE_URL = origBaseUrl
      env.SUPABASE_URL = origSupaUrl
      env.SUPABASE_SERVICE_ROLE_KEY = origSupaKey
      env.STORAGE_BUCKET_PRIVATE = origPrivBucket
    }
  })
})
