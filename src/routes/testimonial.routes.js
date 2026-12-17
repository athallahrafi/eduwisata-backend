import { Router } from 'express'
import * as testimonialController from '../controllers/testimonial.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import {
  createTestimonialSchema,
  listTestimonialsSchema,
  testimonialIdParamSchema,
  updateTestimonialSchema,
  updateTestimonialVisibilitySchema,
} from '../validators/testimonial.validator.js'

const router = Router()

/**
 * @swagger
 * /api/v1/testimonials:
 *   get:
 *     summary: Ambil daftar testimoni (Admin CMS)
 *     tags: [Testimonials]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Daftar testimoni berhasil diambil
 */
router.get(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate(listTestimonialsSchema),
  testimonialController.listTestimonials,
)

/**
 * @swagger
 * /api/v1/testimonials/settings:
 *   get:
 *     summary: Ambil pengaturan visibilitas bagian testimoni di landing page
 *     tags: [Testimonials]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Status visibilitas testimoni
 */
router.get(
  '/settings',
  authenticate,
  authorize('ADMIN'),
  testimonialController.getTestimonialSettings,
)

/**
 * @swagger
 * /api/v1/testimonials/settings:
 *   put:
 *     summary: Ubah status tampil/sembunyi bagian testimoni di landing page
 *     tags: [Testimonials]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Pengaturan testimoni berhasil diperbarui
 */
router.put(
  '/settings',
  authenticate,
  authorize('ADMIN'),
  validate(updateTestimonialVisibilitySchema),
  testimonialController.updateTestimonialVisibility,
)

router.get(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate(testimonialIdParamSchema),
  testimonialController.getTestimonial,
)

router.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate(createTestimonialSchema),
  testimonialController.createTestimonial,
)

router.put(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate(updateTestimonialSchema),
  testimonialController.updateTestimonial,
)

router.delete(
  '/:id',
  authenticate,
  authorize('ADMIN'),
  validate(testimonialIdParamSchema),
  testimonialController.deleteTestimonial,
)

export default router
