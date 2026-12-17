import * as userService from '../services/user.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

export const listUsers = asyncHandler(async (req, res) => {
  const result = await userService.listUsers(req.query)
  return sendSuccess(
    res,
    {
      kind: 'eduwisata#userList',
      ...result,
    },
    { context: 'eduwisata.users.list' },
  )
})

export const createUser = asyncHandler(async (req, res) => {
  const user = await userService.adminCreateUser(req.body)
  return sendSuccess(res, user, {
    httpCode: 201,
    context: 'eduwisata.users.create',
  })
})

export const updateUser = asyncHandler(async (req, res) => {
  const user = await userService.adminUpdateUser(req.user.id, req.params.id, req.body)
  return sendSuccess(res, user, { context: 'eduwisata.users.update' })
})

export const resetPassword = asyncHandler(async (req, res) => {
  const result = await userService.adminResetPassword(req.params.id, req.body.newPassword)
  return sendSuccess(res, result, { context: 'eduwisata.users.resetPassword' })
})

export const deleteUser = asyncHandler(async (req, res) => {
  const result = await userService.adminDeleteUser(req.user.id, req.params.id)
  return sendSuccess(res, result, { context: 'eduwisata.users.delete' })
})
