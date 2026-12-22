export const DEFAULT_PARTNERS = []

const cleanString = (value, maxLength = 500) => {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, maxLength)
}

export const sanitizePartnerItem = (raw = {}, fallbackIndex = 0) => {
  const id = cleanString(raw.id, 80) || `partner-${Date.now()}-${fallbackIndex + 1}`
  const name = cleanString(raw.name, 140) || `Mitra ${fallbackIndex + 1}`
  const logoUrl = typeof raw.logoUrl === 'string' ? raw.logoUrl.trim() : ''
  const sector = cleanString(raw.sector, 120) || 'Mitra Strategis'
  const cooperationField = cleanString(raw.cooperationField, 120) || 'Kolaborasi CSR'
  const cooperationScope =
    cleanString(raw.cooperationScope, 320) ||
    'Kerja sama pengembangan eduwisata dan pemberdayaan masyarakat.'
  const story = cleanString(raw.story, 2000) || cooperationScope
  const impactMetric = cleanString(raw.impactMetric, 140)
  const period = cleanString(raw.period, 80)
  const websiteUrl = cleanString(raw.websiteUrl, 300)
  const isActive = typeof raw.isActive === 'boolean' ? raw.isActive : true
  const order = Number.isFinite(Number(raw.order)) ? Number(raw.order) : fallbackIndex + 1

  return {
    kind: 'eduwisata#partner',
    id,
    name,
    logoUrl,
    sector,
    cooperationField,
    cooperationScope,
    story,
    impactMetric,
    period,
    websiteUrl,
    isActive,
    order,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  }
}

export const normalizePartnerList = (rawList) => {
  if (!Array.isArray(rawList)) {
    return []
  }

  return rawList
    .map((item, idx) => sanitizePartnerItem(item, idx))
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx + 1 }))
}
