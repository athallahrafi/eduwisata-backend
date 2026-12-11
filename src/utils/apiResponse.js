import { env } from '../config/env.js'

/**
 * Google JSON Style Guide Response Builders
 * Reference: https://google.github.io/styleguide/jsoncstyleguide.xml
 */

export const sendSuccess = (
  res,
  data,
  { httpCode = 200, context, id } = {},
) => {
  const payload = {
    apiVersion: env.API_VERSION,
    ...(context ? { context } : {}),
    ...(id ? { id } : {}),
    data,
  }
  return res.status(httpCode).json(payload)
}

export const sendPaginated = (
  res,
  { kind, items, totalItems, page = 1, limit = 10, context } = {},
) => {
  const safeLimit = Math.max(1, Number(limit) || 10)
  const safePage = Math.max(1, Number(page) || 1)
  const totalPages = Math.max(1, Math.ceil(totalItems / safeLimit))
  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * safeLimit + 1

  return sendSuccess(
    res,
    {
      kind,
      currentItemCount: items.length,
      itemsPerPage: safeLimit,
      startIndex,
      totalItems,
      pageIndex: safePage,
      totalPages,
      items,
    },
    { httpCode: 200, context },
  )
}

export const sendError = (
  res,
  { httpCode = 500, status = 'INTERNAL', message = 'Internal server error.', errors = [] } = {},
) => {
  return res.status(httpCode).json({
    apiVersion: env.API_VERSION,
    error: {
      code: httpCode,
      status,
      message,
      ...(errors.length > 0 ? { errors } : {}),
    },
  })
}
