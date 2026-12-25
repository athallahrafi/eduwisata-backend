import 'dotenv/config'
import fs from 'node:fs/promises'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'

const APPLY = process.argv.includes('--apply')
const GRACE_ARG = process.argv.find((arg) => arg.startsWith('--grace-days='))
const GRACE_DAYS = Math.max(1, Number(GRACE_ARG?.split('=')[1]) || 30)
const CUTOFF_MS = Date.now() - GRACE_DAYS * 24 * 60 * 60 * 1000

const STORAGE_ROOT = path.resolve(process.cwd(), process.env.STORAGE_LOCAL_ROOT || 'storage')
const PUBLIC_ROOT = path.resolve(STORAGE_ROOT, 'public')
const prisma = new PrismaClient()

const ENTITY_KEY_REGEX =
  /(?:products|articles|testimonials|carousel|covers|partners|outlets|avatars|instagram|general)\/\d{4}\/\d{2}\/[0-9a-f-]+\.(?:webp|jpg|png)/gi

function collectKeysFromValue(value, targetSet) {
  if (!value) return
  if (typeof value === 'string') {
    const matches = value.match(ENTITY_KEY_REGEX)
    if (matches) {
      for (const m of matches) targetSet.add(m.replace(/^\/+/, ''))
    }
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectKeysFromValue(item, targetSet))
    return
  }
  if (typeof value === 'object') {
    Object.values(value).forEach((item) => collectKeysFromValue(item, targetSet))
  }
}

async function walkFiles(dir, baseDir) {
  const results = []
  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return results
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...(await walkFiles(full, baseDir)))
    } else if (entry.isFile()) {
      const stat = await fs.stat(full)
      const relKey = path.relative(baseDir, full).split(path.sep).join('/')
      results.push({ full, key: relKey, size: stat.size, mtimeMs: stat.mtimeMs })
    }
  }
  return results
}

try {
  const referencedKeys = new Set()

  for (const p of await prisma.product.findMany({ select: { image: true, images: true } })) {
    collectKeysFromValue(p.image, referencedKeys)
    collectKeysFromValue(p.images, referencedKeys)
  }
  for (const a of await prisma.article.findMany({ select: { coverImage: true } })) {
    collectKeysFromValue(a.coverImage, referencedKeys)
  }
  for (const t of await prisma.testimonial.findMany({ select: { coverImage: true } })) {
    collectKeysFromValue(t.coverImage, referencedKeys)
  }
  for (const u of await prisma.user.findMany({ select: { avatar: true } })) {
    collectKeysFromValue(u.avatar, referencedKeys)
  }
  for (const s of await prisma.siteSetting.findMany({ select: { value: true } })) {
    collectKeysFromValue(s.value, referencedKeys)
  }

  const assets = await prisma.fileAsset.findMany({ where: { visibility: 'PUBLIC' } })
  const assetByKey = new Map(assets.map((a) => [a.key, a]))
  const diskFiles = await walkFiles(PUBLIC_ROOT, PUBLIC_ROOT)

  const orphanFiles = []
  let reclaimableBytes = 0

  for (const file of diskFiles) {
    if (referencedKeys.has(file.key)) continue
    if (file.mtimeMs > CUTOFF_MS) continue
    orphanFiles.push(file)
    reclaimableBytes += file.size
  }

  const orphanDbAssets = assets.filter((asset) => {
    if (referencedKeys.has(asset.key)) return false
    const createdMs = new Date(asset.createdAt).getTime()
    return createdMs <= CUTOFF_MS
  })

  if (APPLY) {
    for (const file of orphanFiles) {
      await fs.rm(file.full, { force: true })
    }
    const now = new Date()
    for (const asset of orphanDbAssets) {
      if (!asset.deletedAt) {
        await prisma.fileAsset.update({
          where: { id: asset.id },
          data: { deletedAt: now },
        })
      }
    }
    // Juga pastikan asset yang file fisiknya sudah terhapus ditandai deletedAt
    for (const [key, asset] of assetByKey.entries()) {
      if (!referencedKeys.has(key) && !asset.deletedAt && new Date(asset.createdAt).getTime() <= CUTOFF_MS) {
        await prisma.fileAsset.update({
          where: { id: asset.id },
          data: { deletedAt: now },
        })
      }
    }
  }

  console.log(
    JSON.stringify(
      {
        mode: APPLY ? 'APPLY' : 'DRY-RUN',
        graceDays: GRACE_DAYS,
        publicRoot: PUBLIC_ROOT,
        referencedKeysCount: referencedKeys.size,
        totalDiskFiles: diskFiles.length,
        orphanFilesCount: orphanFiles.length,
        orphanDbAssetsCount: orphanDbAssets.length,
        reclaimableMB: Number((reclaimableBytes / (1024 * 1024)).toFixed(2)),
        sampleOrphans: orphanFiles.slice(0, 20).map((f) => f.key),
      },
      null,
      2,
    ),
  )
} finally {
  await prisma.$disconnect()
}
