export const OUTLET_BRAND_PRESETS = [
  {
    id: 'shopee',
    label: 'Shopee',
    color: '#ee4d2d',
    placeholder: 'https://shopee.co.id/nama-toko',
    allowInternalPath: false,
  },
  {
    id: 'tokopedia',
    label: 'Tokopedia',
    color: '#03ac0e',
    placeholder: 'https://www.tokopedia.com/nama-toko',
    allowInternalPath: false,
  },
  {
    id: 'tiktok_shop',
    label: 'TikTok Shop',
    color: '#111827',
    placeholder: 'https://www.tiktok.com/@nama-toko',
    allowInternalPath: false,
  },
  {
    id: 'blibli',
    label: 'Blibli',
    color: '#0095da',
    placeholder: 'https://www.blibli.com/merchant/nama-toko',
    allowInternalPath: false,
  },
  {
    id: 'lazada',
    label: 'Lazada',
    color: '#0f146d',
    placeholder: 'https://www.lazada.co.id/shop/nama-toko',
    allowInternalPath: false,
  },
  {
    id: 'bukalapak',
    label: 'Bukalapak',
    color: '#e31e52',
    placeholder: 'https://www.bukalapak.com/u/nama-toko',
    allowInternalPath: false,
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    color: '#16a34a',
    placeholder: '0812-0000-0001 atau https://wa.me/6281200000001',
    allowInternalPath: false,
  },
  {
    id: 'offline_store',
    label: 'Outlet Resmi',
    color: '#2d4f3c',
    placeholder: '/alamat atau https://maps.google.com/?q=...',
    allowInternalPath: true,
  },
  {
    id: 'custom',
    label: 'Custom / Lainnya',
    color: '#8c4a7e',
    placeholder: 'https://toko-online-anda.com',
    allowInternalPath: false,
  },
]

export const OUTLET_BRAND_KEYS = OUTLET_BRAND_PRESETS.map((preset) => preset.id)

export const OUTLET_BRAND_MAP = OUTLET_BRAND_PRESETS.reduce((acc, preset) => {
  acc[preset.id] = preset
  return acc
}, {})

export const DEFAULT_OUTLETS = [
  {
    id: 'outlet-whatsapp',
    brand: 'whatsapp',
    name: 'WhatsApp',
    url: 'https://wa.me/6281200000001',
    logoUrl: '',
    isActive: true,
    order: 1,
  },
  {
    id: 'outlet-resmi',
    brand: 'offline_store',
    name: 'Outlet Belik Ayu',
    url: '/alamat',
    logoUrl: '',
    isActive: true,
    order: 2,
  },
]

export const normalizeOutletUrl = (brand, rawUrl) => {
  if (typeof rawUrl !== 'string') return ''
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''

  if (brand === 'whatsapp' && !/^https?:\/\//i.test(trimmed)) {
    const digits = trimmed.replace(/\D/g, '')
    if (digits.length >= 8 && digits.length <= 15) {
      const intlDigits = digits.startsWith('0') ? `62${digits.slice(1)}` : digits
      return `https://wa.me/${intlDigits}`
    }
  }

  return trimmed
}

export const isValidOutletUrlForBrand = (brand, rawUrl) => {
  const normalized = normalizeOutletUrl(brand, rawUrl)
  if (!normalized || normalized.length > 500) return false

  if (brand === 'offline_store' && normalized.startsWith('/') && !normalized.startsWith('//')) {
    return true
  }

  try {
    const parsed = new URL(normalized)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

const sanitizeLogoUrl = (rawLogoUrl) => {
  if (typeof rawLogoUrl !== 'string') return ''
  const trimmed = rawLogoUrl.trim()
  if (!trimmed) return ''
  if ((trimmed.startsWith('/') && !trimmed.startsWith('//')) || trimmed.startsWith('data:image/')) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : ''
  } catch {
    return ''
  }
}

export const sanitizeOutletItem = (raw = {}, fallbackIndex = 0) => {
  const brand = OUTLET_BRAND_MAP[raw.brand] ? raw.brand : 'custom'
  const preset = OUTLET_BRAND_MAP[brand]
  const name =
    typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : preset.label
  const normalizedUrl = normalizeOutletUrl(brand, raw.url)
  const url = isValidOutletUrlForBrand(brand, normalizedUrl)
    ? normalizedUrl.slice(0, 500)
    : brand === 'offline_store'
      ? '/alamat'
      : ''
  const external = /^https?:\/\//i.test(url)
  const now = new Date().toISOString()

  return {
    kind: 'eduwisata#outlet',
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : `outlet-${Date.now()}-${fallbackIndex + 1}`,
    brand,
    name,
    url,
    logoUrl: sanitizeLogoUrl(raw.logoUrl),
    isActive: typeof raw.isActive === 'boolean' ? raw.isActive : true,
    external,
    order: Number.isInteger(raw.order) && raw.order > 0 ? raw.order : fallbackIndex + 1,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
  }
}

export const normalizeOutletList = (rawItems) => {
  if (!Array.isArray(rawItems)) {
    return DEFAULT_OUTLETS.map((item, idx) => sanitizeOutletItem(item, idx))
  }

  return rawItems
    .filter((item) => item && typeof item === 'object')
    .map((item, idx) => sanitizeOutletItem(item, idx))
    .filter((item) => Boolean(item.url))
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
    .map((item, idx) => ({ ...item, order: idx + 1 }))
}
