import multer from 'multer'
import sharp from 'sharp'
import { fileTypeFromBuffer } from 'file-type'
import { env } from '../config/env.js'
import { GOOGLE_STATUS } from '../constants/googleStatus.js'
import { ApiError } from '../utils/ApiError.js'

// Batasi thread & cache memori Sharp agar aman pada VPS 2 GB RAM (specvps.md)
sharp.concurrency(env.SHARP_CONCURRENCY)
sharp.cache(false)

const MAX_IMAGE_BYTES = Math.min(env.MAX_UPLOAD_SIZE_MB, 5) * 1024 * 1024
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

export const RULES = {
  image: {
    mimes: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: MAX_IMAGE_BYTES,
  },
  document: {
    mimes: ['application/pdf'],
    maxBytes: MAX_DOCUMENT_BYTES,
  },
}

export const ENTITIES = {
  PUBLIC: new Set([
    'products',
    'articles',
    'testimonials',
    'carousel',
    'covers',
    'partners',
    'outlets',
    'avatars',
    'instagram',
    'general',
  ]),
  PRIVATE: new Set(['reports', 'exports']),
}

export const ADMIN_ONLY_ENTITIES = new Set(['testimonials', 'partners', 'instagram'])

export const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_DOCUMENT_BYTES,
    files: 1,
    fields: 10,
    parts: 12,
  },
})

/**
 * Inspect uploaded buffer using magic bytes rather than client-supplied MIME or extension.
 */
export async function inspectFile(file, kind = 'image') {
  const rule = RULES[kind]
  if (!rule) {
    throw ApiError.badRequest('Kategori unggahan file tidak valid.')
  }
  if (!file) {
    throw ApiError.badRequest('File gambar wajib diunggah pada field "image".', [
      {
        domain: 'upload',
        reason: 'missingFile',
        message: 'Tidak ada file pada field "image".',
        location: 'image',
        locationType: 'body',
      },
    ])
  }
  if (file.size > rule.maxBytes) {
    throw new ApiError({
      httpCode: GOOGLE_STATUS.OUT_OF_RANGE.httpCode,
      status: GOOGLE_STATUS.OUT_OF_RANGE.status,
      message: `Ukuran file melebihi batas maksimal ${Math.round(rule.maxBytes / (1024 * 1024))} MB.`,
      errors: [
        {
          domain: 'upload',
          reason: 'fileTooLarge',
          message: `Batas maksimal ukuran file adalah ${Math.round(rule.maxBytes / (1024 * 1024))} MB.`,
          location: 'image',
          locationType: 'body',
        },
      ],
    })
  }

  const detected = await fileTypeFromBuffer(file.buffer)
  if (!detected || !rule.mimes.includes(detected.mime)) {
    throw new ApiError({
      httpCode: 415,
      status: GOOGLE_STATUS.INVALID_ARGUMENT.status,
      message: 'Format file tidak didukung. Gunakan JPG, PNG, atau WebP yang valid.',
      errors: [
        {
          domain: 'upload',
          reason: 'unsupportedMediaType',
          message: `Tipe isi file terdeteksi "${detected?.mime || 'unknown'}" tidak diizinkan.`,
          location: 'image',
          locationType: 'body',
        },
      ],
    })
  }

  return detected.mime
}

/**
 * Auto-rotate per EXIF, strip all metadata (GPS/camera), cap dimensions, and re-encode as WebP.
 */
export function normalizeImage(buffer) {
  const maxDim = Number(env.IMAGE_MAX_DIMENSION) || 1600
  const quality = Number(env.IMAGE_WEBP_QUALITY) || 78
  return sharp(buffer, { failOn: 'error', limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
    .webp({ quality, effort: 4 })
    .toBuffer()
}
