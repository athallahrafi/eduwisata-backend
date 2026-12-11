import { Router } from 'express'
import * as dashboardController from '../controllers/dashboard.controller.js'
import { authenticate } from '../middlewares/auth.js'

const router = Router()

/**
 * @swagger
 * /api/v1/dashboard/summary:
 *   get:
 *     summary: Ringkasan statistik dan item terbaru untuk Dashboard CMS
 *     tags: [Dashboard]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Ringkasan data CMS berhasil diambil
 *       401:
 *         $ref: '#/components/responses/Unauthenticated'
 */
router.get('/summary', authenticate, dashboardController.getSummary)

export default router
