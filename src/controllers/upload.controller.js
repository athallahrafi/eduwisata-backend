import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { ADMIN_ONLY_ENTITIES, ENTITIES, inspectFile, normalizeImage } from '../storage/policy.js'
import {
  bucketOf,
  buildKey,
  deleteObject,
  localFilePath,
  publicUrl,
  putObject,
  verifyLocalSignedToken,
} from '../storage/index.js'

export const uploadSingleImage = asyncHandler(async (req, res) => {
  await inspectFile(req.file, 'image')

  const requestedEntity = String(req.query.entity || req.body?.entity || 'general').trim()
  const entity = ENTITIES.PUBLIC.has(requestedEntity) ? requestedEntity : 'general'

  if (ADMIN_ONLY_ENTITIES.has(entity) && req.user?.role !== 'ADMIN') {
    throw ApiError.forbidden('Anda tidak memiliki izin mengunggah media untuk kategori ini.')
  }

  const normalizedBuffer = await normalizeImage(req.file.buffer)
  const sha256 = crypto.createHash('sha256').update(normalizedBuffer).digest('hex')
  const safeOrigName = String(req.file.originalname || 'image').slice(0, 255)
  const requestBaseUrl = `${req.protocol}://${req.get('host')}`

  // Deduplikasi opsional berbasis SHA-256 untuk menghemat ruang 30 GB NVMe (UPLOAD_DEDUP_ENABLED=true)
  if (env.UPLOAD_DEDUP_ENABLED && typeof prisma.fileAsset?.findFirst === 'function') {
    try {
      const existingAsset = await prisma.fileAsset.findFirst({
        where: {
          bucket: bucketOf('PUBLIC'),
          visibility: 'PUBLIC',
          sha256,
          deletedAt: null,
        },
        orderBy: { createdAt: 'desc' },
      })
      if (existingAsset?.key) {
        let objectAvailable = true
        if (env.STORAGE_DRIVER === 'local') {
          try {
            await fs.access(localFilePath('PUBLIC', existingAsset.key))
          } catch {
            objectAvailable = false
          }
        }
        if (objectAvailable) {
          const dedupUrl = publicUrl(existingAsset.key, requestBaseUrl)
          const dedupPath = dedupUrl.startsWith('http') ? new URL(dedupUrl).pathname : dedupUrl
          return sendSuccess(
            res,
            {
              kind: 'eduwisata#uploadedFile',
              assetId: existingAsset.id,
              bucket: existingAsset.bucket,
              key: existingAsset.key,
              filename: existingAsset.key.split('/').pop(),
              originalName: safeOrigName,
              mimeType: existingAsset.mime || 'image/webp',
              size: existingAsset.size || normalizedBuffer.length,
              path: dedupPath,
              url: dedupUrl,
              deduplicated: true,
            },
            {
              httpCode: 201,
              context: 'eduwisata.uploads.image',
            },
          )
        }
      }
    } catch {
      // Fail-open: jika pengecekan dedup gagal, lanjutkan upload normal
    }
  }

  const key = buildKey({ visibility: 'PUBLIC', entity, ext: 'webp' })
  const { bucket } = await putObject({
    visibility: 'PUBLIC',
    key,
    buffer: normalizedBuffer,
    contentType: 'image/webp',
  })

  let assetId = null

  try {
    if (typeof prisma.fileAsset?.create === 'function') {
      const asset = await prisma.fileAsset.create({
        data: {
          bucket,
          key,
          mime: 'image/webp',
          size: normalizedBuffer.length,
          sha256,
          visibility: 'PUBLIC',
          entity,
          entityId: req.body?.entityId ? String(req.body.entityId).slice(0, 80) : null,
          ownerId: req.user?.id || null,
          origName: safeOrigName,
        },
      })
      assetId = asset.id
    }
  } catch (err) {
    await deleteObject({ visibility: 'PUBLIC', key }).catch(() => {})
    throw err
  }

  const url = publicUrl(key, requestBaseUrl)
  const relativePath = url.startsWith('http') ? new URL(url).pathname : url

  return sendSuccess(
    res,
    {
      kind: 'eduwisata#uploadedFile',
      ...(assetId ? { assetId } : {}),
      bucket,
      key,
      filename: key.split('/').pop(),
      originalName: safeOrigName,
      mimeType: 'image/webp',
      size: normalizedBuffer.length,
      path: relativePath,
      url,
    },
    {
      httpCode: 201,
      context: 'eduwisata.uploads.image',
    },
  )
})

export const downloadPrivateFile = asyncHandler(async (req, res) => {
  const key = String(req.query.key || '').trim().replace(/^\/+/, '')
  const exp = String(req.query.exp || '').trim()
  const sig = String(req.query.sig || '').trim()

  if (!verifyLocalSignedToken({ key, exp, sig })) {
    throw ApiError.forbidden('Tautan dokumen privat tidak valid atau sudah kedaluwarsa.')
  }

  const fullPath = localFilePath('PRIVATE', key)
  try {
    await fs.access(fullPath)
  } catch {
    throw ApiError.notFound('Dokumen privat tidak ditemukan.')
  }

  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', key.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream')

  if (env.LOCAL_PRIVATE_DELIVERY_MODE === 'x-accel') {
    const encodedKey = key
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/')
    res.setHeader('X-Accel-Redirect', `/_internal_private/${encodedKey}`)
    return res.status(200).end()
  }

  return res.sendFile(fullPath)
})
