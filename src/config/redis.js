import net from 'node:net'
import tls from 'node:tls'
import { env } from './env.js'

const CRLF = Buffer.from('\r\n')

export const encodeRespCommand = (args) => {
  const parts = [`*${args.length}\r\n`]
  for (const rawArg of args) {
    const str = String(rawArg ?? '')
    parts.push(`$${Buffer.byteLength(str, 'utf8')}\r\n${str}\r\n`)
  }
  return Buffer.concat(parts.map((p) => Buffer.from(p, 'utf8')))
}

const findCrlf = (buf, start) => buf.indexOf(CRLF, start)

/**
 * Incremental RESP2 frame decoder. Returns { value, offset } or null when incomplete.
 */
export const tryParseRespFrame = (buf, offset = 0) => {
  if (offset >= buf.length) return null
  const prefix = String.fromCharCode(buf[offset])
  const lineEnd = findCrlf(buf, offset + 1)
  if (lineEnd === -1) return null

  if (prefix === '+') {
    return {
      value: buf.subarray(offset + 1, lineEnd).toString('utf8'),
      offset: lineEnd + 2,
    }
  }

  if (prefix === '-') {
    const message = buf.subarray(offset + 1, lineEnd).toString('utf8')
    const err = new Error(`Redis error: ${message}`)
    err.code = 'REDIS_ERROR'
    return {
      error: err,
      offset: lineEnd + 2,
    }
  }

  if (prefix === ':') {
    const num = Number(buf.subarray(offset + 1, lineEnd).toString('utf8'))
    return {
      value: num,
      offset: lineEnd + 2,
    }
  }

  if (prefix === '$') {
    const len = Number(buf.subarray(offset + 1, lineEnd).toString('utf8'))
    if (len === -1) {
      return { value: null, offset: lineEnd + 2 }
    }
    const dataStart = lineEnd + 2
    const dataEnd = dataStart + len
    if (buf.length < dataEnd + 2) return null
    return {
      value: buf.subarray(dataStart, dataEnd).toString('utf8'),
      offset: dataEnd + 2,
    }
  }

  if (prefix === '*') {
    const count = Number(buf.subarray(offset + 1, lineEnd).toString('utf8'))
    if (count === -1) {
      return { value: null, offset: lineEnd + 2 }
    }
    const items = []
    let cursor = lineEnd + 2
    for (let i = 0; i < count; i += 1) {
      const next = tryParseRespFrame(buf, cursor)
      if (!next) return null
      if (next.error) {
        return { error: next.error, offset: next.offset }
      }
      items.push(next.value)
      cursor = next.offset
    }
    return { value: items, offset: cursor }
  }

  const err = new Error(`Unsupported RESP2 prefix byte: "${prefix}"`)
  err.code = 'REDIS_PROTOCOL_ERROR'
  return { error: err, offset: lineEnd + 2 }
}

export const parseRedisUrl = (rawUrl) => {
  const parsed = new URL(rawUrl)
  if (!['redis:', 'rediss:'].includes(parsed.protocol)) {
    throw new Error('REDIS_URL wajib menggunakan skema redis:// atau rediss://.')
  }
  const dbRaw = parsed.pathname.replace(/^\/+/, '').trim()
  const db = dbRaw ? Number(dbRaw) : 0
  return {
    tls: parsed.protocol === 'rediss:',
    host: parsed.hostname || '127.0.0.1',
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : '',
    password: parsed.password ? decodeURIComponent(parsed.password) : '',
    db: Number.isInteger(db) && db >= 0 ? db : 0,
  }
}

/**
 * Minimal zero-dependency RESP2 Redis client for Option A2 (single VPS 2GB/64MB Redis).
 * Designed to fail fast with per-command timeouts so callers can safely fall back to Option A1.
 */
export class NativeRedisClient {
  constructor(url, { commandTimeoutMs = 1500, keyPrefix = '' } = {}) {
    this.config = parseRedisUrl(url)
    this.commandTimeoutMs = commandTimeoutMs
    this.keyPrefix = keyPrefix
    this.socket = null
    this.connectPromise = null
    this.pending = []
    this.buffer = Buffer.alloc(0)
    this.closed = false
    this.lastError = ''
  }

  _withPrefix(key) {
    return `${this.keyPrefix}${key}`
  }

