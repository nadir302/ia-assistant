import { PrismaClient } from '@prisma/client'

let prismaInstance: PrismaClient | null = null

export function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient()
  }
  return prismaInstance
}

/** Clean all tables after each test to keep tests isolated.
 *  Deleting User cascades to all related profiles via ON DELETE CASCADE. */
export async function cleanupDb() {
  const prisma = getPrisma()
  await prisma.user.deleteMany()
}

export async function disconnectPrisma() {
  if (prismaInstance) {
    await prismaInstance.$disconnect()
    prismaInstance = null
  }
}
