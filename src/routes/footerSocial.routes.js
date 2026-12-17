import { Router } from 'express'
import * as footerSocialController from '../controllers/footerSocial.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import { updateFooterSocialsSchema } from '../validators/footerSocial.validator.js'

const router = Router()

router.get('/', authenticate, authorize('ADMIN', 'EDITOR'), footerSocialController.getFooterSocials)

router.put(
  '/',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updateFooterSocialsSchema),
  footerSocialController.updateFooterSocials,
)

router.post(
  '/reset',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  footerSocialController.resetFooterSocials,
)

export default router
