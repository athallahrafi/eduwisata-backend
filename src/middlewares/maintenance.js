import { env } from '../config/env.js'
import { GOOGLE_STATUS } from '../constants/googleStatus.js'
import { sendError } from '../utils/apiResponse.js'

export const DEFAULT_MAINTENANCE_MESSAGE =
  'Server is under maintenance. Sistem sedang dalam pemeliharaan berkala, silakan coba beberapa saat lagi.'

const BYPASS_PATHS = new Set(['/health', '/ready', '/api/v1/status'])

export const createMaintenanceMiddleware = (getConfig = () => env) => (req, res, next) => {
  const config = getConfig()
  if (!config?.MAINTENANCE_MODE) {
    return next()
  }

  const normalizedPath = req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path
  if (BYPASS_PATHS.has(normalizedPath)) {
    return next()
  }

  const retryAfterSeconds = Number(config.MAINTENANCE_RETRY_AFTER_SECONDS) || 300
  const message = String(config.MAINTENANCE_MESSAGE || '').trim() || DEFAULT_MAINTENANCE_MESSAGE
  const estimate = String(config.MAINTENANCE_ESTIMATE || '').trim()

  res.setHeader('Retry-After', String(retryAfterSeconds))
  res.setHeader('Cache-Control', 'no-store')

  return sendError(res, {
    httpCode: GOOGLE_STATUS.UNAVAILABLE.httpCode,
    status: GOOGLE_STATUS.UNAVAILABLE.status,
    message,
    errors: [
      {
        domain: 'system',
        reason: 'maintenance',
        message,
        ...(estimate ? { estimate } : {}),
      },
    ],
  })
}

export const maintenanceMiddleware = createMaintenanceMiddleware()
