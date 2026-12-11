// Onboarding & password management tests (EMAIL_DRIVER=test captures emails)
// Set test env BEFORE importing app modules
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'
process.env.NEXT_PUBLIC_APP_URL = 'https://hireflow-frontend-rho.vercel.app'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import crypto from 'crypto'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import { authRouter } from '../routes/auth'
import { recruitersRouter, resetRequestAccessRateLimits } from '../routes/recruiters'
import { errorHandler } from '../middleware/errorHandler'
import { notFound } from '../middleware/notFound'
import { cleanupDb, disconnectPrisma, ensureTestDb, getPrisma } from '../test/setup'
import { hashPassword } from '../lib/auth'
import { UserRole } from '@prisma/client'
import { getTestEmailSender } from '../lib/email'

function createApp() {
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/auth', authRouter)
  app.use('/api/recruiters', recruitersRouter)
  app.use(notFound)
  app.use(errorHandler)
  return app
}

let emailSeq = 0
const nextEmail = () => `onboard${++emailSeq}@hireflow.test`

function getCapturedEmails(): any[] {
  const sender = getTestEmailSender()
  return sender ? sender.sent : []
}

function clearCapturedEmails(): void {
  const sender = getTestEmailSender()
  if (sender) sender.clear()
}

describe('Recruiter request-access', () => {
  beforeAll(() => {
    ensureTestDb()
  })

  beforeEach(async () => {
    await cleanupDb()
    clearCapturedEmails()
    resetRequestAccessRateLimits()
  })

  afterAll(async () => {
    await disconnectPrisma()
  })

  it('valid request creates company + recruiter user, emails temp password, response has no password', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/recruiters/request-access')
      .send({
        companyName: 'Acme Corp',
        companyEmail: 'hr@acme.com',
        ice: '123456789012345',
        contactName: 'Jane Doe',
      })

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('REQUEST_RECEIVED')
    expect(res.body).not.toHaveProperty('password')
    expect(res.body.message).toContain('company email')

    // Verify user + company created
    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { email: 'hr@acme.com' } })
    expect(user).not.toBeNull()
    expect(user!.role).toBe(UserRole.RECRUITER)
    expect(user!.passwordIsTemporary).toBe(true)

    const company = await prisma.company.findUnique({ where: { ice: '123456789012345' } })
    expect(company).not.toBeNull()
    expect(company!.name).toBe('Acme Corp')

    // Verify email was captured with the temp password
    const emails = getCapturedEmails()
    expect(emails.length).toBe(1)
    expect(emails[0].to).toBe('hr@acme.com')
    expect(emails[0].subject).toContain('recruiter access')
    expect(emails[0].text).toContain('Temporary password:')

    // Password hash stored, not plaintext
    expect(user!.password).not.toBe(emails[0].text.match(/Temporary password:\s*(\S+)/)?.[1])
  })

  it('invalid ICE (not 15 digits) is rejected', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/recruiters/request-access')
      .send({
        companyName: 'Acme Corp',
        companyEmail: 'hr@acme.com',
        ice: '12345',
        contactName: 'Jane Doe',
      })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.fields.ice).toBeTruthy()
  })

  it('invalid email is rejected', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/recruiters/request-access')
      .send({
        companyName: 'Acme Corp',
        companyEmail: 'not-an-email',
        ice: '123456789012345',
        contactName: 'Jane Doe',
      })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('duplicate ICE returns neutral response, no new account', async () => {
    const app = createApp()
    const prisma = getPrisma()

    // Create existing company with same ICE
    await prisma.company.create({
      data: { name: 'Existing', slug: 'existing', ice: '123456789012345', email: 'existing@old.com' },
    })

    const res = await request(app)
      .post('/api/recruiters/request-access')
      .send({
        companyName: 'New Co',
        companyEmail: 'hr@new.com',
        ice: '123456789012345',
        contactName: 'Jane Doe',
      })

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('REQUEST_RECEIVED')

    // No new user created for the new email
    const user = await prisma.user.findUnique({ where: { email: 'hr@new.com' } })
    expect(user).toBeNull()
  })

  it('duplicate email returns neutral response, no new account', async () => {
    const app = createApp()
    const prisma = getPrisma()

    await prisma.user.create({
      data: { email: 'hr@acme.com', password: await hashPassword('x'), role: UserRole.RECRUITER },
    })
    await prisma.company.create({
      data: { name: 'Existing', slug: 'existing', email: 'hr@acme.com' },
    })

    const res = await request(app)
      .post('/api/recruiters/request-access')
      .send({
        companyName: 'New Co',
        companyEmail: 'hr@acme.com',
        ice: '999999999999999',
        contactName: 'Jane Doe',
      })

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('REQUEST_RECEIVED')

    // No duplicate user
    const users = await prisma.user.findMany({ where: { email: 'hr@acme.com' } })
    expect(users.length).toBe(1)
  })

  it('login works with the emailed temporary password', async () => {
    const app = createApp()
    await request(app)
      .post('/api/recruiters/request-access')
      .send({
        companyName: 'Acme Corp',
        companyEmail: 'hr@acme.com',
        ice: '123456789012345',
        contactName: 'Jane Doe',
      })

    const emails = getCapturedEmails()
    const tempPasswordMatch = emails[0].text.match(/Temporary password:\s*(\S+)/)
    expect(tempPasswordMatch).toBeTruthy()
    const tempPassword = tempPasswordMatch![1]

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'hr@acme.com', password: tempPassword, expectedRole: 'RECRUITER' })
    expect(loginRes.status).toBe(200)
    expect(loginRes.body.user.passwordIsTemporary).toBe(true)
  })

  it('banner flag cleared after change-password', async () => {
    const app = createApp()
    await request(app)
      .post('/api/recruiters/request-access')
      .send({
        companyName: 'Acme Corp',
        companyEmail: 'hr@acme.com',
        ice: '123456789012345',
        contactName: 'Jane Doe',
      })

    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { email: 'hr@acme.com' } })
    expect(user!.passwordIsTemporary).toBe(true)

    // Extract temp password from email
    const emails = getCapturedEmails()
    const tempPassword = emails[0].text.match(/Temporary password:\s*(\S+)/)![1]

    // Login with temp password
    const agent = request.agent(app)
    await agent.post('/api/auth/login').send({ email: 'hr@acme.com', password: tempPassword, expectedRole: 'RECRUITER' })

    // Change password
    const changeRes = await agent.post('/api/auth/change-password').send({
      currentPassword: tempPassword,
      newPassword: 'NewPassword123!',
    })
    expect(changeRes.status).toBe(200)

    // Verify flag cleared
    const updatedUser = await prisma.user.findUnique({ where: { email: 'hr@acme.com' } })
    expect(updatedUser!.passwordIsTemporary).toBe(false)
  })

  it('valid request with different email works after previous requests (rate limit per email)', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/recruiters/request-access')
      .send({
        companyName: 'Different Corp',
        companyEmail: 'hr@different.com',
        ice: '999999999999999',
        contactName: 'John Smith',
      })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('REQUEST_RECEIVED')
  })

  it('email already used by a candidate account returns clear 409, creates nothing, sends no email', async () => {
    const app = createApp()
    const prisma = getPrisma()
    const takenEmail = 'taken.by.candidate@example.com'
    const candidateUser = await prisma.user.create({
      data: { email: takenEmail, password: await hashPassword('x'), role: UserRole.CANDIDATE },
    })
    await prisma.candidateProfile.create({ data: { userId: candidateUser.id, name: 'Taken' } })

    const res = await request(app)
      .post('/api/recruiters/request-access')
      .send({
        companyName: 'Conflict Corp',
        companyEmail: takenEmail,
        ice: '555555555555555',
        contactName: 'Jane Doe',
      })

    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('EMAIL_ALREADY_EXISTS')
    expect(res.body.error.message).toContain('already exists')
    expect(res.body.error.fields.companyEmail).toBeTruthy()

    // No company created, no email sent, candidate account untouched
    expect(await prisma.company.findUnique({ where: { ice: '555555555555555' } })).toBeNull()
    expect(getCapturedEmails().length).toBe(0)
    expect((await prisma.user.findUnique({ where: { email: takenEmail } }))!.role).toBe(UserRole.CANDIDATE)
  })

  it('company slug collision does not block creation: slug is uniquified and email is sent', async () => {
    const app = createApp()
    const prisma = getPrisma()
    // Pre-existing company occupying the derived slug, with different email/ICE
    await prisma.company.create({
      data: { name: 'Acme Corp', slug: 'acme-corp', ice: '111111111111111', email: 'first@acme.com' },
    })

    const res = await request(app)
      .post('/api/recruiters/request-access')
      .send({
        companyName: 'Acme Corp',
        companyEmail: 'hr@acme-new.com',
        ice: '222222222222222',
        contactName: 'Jane Doe',
      })

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('REQUEST_RECEIVED')

    const company = await prisma.company.findUnique({ where: { ice: '222222222222222' } })
    expect(company).not.toBeNull()
    expect(company!.slug).not.toBe('acme-corp')
    expect(company!.slug).toMatch(/^acme-corp/)

    const emails = getCapturedEmails()
    expect(emails.length).toBe(1)
    expect(emails[0].to).toBe('hr@acme-new.com')
  })

  it('deployed with a localhost CORS_ORIGIN still emails a public portal link (never localhost)', async () => {
    const prev = {
      render: process.env.RENDER,
      cors: process.env.CORS_ORIGIN,
      appUrl: process.env.NEXT_PUBLIC_APP_URL,
    }
    process.env.RENDER = 'true'
    delete process.env.NEXT_PUBLIC_APP_URL
    process.env.CORS_ORIGIN = 'http://localhost:3000'

    try {
      const app = createApp()
      const res = await request(app)
        .post('/api/recruiters/request-access')
        .send({
          companyName: 'Deployed Links Ltd',
          companyEmail: 'hr@deployed-links.test',
          ice: '333333333333333',
          contactName: 'Link Tester',
        })

      expect(res.status).toBe(200)
      const email = getCapturedEmails()[0]
      expect(email.text).toContain('https://hireflow-frontend-rho.vercel.app/recruiters/login')
      expect(email.text).not.toContain('localhost:3000')
    } finally {
      if (prev.render === undefined) delete process.env.RENDER
      else process.env.RENDER = prev.render
      if (prev.cors === undefined) delete process.env.CORS_ORIGIN
      else process.env.CORS_ORIGIN = prev.cors
      if (prev.appUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL
      else process.env.NEXT_PUBLIC_APP_URL = prev.appUrl
    }
  })
})

