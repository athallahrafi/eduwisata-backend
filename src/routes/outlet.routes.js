import { Router } from 'express'
import * as outletController from '../controllers/outlet.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import {
  createOutletSchema,
  outletIdParamSchema,
  reorderOutletsSchema,
  updateOutletSchema,
} from '../validators/outlet.validator.js'

const router = Router()

router.get('/', authenticate, authorize('ADMIN', 'EDITOR'), outletController.listOutlets)

router.post(
  '/',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(createOutletSchema),
  outletController.createOutlet,
)

router.patch(
  '/reorder',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(reorderOutletsSchema),
  outletController.reorderOutlets,
)

router.post('/reset', authenticate, authorize('ADMIN', 'EDITOR'), outletController.resetOutlets)

router.get(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(outletIdParamSchema),
  outletController.getOutletById,
)

router.put(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updateOutletSchema),
  outletController.updateOutlet,
)

router.delete(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(outletIdParamSchema),
  outletController.deleteOutlet,
)

export default router
