import { prisma } from '../config/prisma.js'
import {
  DEFAULT_FOOTER_CONFIG,
  DEFAULT_FOOTER_SOCIALS,
  sanitizeFooterConfig,
  sanitizeFooterSocials,
} from '../constants/footerSocialDefaults.js'
import { recordActivity } from './notification.service.js'

const FOOTER_SOCIALS_KEY = 'footer_socials'

export const createFooterSocialService = (db = prisma, notify = recordActivity) => {
  const readSettingSafe = async () => {
    try {
      return await db.siteSetting.findUnique({ where: { key: FOOTER_SOCIALS_KEY } })
    } catch (err) {
      if (err?.code === 'P2021') return null
      throw err
    }
  }

  const getFooterSocials = async ({ onlyEnabled = false } = {}) => {
    const row = await readSettingSafe()
    const items = sanitizeFooterSocials(row?.value?.items)
    const config = sanitizeFooterConfig(row?.value?.config)

    const filtered = onlyEnabled
      ? config.showSocials
        ? items.filter((item) => item.enabled)
        : []
      : items

    return {
      kind: 'eduwisata#footerSocialList',
      items: filtered,
      config,
      updatedAt: row?.updatedAt || null,
    }
  }

  const updateFooterSocials = async (payload, user) => {
    const existingRow = await readSettingSafe()
    const existingItems = sanitizeFooterSocials(existingRow?.value?.items)
    const existingConfig = sanitizeFooterConfig(existingRow?.value?.config)

    const isArrayPayload = Array.isArray(payload)
    const incomingItems = isArrayPayload ? payload : payload?.items
    const incomingConfig = isArrayPayload ? undefined : payload?.config

    const normalizedItems = incomingItems ? sanitizeFooterSocials(incomingItems) : existingItems
    const normalizedConfig = incomingConfig
      ? sanitizeFooterConfig({ ...existingConfig, ...incomingConfig })
      : existingConfig

    const updated = await db.siteSetting.upsert({
      where: { key: FOOTER_SOCIALS_KEY },
      update: { value: { items: normalizedItems, config: normalizedConfig } },
      create: { key: FOOTER_SOCIALS_KEY, value: { items: normalizedItems, config: normalizedConfig } },
    })

    if (notify) {
      await notify({
        action: 'UPDATE',
        entityType: 'FOOTER_SOCIAL',
        entityId: FOOTER_SOCIALS_KEY,
        entityTitle: 'Pengaturan Footer Website',
        message: `${user?.name || 'Admin'} memperbarui pengaturan konten & sosial media footer`,
        user,
      })
    }

    return {
      kind: 'eduwisata#footerSocialList',
      items: normalizedItems,
      config: normalizedConfig,
      updatedAt: updated.updatedAt,
    }
  }

  const resetFooterSocials = async (user) => {
    const defaultItems = DEFAULT_FOOTER_SOCIALS.map((item) => ({ ...item }))
    const defaultConfig = sanitizeFooterConfig(DEFAULT_FOOTER_CONFIG)
    const updated = await db.siteSetting.upsert({
      where: { key: FOOTER_SOCIALS_KEY },
      update: { value: { items: defaultItems, config: defaultConfig } },
      create: { key: FOOTER_SOCIALS_KEY, value: { items: defaultItems, config: defaultConfig } },
    })

    if (notify) {
      await notify({
        action: 'UPDATE',
        entityType: 'FOOTER_SOCIAL',
        entityId: FOOTER_SOCIALS_KEY,
        entityTitle: 'Reset Footer Default',
        message: `${user?.name || 'Admin'} mereset konten & sosial media footer ke pengaturan default`,
        user,
      })
    }

    return {
      kind: 'eduwisata#footerSocialList',
      items: defaultItems,
      config: defaultConfig,
      updatedAt: updated.updatedAt,
    }
  }

  return {
    getFooterSocials,
    updateFooterSocials,
    resetFooterSocials,
  }
}

const defaultFooterSocialService = createFooterSocialService()

export const getFooterSocials = defaultFooterSocialService.getFooterSocials
export const updateFooterSocials = defaultFooterSocialService.updateFooterSocials
export const resetFooterSocials = defaultFooterSocialService.resetFooterSocials
