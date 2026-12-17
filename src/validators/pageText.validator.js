import { z } from 'zod'
import { DEFAULT_PAGE_TEXTS } from '../constants/pageTextDefaults.js'

const buildSectionSchema = (fields) => {
  const shape = {}
  for (const key of Object.keys(fields)) {
    shape[key] = z.string().trim().min(1, `Field ${key} tidak boleh kosong.`).max(2000).optional()
  }
  return z.object(shape).strict().optional()
}

export const updatePageTextsSchema = {
  body: z
    .object({
      home: buildSectionSchema(DEFAULT_PAGE_TEXTS.home),
      products: buildSectionSchema(DEFAULT_PAGE_TEXTS.products),
      articles: buildSectionSchema(DEFAULT_PAGE_TEXTS.articles),
      about: buildSectionSchema(DEFAULT_PAGE_TEXTS.about),
      address: buildSectionSchema(DEFAULT_PAGE_TEXTS.address),
      partnership: buildSectionSchema(DEFAULT_PAGE_TEXTS.partnership),
      footer: buildSectionSchema(DEFAULT_PAGE_TEXTS.footer),
    })
    .strict()
    .refine((data) => Object.values(data).some((section) => section && Object.keys(section).length > 0), {
      message: 'Minimal satu teks halaman harus diisi untuk diperbarui.',
    }),
}
