// Email failure rollback tests (recruiter request-access + candidate start)
// Real test DB; controllable EmailSender mock; NO real emails sent.
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll, vi } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import { authRouter } from '../routes/auth'
import { recruitersRouter, resetRequestAccessRateLimits } from '../routes/recruiters'
import { errorHandler } from '../middleware/errorHandler'
import { notFound } from '../middleware/notFound'
import { cleanupDb, disconnectPrisma, ensureTestDb, getPrisma } from '../test/setup'
import type { EmailSender, EmailMessage } from '../lib/email'
import { __setEmailSenderForTests } from '../lib/email'

type Mode = 'success' | 'provider_http_failure' | 'network_failure'

class ControllableEmailSender implements EmailSender {
  public readonly received: EmailMessage[] = []
  constructor(public mode: Mode = 'success') {}

  async send(message: EmailMessage): Promise<{ ok: boolean; providerMessageId?: string; error?: string }> {
    // Capture the outgoing message (incl. any generated temp password inside
    // the email body) but never print it.
    this.received.push(message)
    if (this.mode === 'network_failure') throw new Error('network failure (simulated)')
    if (this.mode === 'provider_http_failure') return { ok: false, error: 'provider HTTP 500 (simulated)' }
    return { ok: true, providerMessageId: 'test-' + this.received.length }
  }
}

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

let seq = 0

function recruiterPayload() {
  seq += 1
  return {
    companyName: `Rollback Co ${seq}`,
    companyEmail: `hr.rollback.${seq}@example.com`,
    ice: `77${String(seq).padStart(13, '0')}`.slice(0, 15),
    contactName: `Contact ${seq}`,
  }
}

function extractTempPassword(msg: EmailMessage | undefined): string | null {
  if (!msg) return null
  const m = msg.text.match(/Temporary password:\s*(\S+)/)
  return m ? m[1] : null
}

async function checkNoRecruiterArtifacts(email: string, ice: string, companyName: string) {
  const prisma = getPrisma()
  const user = await prisma.user.findUnique({ where: { email } })
  expect(user).toBeNull()
  const companyByIce = await prisma.company.findUnique({ where: { ice } })
  expect(companyByIce).toBeNull()
  const companyByEmail = await prisma.company.findUnique({ where: { email } })
  expect(companyByEmail).toBeNull()
  const companyByName = await prisma.company.findFirst({ where: { name: companyName } })
  expect(companyByName).toBeNull()
  // no partial related records
  if (user) {
    const recruiterProfiles = await prisma.recruiterProfile.findMany({ where: { userId: user.id } })
    expect(recruiterProfiles.length).toBe(0)
  }
  const recruiterByEmail = await prisma.recruiterProfile.findMany({
    where: { user: { email } },
  })
  expect(recruiterByEmail.length).toBe(0)
}

