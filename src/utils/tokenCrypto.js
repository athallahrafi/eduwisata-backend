import crypto from 'node:crypto'

const ENVELOPE_MARKER = 'aes-256-gcm-v1'
const HEX_KEY_REGEX = /^[0-9a-fA-F]{64}$/

const parseKeyBuffer = (hexKey) => {
  const clean = String(hexKey || '').trim()
  if (!clean) return null
  if (!HEX_KEY_REGEX.test(clean)) {
    throw new Error('TOKEN_ENCRYPTION_KEY wajib berupa 64 karakter heksadesimal (32 byte AES-256).')
  }
  return Buffer.from(clean, 'hex')
}

export const isEncryptedEnvelope = (value) => {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      value.__enc === ENVELOPE_MARKER &&
      typeof value.iv === 'string' &&
      typeof value.tag === 'string' &&
      typeof value.data === 'string',
  )
}

/**
 * Encrypts a JSON-serializable payload with AES-256-GCM.
 * Returns the payload unchanged when hexKey is blank (backward-compatible dev/A1 fallback).
 */
export const encryptJsonPayload = (payload, hexKey) => {
  const key = parseKeyBuffer(hexKey)
  if (!key) return payload

  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8')
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const authTag = cipher.getAuthTag()

  return {
    __enc: ENVELOPE_MARKER,
    iv: iv.toString('base64'),
    tag: authTag.toString('base64'),
    data: ciphertext.toString('base64'),
  }
}

/**
 * Decrypts an AES-256-GCM envelope. Legacy plaintext objects are returned as-is
 * so existing database rows remain readable until re-encrypted or refreshed.
 */
export const decryptJsonPayload = (stored, hexKey) => {
  if (!isEncryptedEnvelope(stored)) {
    return stored
  }
  const key = parseKeyBuffer(hexKey)
  if (!key) {
    throw new Error('TOKEN_ENCRYPTION_KEY wajib diset untuk mendekripsi token tersimpan.')
  }

  const iv = Buffer.from(stored.iv, 'base64')
  const tag = Buffer.from(stored.tag, 'base64')
  const ciphertext = Buffer.from(stored.data, 'base64')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  return JSON.parse(plaintext)
}
