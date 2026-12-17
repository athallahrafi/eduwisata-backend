export const FOOTER_SOCIAL_BASE_URLS = {
  instagram: 'https://instagram.com/',
  tiktok: 'https://tiktok.com/@',
  whatsapp: 'https://wa.me/',
  youtube: 'https://youtube.com/@',
  facebook: 'https://facebook.com/',
}

const DOMAIN_PREFIX_PATTERNS = {
  instagram: /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/+/i,
  tiktok: /^(?:https?:\/\/)?(?:www\.)?tiktok\.com\/+@?/i,
  whatsapp: /^(?:https?:\/\/)?(?:wa\.me\/+|api\.whatsapp\.com\/send\/?\?phone=)/i,
  youtube: /^(?:https?:\/\/)?(?:www\.)?youtube\.com\/+@?/i,
  facebook: /^(?:https?:\/\/)?(?:www\.)?facebook\.com\/+/i,
}

export const extractFooterSocialHandle = (id, rawValue) => {
  if (typeof rawValue !== 'string') return ''
  let cleaned = rawValue.trim()
  const pattern = DOMAIN_PREFIX_PATTERNS[id]
  if (pattern) {
    cleaned = cleaned.replace(pattern, '')
  }
  cleaned = cleaned.replace(/^\/+|\/+$/g, '')
  if (id === 'whatsapp') {
    cleaned = cleaned.split(/[/?#]/)[0].trim()
    return cleaned.slice(0, 100)
  }
  // Remove leading @ and URL query/hash fragments for handle-based URLs
  cleaned = cleaned.split(/[?#]/)[0].replace(/^@+/, '').replace(/\/+$/, '').trim()
  return cleaned.slice(0, 100)
}

export const buildFooterSocialUrl = (id, rawUsername) => {
  const baseUrl = FOOTER_SOCIAL_BASE_URLS[id]
  if (!baseUrl) return ''

  const handle = extractFooterSocialHandle(id, rawUsername)
  if (id === 'whatsapp') {
    const digits = handle.replace(/\D/g, '')
    if (!digits) return ''
    const intlDigits = digits.startsWith('0') ? `62${digits.slice(1)}` : digits
    return `${baseUrl}${intlDigits}`
  }

  const slug = handle.replace(/\s+/g, '')
  return slug ? `${baseUrl}${slug}` : baseUrl
}

export const DEFAULT_FOOTER_SOCIALS = [
  {
    id: 'instagram',
    platform: 'instagram',
    label: 'Instagram',
    baseUrl: FOOTER_SOCIAL_BASE_URLS.instagram,
    username: 'naraksaberdampak.uad2026',
    url: 'https://instagram.com/naraksaberdampak.uad2026',
    enabled: true,
  },
  {
    id: 'tiktok',
    platform: 'tiktok',
    label: 'TikTok',
    baseUrl: FOOTER_SOCIAL_BASE_URLS.tiktok,
    username: 'eduwisata.belikayu',
    url: 'https://tiktok.com/@eduwisata.belikayu',
    enabled: true,
  },
  {
    id: 'whatsapp',
    platform: 'whatsapp',
    label: 'WhatsApp',
    baseUrl: FOOTER_SOCIAL_BASE_URLS.whatsapp,
    username: '0812-0000-0001',
    url: 'https://wa.me/6281200000001',
    enabled: true,
  },
  {
    id: 'youtube',
    platform: 'youtube',
    label: 'YouTube',
    baseUrl: FOOTER_SOCIAL_BASE_URLS.youtube,
    username: 'eduwisatabelikayu',
    url: 'https://youtube.com/@eduwisatabelikayu',
    enabled: false,
  },
  {
    id: 'facebook',
    platform: 'facebook',
    label: 'Facebook',
    baseUrl: FOOTER_SOCIAL_BASE_URLS.facebook,
    username: 'eduwisatabelikayu',
    url: 'https://facebook.com/eduwisatabelikayu',
    enabled: false,
  },
]

export const DEFAULT_FOOTER_CONFIG = {
  brandSubtitle: 'Wisata Edukasi & UMKM',
  navTitle: 'Navigasi',
  navLinks: [
    { label: 'Beranda', to: '/' },
    { label: 'Produk & Paket', to: '/produk' },
    { label: 'Artikel Edukasi', to: '/artikel' },
    { label: 'Tentang Kami', to: '/tentang' },
    { label: 'Kemitraan CSR', to: '/kemitraan' },
  ],
  visitTitle: 'Kunjungan & Alamat',
  visitAddress: '',
  visitHours: '',
  visitCtaLabel: 'Lihat Peta & Panduan Akses',
  socialTitle: 'Sosial Media',
  showSocials: true,
  copyrightText: 'Seluruh hak cipta dilindungi.',
  bottomLinks: [
    { label: 'Katalog', to: '/produk' },
    { label: 'Lokasi Resmi', to: '/alamat' },
    { label: 'Kemitraan', to: '/kemitraan' },
  ],
}

const VALID_PLATFORMS = new Set(['instagram', 'tiktok', 'whatsapp', 'youtube', 'facebook'])

export const sanitizeFooterSocials = (rawItems) => {
  if (!Array.isArray(rawItems)) {
    return DEFAULT_FOOTER_SOCIALS.map((item) => ({ ...item }))
  }

  const byId = new Map()
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue
    const id = typeof item.id === 'string' && VALID_PLATFORMS.has(item.id) ? item.id : null
    if (!id) continue
    byId.set(id, item)
  }

  return DEFAULT_FOOTER_SOCIALS.map((def) => {
    const incoming = byId.get(def.id) || {}
    const rawUsername = typeof incoming.username === 'string' ? incoming.username.trim() : ''
    const extracted = rawUsername
      ? /^https?:\/\//i.test(rawUsername)
        ? extractFooterSocialHandle(def.id, rawUsername)
        : rawUsername.slice(0, 100)
      : ''
    const username = extracted || def.username
    const enabled = typeof incoming.enabled === 'boolean' ? incoming.enabled : def.enabled

    return {
      ...def,
      baseUrl: FOOTER_SOCIAL_BASE_URLS[def.id],
      username,
      url: buildFooterSocialUrl(def.id, username) || def.url,
      enabled,
    }
  })
}

const cleanStr = (value, fallback, maxLen = 200) => {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, maxLen) : fallback
}

const sanitizeLinkList = (rawList, fallbackList) => {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return fallbackList.map((link) => ({ ...link }))
  }
  const cleaned = rawList
    .filter((item) => item && typeof item.label === 'string' && item.label.trim())
    .slice(0, 8)
    .map((item) => ({
      label: item.label.trim().slice(0, 60),
      to:
        typeof item.to === 'string' && item.to.trim()
          ? item.to.trim().slice(0, 200)
          : '/',
    }))

  return cleaned.length > 0 ? cleaned : fallbackList.map((link) => ({ ...link }))
}

export const sanitizeFooterConfig = (rawConfig) => {
  const source = rawConfig && typeof rawConfig === 'object' ? rawConfig : {}
  return {
    brandSubtitle: cleanStr(source.brandSubtitle, DEFAULT_FOOTER_CONFIG.brandSubtitle, 100),
    navTitle: cleanStr(source.navTitle, DEFAULT_FOOTER_CONFIG.navTitle, 80),
    navLinks: sanitizeLinkList(source.navLinks, DEFAULT_FOOTER_CONFIG.navLinks),
    visitTitle: cleanStr(source.visitTitle, DEFAULT_FOOTER_CONFIG.visitTitle, 80),
    visitAddress:
      typeof source.visitAddress === 'string' ? source.visitAddress.trim().slice(0, 400) : '',
    visitHours:
      typeof source.visitHours === 'string' ? source.visitHours.trim().slice(0, 200) : '',
    visitCtaLabel: cleanStr(source.visitCtaLabel, DEFAULT_FOOTER_CONFIG.visitCtaLabel, 80),
    socialTitle: cleanStr(source.socialTitle, DEFAULT_FOOTER_CONFIG.socialTitle, 80),
    showSocials:
      typeof source.showSocials === 'boolean'
        ? source.showSocials
        : DEFAULT_FOOTER_CONFIG.showSocials,
    copyrightText: cleanStr(source.copyrightText, DEFAULT_FOOTER_CONFIG.copyrightText, 160),
    bottomLinks: sanitizeLinkList(source.bottomLinks, DEFAULT_FOOTER_CONFIG.bottomLinks),
  }
}
