import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
import { BCRYPT_SALT_ROUNDS, strongPasswordSchema } from '../src/utils/passwordPolicy.js'

const prisma = new PrismaClient()

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL || 'admin@eduwisata.id').trim().toLowerCase()
  const name = (process.env.SEED_ADMIN_NAME || 'Admin Eduwisata Belik Ayu').trim()
  const rawPassword = process.env.SEED_ADMIN_PASSWORD || ''

  const parsedPassword = strongPasswordSchema.safeParse(rawPassword)
  if (!parsedPassword.success) {
    console.error(
      'SEED_ADMIN_PASSWORD tidak valid:',
      parsedPassword.error.issues.map((i) => i.message).join('; '),
    )
    process.exit(1)
  }

  const passwordHash = await bcrypt.hash(parsedPassword.data, BCRYPT_SALT_ROUNDS)

  const admin = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      name,
      email,
      passwordHash,
      role: 'ADMIN',
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
    },
  })

  console.log('Seed admin selesai (aman tanpa menyentuh tabel konten):', admin)
}

main()
  .catch((err) => {
    console.error('Seed admin gagal:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
