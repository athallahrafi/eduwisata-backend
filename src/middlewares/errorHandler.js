import multer from 'multer'
import { Prisma } from '@prisma/client'
import { env } from '../config/env.js'
import { GOOGLE_STATUS } from '../constants/googleStatus.js'
import { ApiError } from '../utils/ApiError.js'
import { sendError } from '../utils/apiResponse.js'

export const errorHandler = (err, req, res, _next) => {
  if (err instanceof ApiError) {
    return sendError(res, {
      httpCode: err.httpCode,
      status: err.status,
      message: err.message,
      errors: err.errors,
    })
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target)
        ? err.meta.target.join(', ')
        : String(err.meta?.target || 'field')
      return sendError(res, {
        httpCode: GOOGLE_STATUS.ALREADY_EXISTS.httpCode,
        status: GOOGLE_STATUS.ALREADY_EXISTS.status,
        message: 'Data dengan nilai unik tersebut sudah terdaftar.',
        errors: [
          {
            domain: 'database',
            reason: 'duplicate',
            message: `Konflik nilai unik pada: ${target}`,
            location: target,
            locationType: 'body',
          },
        ],
      })
    }

    if (err.code === 'P2025') {
      return sendError(res, {
        httpCode: GOOGLE_STATUS.NOT_FOUND.httpCode,
        status: GOOGLE_STATUS.NOT_FOUND.status,
        message: 'Data yang diminta tidak ditemukan.',
        errors: [
          {
            domain: 'database',
            reason: 'notFound',
            message: err.meta?.cause || 'Record not found.',
          },
        ],
      })
    }

    if (err.code === 'P2003') {
      return sendError(res, {
        httpCode: GOOGLE_STATUS.INVALID_ARGUMENT.httpCode,
        status: GOOGLE_STATUS.INVALID_ARGUMENT.status,
        message: 'Referensi relasi data tidak valid.',
        errors: [
          {
            domain: 'database',
            reason: 'foreignKeyViolation',
            message: 'Data relasi yang dirujuk tidak ditemukan.',
          },
        ],
      })
    }
  }

  if (err instanceof multer.MulterError) {
    const isSizeError = err.code === 'LIMIT_FILE_SIZE'
    return sendError(res, {
      httpCode: isSizeError
        ? GOOGLE_STATUS.OUT_OF_RANGE.httpCode
        : GOOGLE_STATUS.INVALID_ARGUMENT.httpCode,
      status: isSizeError
        ? GOOGLE_STATUS.OUT_OF_RANGE.status
        : GOOGLE_STATUS.INVALID_ARGUMENT.status,
      message: isSizeError
        ? `Ukuran file melebihi batas maksimal ${env.MAX_UPLOAD_SIZE_MB} MB.`
        : `Kesalahan unggah file: ${err.message}`,
      errors: [
        {
          domain: 'upload',
          reason: err.code,
          message: err.message,
          location: 'image',
          locationType: 'body',
        },
      ],
    })
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return sendError(res, {
      httpCode: GOOGLE_STATUS.INVALID_ARGUMENT.httpCode,
      status: GOOGLE_STATUS.INVALID_ARGUMENT.status,
      message: 'Format JSON pada request body tidak valid.',
      errors: [
        {
          domain: 'parsing',
          reason: 'invalidJson',
          message: err.message,
        },
      ],
    })
  }

  if (env.NODE_ENV !== 'test') {
    console.error('[Unhandled Error]', err)
  }

  return sendError(res, {
    httpCode: GOOGLE_STATUS.INTERNAL.httpCode,
    status: GOOGLE_STATUS.INTERNAL.status,
    message:
      env.NODE_ENV === 'development'
        ? err.message || 'Terjadi kesalahan internal pada server.'
        : 'Terjadi kesalahan internal pada server.',
  })
}