describe('Email failure rollback (recruiter request-access)', () => {
  beforeAll(() => { ensureTestDb() })
  beforeEach(async () => { await cleanupDb(); resetRequestAccessRateLimits() })
  afterAll(async () => { __setEmailSenderForTests(null); await disconnectPrisma() })

  it('a valid recruiter request creates expected records; email contains temp password; response has no password', async () => {
    const sender = new ControllableEmailSender('success')
    __setEmailSenderForTests(sender)
    const app = createApp()
    const payload = recruiterPayload()

    const res = await request(app).post('/api/recruiters/request-access').send(payload)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      status: 'REQUEST_RECEIVED',
      message: 'If the details are valid, login details were sent to the company email.',
    })

    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { email: payload.companyEmail } })
    expect(user).not.toBeNull()
    expect(user!.role).toBe('RECRUITER')
    expect(user!.passwordIsTemporary).toBe(true)

    const company = await prisma.company.findUnique({ where: { ice: payload.ice } })
    expect(company).not.toBeNull()
    expect(company!.name).toBe(payload.companyName)
    expect(company!.email).toBe(payload.companyEmail)

    const recruiterProfile = await prisma.recruiterProfile.findUnique({ where: { userId: user!.id } })
    expect(recruiterProfile).not.toBeNull()
    expect(recruiterProfile!.companyId).toBe(company!.id)

    // Outgoing email (the ONLY place the temporary password may appear in clear text)
    expect(sender.received.length).toBe(1)
    expect(sender.received[0].to).toBe(payload.companyEmail)
    const tempPassword = extractTempPassword(sender.received[0])
    expect(tempPassword).toBeTruthy()

    // API response never contains a password; user record stores only bcrypt hash
    const responseText = JSON.stringify(res.body)
    expect(responseText).not.toContain(tempPassword!)
    expect(responseText.toLowerCase()).not.toContain('password')
    expect(user!.password).not.toBe(tempPassword!)
    expect(user!.password).toMatch(/^\$2[aby]?\$/) // bcrypt hash
  })

  it('provider HTTP failure: API 503, full rollback (user/company/recruiter + no partial records), no leaks, retry succeeds', async () => {
    const app = createApp()
    const payload = recruiterPayload()

    const sender = new ControllableEmailSender('provider_http_failure')
    __setEmailSenderForTests(sender)

    // Capture logs
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    let res: any
    try {
      res = await request(app).post('/api/recruiters/request-access').send(payload)
    } finally { /* keep spies */ }

    expect(res.status).toBe(503)
    expect(res.body.error.code).toBe('EMAIL_UNAVAILABLE')
    expect(JSON.stringify(res.body)).not.toContain('Temporary password')

    await checkNoRecruiterArtifacts(payload.companyEmail, payload.ice, payload.companyName)

    // No sensitive credentials in logs; incoming message had a temp password in email body
    const outgoing = sender.received[0]
    const generatedTempPassword = extractTempPassword(outgoing)
    expect(generatedTempPassword).toBeTruthy() // the generated password was in the (unsent) email body
    const logs = [
      ...logSpy.mock.calls, ...errSpy.mock.calls, ...warnSpy.mock.calls,
    ].map((args) => args.map((a) => String(a)).join(' ')).join('\n')
    expect(logs).not.toContain(generatedTempPassword!)
    expect(logs).not.toMatch(/Temporary password:\s*\S+/)
    // Provider reason is now logged (sanitized) so production failures are diagnosable
    expect(logs).toContain('[email] recruiter request-access send failed')
    expect(logs).toContain('provider HTTP 500')

    logSpy.mockRestore(); errSpy.mockRestore(); warnSpy.mockRestore()

    // A subsequent valid request succeeds
    const sender2 = new ControllableEmailSender('success')
    __setEmailSenderForTests(sender2)
    const retry = await request(app).post('/api/recruiters/request-access').send(payload)
    expect(retry.status).toBe(200)
    expect(retry.body.status).toBe('REQUEST_RECEIVED')

    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { email: payload.companyEmail } })
    expect(user).not.toBeNull()
  })

  it('network failure (send throws): API 503, full rollback, no partial records, retry succeeds', async () => {
    const app = createApp()
    const payload = recruiterPayload()

    const sender = new ControllableEmailSender('network_failure')
    __setEmailSenderForTests(sender)

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await request(app).post('/api/recruiters/request-access').send(payload)

    expect(res.status).toBe(503)
    expect(res.body.error.code).toBe('EMAIL_UNAVAILABLE')

    await checkNoRecruiterArtifacts(payload.companyEmail, payload.ice, payload.companyName)

    const generatedTempPassword = extractTempPassword(sender.received[0])
    expect(generatedTempPassword).toBeTruthy()
    const errLogs = errSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n')
    expect(errLogs).not.toContain(generatedTempPassword!)
    errSpy.mockRestore()

    // Retry
    __setEmailSenderForTests(new ControllableEmailSender('success'))
    const retry = await request(app).post('/api/recruiters/request-access').send(payload)
    expect(retry.status).toBe(200)
  })
})

describe('Email failure rollback (candidate start)', () => {
  beforeAll(() => { ensureTestDb() })
  beforeEach(async () => { await cleanupDb() })
  afterAll(async () => { __setEmailSenderForTests(null); await disconnectPrisma() })

  it('email send failure removes the just-created candidate account; no partial records; retry succeeds', async () => {
    const app = createApp()
    const email = `cand.rollback.${Date.now()}@example.com`

    __setEmailSenderForTests(new ControllableEmailSender('provider_http_failure'))
    const failed = await request(app).post('/api/auth/candidate/start').send({ email })
    expect(failed.status).toBe(503)
    expect(failed.body.error.code).toBe('EMAIL_UNAVAILABLE')

    const prisma = getPrisma()
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull()
    // no candidate profile for a removed user id
    const profiles = await prisma.candidateProfile.findMany({ where: { user: { email } } })
    expect(profiles.length).toBe(0)

    __setEmailSenderForTests(new ControllableEmailSender('success'))
    const ok = await request(app).post('/api/auth/candidate/start').send({ email })
    expect(ok.status).toBe(200)
    expect(await prisma.user.findUnique({ where: { email } })).not.toBeNull()
  })
})
