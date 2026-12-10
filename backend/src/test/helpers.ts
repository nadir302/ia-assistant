import { PrismaClient, UserRole } from '@prisma/client'
import { hashPassword } from '../lib/auth'
import { generateTemporaryPassword } from '../lib/password'
import request from 'supertest'

export const prismaForTest = new PrismaClient()

let emailCounter = 0

export function nextEmail(prefix = 'user'): string {
  emailCounter += 1
  return `${prefix}+${emailCounter}@hireflow.test`
}

/** Create a candidate user directly via Prisma (bypasses the API). */
export async function createCandidateUser(
  prisma: PrismaClient,
  overrides: { email?: string; password?: string; name?: string; passwordIsTemporary?: boolean } = {}
) {
  const email = overrides.email ?? nextEmail('candidate')
  const password = overrides.password ?? 'password123'
  const passwordHash = await hashPassword(password)

  const user = await prisma.user.create({
    data: {
      email,
      password: passwordHash,
      role: UserRole.CANDIDATE,
      passwordIsTemporary: overrides.passwordIsTemporary ?? false,
    },
  })
  await prisma.candidateProfile.create({
    data: {
      userId: user.id,
      name: overrides.name ?? 'Test Candidate',
    },
  })
  return { user, email, password }
}

/** Create a recruiter user directly via Prisma (bypasses the API). */
export async function createRecruiterUser(
  prisma: PrismaClient,
  overrides: {
    email?: string
    password?: string
    name?: string
    companyName?: string
    ice?: string
    companyEmail?: string
    passwordIsTemporary?: boolean
  } = {}
) {
  const email = overrides.email ?? nextEmail('recruiter')
  const password = overrides.password ?? 'password123'
  const passwordHash = await hashPassword(password)
  const companyName = overrides.companyName ?? 'Test Company'
  const companyEmail = overrides.companyEmail ?? email
  const ice = overrides.ice ?? `1234567890${emailCounter.toString().padStart(5, '0')}`

  const user = await prisma.user.create({
    data: {
      email,
      password: passwordHash,
      role: UserRole.RECRUITER,
      passwordIsTemporary: overrides.passwordIsTemporary ?? false,
    },
  })
  const company = await prisma.company.create({
    data: {
      name: companyName,
      slug: companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      ice,
      email: companyEmail,
    },
  })
  await prisma.recruiterProfile.create({
    data: {
      userId: user.id,
      companyId: company.id,
      name: overrides.name ?? 'Test Recruiter',
    },
  })
  return { user, company, email, password }
}

/** Create a recruiter user with a temporary password and return the temporary password. */
export async function createRecruiterWithTempPassword(
  prisma: PrismaClient,
  overrides: { email?: string; name?: string; companyName?: string; ice?: string; companyEmail?: string } = {}
) {
  const tempPassword = generateTemporaryPassword()
  return createRecruiterUser(prisma, {
    ...overrides,
    password: tempPassword,
    passwordIsTemporary: true,
  })
}

/** Login helper that returns the agent with cookie set. */
export async function loginAs(
  app: any,
  email: string,
  password: string,
  expectedRole?: 'CANDIDATE' | 'RECRUITER'
) {
  const agent = request.agent(app)
  const res = await agent.post('/api/auth/login').send({ email, password, ...(expectedRole ? { expectedRole } : {}) })
  if (res.status !== 200) {
    throw new Error(`Login failed: ${res.status} ${JSON.stringify(res.body)}`)
  }
  return agent
}
