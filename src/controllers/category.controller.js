import * as categoryService from '../services/category.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendPaginated, sendSuccess } from '../utils/apiResponse.js'

export const listCategories = asyncHandler(async (req, res) => {
  const result = await categoryService.listCategories(req.query)
  return sendPaginated(res, {
    kind: 'eduwisata#categoryList',
    context: 'eduwisata.categories.list',
    ...result,
  })
})

export const listPublicCategories = asyncHandler(async (req, res) => {
  const result = await categoryService.listCategories({
    ...req.query,
    activeProductsOnly: true,
  })
  return sendPaginated(res, {
    kind: 'eduwisata#categoryList',
    context: 'eduwisata.public.categories.list',
    ...result,
  })
})

export const getCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.getCategoryById(req.params.id)
  return sendSuccess(res, category, {
    context: 'eduwisata.categories.get',
  })
})

export const createCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.createCategory(req.body, req.user)
  return sendSuccess(res, category, {
    httpCode: 201,
    context: 'eduwisata.categories.create',
  })
})

export const updateCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.updateCategory(req.params.id, req.body, req.user)
  return sendSuccess(res, category, {
    context: 'eduwisata.categories.update',
  })
})

export const deleteCategory = asyncHandler(async (req, res) => {
  const result = await categoryService.deleteCategory(
    req.params.id,
    req.query.replacementCategoryId,
    req.user,
  )
  return sendSuccess(res, result, {
    context: 'eduwisata.categories.delete',
  })
})
