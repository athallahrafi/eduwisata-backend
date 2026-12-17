import crypto from 'node:crypto'
import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { ADMIN_ONLY_ENTITIES, ENTITIES, inspectFile, normalizeImage } from '../storage/policy.js'
import { buildKey, deleteObject, publicUrl, putObject } from '../storage/index.js'

export const uploadSingleImage = asyncHandler(async (req, res) => {
  await inspectFile(req.file, 'image')

  const requestedEntity = String(req.query.entity || req.body?.entity || 'general').trim()
  const entity = ENTITIES.PUBLIC.has(requestedEntity) ? requestedEntity : 'general'

  if (ADMIN_ONLY_ENTITIES.has(entity) && req.user?.role !== 'ADMIN') {
    throw ApiError.forbidden('Anda tidak memiliki izin mengunggah media untuk kategori ini.')
  }

  const normalizedBuffer = await normalizeImage(req.file.buffer)
  const sha256 = crypto.createHash('sha256').update(normalizedBuffer).digest('hex')
  const key = buildKey({ visibility: 'PUBLIC', entity, ext: 'webp' })
  const { bucket } = await putObject({
    visibility: 'PUBLIC',
    key,
    buffer: normalizedBuffer,
    contentType: 'image/webp',
  })

  const safeOrigName = String(req.file.originalname || 'image').slice(0, 255)
  const requestBaseUrl = `${req.protocol}://${req.get('host')}`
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
