import * as authService from '../services/auth.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

export const register = asyncHandler(async (req, res) => {
  const result = await authService.registerUser(req.body)
  return sendSuccess(res, result, {
    httpCode: 201,
    context: 'eduwisata.auth.register',
  })
})

export const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser(req.body)
  return sendSuccess(res, result, {
    httpCode: 200,
    context: 'eduwisata.auth.login',
  })
})

export const me = asyncHandler(async (req, res) => {
  const user = await authService.getProfile(req.user.id)
  return sendSuccess(res, user, {
    httpCode: 200,
    context: 'eduwisata.auth.me',
  })
})
