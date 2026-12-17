import app from './app.js'
import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { initInstagramAutoRefresh } from './services/instagram.service.js'

const server = app.listen(env.PORT, () => {
  console.log(`Eduwisata API berjalan di http://localhost:${env.PORT}`)
  console.log(`Swagger Docs tersedia di http://localhost:${env.PORT}/api-docs`)
  initInstagramAutoRefresh()
})

const shutdown = async (signal) => {
  console.log(`\nMenerima sinyal ${signal}, menutup server dengan aman...`)
  server.close(async () => {
    await prisma.$disconnect()
    console.log('Koneksi database dan server HTTP telah ditutup.')
    process.exit(0)
  })

  setTimeout(() => {
    console.error('Shutdown paksa karena timeout.')
    process.exit(1)
  }, 10000).unref()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
