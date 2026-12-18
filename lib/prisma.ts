import { PrismaClient } from '@/app/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient
  prismaCtor?: typeof PrismaClient
}

function createPrismaClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
  })

  return new PrismaClient({
    adapter,
    transactionOptions: {
      maxWait: 10000,
      timeout: 15000,
    },
  })
}

const existingPrisma = globalForPrisma.prisma
const isStale = Boolean(
  existingPrisma &&
    (globalForPrisma.prismaCtor !== PrismaClient ||
      !('bookingPhoto' in existingPrisma) ||
      !('directVisitor' in existingPrisma) ||
      !('directVisitorPhoto' in existingPrisma) ||
      !('rentalAgreement' in existingPrisma)),
)

if (isStale && existingPrisma) {
  void existingPrisma.$disconnect().catch(() => {})
}

const prisma =
  existingPrisma && !isStale ? existingPrisma : createPrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
  globalForPrisma.prismaCtor = PrismaClient
}

export default prisma
