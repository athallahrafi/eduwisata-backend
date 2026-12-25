import { Router } from 'express'
import * as uploadController from '../controllers/upload.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { uploadLimiter } from '../middlewares/rateLimiter.js'
import { uploadMemory } from '../storage/policy.js'

const router = Router()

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

router.get('/private', uploadController.downloadPrivateFile)

export default router
