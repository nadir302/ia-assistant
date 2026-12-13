// Candidate self-registration tests.
// Real test DB; no emails are sent by this endpoint.
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import { authRouter } from '../routes/auth'
import { errorHandler } from '../middleware/errorHandler'
import { notFound } from '../middleware/notFound'
import { cleanupDb, disconnectPrisma, ensureTestDb, getPrisma } from '../test/setup'
import { comparePassword } from '../lib/auth'
import { UserRole } from '@prisma/client'

function createApp() {
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/auth', authRouter)
  app.use(notFound)
  app.use(errorHandler)
  return app
}

let seq = 0
const nextEmail = () => `register.candidate.${++seq}@hireflow.test`

const validPayload = (overrides: Record<string, unknown> = {}) => ({
  name: 'Jane Doe',
  email: nextEmail(),
  password: 'password123',
  confirmPassword: 'password123',
  ...overrides,
})

describe('POST /api/auth/candidate/register', () => {
  beforeAll(() => {
    ensureTestDb()
  })

  beforeEach(async () => {
    await cleanupDb()
  })

  afterAll(async () => {
    await disconnectPrisma()
  })

  it('creates a CANDIDATE account, hashes the password, stores the profile name and never returns the password', async () => {
    const app = createApp()
    const email = nextEmail()
    const res = await request(app)
      .post('/api/auth/candidate/register')
      .send({
        name: 'Jane Doe',
        email,
        password: 'password123',
        confirmPassword: 'password123',
      })

    expect(res.status).toBe(201)
    expect(res.body.user).toMatchObject({
      email,
      role: UserRole.CANDIDATE,
      name: 'Jane Doe',
    })
    expect(res.body.user).not.toHaveProperty('password')
    expect(JSON.stringify(res.body)).not.toContain('password123')

    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { email } })
    expect(user).not.toBeNull()
    expect(user!.role).toBe(UserRole.CANDIDATE)
    expect(user!.passwordIsTemporary).toBe(false)
    expect(user!.password).not.toBe('password123')
    expect(await comparePassword('password123', user!.password)).toBe(true)

    const profile = await prisma.candidateProfile.findUnique({ where: { userId: user!.id } })
    expect(profile).not.toBeNull()
    expect(profile!.name).toBe('Jane Doe')
  })

  it('normalizes the email (trim + lowercase) before saving and logging in', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/auth/candidate/register')
      .send({
        name: 'Normalized User',
        email: '  Jane.Doe@Example.COM ',
        password: 'password123',
        confirmPassword: 'password123',
      })

    expect(res.status).toBe(201)
    expect(res.body.user.email).toBe('jane.doe@example.com')

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'jane.doe@example.com', password: 'password123' })
    expect(login.status).toBe(200)
    expect(login.body.user.role).toBe(UserRole.CANDIDATE)
  })

  it('rejects an invalid email with a field error', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/auth/candidate/register')
      .send(validPayload({ email: 'not-an-email' }))

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.fields.email).toBe('Invalid email address.')
  })

  it('rejects an email that is already registered (case-insensitive)', async () => {
    const app = createApp()
    const email = nextEmail()
    const first = await request(app)
      .post('/api/auth/candidate/register')
      .send(validPayload({ email }))
    expect(first.status).toBe(201)

    const second = await request(app)
      .post('/api/auth/candidate/register')
      .send(validPayload({ email: `  ${email.toUpperCase()} ` }))

    expect(second.status).toBe(409)
    expect(second.body.error.code).toBe('EMAIL_ALREADY_EXISTS')
    expect(second.body.error.fields.email).toContain('already exists')

    const count = await getPrisma().user.count({ where: { email } })
    expect(count).toBe(1)
  })

  it('rejects empty required fields', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/auth/candidate/register')
      .send({ name: '', email: '', password: '', confirmPassword: '' })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.fields.name).toContain('at least 2')
    expect(res.body.error.fields.email).toContain('Invalid email')
    expect(res.body.error.fields.password).toContain('at least 8')
    expect(res.body.error.fields.confirmPassword).toContain('confirm')
  })

  it('rejects a password shorter than 8 characters', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/auth/candidate/register')
      .send(validPayload({ password: 'short', confirmPassword: 'short' }))

    expect(res.status).toBe(400)
    expect(res.body.error.fields.password).toContain('at least 8')
  })

  it('rejects a password/confirmation mismatch', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/auth/candidate/register')
      .send(validPayload({ confirmPassword: 'different123' }))

    expect(res.status).toBe(400)
    expect(res.body.error.fields.confirmPassword).toBe('Passwords do not match.')
  })

  it('ignores a client-supplied role and always creates a CANDIDATE (no recruiter/company)', async () => {
    const app = createApp()
    const email = nextEmail()
    const res = await request(app)
      .post('/api/auth/candidate/register')
      .send({
        name: 'Not A Recruiter',
        email,
        password: 'password123',
        confirmPassword: 'password123',
        role: 'RECRUITER',
        companyName: 'Privilege Escalation Inc.',
      })

    expect(res.status).toBe(201)
    expect(res.body.user.role).toBe(UserRole.CANDIDATE)

    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { email } })
    expect(user!.role).toBe(UserRole.CANDIDATE)

    const recruiterProfile = await prisma.recruiterProfile.findUnique({
      where: { userId: user!.id },
    })
    expect(recruiterProfile).toBeNull()
    const company = await prisma.company.findFirst({
      where: { name: 'Privilege Escalation Inc.' },
    })
    expect(company).toBeNull()
  })

  it('rejects concurrent duplicate registrations with only one account created', async () => {
    const app = createApp()
    const email = nextEmail()

    const [a, b] = await Promise.all([
      request(app).post('/api/auth/candidate/register').send(validPayload({ email })),
      request(app).post('/api/auth/candidate/register').send(validPayload({ email })),
    ])

    const statuses = [a.status, b.status].sort()
    expect(statuses).toEqual([201, 409])
    expect(await getPrisma().user.count({ where: { email } })).toBe(1)
  })
})
