import * as footerSocialService from '../services/footerSocial.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

export const getPublicFooterSocials = asyncHandler(async (req, res) => {
  const result = await footerSocialService.getFooterSocials({ onlyEnabled: true })
  return sendSuccess(res, result, {
    context: 'eduwisata.public.footerSocials',
  })
})

export const getFooterSocials = asyncHandler(async (req, res) => {
  const result = await footerSocialService.getFooterSocials({ onlyEnabled: false })
  return sendSuccess(res, result, {
    context: 'eduwisata.footerSocials.get',
  })
})

export const updateFooterSocials = asyncHandler(async (req, res) => {
  const result = await footerSocialService.updateFooterSocials(req.body, req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.footerSocials.update',
  })
})

export const resetFooterSocials = asyncHandler(async (req, res) => {
  const result = await footerSocialService.resetFooterSocials(req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.footerSocials.reset',
  })
})