  _rejectAllPending(err) {
    while (this.pending.length > 0) {
      const entry = this.pending.shift()
      clearTimeout(entry.timer)
      entry.reject(err)
    }
  }

  _handleData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk])
    while (this.pending.length > 0) {
      const frame = tryParseRespFrame(this.buffer, 0)
      if (!frame) break
      this.buffer = this.buffer.subarray(frame.offset)
      const entry = this.pending.shift()
      clearTimeout(entry.timer)
      if (frame.error) {
        entry.reject(frame.error)
      } else {
        entry.resolve(frame.value)
      }
    }
  }

  _sendRaw(args, socketOverride = null) {
    const socket = socketOverride || this.socket
    if (!socket || socket.destroyed) {
      return Promise.reject(new Error('Koneksi Redis tidak aktif.'))
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.pending.findIndex((item) => item.reject === reject)
        if (idx !== -1) this.pending.splice(idx, 1)
        const timeoutErr = new Error(`Perintah Redis timeout setelah ${this.commandTimeoutMs}ms.`)
        timeoutErr.code = 'REDIS_TIMEOUT'
        this.lastError = timeoutErr.message
        reject(timeoutErr)
        socket.destroy()
      }, this.commandTimeoutMs)
      if (typeof timer.unref === 'function') timer.unref()

      this.pending.push({ resolve, reject, timer })
      socket.write(encodeRespCommand(args), (writeErr) => {
        if (writeErr) {
          const idx = this.pending.findIndex((item) => item.reject === reject)
          if (idx !== -1) this.pending.splice(idx, 1)
          clearTimeout(timer)
          this.lastError = writeErr.message
          reject(writeErr)
        }
      })
    })
  }

  async _ensureConnected() {
    if (this.closed) {
      throw new Error('Redis client sudah ditutup.')
    }
    if (this.socket && !this.socket.destroyed && this.socket.readyState === 'open') {
      return this.socket
    }
    if (this.connectPromise) {
      return this.connectPromise
    }

    this.connectPromise = new Promise((resolve, reject) => {
      const { host, port, tls: useTls } = this.config
      let settled = false
      const socket = useTls
        ? tls.connect({ host, port, servername: host })
        : net.createConnection({ host, port })

      const connectTimer = setTimeout(() => {
        if (settled) return
        settled = true
        const err = new Error(`Koneksi Redis timeout setelah ${this.commandTimeoutMs}ms.`)
        err.code = 'REDIS_CONNECT_TIMEOUT'
        this.lastError = err.message
        socket.destroy()
        reject(err)
      }, this.commandTimeoutMs)
      if (typeof connectTimer.unref === 'function') connectTimer.unref()

      const cleanupSocket = (err) => {
        if (this.socket === socket) {
          this.socket = null
        }
        this.buffer = Buffer.alloc(0)
        const rejectErr = err || new Error('Koneksi Redis terputus.')
        this._rejectAllPending(rejectErr)
      }

      socket.on('data', (chunk) => this._handleData(chunk))
      socket.on('error', (err) => {
        this.lastError = err.message
        if (!settled) {
          settled = true
          clearTimeout(connectTimer)
          reject(err)
        }
        cleanupSocket(err)
      })
      socket.on('close', () => {
        cleanupSocket(new Error('Koneksi Redis ditutup.'))
      })

      const onReady = async () => {
        if (settled) return
        clearTimeout(connectTimer)
        this.socket = socket
        try {
          if (this.config.password) {
            if (this.config.username) {
              await this._sendRaw(['AUTH', this.config.username, this.config.password], socket)
            } else {
              await this._sendRaw(['AUTH', this.config.password], socket)
            }
          }
          if (this.config.db > 0) {
            await this._sendRaw(['SELECT', String(this.config.db)], socket)
          }
          this.lastError = ''
          settled = true
          resolve(socket)
        } catch (authErr) {
          this.lastError = authErr.message
          settled = true
          socket.destroy()
          reject(authErr)
        }
      }

      socket.once(useTls ? 'secureConnect' : 'connect', onReady)
      socket.unref?.()
    }).finally(() => {
      this.connectPromise = null
    })

    return this.connectPromise
  }

  async sendCommand(...args) {
    const socket = await this._ensureConnected()
    return this._sendRaw(args, socket)
  }

  async ping() {
    return this.sendCommand('PING')
  }

  async get(key) {
    return this.sendCommand('GET', this._withPrefix(key))
  }

  async set(key, value, ttlMs = 0) {
    const fullKey = this._withPrefix(key)
    const ms = Math.trunc(Number(ttlMs) || 0)
    if (ms > 0) {
      return this.sendCommand('SET', fullKey, String(value), 'PX', String(ms))
    }
    return this.sendCommand('SET', fullKey, String(value))
  }

  async del(...keys) {
    const fullKeys = keys.filter(Boolean).map((k) => this._withPrefix(k))
    if (fullKeys.length === 0) return 0
    return this.sendCommand('DEL', ...fullKeys)
  }

  async decr(key) {
    return this.sendCommand('DECR', this._withPrefix(key))
  }

  /**
   * Atomically increments a hit counter and ensures expiration for rate limiting.
   */
  async incrWithExpire(key, windowMs) {
    const fullKey = this._withPrefix(key)
    const safeWindowMs = Math.max(1000, Math.trunc(Number(windowMs) || 60000))
    const totalHits = Number(await this.sendCommand('INCR', fullKey))
    let pttlMs = Number(await this.sendCommand('PTTL', fullKey))
    if (totalHits === 1 || pttlMs < 0) {
      await this.sendCommand('PEXPIRE', fullKey, String(safeWindowMs))
      pttlMs = safeWindowMs
    }
    return { totalHits, pttlMs }
  }

  async getJson(key) {
    const raw = await this.get(key)
    if (!raw) return null
    try {
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  async setJson(key, value, ttlMs = 0) {
    return this.set(key, JSON.stringify(value), ttlMs)
  }

  async disconnect() {
    this.closed = true
    const socket = this.socket
    this.socket = null
    this._rejectAllPending(new Error('Redis client ditutup.'))
    if (socket && !socket.destroyed) {
      await new Promise((resolve) => {
        socket.once('close', resolve)
        socket.end()
        socket.destroy()
      })
    }
  }
}

let sharedRedisClient = null
let sharedRedisUrl = ''
let sharedRedisPrefix = ''
let sharedRedisTimeoutMs = 0

export const getCacheMode = () => (env.CACHE_DRIVER === 'redis' ? 'redis' : 'memory')

export const isRedisEnabled = () => getCacheMode() === 'redis' && Boolean((env.REDIS_URL || '').trim())

export const getActiveCacheProfile = () => (isRedisEnabled() ? 'A2-redis' : 'A1-memory')

export const getRedisClient = () => {
  if (!isRedisEnabled()) return null
  const url = env.REDIS_URL.trim()
  const prefix = env.REDIS_KEY_PREFIX || 'eduwisata:'
  const timeoutMs = Number(env.REDIS_COMMAND_TIMEOUT_MS) || 1500
  if (
    !sharedRedisClient ||
    sharedRedisClient.closed ||
    sharedRedisUrl !== url ||
    sharedRedisPrefix !== prefix ||
    sharedRedisTimeoutMs !== timeoutMs
  ) {
    if (sharedRedisClient && !sharedRedisClient.closed) {
      sharedRedisClient.disconnect().catch(() => {})
    }
    sharedRedisClient = new NativeRedisClient(url, {
      commandTimeoutMs: timeoutMs,
      keyPrefix: prefix,
    })
    sharedRedisUrl = url
    sharedRedisPrefix = prefix
    sharedRedisTimeoutMs = timeoutMs
  }
  return sharedRedisClient
}

export const getCacheHealth = async () => {
  if (!isRedisEnabled()) {
    return {
      driver: 'memory',
      profile: 'A1-memory',
      redisConnected: false,
      fallbackActive: false,
    }
  }
  try {
    const pong = await getRedisClient().ping()
    return {
      driver: 'redis',
      profile: 'A2-redis',
      redisConnected: pong === 'PONG',
      fallbackActive: pong !== 'PONG',
    }
  } catch (err) {
    return {
      driver: 'redis',
      profile: 'A2-redis',
      redisConnected: false,
      fallbackActive: true,
      error: err.message,
    }
  }
}

export const closeRedisClient = async () => {
  if (sharedRedisClient) {
    const target = sharedRedisClient
    sharedRedisClient = null
    sharedRedisUrl = ''
    await target.disconnect().catch(() => {})
  }
}
