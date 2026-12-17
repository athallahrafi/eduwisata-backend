import { Router } from 'express'
import * as productController from '../controllers/product.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import {
  createProductSchema,
  listProductsSchema,
  productIdParamSchema,
  updateProductFlagsSchema,
  updateProductSchema,
} from '../validators/product.validator.js'

const router = Router()

/**
 * @swagger
 * /api/v1/products:
 *   get:
 *     summary: Ambil daftar produk (Admin CMS)
 *     tags: [Products]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 12 }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *       - in: query
 *         name: categoryId
 *         schema: { type: string }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [ACTIVE, DRAFT] }
 *       - in: query
 *         name: featured
 *         schema: { type: boolean }
 *     responses:
 *       200:
 *         description: Daftar produk berhasil diambil
 */
router.get(
  '/',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(listProductsSchema),
  productController.listProducts,
)

/**
 * @swagger
 * /api/v1/products/{id}:
 *   get:
 *     summary: Ambil detail produk berdasarkan ID
 *     tags: [Products]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Detail produk
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.get(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(productIdParamSchema),
  productController.getProduct,
)

/**
 * @swagger
 * /api/v1/products:
 *   post:
 *     summary: Tambah produk baru
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ProductInput'
 *     responses:
 *       201:
 *         description: Produk berhasil ditambahkan
 *       400:
 *         $ref: '#/components/responses/InvalidArgument'
 *       401:
 *         $ref: '#/components/responses/Unauthenticated'
 */
router.post(
  '/',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(createProductSchema),
  productController.createProduct,
)

/**
 * @swagger
 * /api/v1/products/{id}:
 *   put:
 *     summary: Ubah data produk
 *     tags: [Products]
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
 *             $ref: '#/components/schemas/ProductInput'
 *     responses:
 *       200:
 *         description: Produk berhasil diperbarui
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.put(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updateProductSchema),
  productController.updateProduct,
)

/**
 * @swagger
 * /api/v1/products/{id}/status:
 *   patch:
 *     summary: Ubah status (ACTIVE/DRAFT) atau flag unggulan produk
 *     tags: [Products]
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
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [ACTIVE, DRAFT]
 *               featured:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Status produk berhasil diperbarui
 */
router.patch(
  '/:id/status',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updateProductFlagsSchema),
  productController.updateProductFlags,
)

/**
 * @swagger
 * /api/v1/products/{id}:
 *   delete:
 *     summary: Hapus produk
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Produk berhasil dihapus
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.delete(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(productIdParamSchema),
  productController.deleteProduct,
)

export default router
