import { Router } from 'express'
import * as notificationController from '../controllers/notification.controller.js'
import { authenticate } from '../middlewares/auth.js'

const router = Router()

router.get('/', authenticate, notificationController.listNotifications)
router.patch('/read-all', authenticate, notificationController.markAllAsRead)
router.patch('/:id/read', authenticate, notificationController.markAsRead)

export default router
