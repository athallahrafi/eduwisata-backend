import 'dotenv/config'

const url = `${process.env.DATABASE_URL ?? ''} ${process.env.DIRECT_URL ?? ''}`
if (/supabase\.(co|com)|pooler\.supabase|onrender\.com|neon\.tech/i.test(url)) {
  console.error(
    'DITOLAK: DATABASE_URL/DIRECT_URL mengarah ke database remote. Skrip dev ini hanya diizinkan untuk lokal.',
  )
  process.exit(1)
}
