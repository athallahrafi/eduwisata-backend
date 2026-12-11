import { ApiError } from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

export const uploadSingleImage = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw ApiError.badRequest('File gambar wajib diunggah pada field "image".', [
      {
        domain: 'upload',
        reason: 'missingFile',
        message: 'Tidak ada file pada field "image".',
        location: 'image',
        locationType: 'body',
      },
    ])
  }

  const baseUrl = `${req.protocol}://${req.get('host')}`
  const relativePath = `/uploads/${req.file.filename}`

  return sendSuccess(
    res,
    {
      kind: 'eduwisata#uploadedFile',
      filename: req.file.filename,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
      path: relativePath,
      url: `${baseUrl}${relativePath}`,
    },
    {
      httpCode: 201,
      context: 'eduwisata.uploads.image',
    },
  )
})
