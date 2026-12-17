import 'dotenv/config'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'
import { normalizeImage } from '../src/storage/policy.js'
import { buildKey, publicUrl, putObject } from '../src/storage/index.js'

const DRY = process.argv.includes('--dry-run')
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads')
const prisma = new PrismaClient()
const migratedCache = new Map()
const log = []

function extractLocalUploadFilename(rawValue) {
  if (typeof rawValue !== 'string') return null
  const trimmed = rawValue.trim()
  const match = trimmed.match(/^(?:https?:\/\/[^/]+)?\/uploads\/([^/?#]+)$/i)
  return match ? path.basename(match[1]) : null
}

async function migrateSingleValue({ model, id, field, rawValue, entity }) {
  const filename = extractLocalUploadFilename(rawValue)
  if (!filename) return rawValue

  if (migratedCache.has(filename)) {
    const cachedUrl = migratedCache.get(filename)
    log.push({ model, id, field, old: rawValue, newUrl: cachedUrl, ok: true, reused: true })
    return cachedUrl
  }

  const src = path.resolve(UPLOAD_DIR, filename)
  if (!src.startsWith(UPLOAD_DIR + path.sep)) {
    log.push({ model, id, field, old: rawValue, ok: false, error: 'Path traversal terdeteksi' })
    return rawValue
  }

  try {
    const raw = await fs.readFile(src)
    const buffer = await normalizeImage(raw)
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex')
    const key = buildKey({ visibility: 'PUBLIC', entity, ext: 'webp' })
    let newUrl = publicUrl(key)

    if (!DRY) {
      const { bucket } = await putObject({
        visibility: 'PUBLIC',
        key,
        buffer,
        contentType: 'image/webp',
      })
      await prisma.fileAsset.create({
        data: {
          bucket,
          key,
          mime: 'image/webp',
          size: buffer.length,
          sha256,
          visibility: 'PUBLIC',
          entity,
          entityId: String(id),
          origName: filename,
        },
      })
      newUrl = publicUrl(key)
    }

    migratedCache.set(filename, newUrl)
    log.push({ model, id, field, old: rawValue, key, newUrl, ok: true })
    return newUrl
  } catch (err) {
    log.push({ model, id, field, old: rawValue, ok: false, error: err.message })
    return rawValue
  }
}

try {
  const products = await prisma.product.findMany({ select: { id: true, image: true, images: true } })
  for (const p of products) {
    const nextImage = await migrateSingleValue({
      model: 'Product',
      id: p.id,
      field: 'image',
      rawValue: p.image,
      entity: 'products',
    })
    const nextImages = Array.isArray(p.images)
      ? await Promise.all(
          p.images.map((u, idx) =>
            migrateSingleValue({
              model: 'Product',
              id: p.id,
              field: `images[${idx}]`,
              rawValue: u,
              entity: 'products',
            }),
          ),
        )
      : p.images
    if (!DRY && (nextImage !== p.image || JSON.stringify(nextImages) !== JSON.stringify(p.images))) {
      await prisma.product.update({
        where: { id: p.id },
        data: { image: nextImage, images: nextImages },
      })
    }
  }

  for (const a of await prisma.article.findMany({ select: { id: true, coverImage: true } })) {
    const next = await migrateSingleValue({
      model: 'Article',
      id: a.id,
      field: 'coverImage',
      rawValue: a.coverImage,
      entity: 'articles',
    })
    if (!DRY && next !== a.coverImage) {
      await prisma.article.update({ where: { id: a.id }, data: { coverImage: next } })
    }
  }

  for (const t of await prisma.testimonial.findMany({ select: { id: true, coverImage: true } })) {
    const next = await migrateSingleValue({
      model: 'Testimonial',
      id: t.id,
      field: 'coverImage',
      rawValue: t.coverImage,
      entity: 'testimonials',
    })
    if (!DRY && next !== t.coverImage) {
      await prisma.testimonial.update({ where: { id: t.id }, data: { coverImage: next } })
    }
  }

  for (const u of await prisma.user.findMany({ select: { id: true, avatar: true } })) {
    const next = await migrateSingleValue({
      model: 'User',
      id: u.id,
      field: 'avatar',
      rawValue: u.avatar,
      entity: 'avatars',
    })
    if (!DRY && next !== u.avatar) {
      await prisma.user.update({ where: { id: u.id }, data: { avatar: next } })
    }
  }

  for (const key of ['carousel_slides', 'page_covers', 'partners']) {
    const row = await prisma.siteSetting.findUnique({ where: { key } })
    if (!row?.value || typeof row.value !== 'object') continue
    const cloned = structuredClone(row.value)

    if (key === 'carousel_slides' && Array.isArray(cloned.items)) {
      for (let i = 0; i < cloned.items.length; i += 1) {
        cloned.items[i].imageUrl = await migrateSingleValue({
          model: 'SiteSetting',
          id: key,
          field: `items[${i}].imageUrl`,
          rawValue: cloned.items[i].imageUrl,
          entity: 'carousel',
        })
      }
    } else if (key === 'page_covers') {
      for (const k of Object.keys(cloned)) {
        cloned[k] = await migrateSingleValue({
          model: 'SiteSetting',
          id: key,
          field: k,
          rawValue: cloned[k],
          entity: 'covers',
        })
      }
    } else if (key === 'partners' && Array.isArray(cloned.items)) {
      for (let i = 0; i < cloned.items.length; i += 1) {
        cloned.items[i].logoUrl = await migrateSingleValue({
          model: 'SiteSetting',
          id: key,
          field: `items[${i}].logoUrl`,
          rawValue: cloned.items[i].logoUrl,
          entity: 'partners',
        })
      }
    }

    if (!DRY && JSON.stringify(cloned) !== JSON.stringify(row.value)) {
      await prisma.siteSetting.update({ where: { key }, data: { value: cloned } })
    }
  }

  await fs.writeFile(
    `migrate-uploads.${DRY ? 'dry' : 'run'}.log.json`,
    JSON.stringify(log, null, 2),
  )
  console.log(
    `Selesai (${DRY ? 'DRY-RUN' : 'RUN'}). OK=${log.filter((l) => l.ok).length} GAGAL=${log.filter((l) => !l.ok).length}`,
  )
} finally {
  await prisma.$disconnect()
}
