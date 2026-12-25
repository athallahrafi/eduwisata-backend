import app from './app.js'
import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { closeRedisClient, getActiveCacheProfile } from './config/redis.js'
import { initInstagramAutoRefresh } from './services/instagram.service.js'

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`Eduwisata API berjalan di http://0.0.0.0:${env.PORT}`)
  console.log(`Mode sesi login (APP_MODE): ${env.APP_MODE}`)
  console.log(`Profil cache/rate-limit: ${getActiveCacheProfile()}`)
  if (env.NODE_ENV !== 'production') {
    console.log(`Swagger Docs tersedia di http://localhost:${env.PORT}/api-docs`)
  }
  initInstagramAutoRefresh()
})

const shutdown = async (signal) => {
  console.log(`\nMenerima sinyal ${signal}, menutup server dengan aman...`)
  server.close(async () => {
    await closeRedisClient()
    await prisma.$disconnect()
    console.log('Koneksi database, cache, dan server HTTP telah ditutup.')
    process.exit(0)
  })

  setTimeout(() => {
    console.error('Shutdown paksa karena timeout.')
    process.exit(1)
  }, 10000).unref()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
