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
  authorize('ADMIN', 'EDITOR'),
  instagramController.getInstagramAdminOverview,
)

router.get(
  '/oauth-url',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  instagramController.getInstagramOAuthUrlForDashboard,
)

router.post(
  '/refresh',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  instagramController.refreshInstagramFeed,
)

router.put(
  '/settings',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updateInstagramSettingsSchema),
  instagramController.updateInstagramSettings,
)

router.put(
  '/token',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(saveInstagramTokenSchema),
  instagramController.saveInstagramToken,
)

router.delete(
  '/token',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  instagramController.disconnectInstagram,
)

export default router
