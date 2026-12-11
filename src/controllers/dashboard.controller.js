import * as dashboardService from '../services/dashboard.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

export const getSummary = asyncHandler(async (req, res) => {
  const summary = await dashboardService.getDashboardSummary()
  return sendSuccess(res, summary, {
    context: 'eduwisata.dashboard.summary',
  })
})

export const getPublicLanding = asyncHandler(async (req, res) => {
  const landing = await dashboardService.getPublicLandingPayload()
  return sendSuccess(res, landing, {
    context: 'eduwisata.public.landing',
  })
})
