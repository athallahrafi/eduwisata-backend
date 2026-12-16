import { prisma } from '../config/prisma.js'
import { DEFAULT_PAGE_TEXTS, mergePageTexts } from '../constants/pageTextDefaults.js'
import { recordActivity } from './notification.service.js'

const PAGE_TEXT_SETTING_KEY = 'page_texts'

export const createPageTextService = (db = prisma, notify = recordActivity) => {
  const getPageTexts = async () => {
    let setting = null
    try {
      setting = await db.siteSetting.findUnique({
        where: { key: PAGE_TEXT_SETTING_KEY },
      })
    } catch (err) {
      if (err?.code !== 'P2021') {
        throw err
      }
    }

    return {
      kind: 'eduwisata#pageTexts',
      texts: mergePageTexts(setting?.value),
      updatedAt: setting?.updatedAt || null,
    }
  }

  const updatePageTexts = async (payload, user) => {
    const existing = await db.siteSetting.findUnique({
      where: { key: PAGE_TEXT_SETTING_KEY },
    })
    const currentMerged = mergePageTexts(existing?.value)

    const nextValue = {}
    for (const sectionKey of Object.keys(DEFAULT_PAGE_TEXTS)) {
      const incomingSection =
        payload?.[sectionKey] && typeof payload[sectionKey] === 'object'
          ? payload[sectionKey]
          : {}
      nextValue[sectionKey] = {
        ...currentMerged[sectionKey],
        ...incomingSection,
      }
    }

    const finalTexts = mergePageTexts(nextValue)
    const updated = await db.siteSetting.upsert({
      where: { key: PAGE_TEXT_SETTING_KEY },
      update: { value: finalTexts },
      create: { key: PAGE_TEXT_SETTING_KEY, value: finalTexts },
    })

    await notify({
      action: 'UPDATE',
      entityType: 'PAGE_TEXT',
      entityId: PAGE_TEXT_SETTING_KEY,
      entityTitle: 'Teks Halaman Landing Page',
      message: `${user?.name || 'Admin'} memperbarui teks deskriptif halaman landing page`,
      user,
    })

    return {
      kind: 'eduwisata#pageTexts',
      texts: finalTexts,
      updatedAt: updated.updatedAt,
    }
  }

  const resetPageTexts = async (user) => {
    const defaults = mergePageTexts(DEFAULT_PAGE_TEXTS)
    const updated = await db.siteSetting.upsert({
      where: { key: PAGE_TEXT_SETTING_KEY },
      update: { value: defaults },
      create: { key: PAGE_TEXT_SETTING_KEY, value: defaults },
    })

    await notify({
      action: 'UPDATE',
      entityType: 'PAGE_TEXT',
      entityId: PAGE_TEXT_SETTING_KEY,
      entityTitle: 'Reset Teks Halaman',
      message: `${user?.name || 'Admin'} mereset teks halaman ke pengaturan default`,
      user,
    })

    return {
      kind: 'eduwisata#pageTexts',
      texts: defaults,
      updatedAt: updated.updatedAt,
    }
  }

  return {
    getPageTexts,
    updatePageTexts,
    resetPageTexts,
  }
}

const defaultService = createPageTextService()

export const { getPageTexts, updatePageTexts, resetPageTexts } = defaultService
