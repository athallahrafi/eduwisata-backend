import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { encryptJsonPayload, isEncryptedEnvelope } from '../src/utils/tokenCrypto.js'

const TOKEN_SETTING_KEY = 'instagram_oauth_token'
const encryptionKey = (process.env.TOKEN_ENCRYPTION_KEY || '').trim()

if (!/^[0-9a-fA-F]{64}$/.test(encryptionKey)) {
  console.error('TOKEN_ENCRYPTION_KEY wajib berupa 64 karakter heksadesimal (32 byte AES-256).')
  process.exit(1)
}

const prisma = new PrismaClient()
try {
  const row = await prisma.siteSetting.findUnique({ where: { key: TOKEN_SETTING_KEY } })
  if (!row?.value || Object.keys(row.value).length === 0) {
    console.log('Tidak ada token Instagram tersimpan di site_settings.')
    process.exit(0)
  }
  if (isEncryptedEnvelope(row.value)) {
    console.log('Token Instagram sudah terenkripsi (aes-256-gcm-v1). Tidak ada perubahan.')
    process.exit(0)
  }
  if (typeof row.value.accessToken !== 'string' || !row.value.accessToken.trim()) {
    console.log('Nilai instagram_oauth_token tidak memuat accessToken aktif. Lewati.')
    process.exit(0)
  }

  const encrypted = encryptJsonPayload(row.value, encryptionKey)
  await prisma.siteSetting.update({
    where: { key: TOKEN_SETTING_KEY },
    data: { value: encrypted },
  })
  console.log('OK: Token Instagram berhasil dienkripsi ulang dengan AES-256-GCM.')
} finally {
  await prisma.$disconnect()
}
