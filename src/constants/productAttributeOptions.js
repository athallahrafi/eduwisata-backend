export const CATEGORY_TYPES = ['anggrek', 'madu_lanceng']

export const ORCHID_TYPES = ['spesies', 'hibrida']
export const FLOWER_COLORS = [
  'putih',
  'ungu',
  'kuning',
  'merah_muda',
  'merah',
  'oranye',
  'hijau',
  'multiwarna',
  'lainnya',
]
export const FLOWER_PATTERNS = ['polos', 'bintik', 'garis', 'gradasi']
export const GROWTH_STAGES = ['seedling', 'remaja', 'dewasa', 'siap_berbunga']
export const BLOOM_STATUSES = ['berbunga', 'kuncup', 'belum_berbunga']
export const CARE_DIFFICULTIES = ['pemula', 'menengah', 'ahli']
export const LIGHT_REQUIREMENTS = ['rendah', 'sedang', 'tinggi']

export const HONEY_COLORS = ['kuning_bening', 'kuning_keemasan', 'cokelat', 'cokelat_tua']
export const HONEY_TASTES = ['asam_segar', 'manis_asam', 'manis']
export const HONEY_PACKAGE_TYPES = ['botol_kaca', 'botol_plastik', 'sachet']

export const resolveCategoryType = (category) => {
  if (!category) return null
  if (category.type === 'anggrek' || category.type === 'madu_lanceng') {
    return category.type
  }
  const slug = String(category.slug || category.name || '').toLowerCase()
  if (slug.includes('anggrek')) return 'anggrek'
  if (slug.includes('madu')) return 'madu_lanceng'
  return null
}
