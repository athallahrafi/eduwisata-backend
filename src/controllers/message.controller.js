import * as messageService from '../services/message.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

export const listMessages = asyncHandler(async (req, res) => {
  const result = await messageService.listMessages(req.user.id, req.query)
  return sendSuccess(
    res,
    {
      kind: 'eduwisata#messageList',
      ...result,
    },
    { context: 'eduwisata.messages.list' },
  )
})

export const getConversation = asyncHandler(async (req, res) => {
  const result = await messageService.getConversation(req.user.id, req.params.userId)
  return sendSuccess(
    res,
    {
      kind: 'eduwisata#conversation',
      ...result,
    },
    { context: 'eduwisata.messages.conversation' },
  )
})

export const sendMessage = asyncHandler(async (req, res) => {
  const message = await messageService.sendMessage(req.user.id, req.body)
  return sendSuccess(res, message, {
    httpCode: 201,
    context: 'eduwisata.messages.send',
  })
})

export const markAsRead = asyncHandler(async (req, res) => {
  const message = await messageService.markMessageRead(req.params.id, req.user.id)
  return sendSuccess(res, message, { context: 'eduwisata.messages.read' })
})
