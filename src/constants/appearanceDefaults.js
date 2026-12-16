export const DEFAULT_CAROUSEL_SLIDES = [
  {
    id: 'slide-1',
    imageUrl: '',
    title: 'Eduwisata Belik Ayu',
    description: 'Wisata edukasi alam, pertanian organik, dan pemberdayaan UMKM desa.',
    alt: 'Pemandangan Eduwisata Belik Ayu 1',
  },
  {
    id: 'slide-2',
    imageUrl: '',
    title: 'Belajar Bersama Alam',
    description: 'Paket kunjungan edukatif untuk pelajar, komunitas, dan keluarga.',
    alt: 'Pemandangan Eduwisata Belik Ayu 2',
  },
  {
    id: 'slide-3',
    imageUrl: '',
    title: 'Produk Lokal Berkualitas',
    description: 'Aneka olahan herbal, kuliner tradisional, dan kerajinan warga.',
    alt: 'Produk Lokal Eduwisata Belik Ayu',
  },
]

export const DEFAULT_PAGE_COVERS = {
  products: '',
  articles: '',
  about: '',
  partnership: '',
}

export const normalizeCarouselSlides = (rawSlides) => {
  if (!Array.isArray(rawSlides)) {
    return DEFAULT_CAROUSEL_SLIDES.map((s) => ({ ...s }))
  }

  return rawSlides.map((item, idx) => {
    const title = typeof item?.title === 'string' ? item.title.trim() : ''
    const description = typeof item?.description === 'string' ? item.description.trim() : ''
    const imageUrl = typeof item?.imageUrl === 'string' ? item.imageUrl.trim() : ''
    const alt = typeof item?.alt === 'string' && item.alt.trim() ? item.alt.trim() : title
    const id =
      typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : `slide-${idx + 1}`

    return {
      id,
      imageUrl,
      title,
      description,
      alt: alt || `Slide ${idx + 1}`,
    }
  })
}

export const normalizePageCovers = (rawCovers) => {
  const source = rawCovers && typeof rawCovers === 'object' ? rawCovers : {}
  const result = {}
  for (const key of Object.keys(DEFAULT_PAGE_COVERS)) {
    const val = source[key]
    result[key] = typeof val === 'string' ? val.trim() : ''
  }
  return result
}
