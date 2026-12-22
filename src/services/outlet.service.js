import { prisma } from '../config/prisma.js'
import {
  DEFAULT_OUTLETS,
  OUTLET_BRAND_PRESETS,
  isValidOutletUrlForBrand,
  normalizeOutletList,
  normalizeOutletUrl,
  sanitizeOutletItem,
} from '../constants/outletDefaults.js'
import { ApiError } from '../utils/ApiError.js'
import { recordActivity } from './notification.service.js'

const OUTLETS_SETTING_KEY = 'product_outlets'
const MAX_OUTLETS = 30

export const createOutletService = (db = prisma, notify = recordActivity) => {
  const readSettingSafe = async () => {
    try {
      return await db.siteSetting.findUnique({ where: { key: OUTLETS_SETTING_KEY } })
    } catch (err) {
      if (err?.code === 'P2021') return null
      throw err
    }
  }

  const readOutletsRaw = async () => {
    const setting = await readSettingSafe()
    if (setting?.value && Array.isArray(setting.value.items)) {
      return normalizeOutletList(setting.value.items)
    }
    return DEFAULT_OUTLETS.map((item, idx) => sanitizeOutletItem(item, idx))
  }

  const saveOutlets = async (items) => {
    const normalized = items.map((item, idx) => ({
      ...item,
      order: idx + 1,
    }))
    const updated = await db.siteSetting.upsert({
      where: { key: OUTLETS_SETTING_KEY },
      update: { value: { items: normalized } },
      create: { key: OUTLETS_SETTING_KEY, value: { items: normalized } },
    })
    return { items: normalized, updatedAt: updated.updatedAt }
  }

  const listOutlets = async ({ includeInactive = true, search = '', brand = '' } = {}) => {
    const allItems = await readOutletsRaw()
    const query = String(search || '').trim().toLowerCase()
    const brandFilter = String(brand || '').trim().toLowerCase()

    const filtered = allItems.filter((item) => {
      if (!includeInactive && !item.isActive) return false
      if (brandFilter && item.brand.toLowerCase() !== brandFilter) return false
      if (query) {
        const hay = [item.name, item.brand, item.url].filter(Boolean).join(' ').toLowerCase()
        if (!hay.includes(query)) return false
      }
      return true
    })

    return {
      kind: 'eduwisata#outletList',
      items: filtered,
      totalItems: filtered.length,
      totalAll: allItems.length,
      presets: OUTLET_BRAND_PRESETS,
    }
  }

  const getOutletById = async (id) => {
    const items = await readOutletsRaw()
    const found = items.find((item) => item.id === id)
    if (!found) {
      throw ApiError.notFound('Data outlet tidak ditemukan.')
    }
    return found
  }

  const createOutlet = async (payload, user) => {
    const current = await readOutletsRaw()
    if (current.length >= MAX_OUTLETS) {
      throw ApiError.badRequest(`Maksimal ${MAX_OUTLETS} outlet penjualan yang dapat disimpan.`)
    }

    const brand = payload.brand || 'custom'
    if (!isValidOutletUrlForBrand(brand, payload.url)) {
      throw ApiError.badRequest('Link outlet tidak valid untuk brand yang dipilih.', [
        { domain: 'validation', reason: 'invalidOutletUrl', location: 'url', locationType: 'body' },
      ])
    }

    const now = new Date().toISOString()
    const newItem = sanitizeOutletItem(
      {
        ...payload,
        brand,
        url: normalizeOutletUrl(brand, payload.url),
        id: `outlet-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        order: current.length + 1,
        createdAt: now,
        updatedAt: now,
      },
      current.length,
    )

    const { items } = await saveOutlets([...current, newItem])

    if (notify) {
      await notify({
        action: 'CREATE',
        entityType: 'OUTLET',
        entityId: newItem.id,
        entityTitle: newItem.name,
        message: `${user?.name || 'Admin'} menambahkan outlet "${newItem.name}"`,
        user,
      })
    }

    return items.find((item) => item.id === newItem.id) || newItem
  }

  const updateOutlet = async (id, payload, user) => {
    const current = await readOutletsRaw()
    const idx = current.findIndex((item) => item.id === id)
    if (idx === -1) {
      throw ApiError.notFound('Data outlet tidak ditemukan.')
    }

    const existing = current[idx]
    const finalBrand = payload.brand !== undefined ? payload.brand : existing.brand
    const rawFinalUrl = payload.url !== undefined ? payload.url : existing.url

    if (!isValidOutletUrlForBrand(finalBrand, rawFinalUrl)) {
      throw ApiError.badRequest('Link outlet tidak valid untuk brand yang dipilih.', [
        { domain: 'validation', reason: 'invalidOutletUrl', location: 'url', locationType: 'body' },
      ])
    }

    const updatedItem = sanitizeOutletItem(
      {
        ...existing,
        ...payload,
        id: existing.id,
        brand: finalBrand,
        url: normalizeOutletUrl(finalBrand, rawFinalUrl),
        order: existing.order,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      },
      idx,
    )

    const nextList = [...current]
    nextList[idx] = updatedItem
    await saveOutlets(nextList)

    if (notify) {
      await notify({
        action: 'UPDATE',
        entityType: 'OUTLET',
        entityId: updatedItem.id,
        entityTitle: updatedItem.name,
        message: `${user?.name || 'Admin'} memperbarui outlet "${updatedItem.name}"`,
        user,
      })
    }

    return updatedItem
  }

  const deleteOutlet = async (id, user) => {
    const current = await readOutletsRaw()
    const target = current.find((item) => item.id === id)
    if (!target) {
      throw ApiError.notFound('Data outlet tidak ditemukan.')
    }

    const nextList = current.filter((item) => item.id !== id)
    await saveOutlets(nextList)

    if (notify) {
      await notify({
        action: 'DELETE',
        entityType: 'OUTLET',
        entityId: target.id,
        entityTitle: target.name,
        message: `${user?.name || 'Admin'} menghapus outlet "${target.name}"`,
        user,
      })
    }

    return {
      deleted: true,
      id: target.id,
    }
  }

  const reorderOutlets = async (orderedIds, user) => {
    const current = await readOutletsRaw()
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

    const { items } = await saveOutlets(reordered)

    if (notify) {
      await notify({
        action: 'UPDATE',
        entityType: 'OUTLET',
        entityId: OUTLETS_SETTING_KEY,
        entityTitle: `Urutan Outlet (${items.length})`,
        message: `${user?.name || 'Admin'} mengatur ulang urutan tampilan outlet`,
        user,
      })
    }

    return {
      kind: 'eduwisata#outletList',
      items,
      totalItems: items.length,
      presets: OUTLET_BRAND_PRESETS,
    }
  }

  const resetOutlets = async (user) => {
    const defaults = DEFAULT_OUTLETS.map((item, idx) => sanitizeOutletItem(item, idx))
    const { items } = await saveOutlets(defaults)

    if (notify) {
      await notify({
        action: 'UPDATE',
        entityType: 'OUTLET',
        entityId: OUTLETS_SETTING_KEY,
        entityTitle: 'Reset Daftar Outlet Default',
        message: `${user?.name || 'Admin'} mereset daftar outlet ke bawaan`,
        user,
      })
    }

    return {
      kind: 'eduwisata#outletList',
      items,
      totalItems: items.length,
      presets: OUTLET_BRAND_PRESETS,
    }
  }

  return {
    listOutlets,
    getOutletById,
    createOutlet,
    updateOutlet,
    deleteOutlet,
    reorderOutlets,
    resetOutlets,
  }
}

const defaultOutletService = createOutletService()

export const listOutlets = defaultOutletService.listOutlets
export const getOutletById = defaultOutletService.getOutletById
export const createOutlet = defaultOutletService.createOutlet
export const updateOutlet = defaultOutletService.updateOutlet
export const deleteOutlet = defaultOutletService.deleteOutlet
export const reorderOutlets = defaultOutletService.reorderOutlets
export const resetOutlets = defaultOutletService.resetOutlets
