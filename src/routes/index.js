import { Router } from 'express'
import { prisma } from '../config/prisma.js'
import { sendSuccess } from '../utils/apiResponse.js'
import authRoutes from './auth.routes.js'
import categoryRoutes from './category.routes.js'
import productRoutes from './product.routes.js'
import articleRoutes from './article.routes.js'
import dashboardRoutes from './dashboard.routes.js'
import uploadRoutes from './upload.routes.js'
import publicRoutes from './public.routes.js'

const router = Router()

/**
 * @swagger
 * /api/v1/health:
 *   get:
 *     summary: Cek status kesehatan API dan koneksi database MySQL
 *     tags: [System]
 *     responses:
 *       200:
 *         description: API dan database berjalan normal
 */
router.get('/health', async (req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    return sendSuccess(
      res,
      {
        kind: 'eduwisata#health',
        status: 'UP',
        database: 'MySQL Connected',
        timestamp: new Date().toISOString(),
      },
      { context: 'eduwisata.system.health' },
    )
  } catch (err) {
    return next(err)
  }
})

router.use('/auth', authRoutes)
router.use('/dashboard', dashboardRoutes)
router.use('/categories', categoryRoutes)
router.use('/products', productRoutes)
router.use('/articles', articleRoutes)
router.use('/uploads', uploadRoutes)
router.use('/public', publicRoutes)

export default router
