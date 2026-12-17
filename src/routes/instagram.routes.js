import { Router } from 'express'
import * as instagramController from '../controllers/instagram.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import {
  saveInstagramTokenSchema,
  updateInstagramSettingsSchema,
} from '../validators/instagram.validator.js'

const router = Router()

router.get(
  '/status',
  authenticate,
  authorize('ADMIN'),
  instagramController.getInstagramAdminOverview,
)

router.get(
  '/oauth-url',
  authenticate,
  authorize('ADMIN'),
  instagramController.getInstagramOAuthUrlForDashboard,
)

router.post(
  '/refresh',
  authenticate,
  authorize('ADMIN'),
  instagramController.refreshInstagramFeed,
)

router.put(
  '/settings',
  authenticate,
  authorize('ADMIN'),
  validate(updateInstagramSettingsSchema),
  instagramController.updateInstagramSettings,
)

router.put(
  '/token',
  authenticate,
  authorize('ADMIN'),
  validate(saveInstagramTokenSchema),
  instagramController.saveInstagramToken,
)

router.delete(
  '/token',
  authenticate,
  authorize('ADMIN'),
  instagramController.disconnectInstagram,
)

export default router
