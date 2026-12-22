import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import express from 'express'
import app from '../src/app.js'
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  createMaintenanceMiddleware,
} from '../src/middlewares/maintenance.js'

const startServer = (expressApp) =>
  new Promise((resolve) => {
    const server = expressApp.listen(0, () => {
      const { port } = server.address()
      resolve({ server, baseUrl: `http://localhost:${port}` })
    })
  })

const stopServer = (server) => new Promise((resolve) => server.close(resolve))

describe('Maintenance Mode Middleware & Status Endpoint', () => {
  it('passes requests through when MAINTENANCE_MODE is false', async () => {
    const testApp = express()
    testApp.use(createMaintenanceMiddleware(() => ({ MAINTENANCE_MODE: false })))
    testApp.get('/api/v1/public/landing', (_req, res) => res.json({ ok: true }))

    const { server, baseUrl } = await startServer(testApp)
    try {
      const res = await fetch(`${baseUrl}/api/v1/public/landing`)
      const json = await res.json()
      assert.equal(res.status, 200)
      assert.equal(json.ok, true)
    } finally {
      await stopServer(server)
    }
  })

  it('returns HTTP 503 UNAVAILABLE with Retry-After, Cache-Control, message, and estimate when active', async () => {
    const testApp = express()
    testApp.use(
      createMaintenanceMiddleware(() => ({
        MAINTENANCE_MODE: true,
        MAINTENANCE_MESSAGE: 'Pemeliharaan database sedang berlangsung.',
        MAINTENANCE_ESTIMATE: 'Sekitar 30 menit (hingga 10:30 WIB)',
        MAINTENANCE_RETRY_AFTER_SECONDS: 600,
      })),
    )
    testApp.get('/api/v1/public/landing', (_req, res) => res.json({ ok: true }))

    const { server, baseUrl } = await startServer(testApp)
    try {
      const res = await fetch(`${baseUrl}/api/v1/public/landing`)
      const json = await res.json()

      assert.equal(res.status, 503)
      assert.equal(res.headers.get('retry-after'), '600')
      assert.equal(res.headers.get('cache-control'), 'no-store')
      assert.equal(json.error.code, 503)
      assert.equal(json.error.status, 'UNAVAILABLE')
      assert.equal(json.error.message, 'Pemeliharaan database sedang berlangsung.')
      assert.equal(json.error.errors[0].reason, 'maintenance')
      assert.equal(json.error.errors[0].estimate, 'Sekitar 30 menit (hingga 10:30 WIB)')
    } finally {
      await stopServer(server)
    }
  })

  it('uses DEFAULT_MAINTENANCE_MESSAGE and omits estimate when blank', async () => {
    const testApp = express()
    testApp.use(
      createMaintenanceMiddleware(() => ({
        MAINTENANCE_MODE: true,
        MAINTENANCE_MESSAGE: '   ',
        MAINTENANCE_ESTIMATE: '',
        MAINTENANCE_RETRY_AFTER_SECONDS: 300,
      })),
    )
    testApp.get('/api/v1/products', (_req, res) => res.json({ ok: true }))

    const { server, baseUrl } = await startServer(testApp)
    try {
      const res = await fetch(`${baseUrl}/api/v1/products`)
      const json = await res.json()

      assert.equal(res.status, 503)
      assert.equal(res.headers.get('retry-after'), '300')
      assert.equal(json.error.message, DEFAULT_MAINTENANCE_MESSAGE)
      assert.equal(json.error.errors[0].estimate, undefined)
    } finally {
      await stopServer(server)
    }
  })

  it('always bypasses /health, /ready, and /api/v1/status even when MAINTENANCE_MODE is true', async () => {
    const testApp = express()
    testApp.use(createMaintenanceMiddleware(() => ({ MAINTENANCE_MODE: true })))
    testApp.get('/health', (_req, res) => res.status(200).send('ok'))
    testApp.get('/ready', (_req, res) => res.status(200).send('ready'))
    testApp.get('/api/v1/status', (_req, res) => res.status(200).json({ maintenance: true }))

    const { server, baseUrl } = await startServer(testApp)
    try {
      const healthRes = await fetch(`${baseUrl}/health`)
      const readyRes = await fetch(`${baseUrl}/ready`)
      const statusRes = await fetch(`${baseUrl}/api/v1/status`)

      assert.equal(healthRes.status, 200)
      assert.equal(readyRes.status, 200)
      assert.equal(statusRes.status, 200)
    } finally {
      await stopServer(server)
    }
  })

  it('GET /api/v1/status on real app returns HTTP 200 with UP status when maintenance is off', async () => {
    const { server, baseUrl } = await startServer(app)
    try {
      const res = await fetch(`${baseUrl}/api/v1/status`)
      const json = await res.json()

      assert.equal(res.status, 200)
      assert.equal(res.headers.get('cache-control'), 'no-store')
      assert.equal(json.context, 'eduwisata.system.status')
      assert.equal(json.data.kind, 'eduwisata#systemStatus')
      assert.equal(json.data.maintenance, false)
      assert.equal(json.data.status, 'UP')
    } finally {
      await stopServer(server)
    }
  })
})
