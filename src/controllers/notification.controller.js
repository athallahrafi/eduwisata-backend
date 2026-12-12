import * as notificationService from '../services/notification.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

export const listNotifications = asyncHandler(async (req, res) => {
  const page = Number(req.query.page) || 1
  const limit = Math.min(Number(req.query.limit) || 20, 100)
  const result = await notificationService.listNotifications(req.user.id, { page, limit })
  return sendSuccess(
    res,
    {
      kind: 'eduwisata#notificationList',
      ...result,
    },
    { context: 'eduwisata.notifications.list' },
  )
})

export const markAsRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markNotificationRead(req.params.id, req.user.id)
  return sendSuccess(res, result, { context: 'eduwisata.notifications.read' })
})

export const markAllAsRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markAllNotificationsRead(req.user.id)
  return sendSuccess(res, result, { context: 'eduwisata.notifications.readAll' })
})
