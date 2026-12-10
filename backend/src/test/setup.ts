import { execSync } from 'child_process'
import { PrismaClient } from '@prisma/client'
import { TestEmailSender } from '../lib/email'

export const testEmailSender = new TestEmailSender()

const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ||
  'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'

// Force tests to use the test database
process.env.DATABASE_URL = TEST_DATABASE_URL
process.env.DIRECT_URL = process.env.DIRECT_URL_TEST || TEST_DATABASE_URL
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

let prismaInstance: PrismaClient | null = null

export function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    })
  }
  return prismaInstance
}

export async function cleanupDb() {
  const prisma = getPrisma()
  // Delete in dependency order
  await prisma.applicationStatusHistory.deleteMany()
  await prisma.aIAnalysis.deleteMany()
  await prisma.application.deleteMany()
  await prisma.cV.deleteMany()
  await prisma.experience.deleteMany()
  await prisma.education.deleteMany()
  await prisma.candidateSkill.deleteMany()
  await prisma.jobSkill.deleteMany()
  await prisma.skill.deleteMany()
  await prisma.job.deleteMany()
  await prisma.recruiterProfile.deleteMany()
  await prisma.company.deleteMany()
  await prisma.candidateProfile.deleteMany()
  await prisma.user.deleteMany()
  await prisma.fileStore.deleteMany()
}

export async function disconnectPrisma() {
  if (prismaInstance) {
    await prismaInstance.$disconnect()
    prismaInstance = null
  }
}

// Run migrations on test DB before tests
export function ensureTestDb() {
  execSync('npx prisma migrate deploy', {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL: TEST_DATABASE_URL,
      DIRECT_URL: process.env.DIRECT_URL_TEST || TEST_DATABASE_URL,
    },
    stdio: 'pipe',
  })
}
