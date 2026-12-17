import path from 'node:path'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import compression from 'compression'
import morgan from 'morgan'
import rateLimit from 'express-rate-limit'
import swaggerUi from 'swagger-ui-express'

import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { swaggerSpec } from './config/swagger.js'
import { GOOGLE_STATUS } from './constants/googleStatus.js'
import { sendError, sendSuccess } from './utils/apiResponse.js'
import { notFoundHandler } from './middlewares/notFound.js'
import { errorHandler } from './middlewares/errorHandler.js'
import * as instagramController from './controllers/instagram.controller.js'
import apiV1Routes from './routes/index.js'
import storeRoutes from './routes/store.routes.js'

const app = express()

// Trust 1 reverse proxy hop (Render/Nginx) so req.ip & rate limiters reflect real client IP
app.set('trust proxy', 1)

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

// Global API rate limiter
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return sendError(res, {
      httpCode: GOOGLE_STATUS.RESOURCE_EXHAUSTED.httpCode,
      status: GOOGLE_STATUS.RESOURCE_EXHAUSTED.status,
      message: 'Terlalu banyak permintaan. Silakan coba beberapa saat lagi.',
    })
  },
})
app.use('/api', limiter)

// Shallow health check (Render healthCheckPath) & DB readiness probe
app.get('/health', (_req, res) => res.status(200).send('ok'))
app.get('/ready', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    return res.status(200).send('ready')
  } catch {
    return res.status(503).send('db unavailable')
  }
})

// Static uploaded media files (local driver only; production uses Supabase Storage)
if (env.STORAGE_DRIVER === 'local') {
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
app.get('/auth/instagram/callback', instagramController.handleInstagramOAuthCallback)
app.use('/api/v1', apiV1Routes)
app.use('/api', storeRoutes)

// 404 and global Google-standard error handler
app.use(notFoundHandler)
app.use(errorHandler)

export default app
