// Candidate email-first start rate limiting tests (POST /api/auth/candidate/start)
// Real test DB; no real emails (EMAIL_DRIVER=test captures).
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import { authRouter } from '../routes/auth'
import { errorHandler } from '../middleware/errorHandler'
import { notFound } from '../middleware/notFound'
import { cleanupDb, disconnectPrisma, ensureTestDb, getPrisma } from '../test/setup'
import { hashPassword } from '../lib/auth'
import { UserRole } from '@prisma/client'
import { getTestEmailSender } from '../lib/email'
import {
  resetCandidateStartRateLimits,
  CANDIDATE_START_MAX,
  CANDIDATE_START_WINDOW_MS,
  normalizeEmailKey,
} from '../lib/rateLimitCandidateStart'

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
const nextEmail = () => `ratelimit.${++seq}@hireflow.test`

async function createExistingCandidate(email: string) {
  const prisma = getPrisma()
  const user = await prisma.user.create({
    data: { email, password: await hashPassword('x'), role: UserRole.CANDIDATE },
  })
  await prisma.candidateProfile.create({ data: { userId: user.id, name: 'RL' } })
}

const send = (app: any, email: string) =>
  request(app).post('/api/auth/candidate/start').send({ email })

describe('Candidate start rate limiting (3/hr per normalized email)', () => {
  beforeAll(() => { ensureTestDb() })
  beforeEach(async () => { await cleanupDb(); resetCandidateStartRateLimits(); getTestEmailSender()?.clear() })
  afterEach(() => { vi.useRealTimers() })
  afterAll(async () => { await disconnectPrisma() })

  it('1. first request succeeds', async () => {
    const app = createApp()
    const res = await send(app, nextEmail())
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ status: 'PASSWORD_REQUIRED' })
  })

  it('2. second request succeeds', async () => {
    const app = createApp()
    const email = nextEmail()
    expect((await send(app, email)).status).toBe(200)
    expect((await send(app, email)).status).toBe(200)
  })

  it('3. third request succeeds', async () => {
    const app = createApp()
    const email = nextEmail()
    expect((await send(app, email)).status).toBe(200)
    expect((await send(app, email)).status).toBe(200)
    expect((await send(app, email)).status).toBe(200)
  })

  it('4. fourth request returns 429', async () => {
    const app = createApp()
    const email = nextEmail()
    expect(CANDIDATE_START_MAX).toBe(3)
    expect((await send(app, email)).status).toBe(200)
    expect((await send(app, email)).status).toBe(200)
    expect((await send(app, email)).status).toBe(200)
    const fourth = await send(app, email)
    expect(fourth.status).toBe(429)
    expect(fourth.body.error.code).toBe('TOO_MANY_REQUESTS')
  })

  it('5. different emails have independent limits', async () => {
    const app = createApp()
    const emailA = nextEmail()
    const emailB = nextEmail()
    await send(app, emailA); await send(app, emailA); await send(app, emailA)
    expect((await send(app, emailA)).status).toBe(429)
    expect((await send(app, emailB)).status).toBe(200)
  })

  it('6. case and whitespace normalization work correctly', async () => {
    const app = createApp()
    const email = 'Shot.Candidate@Example.com'
    expect((await send(app, '  Shot.Candidate@Example.com  ')).status).toBe(200)
    expect((await send(app, 'shot.candidate@example.com')).status).toBe(200)
    expect((await send(app, 'SHOT.CANDIDATE@EXAMPLE.COM')).status).toBe(200)
    const fourth = await send(app, ' shot.candidate@example.com ')
    expect(fourth.status).toBe(429)
    expect(normalizeEmailKey('  Shot.Candidate@Example.com ')).toBe('shot.candidate@example.com')
  })

  it('7. expired windows reset correctly', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
    const app = createApp()
    const email = nextEmail()
    expect((await send(app, email)).status).toBe(200)
    expect((await send(app, email)).status).toBe(200)
    expect((await send(app, email)).status).toBe(200)
    expect((await send(app, email)).status).toBe(429)
    // advance past the window
    vi.setSystemTime(new Date(Date.now() + CANDIDATE_START_WINDOW_MS + 1000))
    expect((await send(app, email)).status).toBe(200)
  })

  it('8. concurrent requests cannot exceed the configured limit', async () => {
    const app = createApp()
    const email = nextEmail()
    await createExistingCandidate(email) // existing account: no creation race
    const results = await Promise.all(
      Array.from({ length: 10 }, () => send(app, email).then((r) => r.status))
    )
    const ok = results.filter((s) => s === 200).length
    const limited = results.filter((s) => s === 429).length
    expect(ok).toBe(3)
    expect(limited).toBe(7)
  })

  it('9. existing and new accounts retain anti-enumeration behavior below the limit', async () => {
    const app = createApp()
    const existingEmail = nextEmail()
    const newEmail = nextEmail()
    await createExistingCandidate(existingEmail)

    const sender = getTestEmailSender()!
    const existingRes = await send(app, existingEmail)
    const emailsAfterExisting = sender.sent.length
    const newRes = await send(app, newEmail)
    const emailsAfterNew = sender.sent.length

    // Identical responses
    expect(existingRes.status).toBe(newRes.status)
    expect(existingRes.body).toEqual(newRes.body)
    expect(existingRes.body).toEqual({ status: 'PASSWORD_REQUIRED' })
    // Existing account sends nothing; new account sends one; neither response reveals which
    expect(emailsAfterExisting).toBe(0)
    expect(emailsAfterNew - emailsAfterExisting).toBe(1)
  })
})
