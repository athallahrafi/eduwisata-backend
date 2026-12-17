import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import * as uploadController from '../controllers/upload.controller.js'
import { GOOGLE_STATUS } from '../constants/googleStatus.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { uploadMemory } from '../storage/policy.js'
import { sendError } from '../utils/apiResponse.js'

const router = Router()

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) =>
    sendError(res, {
      httpCode: GOOGLE_STATUS.RESOURCE_EXHAUSTED.httpCode,
      status: GOOGLE_STATUS.RESOURCE_EXHAUSTED.status,
      message: 'Terlalu banyak unggahan dalam waktu singkat. Silakan coba beberapa saat lagi.',
    }),
})

/**
 * @swagger
 * /api/v1/uploads/image:
 *   post:
 *     summary: Unggah gambar produk, artikel, sampul, atau avatar (JPG, PNG, WebP -> WebP tervalidasi magic bytes)
 *     tags: [Uploads]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [image]
 *             properties:
 *               image:
 *                 type: string
 *                 format: binary
 *     responses:
 *       201:
 *         description: Gambar berhasil diunggah dan dinormalisasi
 *       400:
 *         $ref: '#/components/responses/InvalidArgument'
 *       401:
 *         $ref: '#/components/responses/Unauthenticated'
 */
router.post(
  '/image',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  uploadLimiter,
  uploadMemory.single('image'),
  uploadController.uploadSingleImage,
)

export default router
