import { ApiError } from '../utils/ApiError.js'

/**
 * Validates req.body, req.query, and/or req.params using Zod schemas
 * and maps issues to Google JSON Style Guide error items.
 */
export const validate = (schemas = {}) => {
  return (req, res, next) => {
    const locations = ['params', 'query', 'body']
    const collectedErrors = []

    for (const loc of locations) {
      const schema = schemas[loc]
      if (!schema) continue

      const result = schema.safeParse(req[loc])
      if (!result.success) {
        for (const issue of result.error.issues) {
          collectedErrors.push({
            domain: 'validation',
            reason: 'invalidField',
            message: issue.message,
            location: issue.path.join('.') || loc,
            locationType: loc,
          })
        }
      } else {
        req[loc] = result.data
      }
    }

    if (collectedErrors.length > 0) {
      return next(
        ApiError.badRequest('Permintaan tidak valid. Periksa kembali input Anda.', collectedErrors),
      )
    }

    return next()
  }
}
