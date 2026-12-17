import { Router } from 'express'
import * as categoryController from '../controllers/category.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import {
  categoryIdParamSchema,
  createCategorySchema,
  deleteCategorySchema,
  listCategoriesSchema,
  updateCategorySchema,
} from '../validators/category.validator.js'

const router = Router()

/**
 * @swagger
 * /api/v1/categories:
 *   get:
 *     summary: Ambil daftar kategori produk (Admin CMS)
 *     tags: [Categories]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Daftar kategori berhasil diambil
 */
router.get(
  '/',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(listCategoriesSchema),
  categoryController.listCategories,
)

/**
 * @swagger
 * /api/v1/categories/{id}:
 *   get:
 *     summary: Ambil detail kategori berdasarkan ID
 *     tags: [Categories]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Detail kategori
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.get(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(categoryIdParamSchema),
  categoryController.getCategory,
)

/**
 * @swagger
 * /api/v1/categories:
 *   post:
 *     summary: Tambah kategori produk baru
 *     tags: [Categories]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CategoryInput'
 *     responses:
 *       201:
 *         description: Kategori berhasil dibuat
 *       400:
 *         $ref: '#/components/responses/InvalidArgument'
 *       401:
 *         $ref: '#/components/responses/Unauthenticated'
 *       409:
 *         $ref: '#/components/responses/AlreadyExists'
 */
router.post(
  '/',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(createCategorySchema),
  categoryController.createCategory,
)

/**
 * @swagger
 * /api/v1/categories/{id}:
 *   put:
 *     summary: Ubah data kategori produk
 *     tags: [Categories]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CategoryInput'
 *     responses:
 *       200:
 *         description: Kategori berhasil diperbarui
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.put(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updateCategorySchema),
  categoryController.updateCategory,
)

/**
 * @swagger
 * /api/v1/categories/{id}:
 *   delete:
 *     summary: Hapus kategori produk (opsional pindahkan produk ke kategori lain)
 *     tags: [Categories]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: replacementCategoryId
 *         required: false
 *         schema: { type: string }
 *         description: ID kategori pengganti untuk produk yang terdampak
 *     responses:
 *       200:
 *         description: Kategori berhasil dihapus
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.delete(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(deleteCategorySchema),
  categoryController.deleteCategory,
)

export default router
