import 'dotenv/config'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'
import { createClient } from '@supabase/supabase-js'

const DRY_RUN = process.argv.includes('--dry-run')
const CONCURRENCY_ARG = process.argv.find((arg) => arg.startsWith('--concurrency='))
const CONCURRENCY = Math.min(Math.max(Number(CONCURRENCY_ARG?.split('=')[1]) || 5, 1), 12)

const STORAGE_ROOT = path.resolve(process.cwd(), process.env.STORAGE_LOCAL_ROOT || 'storage')
const PUBLIC_MEDIA_BASE_URL = (process.env.PUBLIC_MEDIA_BASE_URL || '').trim().replace(/\/+$/, '')
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim()
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
const PUBLIC_BUCKET = (process.env.STORAGE_BUCKET_PUBLIC || 'media-public').trim()
const PRIVATE_BUCKET = (process.env.STORAGE_BUCKET_PRIVATE || 'docs-private').trim()

if (!DRY_RUN && !PUBLIC_MEDIA_BASE_URL) {
  console.error('PUBLIC_MEDIA_BASE_URL wajib diisi saat menjalankan migrasi ke VPS (tanpa --dry-run).')
  process.exit(1)
}

const supabase =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null

const prisma = new PrismaClient()
const SUPABASE_PUBLIC_URL_REGEX =
  /^https?:\/\/[^/]+\.supabase\.(?:co|com)\/storage\/v1\/object\/public\/([^/?#]+)\/([^?#]+)$/i

const migratedCache = new Map()
const log = []

function parseSupabasePublicUrl(rawValue) {
  if (typeof rawValue !== 'string') return null
  const trimmed = rawValue.trim()
  const match = trimmed.match(SUPABASE_PUBLIC_URL_REGEX)
  if (!match) return null
  const bucket = decodeURIComponent(match[1])
  const key = decodeURIComponent(match[2]).replace(/^\/+/, '')
  if (!key || key.includes('..')) return null
  return { bucket, key, raw: trimmed }
}

function resolveLocalTarget(visibility, key) {
  const base = path.resolve(STORAGE_ROOT, visibility === 'PRIVATE' ? 'private' : 'public')
  const full = path.resolve(base, key)
  if (!full.startsWith(base + path.sep)) {
    throw new Error(`Path traversal terdeteksi untuk key "${key}"`)
  }
  return full
}

async function downloadObject({ bucket, key, rawUrl, visibility = 'PUBLIC' }) {
  if (visibility === 'PUBLIC' && rawUrl) {
    const res = await fetch(rawUrl)
    if (res.ok) {
      return Buffer.from(await res.arrayBuffer())
    }
  }
  if (!supabase) {
    throw new Error(
      `Gagal mengunduh "${bucket}/${key}" secara publik dan kredensial SUPABASE_* tidak tersedia.`,
    )
  }
  const { data, error } = await supabase.storage.from(bucket).download(key)
  if (error || !data) {
    throw new Error(`Gagal download Supabase Storage "${bucket}/${key}": ${error?.message || 'empty'}`)
  }
  return Buffer.from(await data.arrayBuffer())
}

async function ensureDownloaded({ bucket, key, rawUrl, visibility = 'PUBLIC', expectedSha256 }) {
  const cacheId = `${visibility}:${bucket}:${key}`
  if (migratedCache.has(cacheId)) {
    return migratedCache.get(cacheId)
  }

  const nextUrl =
    visibility === 'PUBLIC'
      ? `${PUBLIC_MEDIA_BASE_URL || 'https://media.example.id'}/${key}`
      : null

  if (DRY_RUN) {
    migratedCache.set(cacheId, nextUrl)
    return nextUrl
  }

  const targetPath = resolveLocalTarget(visibility, key)
  const buffer = await downloadObject({ bucket, key, rawUrl, visibility })
  const actualSha = crypto.createHash('sha256').update(buffer).digest('hex')
  if (expectedSha256 && actualSha !== expectedSha256) {
    log.push({
      type: 'sha256_mismatch',
      bucket,
      key,
      expectedSha256,
      actualSha,
      ok: false,
    })
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true })
  await fs.writeFile(targetPath, buffer, { mode: visibility === 'PRIVATE' ? 0o640 : 0o644 })
  migratedCache.set(cacheId, nextUrl)
  return nextUrl
}

async function runWithConcurrency(items, workerFn) {
  const queue = [...items]
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (queue.length > 0) {
      const next = queue.shift()
      await workerFn(next)
    }
  })
  await Promise.all(workers)
}

