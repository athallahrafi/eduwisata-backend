import { Router } from 'express'
import * as authController from '../controllers/auth.controller.js'
import { authenticate } from '../middlewares/auth.js'
import { loginLimiter, passwordLimiter } from '../middlewares/rateLimiter.js'
import { validate } from '../middlewares/validate.js'
import {
  changePasswordSchema,
  loginSchema,
  updateProfileSchema,
} from '../validators/auth.validator.js'

const router = Router()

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
