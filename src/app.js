import path from 'node:path'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import compression from 'compression'
import morgan from 'morgan'
import rateLimit from 'express-rate-limit'
import swaggerUi from 'swagger-ui-express'

import { env } from './config/env.js'
import { swaggerSpec } from './config/swagger.js'
import { GOOGLE_STATUS } from './constants/googleStatus.js'
import { sendError, sendSuccess } from './utils/apiResponse.js'
import { notFoundHandler } from './middlewares/notFound.js'
import { errorHandler } from './middlewares/errorHandler.js'
import apiV1Routes from './routes/index.js'
import storeRoutes from './routes/store.routes.js'

const app = express()

// Security headers (allow cross-origin image loading for frontend apps)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
)

// CORS for eduwisata-dashboard and kkn landing page
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || env.corsOriginList.includes(origin)) {
        return callback(null, true)
      }
      return callback(null, false)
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

// Static uploaded media files
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')))

// Swagger OpenAPI documentation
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

// Root API welcome
app.get('/', (req, res) => {
  return sendSuccess(
    res,
    {
      kind: 'eduwisata#apiInfo',
      name: 'Eduwisata Belik Ayu REST API',
      version: env.API_VERSION,
      docsUrl: '/api-docs',
      healthUrl: '/api/v1/health',
    },
    { context: 'eduwisata.root' },
  )
})

// API v1 routes & public location maps endpoints
app.use('/api/v1', apiV1Routes)
app.use('/api', storeRoutes)

// 404 and global Google-standard error handler
app.use(notFoundHandler)
app.use(errorHandler)

export default app
