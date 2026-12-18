import path from 'node:path'
import dotenv from 'dotenv'
import { createClient } from '@supabase/supabase-js'

const envFile = process.env.DOTENV_CONFIG_PATH || '.env'
dotenv.config({ path: path.resolve(process.cwd(), envFile) })

const verifyOnly = process.argv.includes('--verify')
const supabaseUrl = (process.env.SUPABASE_URL || '').trim()
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()

if (!supabaseUrl || !serviceRoleKey) {
  console.error('SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi.')
  process.exit(1)
}

const publicBucketId = (process.env.STORAGE_BUCKET_PUBLIC || 'media-public').trim()
const privateBucketId = (process.env.STORAGE_BUCKET_PRIVATE || 'docs-private').trim()

if (publicBucketId === privateBucketId) {
  console.error(
    'Konfigurasi tidak valid: STORAGE_BUCKET_PUBLIC dan STORAGE_BUCKET_PRIVATE harus berbeda.',
  )
  process.exit(1)
}

const sb = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const defs = [
  {
    id: publicBucketId,
    opts: {
      public: true,
      fileSizeLimit: 5 * 1024 * 1024,
      allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
    },
  },
  {
    id: privateBucketId,
    opts: {
      public: false,
      fileSizeLimit: 10 * 1024 * 1024,
      allowedMimeTypes: ['application/pdf'],
    },
  },
]

for (const { id, opts } of defs) {
  if (!verifyOnly) {
    const { error } = await sb.storage.createBucket(id, opts)
    if (error && !/already exists/i.test(error.message)) {
      throw error
    }
    if (error) {
      const { error: updError } = await sb.storage.updateBucket(id, opts)
      if (updError) throw updError
    }
  }

  const { data: bucket, error: getErr } = await sb.storage.getBucket(id)
  if (getErr || !bucket) {
    throw new Error(`Bucket "${id}" tidak ditemukan di Supabase Storage: ${getErr?.message || 'missing'}`)
  }

  if (Boolean(bucket.public) !== opts.public) {
    throw new Error(
      `Bucket "${id}" memiliki status public=${bucket.public}, seharusnya public=${opts.public}.`,
    )
  }

  if (Number(bucket.file_size_limit) !== opts.fileSizeLimit) {
    throw new Error(
      `Bucket "${id}" memiliki file_size_limit=${bucket.file_size_limit}, seharusnya ${opts.fileSizeLimit}.`,
    )
  }

  const actualMimes = [...(bucket.allowed_mime_types || [])].sort()
  const expectedMimes = [...opts.allowedMimeTypes].sort()
  if (JSON.stringify(actualMimes) !== JSON.stringify(expectedMimes)) {
    throw new Error(
      `Bucket "${id}" memiliki allowed_mime_types=${JSON.stringify(actualMimes)}, seharusnya ${JSON.stringify(expectedMimes)}.`,
    )
  }

  console.log(
    `OK bucket (${verifyOnly ? 'verified' : 'synced & verified'}): ${id} [public=${bucket.public}, max=${Math.round(bucket.file_size_limit / (1024 * 1024))}MB, mimes=${actualMimes.join(',')}]`,
  )
}
