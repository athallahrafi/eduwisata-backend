import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import * as authController from '../controllers/auth.controller.js'
import { GOOGLE_STATUS } from '../constants/googleStatus.js'
import { authenticate } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import { sendError } from '../utils/apiResponse.js'
import {
  changePasswordSchema,
  loginSchema,
  updateProfileSchema,
} from '../validators/auth.validator.js'

const router = Router()

const createAuthLimiter = (maxAttempts, message) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: maxAttempts,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) =>
      sendError(res, {
        httpCode: GOOGLE_STATUS.RESOURCE_EXHAUSTED.httpCode,
        status: GOOGLE_STATUS.RESOURCE_EXHAUSTED.status,
        message,
      }),
  })

const loginLimiter = createAuthLimiter(
  10,
  'Terlalu banyak percobaan login gagal. Silakan coba kembali dalam 15 menit.',
)

const passwordLimiter = createAuthLimiter(
  10,
  'Terlalu banyak percobaan perubahan password. Silakan coba kembali beberapa saat lagi.',
)

router.post('/login', loginLimiter, validate(loginSchema), authController.login)
router.post('/logout', authenticate, authController.logout)
router.post('/ping', authenticate, authController.ping)
router.get('/me', authenticate, authController.me)
router.put(
  '/profile',
  authenticate,
  passwordLimiter,
  validate(updateProfileSchema),
  authController.updateProfile,
)
router.put(
  '/password',
  authenticate,
  passwordLimiter,
  validate(changePasswordSchema),
  authController.changePassword,
)

export default router