async function rewriteUrlValue({ model, id, field, rawValue, shaByKey }) {
  const parsed = parseSupabasePublicUrl(rawValue)
  if (!parsed) return rawValue

  try {
    const newUrl = await ensureDownloaded({
      bucket: parsed.bucket,
      key: parsed.key,
      rawUrl: parsed.raw,
      visibility: 'PUBLIC',
      expectedSha256: shaByKey.get(`${parsed.bucket}:${parsed.key}`),
    })
    log.push({ model, id, field, old: parsed.raw, newUrl, key: parsed.key, ok: true })
    return newUrl
  } catch (err) {
    log.push({ model, id, field, old: parsed.raw, key: parsed.key, ok: false, error: err.message })
    return rawValue
  }
}

async function countRemainingSupabaseUrls() {
  const hits = []
  const check = (model, id, field, val) => {
    if (typeof val === 'string' && /supabase\.(?:co|com)/i.test(val)) {
      hits.push({ model, id, field, value: val })
    }
  }

  for (const p of await prisma.product.findMany({ select: { id: true, image: true, images: true } })) {
    check('Product', p.id, 'image', p.image)
    if (Array.isArray(p.images)) {
      p.images.forEach((u, i) => check('Product', p.id, `images[${i}]`, u))
    }
  }
  for (const a of await prisma.article.findMany({ select: { id: true, coverImage: true } })) {
    check('Article', a.id, 'coverImage', a.coverImage)
  }
  for (const t of await prisma.testimonial.findMany({ select: { id: true, coverImage: true } })) {
    check('Testimonial', t.id, 'coverImage', t.coverImage)
  }
  for (const u of await prisma.user.findMany({ select: { id: true, avatar: true } })) {
    check('User', u.id, 'avatar', u.avatar)
  }
  for (const key of ['carousel_slides', 'page_covers', 'partners']) {
    const row = await prisma.siteSetting.findUnique({ where: { key } })
    if (!row?.value) continue
    const serialized = JSON.stringify(row.value)
    if (/supabase\.(?:co|com)/i.test(serialized)) {
      hits.push({ model: 'SiteSetting', id: key, field: 'value' })
    }
  }
  return hits
}

