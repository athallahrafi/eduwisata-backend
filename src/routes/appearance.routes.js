import { Router } from 'express'
import * as appearanceController from '../controllers/appearance.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import { updateCarouselSchema, updatePageCoversSchema } from '../validators/appearance.validator.js'

const router = Router()

/**
 * @swagger
 * /api/v1/appearance:
 *   get:
 *     summary: Ambil pengaturan carousel dan sampul halaman eduwisata-page
 *     tags: [Appearance]
 *     responses:
 *       200:
 *         description: Pengaturan carousel dan sampul halaman
 */
router.get('/', authenticate, authorize('ADMIN', 'EDITOR'), appearanceController.getAppearance)

/**
 * @swagger
 * /api/v1/appearance/carousel:
 *   put:
 *     summary: Ubah daftar slide carousel (tambah, hapus, ubah foto & keterangan)
 *     tags: [Appearance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Carousel berhasil diperbarui
 */
router.put(
  '/carousel',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updateCarouselSchema),
  appearanceController.updateCarousel,
)

router.post(
  '/carousel/reset',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  appearanceController.resetCarousel,
)

/**
 * @swagger
 * /api/v1/appearance/covers:
 *   put:
 *     summary: Ubah foto sampul halaman Produk, Artikel, Tentang, dan Kemitraan
 *     tags: [Appearance]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Sampul halaman berhasil diperbarui
 */
router.put(
  '/covers',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updatePageCoversSchema),
  appearanceController.updatePageCovers,
)

router.post(
  '/covers/reset',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  appearanceController.resetPageCovers,
)

export default router
