import * as pageTextService from '../services/pageText.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

export const getPageTexts = asyncHandler(async (req, res) => {
  const result = await pageTextService.getPageTexts()
  return sendSuccess(res, result, {
    context: 'eduwisata.pageTexts.get',
  })
})

export const updatePageTexts = asyncHandler(async (req, res) => {
  const result = await pageTextService.updatePageTexts(req.body, req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.pageTexts.update',
  })
})

export const resetPageTexts = asyncHandler(async (req, res) => {
  const result = await pageTextService.resetPageTexts(req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.pageTexts.reset',
  })
})

export const getPublicPageTexts = asyncHandler(async (req, res) => {
  const result = await pageTextService.getPageTexts()
  return sendSuccess(res, result, {
    context: 'eduwisata.public.pageTexts',
  })
})
