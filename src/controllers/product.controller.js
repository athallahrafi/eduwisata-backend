import * as productService from '../services/product.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendPaginated, sendSuccess } from '../utils/apiResponse.js'

export const listProducts = asyncHandler(async (req, res) => {
  const result = await productService.listProducts(req.query)
  return sendPaginated(res, {
    kind: 'eduwisata#productList',
    context: 'eduwisata.products.list',
    ...result,
  })
})

export const listPublicProducts = asyncHandler(async (req, res) => {
  const result = await productService.listProducts({
    ...req.query,
    status: 'ACTIVE',
    onlyDeleted: false,
  })
  return sendPaginated(res, {
    kind: 'eduwisata#productList',
    context: 'eduwisata.public.products.list',
    ...result,
  })
})

export const getProduct = asyncHandler(async (req, res) => {
  const product = await productService.getProductById(req.params.id)
  return sendSuccess(res, product, {
    context: 'eduwisata.products.get',
  })
})

export const getPublicProductBySlug = asyncHandler(async (req, res) => {
  const product = await productService.getProductBySlug(req.params.slug, {
    activeOnly: true,
  })
  return sendSuccess(res, product, {
    context: 'eduwisata.public.products.get',
  })
})

export const createProduct = asyncHandler(async (req, res) => {
  const product = await productService.createProduct(req.body, req.user)
  return sendSuccess(res, product, {
    httpCode: 201,
    context: 'eduwisata.products.create',
  })
})

export const updateProduct = asyncHandler(async (req, res) => {
  const product = await productService.updateProduct(req.params.id, req.body, req.user)
  return sendSuccess(res, product, {
    context: 'eduwisata.products.update',
  })
})

export const updateProductFlags = asyncHandler(async (req, res) => {
  const product = await productService.updateProductFlags(req.params.id, req.body, req.user)
  return sendSuccess(res, product, {
    context: 'eduwisata.products.patchStatus',
  })
})

export const deleteProduct = asyncHandler(async (req, res) => {
  const result = await productService.deleteProduct(req.params.id, req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.products.delete',
  })
})
