import { Router } from 'express'
import { prisma } from '../config/prisma.js'
import { getCacheHealth } from '../config/redis.js'
import { sendSuccess } from '../utils/apiResponse.js'
import authRoutes from './auth.routes.js'
import categoryRoutes from './category.routes.js'
import productRoutes from './product.routes.js'
import articleRoutes from './article.routes.js'
import testimonialRoutes from './testimonial.routes.js'
import pageTextRoutes from './pageText.routes.js'
import appearanceRoutes from './appearance.routes.js'
import partnerRoutes from './partner.routes.js'
import outletRoutes from './outlet.routes.js'
import instagramRoutes from './instagram.routes.js'
import footerSocialRoutes from './footerSocial.routes.js'
import dashboardRoutes from './dashboard.routes.js'
import uploadRoutes from './upload.routes.js'
import publicRoutes from './public.routes.js'
import userRoutes from './user.routes.js'
import notificationRoutes from './notification.routes.js'
import messageRoutes from './message.routes.js'

const router = Router()

/**
 * @swagger
 * /api/v1/health:
 *   get:
 *     summary: Cek status kesehatan API dan koneksi database PostgreSQL
 *     tags: [System]
 *     responses:
 *       200:
 *         description: API dan database berjalan normal
 */
router.get('/health', async (req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    const cacheStatus = await getCacheHealth()
    return sendSuccess(
      res,
      {
        kind: 'eduwisata#health',
        status: 'UP',
        database: 'PostgreSQL Connected',
        cacheMode: cacheStatus.profile,
        cacheStatus,
        timestamp: new Date().toISOString(),
      },
      { context: 'eduwisata.system.health' },
    )
  } catch (err) {
    return next(err)
  }
})

router.use('/auth', authRoutes)
router.use('/users', userRoutes)
router.use('/notifications', notificationRoutes)
router.use('/messages', messageRoutes)
router.use('/dashboard', dashboardRoutes)
router.use('/categories', categoryRoutes)
router.use('/products', productRoutes)
router.use('/articles', articleRoutes)
router.use('/testimonials', testimonialRoutes)
router.use('/page-texts', pageTextRoutes)
router.use('/appearance', appearanceRoutes)
router.use('/partners', partnerRoutes)
router.use('/outlets', outletRoutes)
router.use('/instagram', instagramRoutes)
router.use('/footer-socials', footerSocialRoutes)
router.use('/uploads', uploadRoutes)
router.use('/public', publicRoutes)

export default router
