import { Router } from 'express'
import * as uploadController from '../controllers/upload.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { uploadImage } from '../middlewares/upload.js'

const router = Router()

/**
 * @swagger
 * /api/v1/uploads/image:
 *   post:
 *     summary: Unggah gambar produk atau sampul artikel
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
 *         description: Gambar berhasil diunggah
 *       400:
 *         $ref: '#/components/responses/InvalidArgument'
 *       401:
 *         $ref: '#/components/responses/Unauthenticated'
 */
router.post(
  '/image',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  uploadImage.single('image'),
  uploadController.uploadSingleImage,
)

export default router
