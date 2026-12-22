import { Router } from 'express'
import * as articleController from '../controllers/article.controller.js'
import * as categoryController from '../controllers/category.controller.js'
import * as dashboardController from '../controllers/dashboard.controller.js'
import * as productController from '../controllers/product.controller.js'
import * as testimonialController from '../controllers/testimonial.controller.js'
import * as pageTextController from '../controllers/pageText.controller.js'
import * as appearanceController from '../controllers/appearance.controller.js'
import * as partnerController from '../controllers/partner.controller.js'
import * as outletController from '../controllers/outlet.controller.js'
import * as footerSocialController from '../controllers/footerSocial.controller.js'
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

/**
 * @swagger
 * /api/v1/public/testimonials:
 *   get:
 *     summary: Ambil pengaturan visibilitas dan daftar testimoni publik untuk Landing Page
 *     tags: [Public Landing Page]
 *     responses:
 *       200:
 *         description: Status visibilitas dan daftar testimoni
 */
router.get('/testimonials', testimonialController.listPublicTestimonials)

/**
 * @swagger
 * /api/v1/public/page-texts:
 *   get:
 *     summary: Ambil teks deskriptif dan naratif publik untuk halaman eduwisata-page
 *     tags: [Public Landing Page]
 *     responses:
 *       200:
 *         description: Teks halaman publik
 */
router.get('/page-texts', pageTextController.getPublicPageTexts)

/**
 * @swagger
 * /api/v1/public/appearance:
 *   get:
 *     summary: Ambil carousel beranda dan foto sampul halaman publik untuk eduwisata-page
 *     tags: [Public Landing Page]
 *     responses:
 *       200:
 *         description: Data carousel dan sampul halaman publik
 */
router.get('/appearance', appearanceController.getPublicAppearance)

/**
 * @swagger
 * /api/v1/public/partners:
 *   get:
 *     summary: Ambil daftar mitra aktif dan program kerja sama CSR untuk halaman /kemitraan
 *     tags: [Public Landing Page]
 *     responses:
 *       200:
 *         description: Daftar mitra aktif
 */
router.get('/partners', partnerController.listPublicPartners)

/**
 * @swagger
 * /api/v1/public/outlets:
 *   get:
 *     summary: Ambil daftar outlet penjualan (e-commerce / toko online / resmi) aktif untuk halaman detail produk
 *     tags: [Public Landing Page]
 *     responses:
 *       200:
 *         description: Daftar outlet penjualan aktif
 */
router.get('/outlets', outletController.listPublicOutlets)

/**
 * @swagger
 * /api/v1/public/footer-socials:
 *   get:
 *     summary: Ambil daftar akun sosial media aktif untuk footer eduwisata-page
 *     tags: [Public Landing Page]
 *     responses:
 *       200:
 *         description: Daftar username sosial media aktif di footer
 */
router.get('/footer-socials', footerSocialController.getPublicFooterSocials)

export default router
