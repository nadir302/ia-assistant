import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

function getDatabaseUrl(): string | undefined {
  if (process.env.NODE_ENV === 'test' && process.env.DATABASE_URL_TEST) {
    return process.env.DATABASE_URL_TEST
  }
  return process.env.DATABASE_URL
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: getDatabaseUrl() ? { db: { url: getDatabaseUrl() } } : undefined,
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}

export default prisma