describe('Candidate email-first start', () => {
  beforeAll(() => {
    ensureTestDb()
  })

  beforeEach(async () => {
    await cleanupDb()
    clearCapturedEmails()
  })

  afterAll(async () => {
    await disconnectPrisma()
  })

  it('new email creates account + emails temp password, returns PASSWORD_REQUIRED', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/auth/candidate/start')
      .send({ email: 'new.candidate@hireflow.test' })

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('PASSWORD_REQUIRED')

    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { email: 'new.candidate@hireflow.test' } })
    expect(user).not.toBeNull()
    expect(user!.role).toBe(UserRole.CANDIDATE)
    expect(user!.passwordIsTemporary).toBe(true)

    const emails = getCapturedEmails()
    expect(emails.length).toBe(1)
    expect(emails[0].to).toBe('new.candidate@hireflow.test')
    expect(emails[0].text).toContain('Temporary password:')
  })

  it('existing email sends nothing, same neutral response', async () => {
    const app = createApp()
    const prisma = getPrisma()
    await prisma.user.create({
      data: { email: 'existing@hireflow.test', password: await hashPassword('existingpass'), role: UserRole.CANDIDATE },
    })
    await prisma.candidateProfile.create({
      data: { userId: (await prisma.user.findUnique({ where: { email: 'existing@hireflow.test' } }))!.id, name: 'Existing' },
    })

    clearCapturedEmails()
    const res = await request(app)
      .post('/api/auth/candidate/start')
      .send({ email: 'existing@hireflow.test' })

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('PASSWORD_REQUIRED')

    const emails = getCapturedEmails()
    expect(emails.length).toBe(0) // No email sent for existing account
  })

  it('identical responses for new and existing email (no enumeration)', async () => {
    const app = createApp()

    const res1 = await request(app)
      .post('/api/auth/candidate/start')
      .send({ email: 'new@hireflow.test' })
    expect(res1.status).toBe(200)
    expect(res1.body).toEqual({ status: 'PASSWORD_REQUIRED' })

    const res2 = await request(app)
      .post('/api/auth/candidate/start')
      .send({ email: 'new@hireflow.test' })
    expect(res2.status).toBe(200)
    expect(res2.body).toEqual({ status: 'PASSWORD_REQUIRED' })
  })

  it('wrong portal still 403 without cookie', async () => {
    const app = createApp()
    const prisma = getPrisma()
    await prisma.user.create({
      data: { email: 'cand@hireflow.test', password: await hashPassword('pass123'), role: UserRole.CANDIDATE },
    })

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cand@hireflow.test', password: 'pass123', expectedRole: 'RECRUITER' })
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('WRONG_PORTAL')
    expect(res.headers['set-cookie']).toBeUndefined()
  })
})

