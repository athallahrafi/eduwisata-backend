import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !serviceRoleKey) {
  console.error('SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi.')
  process.exit(1)
}

const sb = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const defs = [
  {
    id: process.env.STORAGE_BUCKET_PUBLIC || 'media-public',
    opts: {
      public: true,
      fileSizeLimit: 5 * 1024 * 1024,
      allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
    },
  },
  {
    id: process.env.STORAGE_BUCKET_PRIVATE || 'docs-private',
    opts: {
      public: false,
      fileSizeLimit: 10 * 1024 * 1024,
      allowedMimeTypes: ['application/pdf'],
    },
  },
]

for (const { id, opts } of defs) {
  const { error } = await sb.storage.createBucket(id, opts)
  if (error && !/already exists/i.test(error.message)) {
    throw error
  }
  if (error) {
    const { error: updError } = await sb.storage.updateBucket(id, opts)
    if (updError) throw updError
  }
  console.log('OK bucket:', id)
}
