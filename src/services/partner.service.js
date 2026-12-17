import { prisma } from '../config/prisma.js'
import {
  DEFAULT_PARTNERS,
  normalizePartnerList,
  sanitizePartnerItem,
} from '../constants/partnerDefaults.js'
import { ApiError } from '../utils/ApiError.js'
import { recordActivity } from './notification.service.js'

const PARTNERS_SETTING_KEY = 'partners'

export const createPartnerService = (db = prisma, notify = recordActivity) => {
  const readSettingSafe = async () => {
    try {
      return await db.siteSetting.findUnique({ where: { key: PARTNERS_SETTING_KEY } })
    } catch (err) {
      if (err?.code === 'P2021') return null
      throw err
    }
  }

  const readPartnersRaw = async () => {
    const setting = await readSettingSafe()
    if (setting?.value && Array.isArray(setting.value.items)) {
      return normalizePartnerList(setting.value.items)
    }
    return DEFAULT_PARTNERS.map((item, idx) => sanitizePartnerItem(item, idx))
  }

  const savePartners = async (items) => {
    const normalized = items.map((item, idx) => ({
      ...item,
      order: idx + 1,
    }))
    const updated = await db.siteSetting.upsert({
      where: { key: PARTNERS_SETTING_KEY },
      update: { value: { items: normalized } },
      create: { key: PARTNERS_SETTING_KEY, value: { items: normalized } },
    })
    return { items: normalized, updatedAt: updated.updatedAt }
  }

  const listPartners = async ({ includeInactive = true, search = '', cooperationField = '' } = {}) => {
    const allItems = await readPartnersRaw()
    const query = search.trim().toLowerCase()
    const fieldFilter = cooperationField.trim().toLowerCase()

    const filtered = allItems.filter((item) => {
      if (!includeInactive && !item.isActive) return false
      if (fieldFilter && (item.cooperationField || '').toLowerCase() !== fieldFilter) {
        return false
      }
      if (query) {
        const hay = [
          item.name,
          item.sector,
          item.cooperationField,
          item.cooperationScope,
          item.story,
          item.impactMetric,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(query)) return false
      }
      return true
    })

    return {
      kind: 'eduwisata#partnerList',
      items: filtered,
      totalItems: filtered.length,
      totalAll: allItems.length,
    }
  }

  const getPartnerById = async (id) => {
    const items = await readPartnersRaw()
    const found = items.find((item) => item.id === id)
    if (!found) {
      throw ApiError.notFound('Data mitra tidak ditemukan.')
    }
    return found
  }

  const createPartner = async (payload, user) => {
    const current = await readPartnersRaw()
    const now = new Date().toISOString()
    const newItem = sanitizePartnerItem(
      {
        ...payload,
        id: `partner-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        order: current.length + 1,
        createdAt: now,
        updatedAt: now,
      },
      current.length,
    )

    const { items } = await savePartners([...current, newItem])

    await notify({
      action: 'CREATE',
      entityType: 'PARTNER',
      entityId: newItem.id,
      entityTitle: newItem.name,
      message: `${user?.name || 'Admin'} menambahkan mitra "${newItem.name}"`,
      user,
    })

    return items.find((item) => item.id === newItem.id) || newItem
  }

  const updatePartner = async (id, payload, user) => {
    const current = await readPartnersRaw()
    const idx = current.findIndex((item) => item.id === id)
    if (idx === -1) {
      throw ApiError.notFound('Data mitra tidak ditemukan.')
    }

    const updatedItem = sanitizePartnerItem(
      {
        ...current[idx],
        ...payload,
        id: current[idx].id,
        createdAt: current[idx].createdAt,
        updatedAt: new Date().toISOString(),
        order: current[idx].order,
      },
      idx,
    )

    const nextList = [...current]
    nextList[idx] = updatedItem
    await savePartners(nextList)

    await notify({
      action: 'UPDATE',
      entityType: 'PARTNER',
      entityId: updatedItem.id,
      entityTitle: updatedItem.name,
      message: `${user?.name || 'Admin'} memperbarui data mitra "${updatedItem.name}"`,
      user,
    })

    return updatedItem
  }

  const deletePartner = async (id, user) => {
    const current = await readPartnersRaw()
    const target = current.find((item) => item.id === id)
    if (!target) {
      throw ApiError.notFound('Data mitra tidak ditemukan.')
    }

    const nextList = current.filter((item) => item.id !== id)
    await savePartners(nextList)

    await notify({
      action: 'DELETE',
      entityType: 'PARTNER',
      entityId: target.id,
      entityTitle: target.name,
      message: `${user?.name || 'Admin'} menghapus mitra "${target.name}"`,
      user,
    })

    return {
      deleted: true,
      id: target.id,
    }
  }

  const reorderPartners = async (orderedIds, user) => {
    const current = await readPartnersRaw()
    const byId = new Map(current.map((item) => [item.id, item]))
    const reordered = []

    for (const id of orderedIds) {
      if (byId.has(id)) {
        reordered.push(byId.get(id))
        byId.delete(id)
      }
    }
    for (const remaining of byId.values()) {
      reordered.push(remaining)
    }

    const { items } = await savePartners(reordered)

    await notify({
      action: 'UPDATE',
      entityType: 'PARTNER',
      entityId: PARTNERS_SETTING_KEY,
      entityTitle: `Urutan Mitra (${items.length})`,
      message: `${user?.name || 'Admin'} mengatur ulang urutan tampilan mitra`,
      user,
    })

    return {
      kind: 'eduwisata#partnerList',
      items,
      totalItems: items.length,
    }
  }

  const resetPartners = async (user) => {
    const defaults = DEFAULT_PARTNERS.map((item, idx) => sanitizePartnerItem(item, idx))
    const { items } = await savePartners(defaults)

    await notify({
      action: 'UPDATE',
      entityType: 'PARTNER',
      entityId: PARTNERS_SETTING_KEY,
      entityTitle: 'Reset Daftar Mitra (FAANG)',
      message: `${user?.name || 'Admin'} mereset daftar mitra ke bawaan FAANG`,
      user,
    })

    return {
      kind: 'eduwisata#partnerList',
      items,
      totalItems: items.length,
    }
  }

  return {
    listPartners,
    getPartnerById,
    createPartner,
    updatePartner,
    deletePartner,
    reorderPartners,
    resetPartners,
  }
}

const defaultPartnerService = createPartnerService()

export const listPartners = defaultPartnerService.listPartners
export const getPartnerById = defaultPartnerService.getPartnerById
export const createPartner = defaultPartnerService.createPartner
export const updatePartner = defaultPartnerService.updatePartner
export const deletePartner = defaultPartnerService.deletePartner
export const reorderPartners = defaultPartnerService.reorderPartners
export const resetPartners = defaultPartnerService.resetPartners