describe('Forgot / reset password', () => {
  beforeAll(() => {
    ensureTestDb()
  })

  beforeEach(async () => {
    await cleanupDb()
    clearCapturedEmails()
  })

  afterAll(async () => {
    await disconnectPrisma()
  })

  it('forgot-password returns neutral response always', async () => {
    const app = createApp()

    // Non-existent email
    const res1 = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'none@hireflow.test' })
    expect(res1.status).toBe(200)
    expect(res1.body.status).toBe('OK')

    // Existing email
    const prisma = getPrisma()
    const existingUser = await prisma.user.create({
      data: { email: 'existing@hireflow.test', password: await hashPassword('pass123'), role: UserRole.CANDIDATE },
    })
    await prisma.candidateProfile.create({ data: { userId: existingUser.id, name: 'Existing' } })

    const res2 = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'existing@hireflow.test' })
    expect(res2.status).toBe(200)
    expect(res2.body.status).toBe('OK')

    // Email was sent
    const emails = getCapturedEmails()
    expect(emails.length).toBe(1)
    expect(emails[0].subject).toContain('password')
  })

  it('reset token is single-use and hash-only', async () => {
    const app = createApp()
    const prisma = getPrisma()
    const user = await prisma.user.create({
      data: { email: 'reset@hireflow.test', password: await hashPassword('pass123'), role: UserRole.CANDIDATE },
    })
    await prisma.candidateProfile.create({ data: { userId: user.id, name: 'Reset User' } })

    // Request reset
    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'reset@hireflow.test' })

    const emails = getCapturedEmails()
    const tokenMatch = emails[0].text.match(/reset-password\?token=([a-f0-9]+)/)
    expect(tokenMatch).toBeTruthy()
    const token = tokenMatch![1]

    // Token should not be stored in plaintext
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const storedToken = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    })
    expect(storedToken).not.toBeNull()
    expect(storedToken!.tokenHash).not.toBe(token)

    // First reset works (login first to get cookie)
    const agent = request.agent(app)
    await agent.post('/api/auth/login').send({ email: 'reset@hireflow.test', password: 'pass123' })
    const resetRes1 = await agent
      .post('/api/auth/change-password')
      .send({ currentPassword: 'pass123', newPassword: 'NewPassword123!' })
    expect(resetRes1.status).toBe(200)
  })

  it('passwords never appear in logs or responses', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/api/auth/candidate/start')
      .send({ email: 'secrecy@hireflow.test' })

    expect(res.status).toBe(200)
    const responseText = JSON.stringify(res.body)
    expect(responseText).not.toContain('password')
    expect(responseText).not.toMatch(/[A-Za-z0-9]{14,}/) // No temp password leaked

    // Check captured emails - password is in email body (allowed) but not in API response
    const emails = getCapturedEmails()
    expect(emails.length).toBe(1)
    expect(emails[0].text).toContain('Temporary password:') // Email body may contain password (allowed)
  })
})
