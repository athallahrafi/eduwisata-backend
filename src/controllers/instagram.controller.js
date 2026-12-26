import fs from 'node:fs/promises'
import path from 'node:path'
import { env } from '../config/env.js'
import * as instagramService from '../services/instagram.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

// Raw public endpoints sesuai kontrak Plan/sosialmedia.md
export const getRawInstagramProfile = asyncHandler(async (req, res) => {
  const profile = await instagramService.getProfile()
  return res.json(profile)
})

export const getRawInstagramPosts = asyncHandler(async (req, res) => {
  const result = await instagramService.getPosts(req.query.limit)
  return res.json(result)
})

export const serveCachedMedia = asyncHandler(async (req, res) => {
  const safeName = path.basename(String(req.params.filename || ''))
  if (!safeName || safeName !== req.params.filename || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
    return res.status(404).json({ error: 'Media tidak ditemukan.' })
  }

  const fullPath = path.join(instagramService.instagramMediaCacheDir, safeName)
  try {
    await fs.access(fullPath)
    const ext = path.extname(safeName).toLowerCase()
    res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'public, max-age=3600')
    return res.sendFile(fullPath)
  } catch {
    return res.status(404).json({ error: 'Media tidak ditemukan.' })
  }
})

// OAuth callback (/auth/instagram/callback) — start OAuth must go through authenticated Admin CMS (/api/v1/instagram/oauth-url)
export const handleInstagramOAuthCallback = asyncHandler(async (req, res) => {
  const result = await instagramService.handleOAuthCallback({
    code: req.query.code,
    state: req.query.state,
  })

  const dashboardOrigin =
    env.dashboardOriginNormalized ||
    env.clientOriginList[0] ||
    env.corsOriginList.find(
      (origin) =>
        origin.includes('dashboard') || origin.includes('admin') || origin.includes('3000'),
    )
  if (dashboardOrigin) {
    return res.redirect(`${dashboardOrigin}/#/instagram?connected=1`)
  }

  return res.json({
    ok: true,
    message: 'Akun Instagram berhasil dihubungkan.',
    expiresAt: result.expiresAt,
  })
})

// Dashboard CMS /api/v1/instagram endpoints (Admin & Editor)
export const getInstagramAdminOverview = asyncHandler(async (req, res) => {
  const [status, feed] = await Promise.all([
    instagramService.getDetailedStatus(),
    instagramService.getPosts(5),
  ])
  return sendSuccess(
    res,
    {
      ...status,
      preview: feed,
    },
    { context: 'eduwisata.instagram.status' },
  )
})

export const getInstagramOAuthUrlForDashboard = asyncHandler(async (req, res) => {
  const { url } = instagramService.createOAuthAuthorizeUrl({
    bypassAdminKey: true,
  })
  return sendSuccess(res, { url }, { context: 'eduwisata.instagram.oauthUrl' })
})

export const refreshInstagramFeed = asyncHandler(async (req, res) => {
  const feed = await instagramService.getPosts(5, { forceRefresh: true })
  const status = await instagramService.getDetailedStatus()
  return sendSuccess(
    res,
    {
      ...status,
      preview: feed,
    },
    { context: 'eduwisata.instagram.refresh' },
  )
})

export const updateInstagramSettings = asyncHandler(async (req, res) => {
  const settings = await instagramService.updateSettings(req.body, req.user)
  const feed = await instagramService.getPosts(5)
  const status = await instagramService.getDetailedStatus()
  return sendSuccess(
    res,
    {
      ...status,
      settings,
      preview: feed,
    },
    { context: 'eduwisata.instagram.settings.update' },
  )
})

export const saveInstagramToken = asyncHandler(async (req, res) => {
  const status = await instagramService.saveManualAccessToken(req.body, req.user)
  const feed = await instagramService.getPosts(5)
  return sendSuccess(
    res,
    {
      ...status,
      preview: feed,
    },
    { context: 'eduwisata.instagram.token.save' },
  )
})

export const disconnectInstagram = asyncHandler(async (req, res) => {
  await instagramService.removeTokenFile()
  const [status, feed] = await Promise.all([
    instagramService.getDetailedStatus(),
    instagramService.getPosts(5),
  ])
  return sendSuccess(
    res,
    {
      ...status,
      preview: feed,
    },
    { context: 'eduwisata.instagram.disconnect' },
  )
})
