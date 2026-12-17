import { Router } from 'express'
import * as userController from '../controllers/user.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import {
  adminCreateUserSchema,
  adminResetPasswordSchema,
  adminUpdateUserSchema,
  listUsersSchema,
  userIdParamSchema,
} from '../validators/user.validator.js'

const router = Router()

// Editor diperbolehkan hanya untuk melihat daftar pengguna; pembuatan/ubah/reset/hapus khusus ADMIN
router.get('/', authenticate, validate(listUsersSchema), userController.listUsers)

router.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate(adminCreateUserSchema),
  userController.createUser,
)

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
