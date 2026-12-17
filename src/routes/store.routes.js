import { Router } from 'express'
import * as instagramController from '../controllers/instagram.controller.js'
import * as instagramService from '../services/instagram.service.js'
import { getStoreById, listStores } from '../services/store.service.js'

const router = Router()

router.get('/health', async (req, res) => {
  const health = await instagramService.getHealthInfo()
  res.json(health)
})

router.get('/stores', async (req, res, next) => {
  try {
    const { city, q } = req.query
    const data = await listStores({ city, q })
    res.json({
      data,
      total: data.length,
    })
  } catch (err) {
    next(err)
  }
})

router.get('/stores/:id', async (req, res, next) => {
  try {
    const store = await getStoreById(req.params.id)
    if (!store) {
      return res.status(404).json({
        error: 'Lokasi wisata tidak ditemukan',
      })
    }
    return res.json(store)
  } catch (err) {
    return next(err)
  }
})

router.get('/instagram/profile', instagramController.getRawInstagramProfile)
router.get('/instagram/posts', instagramController.getRawInstagramPosts)
router.get('/instagram/media/:filename', instagramController.serveCachedMedia)

export default router
