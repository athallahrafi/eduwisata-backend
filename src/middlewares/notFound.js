import { ApiError } from '../utils/ApiError.js'

export const notFoundHandler = (req, res, next) => {
  next(
    ApiError.notFound(`Endpoint "${req.method} ${req.originalUrl}" tidak ditemukan.`, [
      {
        domain: 'routing',
        reason: 'notFound',
        message: `Path ${req.originalUrl} tidak tersedia pada API ini.`,
        location: req.originalUrl,
        locationType: 'path',
      },
    ]),
  )
}
