import * as testimonialService from '../services/testimonial.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendPaginated, sendSuccess } from '../utils/apiResponse.js'

export const listTestimonials = asyncHandler(async (req, res) => {
  const result = await testimonialService.listTestimonials(req.query)
  return sendPaginated(res, {
    kind: 'eduwisata#testimonialList',
    context: 'eduwisata.testimonials.list',
    ...result,
  })
})

export const getTestimonialSettings = asyncHandler(async (req, res) => {
  const settings = await testimonialService.getTestimonialSettings()
  return sendSuccess(res, settings, {
    context: 'eduwisata.testimonials.settings.get',
  })
})

export const updateTestimonialVisibility = asyncHandler(async (req, res) => {
  const settings = await testimonialService.updateTestimonialVisibility(req.body.visible, req.user)
  return sendSuccess(res, settings, {
    context: 'eduwisata.testimonials.settings.update',
  })
})

export const getTestimonial = asyncHandler(async (req, res) => {
  const testimonial = await testimonialService.getTestimonialById(req.params.id)
  return sendSuccess(res, testimonial, {
    context: 'eduwisata.testimonials.get',
  })
})

export const createTestimonial = asyncHandler(async (req, res) => {
  const testimonial = await testimonialService.createTestimonial(req.body, req.user)
  return sendSuccess(res, testimonial, {
    httpCode: 201,
    context: 'eduwisata.testimonials.create',
  })
})

export const updateTestimonial = asyncHandler(async (req, res) => {
  const testimonial = await testimonialService.updateTestimonial(req.params.id, req.body, req.user)
  return sendSuccess(res, testimonial, {
    context: 'eduwisata.testimonials.update',
  })
})

export const deleteTestimonial = asyncHandler(async (req, res) => {
  const result = await testimonialService.deleteTestimonial(req.params.id, req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.testimonials.delete',
  })
})

export const listPublicTestimonials = asyncHandler(async (req, res) => {
  const result = await testimonialService.getPublicTestimonials()
  return sendSuccess(res, result, {
    context: 'eduwisata.public.testimonials',
  })
})
