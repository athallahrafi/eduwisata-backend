import * as outletService from '../services/outlet.service.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export const listPublicOutlets = asyncHandler(async (_req, res) => {
  const data = await outletService.listOutlets({ includeInactive: false })
  return sendSuccess(res, data, { context: 'eduwisata.public.outlets' })
})

export const listOutlets = asyncHandler(async (req, res) => {
  const data = await outletService.listOutlets({
    includeInactive: true,
    search: req.query.search || '',
    brand: req.query.brand || '',
  })
  return sendSuccess(res, data, { context: 'eduwisata.outlets.list' })
})

export const getOutletById = asyncHandler(async (req, res) => {
  const data = await outletService.getOutletById(req.params.id)
  return sendSuccess(res, data, { context: 'eduwisata.outlets.get' })
})

export const createOutlet = asyncHandler(async (req, res) => {
  const data = await outletService.createOutlet(req.body, req.user)
  return sendSuccess(res, data, { httpCode: 201, context: 'eduwisata.outlets.create' })
})

export const updateOutlet = asyncHandler(async (req, res) => {
  const data = await outletService.updateOutlet(req.params.id, req.body, req.user)
  return sendSuccess(res, data, { context: 'eduwisata.outlets.update' })
})

export const deleteOutlet = asyncHandler(async (req, res) => {
  const data = await outletService.deleteOutlet(req.params.id, req.user)
  return sendSuccess(res, data, { context: 'eduwisata.outlets.delete' })
})

export const reorderOutlets = asyncHandler(async (req, res) => {
  const data = await outletService.reorderOutlets(req.body.orderedIds, req.user)
  return sendSuccess(res, data, { context: 'eduwisata.outlets.reorder' })
})

export const resetOutlets = asyncHandler(async (req, res) => {
  const data = await outletService.resetOutlets(req.user)
  return sendSuccess(res, data, { context: 'eduwisata.outlets.reset' })
})
