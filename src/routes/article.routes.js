import { Router } from 'express'
import * as articleController from '../controllers/article.controller.js'
import { authenticate, authorize } from '../middlewares/auth.js'
import { validate } from '../middlewares/validate.js'
import {
  articleIdParamSchema,
  createArticleSchema,
  listArticlesSchema,
  updateArticleSchema,
  updateArticleStatusSchema,
} from '../validators/article.validator.js'

const router = Router()

/**
 * @swagger
 * /api/v1/articles:
 *   get:
 *     summary: Ambil daftar artikel (Admin CMS)
 *     tags: [Articles]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 10 }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [PUBLISHED, DRAFT] }
 *       - in: query
 *         name: topic
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Daftar artikel berhasil diambil
 */
router.get(
  '/',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(listArticlesSchema),
  articleController.listArticles,
)

/**
 * @swagger
 * /api/v1/articles/{id}:
 *   get:
 *     summary: Ambil detail artikel berdasarkan ID
 *     tags: [Articles]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Detail artikel
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.get(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(articleIdParamSchema),
  articleController.getArticle,
)

/**
 * @swagger
 * /api/v1/articles:
 *   post:
 *     summary: Buat / tulis artikel baru
 *     tags: [Articles]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ArticleInput'
 *     responses:
 *       201:
 *         description: Artikel berhasil dibuat
 *       400:
 *         $ref: '#/components/responses/InvalidArgument'
 *       401:
 *         $ref: '#/components/responses/Unauthenticated'
 */
router.post(
  '/',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(createArticleSchema),
  articleController.createArticle,
)

/**
 * @swagger
 * /api/v1/articles/{id}:
 *   put:
 *     summary: Edit artikel
 *     tags: [Articles]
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
 *             $ref: '#/components/schemas/ArticleInput'
 *     responses:
 *       200:
 *         description: Artikel berhasil diperbarui
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.put(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updateArticleSchema),
  articleController.updateArticle,
)

/**
 * @swagger
 * /api/v1/articles/{id}/status:
 *   patch:
 *     summary: Ubah status publikasi artikel (PUBLISHED / DRAFT)
 *     tags: [Articles]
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
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [PUBLISHED, DRAFT]
 *     responses:
 *       200:
 *         description: Status artikel berhasil diperbarui
 */
router.patch(
  '/:id/status',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(updateArticleStatusSchema),
  articleController.updateArticleStatus,
)

/**
 * @swagger
 * /api/v1/articles/{id}:
 *   delete:
 *     summary: Hapus artikel
 *     tags: [Articles]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Artikel berhasil dihapus
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.delete(
  '/:id',
  authenticate,
  authorize('ADMIN', 'EDITOR'),
  validate(articleIdParamSchema),
  articleController.deleteArticle,
)

export default router
