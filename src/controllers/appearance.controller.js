import * as appearanceService from '../services/appearance.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

export const getAppearance = asyncHandler(async (req, res) => {
  const result = await appearanceService.getAppearance()
  return sendSuccess(res, result, {
    context: 'eduwisata.appearance.get',
  })
})

export const getPublicAppearance = asyncHandler(async (req, res) => {
  const result = await appearanceService.getAppearance()
  return sendSuccess(res, result, {
    context: 'eduwisata.public.appearance',
  })
})

export const updateCarousel = asyncHandler(async (req, res) => {
  const result = await appearanceService.updateCarousel(req.body.items, req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.appearance.carousel.update',
  })
})

export const resetCarousel = asyncHandler(async (req, res) => {
  const result = await appearanceService.resetCarousel(req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.appearance.carousel.reset',
  })
})

export const updatePageCovers = asyncHandler(async (req, res) => {
  const result = await appearanceService.updatePageCovers(req.body, req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.appearance.covers.update',
  })
})

export const resetPageCovers = asyncHandler(async (req, res) => {
  const result = await appearanceService.resetPageCovers(req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.appearance.covers.reset',
  })
})
