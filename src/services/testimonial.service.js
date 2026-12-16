import { prisma } from '../config/prisma.js'
import { ApiError } from '../utils/ApiError.js'
import { recordActivity } from './notification.service.js'

const TESTIMONIAL_SETTING_KEY = 'testimonials'

export const formatTestimonial = (row) => ({
  kind: 'eduwisata#testimonial',
  id: row.id,
  title: row.title,
  author: row.author,
  content: row.content,
  coverImage: row.coverImage || null,
  socialUrl: row.socialUrl || null,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
})

const extractVisibleFlag = (settingRow) => {
  if (!settingRow || typeof settingRow.value !== 'object' || settingRow.value === null) {
    return true
  }
  if (typeof settingRow.value.visible === 'boolean') {
    return settingRow.value.visible
  }
  return true
}

export const createTestimonialService = (db = prisma, notify = recordActivity) => {
  const getTestimonialSettings = async () => {
    const setting = await db.siteSetting.findUnique({
      where: { key: TESTIMONIAL_SETTING_KEY },
    })
    return {
      kind: 'eduwisata#testimonialSettings',
      visible: extractVisibleFlag(setting),
      updatedAt: setting?.updatedAt || null,
    }
  }

  const updateTestimonialVisibility = async (visible, user) => {
    const cleanVisible = Boolean(visible)
    const updated = await db.siteSetting.upsert({
      where: { key: TESTIMONIAL_SETTING_KEY },
      update: { value: { visible: cleanVisible } },
      create: { key: TESTIMONIAL_SETTING_KEY, value: { visible: cleanVisible } },
    })

    await notify({
      action: 'UPDATE',
      entityType: 'TESTIMONIAL',
      entityId: TESTIMONIAL_SETTING_KEY,
      entityTitle: cleanVisible ? 'Tampilkan Bagian Testimoni' : 'Sembunyikan Bagian Testimoni',
      message: `${user?.name || 'Admin'} ${
        cleanVisible ? 'menampilkan' : 'menyembunyikan'
      } bagian testimoni di landing page`,
      user,
    })

    return {
      kind: 'eduwisata#testimonialSettings',
      visible: cleanVisible,
      updatedAt: updated.updatedAt,
    }
  }

  const listTestimonials = async ({ page = 1, limit = 50, search } = {}) => {
    const where = search
      ? {
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { author: { contains: search, mode: 'insensitive' } },
            { content: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}

    const skip = (page - 1) * limit
    const [totalItems, rows, settings] = await Promise.all([
      db.testimonial.count({ where }),
      db.testimonial.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      getTestimonialSettings(),
    ])

    return {
      items: rows.map(formatTestimonial),
      totalItems,
      page,
      limit,
      visible: settings.visible,
    }
  }

  const getTestimonialById = async (id) => {
    const row = await db.testimonial.findUnique({ where: { id } })
    if (!row) {
      throw ApiError.notFound('Testimoni tidak ditemukan.')
    }
    return formatTestimonial(row)
  }

  const createTestimonial = async (
    { title, author, content, coverImage = null, socialUrl = null },
    user,
  ) => {
    const created = await db.testimonial.create({
      data: {
        title,
        author,
        content,
        coverImage: coverImage || null,
        socialUrl: socialUrl || null,
      },
    })

    await notify({
      action: 'CREATE',
      entityType: 'TESTIMONIAL',
      entityId: created.id,
      entityTitle: created.title,
      user,
    })

    return formatTestimonial(created)
  }

  const updateTestimonial = async (id, payload, user) => {
    const existing = await db.testimonial.findUnique({ where: { id } })
    if (!existing) {
      throw ApiError.notFound('Testimoni tidak ditemukan.')
    }

    const data = {}
    if (payload.title !== undefined) data.title = payload.title
    if (payload.author !== undefined) data.author = payload.author
    if (payload.content !== undefined) data.content = payload.content
    if (payload.coverImage !== undefined) data.coverImage = payload.coverImage || null
    if (payload.socialUrl !== undefined) data.socialUrl = payload.socialUrl || null

    const updated = await db.testimonial.update({
      where: { id },
      data,
    })

    await notify({
      action: 'UPDATE',
      entityType: 'TESTIMONIAL',
      entityId: updated.id,
      entityTitle: updated.title,
      user,
    })

    return formatTestimonial(updated)
  }

  const deleteTestimonial = async (id, user) => {
    const existing = await db.testimonial.findUnique({ where: { id } })
    if (!existing) {
      throw ApiError.notFound('Testimoni tidak ditemukan.')
    }

    await db.testimonial.delete({ where: { id } })

    await notify({
      action: 'DELETE',
      entityType: 'TESTIMONIAL',
      entityId: id,
      entityTitle: existing.title,
      user,
    })

    return {
      deleted: true,
      id,
    }
  }

  const getPublicTestimonials = async () => {
    const settings = await getTestimonialSettings()
    if (!settings.visible) {
      return {
        kind: 'eduwisata#publicTestimonials',
        visible: false,
        items: [],
      }
    }

    const rows = await db.testimonial.findMany({
      orderBy: { createdAt: 'desc' },
      take: 12,
    })

    return {
      kind: 'eduwisata#publicTestimonials',
      visible: true,
      items: rows.map(formatTestimonial),
    }
  }

  return {
    getTestimonialSettings,
    updateTestimonialVisibility,
    listTestimonials,
    getTestimonialById,
    createTestimonial,
    updateTestimonial,
    deleteTestimonial,
    getPublicTestimonials,
  }
}

const defaultService = createTestimonialService()

export const {
  getTestimonialSettings,
  updateTestimonialVisibility,
  listTestimonials,
  getTestimonialById,
  createTestimonial,
  updateTestimonial,
  deleteTestimonial,
  getPublicTestimonials,
} = defaultService
