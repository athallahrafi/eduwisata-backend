import { prisma } from '../config/prisma.js'
import {
  DEFAULT_CAROUSEL_SLIDES,
  DEFAULT_PAGE_COVERS,
  normalizeCarouselSlides,
  normalizePageCovers,
} from '../constants/appearanceDefaults.js'
import { recordActivity } from './notification.service.js'

const CAROUSEL_SETTING_KEY = 'carousel_slides'
const COVERS_SETTING_KEY = 'page_covers'

export const createAppearanceService = (db = prisma, notify = recordActivity) => {
  const readSettingSafe = async (key) => {
    try {
      return await db.siteSetting.findUnique({ where: { key } })
    } catch (err) {
      if (err?.code === 'P2021') return null
      throw err
    }
  }

  const getAppearance = async () => {
    const [carouselRow, coversRow] = await Promise.all([
      readSettingSafe(CAROUSEL_SETTING_KEY),
      readSettingSafe(COVERS_SETTING_KEY),
    ])

    const carousel = carouselRow?.value?.items
      ? normalizeCarouselSlides(carouselRow.value.items)
      : DEFAULT_CAROUSEL_SLIDES.map((s) => ({ ...s }))

    const covers = normalizePageCovers(coversRow?.value)

    return {
      kind: 'eduwisata#appearance',
      carousel,
      covers,
      updatedAt: carouselRow?.updatedAt || coversRow?.updatedAt || null,
    }
  }

  const updateCarousel = async (items, user) => {
    const normalized = normalizeCarouselSlides(items)
    const updated = await db.siteSetting.upsert({
      where: { key: CAROUSEL_SETTING_KEY },
      update: { value: { items: normalized } },
      create: { key: CAROUSEL_SETTING_KEY, value: { items: normalized } },
    })

    await notify({
      action: 'UPDATE',
      entityType: 'APPEARANCE',
      entityId: CAROUSEL_SETTING_KEY,
      entityTitle: `Carousel Beranda (${normalized.length} slide)`,
      message: `${user?.name || 'Admin'} memperbarui carousel beranda (${normalized.length} slide)`,
      user,
    })

    return {
      kind: 'eduwisata#carousel',
      carousel: normalized,
      updatedAt: updated.updatedAt,
    }
  }

  const resetCarousel = async (user) => {
    const defaults = DEFAULT_CAROUSEL_SLIDES.map((s) => ({ ...s }))
    const updated = await db.siteSetting.upsert({
      where: { key: CAROUSEL_SETTING_KEY },
      update: { value: { items: defaults } },
      create: { key: CAROUSEL_SETTING_KEY, value: { items: defaults } },
    })

    await notify({
      action: 'UPDATE',
      entityType: 'APPEARANCE',
      entityId: CAROUSEL_SETTING_KEY,
      entityTitle: 'Reset Carousel Beranda',
      message: `${user?.name || 'Admin'} mereset slide carousel beranda ke default`,
      user,
    })

    return {
      kind: 'eduwisata#carousel',
      carousel: defaults,
      updatedAt: updated.updatedAt,
    }
  }

  const updatePageCovers = async (payload, user) => {
    const existing = await readSettingSafe(COVERS_SETTING_KEY)
    const current = normalizePageCovers(existing?.value)
    const merged = normalizePageCovers({
      ...current,
      ...payload,
    })

    const updated = await db.siteSetting.upsert({
      where: { key: COVERS_SETTING_KEY },
      update: { value: merged },
      create: { key: COVERS_SETTING_KEY, value: merged },
    })

    await notify({
      action: 'UPDATE',
      entityType: 'APPEARANCE',
      entityId: COVERS_SETTING_KEY,
      entityTitle: 'Sampul Halaman Landing Page',
      message: `${user?.name || 'Admin'} memperbarui foto sampul halaman landing page`,
      user,
    })

    return {
      kind: 'eduwisata#pageCovers',
      covers: merged,
      updatedAt: updated.updatedAt,
    }
  }

  const resetPageCovers = async (user) => {
    const defaults = normalizePageCovers(DEFAULT_PAGE_COVERS)
    const updated = await db.siteSetting.upsert({
      where: { key: COVERS_SETTING_KEY },
      update: { value: defaults },
      create: { key: COVERS_SETTING_KEY, value: defaults },
    })

    await notify({
      action: 'UPDATE',
      entityType: 'APPEARANCE',
      entityId: COVERS_SETTING_KEY,
      entityTitle: 'Reset Sampul Halaman',
      message: `${user?.name || 'Admin'} mereset foto sampul halaman ke default`,
      user,
    })

    return {
      kind: 'eduwisata#pageCovers',
      covers: defaults,
      updatedAt: updated.updatedAt,
    }
  }

  return {
    getAppearance,
    updateCarousel,
    resetCarousel,
    updatePageCovers,
    resetPageCovers,
  }
}

const defaultService = createAppearanceService()

export const {
  getAppearance,
  updateCarousel,
  resetCarousel,
  updatePageCovers,
  resetPageCovers,
} = defaultService
