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

export const logout = asyncHandler(async (req, res) => {
  const result = await authService.logoutUser(req.user.id)
  return sendSuccess(res, result, {
    httpCode: 200,
    context: 'eduwisata.auth.logout',
  })
})

export const ping = asyncHandler(async (req, res) => {
  const result = await authService.pingUser(req.user.id)
  return sendSuccess(res, result, {
    httpCode: 200,
    context: 'eduwisata.auth.ping',
  })
})

export const me = asyncHandler(async (req, res) => {
  const user = await authService.getProfile(req.user.id)
  return sendSuccess(res, user, {
    httpCode: 200,
    context: 'eduwisata.auth.me',
  })
})

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await authService.updateProfile(req.user.id, req.body)
  return sendSuccess(res, user, {
    httpCode: 200,
    context: 'eduwisata.auth.updateProfile',
  })
})

export const changePassword = asyncHandler(async (req, res) => {
  const result = await authService.changeOwnPassword(req.user.id, req.body)
  return sendSuccess(res, result, {
    httpCode: 200,
    context: 'eduwisata.auth.changePassword',
  })
})
