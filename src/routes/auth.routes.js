import { Router } from 'express'
import * as authController from '../controllers/auth.controller.js'
import { authenticate } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../validators/auth.validator.js'

const router = Router()

router.post('/register', validate(registerSchema), authController.register)
router.post('/login', validate(loginSchema), authController.login)
router.post('/logout', authenticate, authController.logout)
router.post('/ping', authenticate, authController.ping)
router.get('/me', authenticate, authController.me)
router.put('/profile', authenticate, validate(updateProfileSchema), authController.updateProfile)
router.put('/password', authenticate, validate(changePasswordSchema), authController.changePassword)

export default router
