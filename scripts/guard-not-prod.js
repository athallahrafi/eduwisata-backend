import 'dotenv/config'

export const isProductionGuardTriggered = (rawEnv = process.env) => {
  const nodeEnv = String(rawEnv.NODE_ENV || '').trim().toLowerCase()
  const appEnv = String(rawEnv.APP_ENV || '').trim().toLowerCase()
  const forceGuard = String(rawEnv.PROD_DB_GUARD || '').trim().toLowerCase()
  if (nodeEnv === 'production' || appEnv === 'production' || forceGuard === 'true') {
    return 'NODE_ENV/APP_ENV/PROD_DB_GUARD menandakan lingkungan produksi.'
  }

  const urls = [String(rawEnv.DATABASE_URL || ''), String(rawEnv.DIRECT_URL || '')]
  const combined = urls.join(' ')
  if (/supabase\.(co|com)|pooler\.supabase|onrender\.com|neon\.tech/i.test(combined)) {
    return 'DATABASE_URL/DIRECT_URL mengarah ke database remote cloud.'
  }

  for (const raw of urls) {
    if (!raw.trim()) continue
    try {
      const parsed = new URL(raw)
      const dbName = parsed.pathname.replace(/^\/+/, '').toLowerCase()
      if (/(?:^|[_-])prod(?:$|[_-])/.test(dbName) || /_production$/.test(dbName)) {
        return `Nama database "${dbName}" menandakan database produksi.`
      }
    } catch {
      // Abaikan URL tidak valid pada guard
    }
  }

  return null
}

const isDirectExecution =
  typeof process.argv[1] === 'string' && process.argv[1].endsWith('guard-not-prod.js')

if (isDirectExecution) {
  const reason = isProductionGuardTriggered(process.env)
  if (reason) {
    console.error(`DITOLAK: ${reason} Skrip dev ini hanya diizinkan untuk lokal non-produksi.`)
    process.exit(1)
  }
}
