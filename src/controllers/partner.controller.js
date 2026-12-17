import * as partnerService from '../services/partner.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

export const listPublicPartners = asyncHandler(async (req, res) => {
  const result = await partnerService.listPartners({
    includeInactive: false,
    search: req.query.search || '',
    cooperationField: req.query.cooperationField || '',
  })
  return sendSuccess(res, result, {
    context: 'eduwisata.public.partners.list',
  })
})

export const listPartners = asyncHandler(async (req, res) => {
  const result = await partnerService.listPartners({
    includeInactive: true,
    search: req.query.search || '',
    cooperationField: req.query.cooperationField || '',
  })
  return sendSuccess(res, result, {
    context: 'eduwisata.partners.list',
  })
})

export const getPartnerById = asyncHandler(async (req, res) => {
  const partner = await partnerService.getPartnerById(req.params.id)
  return sendSuccess(res, partner, {
    context: 'eduwisata.partners.get',
  })
})

export const createPartner = asyncHandler(async (req, res) => {
  const partner = await partnerService.createPartner(req.body, req.user)
  return sendSuccess(res, partner, {
    httpCode: 201,
    context: 'eduwisata.partners.create',
  })
})

export const updatePartner = asyncHandler(async (req, res) => {
  const partner = await partnerService.updatePartner(req.params.id, req.body, req.user)
  return sendSuccess(res, partner, {
    context: 'eduwisata.partners.update',
    message: 'Data mitra berhasil diperbarui.',
  })
})

export const deletePartner = asyncHandler(async (req, res) => {
  const result = await partnerService.deletePartner(req.params.id, req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.partners.delete',
    message: 'Mitra berhasil dihapus.',
  })
})

export const reorderPartners = asyncHandler(async (req, res) => {
  const result = await partnerService.reorderPartners(req.body.orderedIds, req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.partners.reorder',
    message: 'Urutan mitra berhasil disimpan.',
  })
})

export const resetPartners = asyncHandler(async (req, res) => {
  const result = await partnerService.resetPartners(req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.partners.reset',
    message: 'Daftar mitra berhasil direset ke default FAANG.',
  })
})
