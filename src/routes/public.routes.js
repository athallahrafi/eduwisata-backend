import { Router } from 'express'
import * as articleController from '../controllers/article.controller.js'
import * as categoryController from '../controllers/category.controller.js'
import * as dashboardController from '../controllers/dashboard.controller.js'
import * as productController from '../controllers/product.controller.js'
import { validate } from '../middlewares/validate.js'
import { articleSlugParamSchema, listArticlesSchema } from '../validators/article.validator.js'
import { listCategoriesSchema } from '../validators/category.validator.js'
import { listProductsSchema, productSlugParamSchema } from '../validators/product.validator.js'

const router = Router()

/**
 * @swagger
 * /api/v1/public/landing:
 *   get:
 *     summary: Ambil paket data utama untuk Landing Page (folder kkn)
 *     tags: [Public Landing Page]
 *     responses:
 *       200:
 *         description: Data kategori, produk unggulan/terbaru, dan artikel terbaru
 */
router.get('/landing', dashboardController.getPublicLanding)

/**
 * @swagger
 * /api/v1/public/categories:
 *   get:
 *     summary: Ambil kategori beserta jumlah produk aktif untuk Landing Page
 *     tags: [Public Landing Page]
 *     responses:
 *       200:
 *         description: Daftar kategori publik
 */
router.get(
  '/categories',
  validate(listCategoriesSchema),
  categoryController.listPublicCategories,
)

/**
 * @swagger
 * /api/v1/public/products:
 *   get:
 *     summary: Ambil daftar produk aktif untuk Landing Page
 *     tags: [Public Landing Page]
 *     parameters:
 *       - in: query
 *         name: categorySlug
 *         schema: { type: string }
 *       - in: query
 *         name: featured
 *         schema: { type: boolean }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 12 }
 *     responses:
 *       200:
 *         description: Daftar produk aktif
 */
router.get('/products', validate(listProductsSchema), productController.listPublicProducts)

/**
 * @swagger
 * /api/v1/public/products/{slug}:
 *   get:
 *     summary: Ambil detail produk aktif berdasarkan slug
 *     tags: [Public Landing Page]
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Detail produk aktif
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.get(
  '/products/:slug',
  validate(productSlugParamSchema),
  productController.getPublicProductBySlug,
)

/**
 * @swagger
 * /api/v1/public/articles:
 *   get:
 *     summary: Ambil daftar artikel yang sudah dipublikasikan untuk Landing Page
 *     tags: [Public Landing Page]
 *     parameters:
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *       - in: query
 *         name: topic
 *         schema: { type: string }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 10 }
 *     responses:
 *       200:
 *         description: Daftar artikel terpublikasi
 */
router.get('/articles', validate(listArticlesSchema), articleController.listPublicArticles)

/**
 * @swagger
 * /api/v1/public/articles/{slug}:
 *   get:
 *     summary: Ambil detail artikel terpublikasi berdasarkan slug
 *     tags: [Public Landing Page]
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Detail artikel terpublikasi
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.get(
  '/articles/:slug',
  validate(articleSlugParamSchema),
  articleController.getPublicArticleBySlug,
)

export default router
