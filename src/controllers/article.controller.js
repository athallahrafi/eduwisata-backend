import * as articleService from '../services/article.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendPaginated, sendSuccess } from '../utils/apiResponse.js'

export const listArticles = asyncHandler(async (req, res) => {
  const result = await articleService.listArticles(req.query)
  return sendPaginated(res, {
    kind: 'eduwisata#articleList',
    context: 'eduwisata.articles.list',
    ...result,
  })
})

export const listPublicArticles = asyncHandler(async (req, res) => {
  const result = await articleService.listArticles({
    ...req.query,
    status: 'PUBLISHED',
    onlyDeleted: false,
  })
  return sendPaginated(res, {
    kind: 'eduwisata#articleList',
    context: 'eduwisata.public.articles.list',
    ...result,
  })
})

export const getArticle = asyncHandler(async (req, res) => {
  const article = await articleService.getArticleById(req.params.id)
  return sendSuccess(res, article, {
    context: 'eduwisata.articles.get',
  })
})

export const getPublicArticleBySlug = asyncHandler(async (req, res) => {
  const article = await articleService.getArticleBySlug(req.params.slug, {
    publishedOnly: true,
  })
  return sendSuccess(res, article, {
    context: 'eduwisata.public.articles.get',
  })
})

export const createArticle = asyncHandler(async (req, res) => {
  const article = await articleService.createArticle(req.body, req.user)
  return sendSuccess(res, article, {
    httpCode: 201,
    context: 'eduwisata.articles.create',
  })
})

export const updateArticle = asyncHandler(async (req, res) => {
  const article = await articleService.updateArticle(req.params.id, req.body, req.user)
  return sendSuccess(res, article, {
    context: 'eduwisata.articles.update',
  })
})

export const updateArticleStatus = asyncHandler(async (req, res) => {
  const article = await articleService.updateArticleStatus(req.params.id, req.body.status, req.user)
  return sendSuccess(res, article, {
    context: 'eduwisata.articles.patchStatus',
  })
})

export const deleteArticle = asyncHandler(async (req, res) => {
  const result = await articleService.deleteArticle(req.params.id, req.user)
  return sendSuccess(res, result, {
    context: 'eduwisata.articles.delete',
  })
})
