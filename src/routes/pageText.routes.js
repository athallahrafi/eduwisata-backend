import { Router } from 'express'
import * as pageTextController from '../controllers/pageText.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import { updatePageTextsSchema } from '../validators/pageText.validator.js'

const router = Router()

/**
 * @swagger
 * /api/v1/page-texts:
 *   get:
 *     summary: Ambil konfigurasi teks deskriptif dan naratif untuk halaman eduwisata-page
 *     tags: [Page Texts]
 *     responses:
 *       200:
 *         description: Konfigurasi teks halaman
 */
router.get('/', authenticate, authorize('ADMIN', 'EDITOR'), pageTextController.getPageTexts)

/**
 * @swagger
 * /api/v1/page-texts:
 *   put:
 *     summary: Ubah teks deskriptif dan naratif halaman eduwisata-page
 *     tags: [Page Texts]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Teks halaman berhasil diperbarui
 */
router.put(
  '/',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updatePageTextsSchema),
  pageTextController.updatePageTexts,
)

/**
 * @swagger
 * /api/v1/page-texts/reset:
 *   post:
 *     summary: Kembalikan teks halaman eduwisata-page ke nilai default
 *     tags: [Page Texts]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Teks halaman berhasil direset ke default
 */
router.post('/reset', authenticate, authorize('ADMIN', 'EDITOR'), pageTextController.resetPageTexts)

export default router
