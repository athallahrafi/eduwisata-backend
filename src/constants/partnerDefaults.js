const encodeSvgDataUri = (svg) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`

export const FAANG_LOGOS = {
  meta: encodeSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 48" width="180" height="48">
      <path d="M22 15c-6.5 0-12 6.8-12 12.2 0 3.7 2.2 5.8 5.1 5.8 2.8 0 4.8-1.9 7.6-6.2l2.1-3.3 1.9 3.1c2.8 4.4 4.8 6.4 7.7 6.4 2.9 0 5-2.1 5-5.8C39.4 21.8 33.9 15 27.5 15c-3 0-4.9 1.6-6.2 3.3C20 16.6 24.9 15 22 15Zm-6.8 14.4c-1.2 0-1.9-.9-1.9-2.3 0-3.4 3.4-8.4 7.3-8.4 1.6 0 2.9.8 4.1 2.4l-2.4 3.8c-2.2 3.4-3.7 4.5-7.1 4.5Zm19.1 0c-3.4 0-4.9-1.1-7.2-4.6l-1.9-3c1.2-1.8 2.5-3.1 4.3-3.1 3.8 0 7.1 5 7.1 8.4 0 1.4-.7 2.3-2.3 2.3Z" fill="#0866FF"/>
      <text x="50" y="32" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="700" fill="#1C2B33">Meta</text>
    </svg>
  `),
  amazon: encodeSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 48" width="180" height="48">
      <text x="20" y="29" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="700" letter-spacing="-0.5" fill="#232F3E">amazon</text>
      <path d="M32 35c18 10 42 10 62 0" fill="none" stroke="#FF9900" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M89 32l7 2.5-3.2 6" fill="none" stroke="#FF9900" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `),
  apple: encodeSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 48" width="180" height="48">
      <path d="M33.2 14.3c1.1-1.3 1.8-3.1 1.6-4.9-1.6.1-3.5 1.1-4.6 2.4-1 1.1-1.9 3-1.6 4.8 1.8.1 3.5-.9 4.6-2.3Zm3.5 11.4c0-3.6 3-5.4 3.1-5.5-1.7-2.5-4.3-2.8-5.2-2.9-2.2-.2-4.3 1.3-5.4 1.3-1.1 0-2.9-1.3-4.7-1.2-2.4 0-4.6 1.4-5.9 3.6-2.5 4.4-.6 10.9 1.8 14.5 1.2 1.7 2.6 3.7 4.5 3.6 1.8-.1 2.5-1.2 4.7-1.2 2.2 0 2.8 1.2 4.7 1.1 2 0 3.2-1.8 4.4-3.5 1.4-2 2-4 2-4.1-.1 0-4-1.5-4-5.6Z" fill="#1D1D1F"/>
      <text x="52" y="32" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="600" fill="#1D1D1F">Apple</text>
    </svg>
  `),
  netflix: encodeSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 48" width="180" height="48">
      <text x="20" y="33" font-family="Arial Black, Arial, sans-serif" font-size="25" font-weight="900" letter-spacing="1.5" fill="#E50914">NETFLIX</text>
    </svg>
  `),
  google: encodeSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 48" width="180" height="48">
      <text x="20" y="33" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="700" letter-spacing="-0.6">
        <tspan fill="#4285F4">G</tspan><tspan fill="#EA4335">o</tspan><tspan fill="#FBBC05">o</tspan><tspan fill="#4285F4">g</tspan><tspan fill="#34A853">l</tspan><tspan fill="#EA4335">e</tspan>
      </text>
    </svg>
  `),
}

export const DEFAULT_PARTNERS = [
  {
    id: 'partner-meta',
    name: 'Meta',
    logoUrl: FAANG_LOGOS.meta,
    sector: 'Teknologi & Media Sosial',
    cooperationField: 'CSR Digital & Komunitas',
    cooperationScope:
      'Pelatihan pemasaran digital desa wisata & pendampingan promosi produk olahan warga berbasis komunitas.',
    story:
      'Melalui program pemberdayaan komunitas digital, tim relawan membantu kelompok tani dan UMKM sekitar Belik Ayu memetakan konten edukasi panen buah serta mengelola promosi wisata keluarga secara mandiri.',
    impactMetric: '45 UMKM & Pemuda Desa Terlatih',
    period: '2024 – Sekarang',
    websiteUrl: 'https://about.meta.com',
    isActive: true,
    order: 1,
  },
  {
    id: 'partner-amazon',
    name: 'Amazon',
    logoUrl: FAANG_LOGOS.amazon,
    sector: 'E-Commerce & Logistik',
    cooperationField: 'Pemberdayaan UMKM & Rantai Pasok',
    cooperationScope:
      'Dukungan pengemasan ramah lingkungan dan distribusi produk olahan hasil kebun warga ke pasar regional.',
    story:
      'Kolaborasi CSR difokuskan pada peningkatan standar kemasan higienis serta manajemen stok hasil panen musiman agar produk kelompok wanita tani memiliki daya saing lebih baik.',
    impactMetric: '1.200+ Kemasan Ramah Lingkungan',
    period: '2024 – Sekarang',
    websiteUrl: 'https://sustainability.aboutamazon.com',
    isActive: true,
    order: 2,
  },
  {
    id: 'partner-apple',
    name: 'Apple',
    logoUrl: FAANG_LOGOS.apple,
    sector: 'Teknologi & Edukasi',
    cooperationField: 'Edukasi & Konservasi',
    cooperationScope:
      'Dukungan kurikulum wisata edukasi lingkungan untuk pelajar serta konservasi kebun buah produktif.',
    story:
      'Program dukungan pendidikan luar ruang membantu penyusunan modul pengenalan biodiversitas tanaman lokal serta pendataan pertumbuhan bibit pohon buah di kawasan Taman Edukasi Belik Ayu.',
    impactMetric: '24 Sekolah & 600+ Siswa Terfasilitasi',
    period: '2023 – Sekarang',
    websiteUrl: 'https://www.apple.com/environment/',
    isActive: true,
    order: 3,
  },
  {
    id: 'partner-netflix',
    name: 'Netflix',
    logoUrl: FAANG_LOGOS.netflix,
    sector: 'Media & Produksi Konten',
    cooperationField: 'Dokumentasi & Budaya Lokal',
    cooperationScope:
      'Produksi video dokumenter kisah petani penggerak ekowisata dan pelestarian kearifan lokal.',
    story:
      'Program CSR kreatif mengangkat profil petani pengelola Belik Ayu ke dalam seri dokumenter singkat agar praktik pertanian berkelanjutan dan wisata desa semakin dikenal publik luas.',
    impactMetric: '12 Serial Video Eduwisata Terpublikasi',
    period: '2024 – Sekarang',
    websiteUrl: 'https://about.netflix.com',
    isActive: true,
    order: 4,
  },
  {
    id: 'partner-google',
    name: 'Google',
    logoUrl: FAANG_LOGOS.google,
    sector: 'Teknologi & Informasi',
    cooperationField: 'Digitalisasi Wisata & Peta Resmi',
    cooperationScope:
      'Integrasi lokasi resmi Taman Edukasi Belik Ayu, literasi digital pengelola, serta sistem informasi pengunjung.',
    story:
      'Melalui dukungan inisiatif digital lokal, profil lokasi resmi Taman Edukasi Belik Ayu terverifikasi dengan informasi rute kunjungan akurat sehingga memudahkan keluarga dan rombongan sekolah berkunjung.',
    impactMetric: '3x Kenaikan Akses Informasi Lokasi Resmi',
    period: '2023 – Sekarang',
    websiteUrl: 'https://about.google',
    isActive: true,
    order: 5,
  },
]

const cleanString = (value, maxLength = 500) => {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, maxLength)
}

export const sanitizePartnerItem = (raw = {}, fallbackIndex = 0) => {
  const id =
    cleanString(raw.id, 80) || `partner-${Date.now()}-${fallbackIndex + 1}`
  const name = cleanString(raw.name, 140) || `Mitra ${fallbackIndex + 1}`
  const logoUrl = typeof raw.logoUrl === 'string' ? raw.logoUrl.trim() : ''
  const sector = cleanString(raw.sector, 120) || 'Mitra Strategis'
  const cooperationField =
    cleanString(raw.cooperationField, 120) || 'Kolaborasi CSR'
  const cooperationScope =
    cleanString(raw.cooperationScope, 320) ||
    'Kerja sama pengembangan eduwisata dan pemberdayaan masyarakat.'
  const story = cleanString(raw.story, 2000) || cooperationScope
  const impactMetric = cleanString(raw.impactMetric, 140)
  const period = cleanString(raw.period, 80)
  const websiteUrl = cleanString(raw.websiteUrl, 300)
  const isActive = typeof raw.isActive === 'boolean' ? raw.isActive : true
  const order = Number.isFinite(Number(raw.order))
    ? Number(raw.order)
    : fallbackIndex + 1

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
    return DEFAULT_PARTNERS.map((item, idx) => sanitizePartnerItem(item, idx))
  }

  return rawList
    .map((item, idx) => sanitizePartnerItem(item, idx))
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx + 1 }))
}
