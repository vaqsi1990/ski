import { PrismaClient } from '@/app/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const globalForPrisma = globalThis as unknown as {
  prismaClientV2?: PrismaClient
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

const existingPrisma = globalForPrisma.prismaClientV2
const isStale = Boolean(
  existingPrisma &&
    (!('bookingPhoto' in existingPrisma) ||
      !('directVisitor' in existingPrisma) ||
      !('directVisitorPhoto' in existingPrisma) ||
      !('rentalAgreement' in existingPrisma) ||
      !('appSetting' in existingPrisma) ||
      !('lessonTeacher' in existingPrisma)),
)

const prisma =
  existingPrisma && !isStale ? existingPrisma : createPrismaClient()

globalForPrisma.prismaClientV2 = prisma

export default prisma
