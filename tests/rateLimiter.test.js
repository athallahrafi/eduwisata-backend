import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import express from 'express'
import { createRateLimiter } from '../src/middlewares/rateLimiter.js'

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

    testApp.use('/probe', testLimiter)
    testApp.options('/probe', (_req, res) => res.sendStatus(204))
    testApp.get('/probe', (_req, res) => res.status(200).json({ ok: true }))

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
})
