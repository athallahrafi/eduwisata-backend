import path from 'node:path'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import compression from 'compression'
import morgan from 'morgan'
import swaggerUi from 'swagger-ui-express'

import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { swaggerSpec } from './config/swagger.js'
import { sendSuccess } from './utils/apiResponse.js'
import {
  apiBurstLimiter,
  apiGlobalLimiter,
  instagramOAuthLimiter,
  readyProbeLimiter,
} from './middlewares/rateLimiter.js'
import { notFoundHandler } from './middlewares/notFound.js'
import { errorHandler } from './middlewares/errorHandler.js'
import { DEFAULT_MAINTENANCE_MESSAGE, maintenanceMiddleware } from './middlewares/maintenance.js'
import * as instagramController from './controllers/instagram.controller.js'
import apiV1Routes from './routes/index.js'
import storeRoutes from './routes/store.routes.js'

const app = express()

// Trust configured reverse proxy hops (Render/Nginx) so req.ip & rate limiters reflect real client IP
app.set('trust proxy', env.TRUST_PROXY_HOPS)

// Security headers (allow cross-origin image loading for frontend apps)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
)

// CORS: batasi ke CLIENT_ORIGIN / CORS_ORIGINS; fail-closed di production jika kosong
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true)
      if (env.clientOriginList.length > 0 || env.corsOriginList.length > 0) {
        const allowed = new Set([...env.clientOriginList, ...env.corsOriginList])
        return callback(null, allowed.has(origin))
      }
      if (env.NODE_ENV === 'production') {
        return callback(null, false)
      }
      return callback(null, true)
    },
    credentials: true,
  }),
)

// Compression & logging
app.use(compression())
if (env.NODE_ENV !== 'test') {
  app.use(morgan(env.NODE_ENV === 'development' ? 'dev' : 'combined'))
}

// Body parsers
app.use(express.json({ limit: '5mb' }))
app.use(express.urlencoded({ extended: true, limit: '5mb' }))

// Global layered API rate limiters (burst 1m + sustained 15m)
app.use('/api', apiBurstLimiter, apiGlobalLimiter)

// Shallow health check (Render healthCheckPath) & DB readiness probe
app.get('/health', (_req, res) => res.status(200).send('ok'))
app.get('/ready', readyProbeLimiter, async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    return res.status(200).send('ready')
  } catch {
    return res.status(503).send('db unavailable')
  }
})

// System maintenance status probe (always accessible, bypasses maintenanceMiddleware)
app.get('/api/v1/status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  const maintenance = Boolean(env.MAINTENANCE_MODE)
  return sendSuccess(
    res,
    {
      kind: 'eduwisata#systemStatus',
      status: maintenance ? 'MAINTENANCE' : 'UP',
      maintenance,
      message: maintenance
        ? env.MAINTENANCE_MESSAGE.trim() || DEFAULT_MAINTENANCE_MESSAGE
        : '',
      estimate: maintenance ? env.MAINTENANCE_ESTIMATE.trim() : '',
      retryAfterSeconds: maintenance ? env.MAINTENANCE_RETRY_AFTER_SECONDS : 0,
      timestamp: new Date().toISOString(),
    },
    { context: 'eduwisata.system.status' },
  )
})

// Maintenance mode gate (after CORS/helmet/health/ready/status so clients receive readable 503 JSON)
app.use(maintenanceMiddleware)

// Static uploaded media files (local driver when SERVE_LOCAL_MEDIA_VIA_EXPRESS=true; VPS serves via Nginx)
if (env.STORAGE_DRIVER === 'local' && env.SERVE_LOCAL_MEDIA_VIA_EXPRESS) {
  const staticMediaOptions = {
    index: false,
    dotfiles: 'deny',
    maxAge: '1d',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff')
    },
  }
  app.use(
    '/media',
    express.static(path.resolve(process.cwd(), env.STORAGE_LOCAL_ROOT, 'public'), staticMediaOptions),
  )
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads'), staticMediaOptions))
}

// Swagger OpenAPI documentation (disabled in production or when ENABLE_DOCS=false)
const docsEnabled =
  env.ENABLE_DOCS === 'true' || (env.NODE_ENV !== 'production' && env.ENABLE_DOCS !== 'false')
if (docsEnabled) {
  app.get('/api-docs.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.send(swaggerSpec)
  })
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      explorer: true,
      customSiteTitle: 'Eduwisata Belik Ayu API Docs',
    }),
  )
}

// Root API welcome
app.get('/', (req, res) => {
  return sendSuccess(
    res,
    {
      kind: 'eduwisata#apiInfo',
      name: 'Eduwisata Belik Ayu REST API',
      version: env.API_VERSION,
      docsUrl: docsEnabled ? '/api-docs' : null,
      healthUrl: '/health',
      readyUrl: '/ready',
      apiHealthUrl: '/api/v1/health',
    },
    { context: 'eduwisata.root' },
  )
})

// OAuth Instagram callback (OAuth start must be initiated from authenticated Admin CMS via /api/v1/instagram/oauth-url)
app.get(
  '/auth/instagram/callback',
  instagramOAuthLimiter,
  instagramController.handleInstagramOAuthCallback,
)
app.use('/api/v1', apiV1Routes)
app.use('/api', storeRoutes)

// 404 and global Google-standard error handler
app.use(notFoundHandler)
app.use(errorHandler)

export default app
