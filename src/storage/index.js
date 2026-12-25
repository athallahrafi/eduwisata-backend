import crypto, { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { env } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'
import { ENTITIES } from './policy.js'

const VALID_VISIBILITIES = new Set(['PUBLIC', 'PRIVATE'])

const assertVisibility = (visibility) => {
  if (!VALID_VISIBILITIES.has(visibility)) {
    throw ApiError.badRequest('Visibilitas penyimpanan tidak valid (gunakan PUBLIC atau PRIVATE).')
  }
}

export const BUCKETS = {
  get PUBLIC() {
    return (env.STORAGE_BUCKET_PUBLIC || 'media-public').trim()
  },
  get PRIVATE() {
    return (env.STORAGE_BUCKET_PRIVATE || 'docs-private').trim()
  },
}

const getDriver = () => env.STORAGE_DRIVER || 'local'
const getLocalRoot = () => path.resolve(process.cwd(), env.STORAGE_LOCAL_ROOT || 'storage')

let supabaseClient = null
let supabaseClientConfigKey = ''

const getSupabase = () => {
  const url = (env.SUPABASE_URL || '').trim()
  const key = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (!url || !key) {
    throw new Error(
      'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib dikonfigurasi saat STORAGE_DRIVER=supabase.',
    )
  }
  const configKey = `${url}::${key}`
  if (!supabaseClient || supabaseClientConfigKey !== configKey) {
    supabaseClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    supabaseClientConfigKey = configKey
  }
  return supabaseClient
}

export function bucketOf(visibility) {
  assertVisibility(visibility)
  const pub = BUCKETS.PUBLIC
  const priv = BUCKETS.PRIVATE
  if (pub === priv) {
    throw new Error(
      'Konfigurasi bucket tidak aman: STORAGE_BUCKET_PUBLIC dan STORAGE_BUCKET_PRIVATE tidak boleh sama.',
    )
  }
  return visibility === 'PUBLIC' ? pub : priv
}

export function buildKey({ visibility = 'PUBLIC', entity = 'general', ownerId, ext = 'webp' }) {
  assertVisibility(visibility)
  if (!ENTITIES[visibility]?.has(entity)) {
    throw ApiError.badRequest('Entity penyimpanan upload tidak valid.')
  }
  if (!/^(jpg|png|webp|pdf)$/.test(ext)) {
    throw ApiError.badRequest('Ekstensi file upload tidak valid.')
  }

  const now = new Date()
  const ym = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`
  const filename = `${randomUUID()}.${ext}`

  if (visibility === 'PUBLIC') {
    return `${entity}/${ym}/${filename}`
  }

  const safeOwnerId = String(ownerId || '').trim()
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(safeOwnerId)) {
    throw ApiError.badRequest('ID pemilik tidak valid untuk penyimpanan privat.')
  }
  return `${entity}/${safeOwnerId}/${ym}/${filename}`
}

export function localFilePath(visibility, key) {
  assertVisibility(visibility)
  const safeKey = String(key || '').trim()
  if (!safeKey) {
    throw ApiError.badRequest('Key storage tidak boleh kosong.')
  }
  const base = path.join(getLocalRoot(), visibility === 'PUBLIC' ? 'public' : 'private')
  const resolvedBase = path.resolve(base)
  const full = path.resolve(resolvedBase, safeKey)
  if (!full.startsWith(resolvedBase + path.sep)) {
    throw ApiError.badRequest('Key storage tidak valid.')
  }
  return full
}

export async function putObject({ visibility = 'PUBLIC', key, buffer, contentType }) {
  const bucket = bucketOf(visibility)
  if (getDriver() === 'supabase') {
    const { error } = await getSupabase().storage.from(bucket).upload(key, buffer, {
      contentType,
      upsert: false,
      cacheControl: visibility === 'PUBLIC' ? '31536000' : '0',
    })
    if (error) {
      throw new Error(`Upload Supabase Storage gagal: ${error.message}`)
    }
  } else {
    const full = localFilePath(visibility, key)
    await fs.mkdir(path.dirname(full), { recursive: true })
    await fs.writeFile(full, buffer, { flag: 'wx' })
  }
  return { bucket, key }
}

export async function deleteObject({ visibility = 'PUBLIC', key }) {
  const bucket = bucketOf(visibility)
  if (getDriver() === 'supabase') {
    const { error } = await getSupabase().storage.from(bucket).remove([key])
    if (error) {
      throw new Error(`Hapus objek Supabase Storage gagal: ${error.message}`)
    }
  } else {
    await fs.rm(localFilePath(visibility, key), { force: true })
  }
}

export function publicUrl(key, requestBaseUrl = '') {
  const cleanKey = String(key || '').trim().replace(/^\/+/, '')
  if (!cleanKey) {
    throw ApiError.badRequest('Key storage tidak boleh kosong.')
  }
  if (getDriver() === 'supabase') {
    return getSupabase().storage.from(bucketOf('PUBLIC')).getPublicUrl(cleanKey).data.publicUrl
  }
  const configured = env.PUBLIC_MEDIA_BASE_URL ? env.PUBLIC_MEDIA_BASE_URL.replace(/\/$/, '') : ''
  const base = configured || (requestBaseUrl ? `${requestBaseUrl.replace(/\/$/, '')}/media` : '/media')
  return `${base}/${cleanKey}`
}

const resolveLocalSigningKey = (secretOverride = '') => {
  const explicit = String(secretOverride || env.STORAGE_SIGNED_URL_SECRET || '').trim()
  if (explicit) return explicit
  // Domain-separated derivation when falling back to JWT_SECRET
  return crypto.createHash('sha256').update(`eduwisata-local-storage:${env.JWT_SECRET}`).digest('hex')
}

export function createLocalSignedToken(key, ttlSeconds = 60, secretOverride = '') {
  const cleanKey = String(key || '').trim().replace(/^\/+/, '')
  if (!cleanKey) {
    throw ApiError.badRequest('Key storage tidak boleh kosong.')
  }
  const safeTtl = Math.min(Math.max(1, Math.trunc(Number(ttlSeconds) || 60)), 300)
  const exp = Math.floor(Date.now() / 1000) + safeTtl
  const payload = `${cleanKey}:${exp}`
  const sig = crypto
    .createHmac('sha256', resolveLocalSigningKey(secretOverride))
    .update(payload)
    .digest('base64url')
  return { key: cleanKey, exp, sig }
}

export function verifyLocalSignedToken({ key, exp, sig }, secretOverride = '') {
  const cleanKey = String(key || '').trim().replace(/^\/+/, '')
  const expNum = Number(exp)
  const sigStr = String(sig || '').trim()
  if (!cleanKey || !Number.isInteger(expNum) || !sigStr) {
    return false
  }
  const nowSec = Math.floor(Date.now() / 1000)
  if (expNum < nowSec) {
    return false
  }
  const expected = crypto
    .createHmac('sha256', resolveLocalSigningKey(secretOverride))
    .update(`${cleanKey}:${expNum}`)
    .digest('base64url')
  const a = Buffer.from(sigStr, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export async function signedUrl(key, ttlSeconds = 60, options = {}) {
  const cleanKey = String(key || '').trim().replace(/^\/+/, '')
  if (!cleanKey) {
    throw ApiError.badRequest('Key storage tidak boleh kosong.')
  }
  const safeTtl = Math.min(Math.max(1, Math.trunc(Number(ttlSeconds) || 60)), 300)
  if (getDriver() !== 'supabase') {
    const localEnabled =
      Boolean(options.allowLocal) ||
      Boolean(options.baseUrl) ||
      Boolean((env.STORAGE_SIGNED_URL_SECRET || '').trim())
    if (!localEnabled) return null
    const { exp, sig } = createLocalSignedToken(cleanKey, safeTtl, options.secret)
    const base = options.baseUrl ? String(options.baseUrl).replace(/\/+$/, '') : ''
    const qs = new URLSearchParams({ key: cleanKey, exp: String(exp), sig }).toString()
    return `${base}/api/v1/uploads/private?${qs}`
  }
  const { data, error } = await getSupabase()
    .storage.from(bucketOf('PRIVATE'))
    .createSignedUrl(cleanKey, safeTtl)
  if (error) {
    throw new Error(`Pembuatan signed URL gagal: ${error.message}`)
  }
  return data.signedUrl
}
