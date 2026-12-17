import { Router } from 'express'
import * as partnerController from '../controllers/partner.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import {
  createPartnerSchema,
  partnerIdParamSchema,
  reorderPartnersSchema,
  updatePartnerSchema,
} from '../validators/partner.validator.js'

const router = Router()

router.get('/', authenticate, authorize('ADMIN', 'EDITOR'), partnerController.listPartners)

router.post(
  '/',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(createPartnerSchema),
  partnerController.createPartner,
)

router.patch(
  '/reorder',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(reorderPartnersSchema),
  partnerController.reorderPartners,
)

router.post('/reset', authenticate, authorize('ADMIN', 'EDITOR'), partnerController.resetPartners)

router.get(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(partnerIdParamSchema),
  partnerController.getPartnerById,
)

router.put(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updatePartnerSchema),
  partnerController.updatePartner,
)

router.delete(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(partnerIdParamSchema),
  partnerController.deletePartner,
)

export default router
