import { GOOGLE_STATUS } from '../constants/googleStatus.js'

/**
 * Operational API Error following Google JSON Style Guide & Google API Error Model
 */
export class ApiError extends Error {
  constructor({
    httpCode = 500,
    status = GOOGLE_STATUS.INTERNAL.status,
    message = 'Internal server error.',
    errors = [],
  }) {
    super(message)
    this.name = 'ApiError'
    this.httpCode = httpCode
    this.status = status
    this.errors = errors
    Error.captureStackTrace(this, this.constructor)
  }

  static badRequest(message = 'Request is invalid.', errors = []) {
    return new ApiError({
      httpCode: GOOGLE_STATUS.INVALID_ARGUMENT.httpCode,
      status: GOOGLE_STATUS.INVALID_ARGUMENT.status,
      message,
      errors,
    })
  }

  static unauthorized(message = 'Authentication is required.', errors = []) {
    return new ApiError({
      httpCode: GOOGLE_STATUS.UNAUTHENTICATED.httpCode,
      status: GOOGLE_STATUS.UNAUTHENTICATED.status,
      message,
      errors:
        errors.length > 0
          ? errors
          : [
              {
                domain: 'auth',
                reason: 'unauthenticated',
                message,
              },
            ],
    })
  }

  static forbidden(message = 'Permission denied.', errors = []) {
    return new ApiError({
      httpCode: GOOGLE_STATUS.PERMISSION_DENIED.httpCode,
      status: GOOGLE_STATUS.PERMISSION_DENIED.status,
      message,
      errors:
        errors.length > 0
          ? errors
          : [
              {
                domain: 'auth',
                reason: 'forbidden',
                message,
              },
            ],
    })
  }

  static notFound(message = 'Resource not found.', errors = []) {
    return new ApiError({
      httpCode: GOOGLE_STATUS.NOT_FOUND.httpCode,
      status: GOOGLE_STATUS.NOT_FOUND.status,
      message,
      errors:
        errors.length > 0
          ? errors
          : [
              {
                domain: 'global',
                reason: 'notFound',
                message,
              },
            ],
    })
  }

  static conflict(message = 'Resource already exists.', errors = []) {
    return new ApiError({
      httpCode: GOOGLE_STATUS.ALREADY_EXISTS.httpCode,
      status: GOOGLE_STATUS.ALREADY_EXISTS.status,
      message,
      errors:
        errors.length > 0
          ? errors
          : [
              {
                domain: 'global',
                reason: 'duplicate',
                message,
              },
            ],
    })
  }
}
