import { Router } from 'express'
import * as messageController from '../controllers/message.controller.js'
import { authenticate } from '../middlewares/auth.js'
import { messageSendLimiter } from '../middlewares/rateLimiter.js'
import { validate } from '../middlewares/validate.js'
import {
  listMessagesSchema,
  messageIdParamSchema,
  peerIdParamSchema,
  sendMessageSchema,
} from '../validators/message.validator.js'

const router = Router()

router.get('/', authenticate, validate(listMessagesSchema), messageController.listMessages)
router.get(
  '/conversation/:userId',
  authenticate,
  validate(peerIdParamSchema),
  messageController.getConversation,
)
router.post(
  '/',
  authenticate,
  messageSendLimiter,
  validate(sendMessageSchema),
  messageController.sendMessage,
)
router.patch(
  '/:id/read',
  authenticate,
  validate(messageIdParamSchema),
  messageController.markAsRead,
)

export default router
