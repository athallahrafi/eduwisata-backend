import { Router } from 'express'
import * as userController from '../controllers/user.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import {
  adminResetPasswordSchema,
  adminUpdateUserSchema,
  listUsersSchema,
  userIdParamSchema,
} from '../validators/user.validator.js'

const router = Router()

router.get('/', authenticate, validate(listUsersSchema), userController.listUsers)

router.put(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate(adminUpdateUserSchema),
  userController.updateUser,
)

router.post(
  '/:id/reset-password',
  authenticate,
  authorize('ADMIN'),
  validate(adminResetPasswordSchema),
  userController.resetPassword,
)

router.delete(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate(userIdParamSchema),
  userController.deleteUser,
)

export default router
