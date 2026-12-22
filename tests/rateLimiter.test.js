import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import express from 'express'
import { env } from '../src/config/env.js'
import { RATE_LIMIT_PROFILES, createRateLimiter } from '../src/middlewares/rateLimiter.js'

const MAX_32_BIT_INT_MS = 2_147_483_647

describe('Centralized Rate Limiter Middleware', () => {
  let server
  let baseUrl

  before(async () => {
    const testApp = express()
    const testLimiter = createRateLimiter({
      windowMs: 60 * 1000,
      max: 3,
      message: 'Batas permintaan uji terlampaui.',
    })
    const modeAwareLimiter = createRateLimiter({
      windowMs: 60 * 1000,
      max: 2,
      demoMax: 5,
      message: 'Batas mode uji terlampaui.',
    })

    testApp.use('/probe', testLimiter)
    testApp.options('/probe', (_req, res) => res.sendStatus(204))
    testApp.get('/probe', (_req, res) => res.status(200).json({ ok: true }))

    testApp.use('/mode-probe', modeAwareLimiter)
    testApp.get('/mode-probe', (_req, res) => res.status(200).json({ ok: true }))

    server = testApp.listen(0)
    await new Promise((resolve) => server.once('listening', resolve))
    baseUrl = `http://127.0.0.1:${server.address().port}`
  })

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve))
    }
  })

  it('skips OPTIONS preflight without consuming quota and enforces 429 RESOURCE_EXHAUSTED after max', async () => {
    // CORS preflight requests must never consume rate limit quota
    for (let i = 0; i < 4; i += 1) {
      const optRes = await fetch(`${baseUrl}/probe`, { method: 'OPTIONS' })
      assert.equal(optRes.status, 204)
    }

    // First 3 GET requests succeed with RateLimit headers
    for (let i = 0; i < 3; i += 1) {
      const res = await fetch(`${baseUrl}/probe`)
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('ratelimit-limit'), '3')
      assert.equal(res.headers.get('ratelimit-remaining'), String(2 - i))
    }

    // 4th GET request hits 429 Google JSON Style Guide error
    const blockedRes = await fetch(`${baseUrl}/probe`)
    assert.equal(blockedRes.status, 429)
    assert.ok(blockedRes.headers.get('retry-after'))
    const body = await blockedRes.json()
    assert.equal(body.error.code, 429)
    assert.equal(body.error.status, 'RESOURCE_EXHAUSTED')
    assert.equal(body.error.message, 'Batas permintaan uji terlampaui.')
  })

  it('switches limits dynamically between APP_MODE=final and APP_MODE=demo', async () => {
    const originalMode = env.APP_MODE
    try {
      env.APP_MODE = 'final'
      for (let i = 0; i < 2; i += 1) {
        const res = await fetch(`${baseUrl}/mode-probe`)
        assert.equal(res.status, 200)
        assert.equal(res.headers.get('ratelimit-limit'), '2')
      }
      const blockedFinal = await fetch(`${baseUrl}/mode-probe`)
      assert.equal(blockedFinal.status, 429)

      // Switching to demo immediately relaxes limit for the same IP (hits so far: 3 including the blocked 3rd, so 2 of 5 remain)
      env.APP_MODE = 'demo'
      for (let i = 0; i < 2; i += 1) {
        const res = await fetch(`${baseUrl}/mode-probe`)
        assert.equal(res.status, 200)
        assert.equal(res.headers.get('ratelimit-limit'), '5')
      }
      const blockedDemo = await fetch(`${baseUrl}/mode-probe`)
      assert.equal(blockedDemo.status, 429)
      assert.equal(blockedDemo.headers.get('ratelimit-limit'), '5')
    } finally {
      env.APP_MODE = originalMode
    }
  })

  it('keeps all RATE_LIMIT_PROFILES windows within 32-bit safe timer bounds and demo > final > 0', () => {
    for (const [name, profile] of Object.entries(RATE_LIMIT_PROFILES)) {
      assert.ok(
        profile.windowMs > 0 && profile.windowMs <= MAX_32_BIT_INT_MS,
        `${name}.windowMs (${profile.windowMs}) must fit in signed 32-bit int`,
      )
      assert.ok(profile.final > 0, `${name}.final must be > 0`)
      assert.ok(
        profile.demo > profile.final,
        `${name}.demo (${profile.demo}) must be greater than final (${profile.final})`,
      )
    }
  })
})