try {
  const assets = await prisma.fileAsset.findMany()
  const shaByKey = new Map(assets.map((a) => [`${a.bucket}:${a.key}`, a.sha256]))

  // 1. Unduh seluruh aset PRIVATE dari docs-private & aset PUBLIC yang tercatat di file_assets
  await runWithConcurrency(assets, async (asset) => {
    try {
      const visibility = asset.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC'
      const rawUrl =
        visibility === 'PUBLIC' && SUPABASE_URL
          ? `${SUPABASE_URL.replace(/\/+$/, '')}/storage/v1/object/public/${encodeURIComponent(asset.bucket)}/${asset.key}`
          : ''
      await ensureDownloaded({
        bucket: asset.bucket,
        key: asset.key,
        rawUrl,
        visibility,
        expectedSha256: asset.sha256,
      })
      log.push({ model: 'FileAsset', id: asset.id, bucket: asset.bucket, key: asset.key, visibility, ok: true })
    } catch (err) {
      log.push({
        model: 'FileAsset',
        id: asset.id,
        bucket: asset.bucket,
        key: asset.key,
        ok: false,
        error: err.message,
      })
    }
  })

  // 2. Rewrite URL pada Product, Article, Testimonial, User, dan SiteSetting
  const products = await prisma.product.findMany({ select: { id: true, image: true, images: true } })
  for (const p of products) {
    const nextImage = await rewriteUrlValue({
      model: 'Product',
      id: p.id,
      field: 'image',
      rawValue: p.image,
      shaByKey,
    })
    const nextImages = Array.isArray(p.images)
      ? await Promise.all(
          p.images.map((u, idx) =>
            rewriteUrlValue({ model: 'Product', id: p.id, field: `images[${idx}]`, rawValue: u, shaByKey }),
          ),
        )
      : p.images
    if (!DRY_RUN && (nextImage !== p.image || JSON.stringify(nextImages) !== JSON.stringify(p.images))) {
      await prisma.product.update({ where: { id: p.id }, data: { image: nextImage, images: nextImages } })
    }
  }

  for (const a of await prisma.article.findMany({ select: { id: true, coverImage: true } })) {
    const next = await rewriteUrlValue({
      model: 'Article',
      id: a.id,
      field: 'coverImage',
      rawValue: a.coverImage,
      shaByKey,
    })
    if (!DRY_RUN && next !== a.coverImage) {
      await prisma.article.update({ where: { id: a.id }, data: { coverImage: next } })
    }
  }

  for (const t of await prisma.testimonial.findMany({ select: { id: true, coverImage: true } })) {
    const next = await rewriteUrlValue({
      model: 'Testimonial',
      id: t.id,
      field: 'coverImage',
      rawValue: t.coverImage,
      shaByKey,
    })
    if (!DRY_RUN && next !== t.coverImage) {
      await prisma.testimonial.update({ where: { id: t.id }, data: { coverImage: next } })
    }
  }

  for (const u of await prisma.user.findMany({ select: { id: true, avatar: true } })) {
    const next = await rewriteUrlValue({
      model: 'User',
      id: u.id,
      field: 'avatar',
      rawValue: u.avatar,
      shaByKey,
    })
    if (!DRY_RUN && next !== u.avatar) {
      await prisma.user.update({ where: { id: u.id }, data: { avatar: next } })
    }
  }

  for (const key of ['carousel_slides', 'page_covers', 'partners']) {
    const row = await prisma.siteSetting.findUnique({ where: { key } })
    if (!row?.value || typeof row.value !== 'object') continue
    const cloned = structuredClone(row.value)

    if (key === 'carousel_slides' && Array.isArray(cloned.items)) {
      for (let i = 0; i < cloned.items.length; i += 1) {
        cloned.items[i].imageUrl = await rewriteUrlValue({
          model: 'SiteSetting',
          id: key,
          field: `items[${i}].imageUrl`,
          rawValue: cloned.items[i].imageUrl,
          shaByKey,
        })
      }
    } else if (key === 'page_covers') {
      for (const prop of Object.keys(cloned)) {
        cloned[prop] = await rewriteUrlValue({
          model: 'SiteSetting',
          id: key,
          field: prop,
          rawValue: cloned[prop],
          shaByKey,
        })
      }
    } else if (key === 'partners' && Array.isArray(cloned.items)) {
      for (let i = 0; i < cloned.items.length; i += 1) {
        cloned.items[i].logoUrl = await rewriteUrlValue({
          model: 'SiteSetting',
          id: key,
          field: `items[${i}].logoUrl`,
          rawValue: cloned.items[i].logoUrl,
          shaByKey,
        })
      }
    }

    if (!DRY_RUN && JSON.stringify(cloned) !== JSON.stringify(row.value)) {
      await prisma.siteSetting.update({ where: { key }, data: { value: cloned } })
    }
  }

  // 3. Audit akhir sisa URL supabase.co
  const remaining = DRY_RUN ? [] : await countRemainingSupabaseUrls()
  const report = {
    mode: DRY_RUN ? 'DRY-RUN' : 'RUN',
    storageRoot: STORAGE_ROOT,
    publicBucket: PUBLIC_BUCKET,
    privateBucket: PRIVATE_BUCKET,
    okCount: log.filter((item) => item.ok).length,
    failCount: log.filter((item) => !item.ok).length,
    remainingSupabaseUrls: remaining,
    entries: log,
  }

  const reportFile = `migrate-supabase-to-vps.${DRY_RUN ? 'dry' : 'run'}.log.json`
  await fs.writeFile(reportFile, JSON.stringify(report, null, 2))
  console.log(
    `Selesai (${report.mode}). OK=${report.okCount} GAGAL=${report.failCount} SISA_SUPABASE_URL=${remaining.length} -> ${reportFile}`,
  )
  if (report.failCount > 0 || remaining.length > 0) {
    process.exitCode = 1
  }
} finally {
  await prisma.$disconnect()
}
