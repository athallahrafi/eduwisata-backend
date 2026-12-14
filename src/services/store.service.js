import { STORES_DATA } from '../data/stores.js'

const VALID_TYPES = new Set(['brand', 'mitra'])

export function isValidStore(store) {
  if (!store || typeof store !== 'object') return false
  if (typeof store.name !== 'string' || store.name.trim().length === 0) return false
  if (
    typeof store.lat !== 'number' ||
    !Number.isFinite(store.lat) ||
    store.lat < -90 ||
    store.lat > 90
  ) {
    return false
  }
  if (
    typeof store.lng !== 'number' ||
    !Number.isFinite(store.lng) ||
    store.lng < -180 ||
    store.lng > 180
  ) {
    return false
  }
  return true
}

function normalizeStore(store) {
  const normalizedType = VALID_TYPES.has(store.type) ? store.type : 'brand'
  return {
    id: store.id,
    name: store.name.trim(),
    type: normalizedType,
    city: typeof store.city === 'string' ? store.city.trim() : '',
    address: typeof store.address === 'string' ? store.address.trim() : '',
    phone: typeof store.phone === 'string' ? store.phone.trim() : '',
    openingHours: typeof store.openingHours === 'string' ? store.openingHours.trim() : '',
    lat: store.lat,
    lng: store.lng,
    photoUrl: typeof store.photoUrl === 'string' ? store.photoUrl.trim() : '',
    routeUrl: typeof store.routeUrl === 'string' ? store.routeUrl.trim() : '',
  }
}

export async function listStores({ type, city, q } = {}) {
  let items = STORES_DATA.filter(isValidStore).map(normalizeStore)

  if (type && typeof type === 'string') {
    const cleanType = type.trim().toLowerCase()
    if (VALID_TYPES.has(cleanType)) {
      items = items.filter((item) => item.type === cleanType)
    }
  }

  if (city && typeof city === 'string' && city.trim()) {
    const cleanCity = city.trim().toLowerCase()
    items = items.filter((item) => item.city.toLowerCase() === cleanCity)
  }

  if (q && typeof q === 'string' && q.trim()) {
    const keyword = q.trim().toLowerCase()
    items = items.filter(
      (item) =>
        item.name.toLowerCase().includes(keyword) ||
        item.address.toLowerCase().includes(keyword) ||
        item.city.toLowerCase().includes(keyword),
    )
  }

  return items
}

export async function getStoreById(id) {
  const validItems = STORES_DATA.filter(isValidStore).map(normalizeStore)
  const target = validItems.find((item) => String(item.id) === String(id))
  return target || null
}
