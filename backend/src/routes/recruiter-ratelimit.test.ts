// Recruiter request-access rate-limit tests (5/hr per IP + 5/hr per email).
// Real test DB; controllable EmailSender; NO real emails.
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import { recruitersRouter, resetRequestAccessRateLimits, checkRateLimit } from '../routes/recruiters'
import { errorHandler } from '../middleware/errorHandler'
import { notFound } from '../middleware/notFound'
import { cleanupDb, disconnectPrisma, ensureTestDb } from '../test/setup'
import type { EmailSender } from '../lib/email'
import { __setEmailSenderForTests } from '../lib/email'

const MAX = 5
const WINDOW_MS = 60 * 60 * 1000

function createApp() {
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/recruiters', recruitersRouter)
  app.use(notFound)
  app.use(errorHandler)
  app.set('trust proxy', 1) // allow X-Forwarded-For to set req.ip in tests
  return app
}

let seq = 0
const nextEmail = () => `recruiter.rl.${++seq}.${Date.now()}@example.com`

function payloadFor(email = nextEmail(), extra: Record<string, unknown> = {}) {
  const n = seq + Math.floor(Math.random() * 100000)
  return {
    companyName: `RateLimit Co ${n}`,
    companyEmail: email,
    ice: `123456789${String(n).padStart(6, '0')}`.slice(0, 15),
    contactName: `Contact ${n}`,
    ...extra,
  }
}

function ipReq(ip: string): { ip: string } {
  return { ip }
}

class SuccessEmailSender implements EmailSender {
  async send() { return { ok: true, providerMessageId: 'x' } }
}

async function sendReq(app: any, body: any, ip = '198.51.100.1') {
  return request(app)
    .post('/api/recruiters/request-access')
    .set('X-Forwarded-For', ip)
    .send(body)
}

describe('Recruiter request-access rate limiting (5/hr per IP + 5/hr per email)', () => {
  beforeAll(() => { ensureTestDb() })
  beforeEach(async () => { await cleanupDb(); resetRequestAccessRateLimits(); __setEmailSenderForTests(new SuccessEmailSender()) })
  afterAll(async () => { __setEmailSenderForTests(null); await disconnectPrisma() })

  // ---------- Endpoint-level tests ----------

  it('requests below the limit succeed (first 4 of 5 per email; 429 only at maximum)', async () => {
    const app = createApp()
    const email = nextEmail()
    for (let i = 1; i <= MAX - 1; i++) {
      const res = await sendReq(app, payloadFor(email), `198.51.100.${100 + i}`)
      expect(res.status).not.toBe(429)
    }
  })

  it('maximum enforced per email: first 5 succeed, 6th returns 429', async () => {
    const app = createApp()
    const email = nextEmail()
    for (let i = 1; i <= MAX; i++) {
      const res = await sendReq(app, payloadFor(email), `198.51.100.${100 + i}`)
      expect(res.status).not.toBe(429)
    }
    const sixth = await sendReq(app, payloadFor(email), '198.51.100.250')
    expect(sixth.status).toBe(429)
    expect(sixth.body.error.code).toBe('TOO_MANY_REQUESTS')
  })

  it('IP-based limits work independently: 5 requests from one IP with distinct emails; 6th blocked; other IP unaffected', async () => {
    const app = createApp()
    const sharedIp = '203.0.113.10'
    for (let i = 1; i <= MAX; i++) {
      const res = await sendReq(app, payloadFor(nextEmail()), sharedIp)
      expect(res.status).not.toBe(429)
    }
    const sixthSameIp = await sendReq(app, payloadFor(nextEmail()), sharedIp)
    expect(sixthSameIp.status).toBe(429)
    const otherIp = await sendReq(app, payloadFor(nextEmail()), '203.0.113.11')
    expect(otherIp.status).not.toBe(429)
  })

  it('email-based limits work independently: same email across varying IPs shares one quota; different email unaffected', async () => {
    const app = createApp()
    const email = nextEmail()
    for (let i = 1; i <= MAX; i++) {
      const res = await sendReq(app, payloadFor(email), `203.0.113.${50 + i}`)
      expect(res.status).not.toBe(429)
    }
    const sixthSameEmail = await sendReq(app, payloadFor(email), '203.0.113.99')
    expect(sixthSameEmail.status).toBe(429)
    const differentEmail = await sendReq(app, payloadFor(nextEmail()), '203.0.113.99')
    if (differentEmail.status === 429) console.log('EMAIL-INDEPENDENT DEBUG:', JSON.stringify(differentEmail.body))
    expect(differentEmail.status).not.toBe(429)
  })

  it('email normalization is respected: case + whitespace variants share the same key', async () => {
    const app = createApp()
    const email = `  Shot.HR@Example.com  `
    const variants = [
      '  Shot.HR@Example.com  ',
      'shot.hr@example.com',
      'SHOT.HR@EXAMPLE.COM',
      'Shot.HR@Example.com',
      ' shot.hr@example.com ',
      'shot.hr@example.com',
    ]
    for (let i = 0; i < MAX; i++) {
      const res = await sendReq(app, payloadFor(variants[i]), `203.0.113.${200 + i}`)
      expect(res.status).not.toBe(429)
    }
    const sixth = await sendReq(app, payloadFor(variants[MAX]), '203.0.113.240')
    if (sixth.status !== 429) console.log('NORMALIZATION DEBUG sixth:', sixth.status, JSON.stringify(sixth.body))
    expect(sixth.status).toBe(429)
    // a fresh different email is unaffected
    const other = await sendReq(app, payloadFor(nextEmail()), '203.0.113.240')
    expect(other.status).not.toBe(429)
  })

  it('concurrent requests cannot bypass the limit (shared IP + shared email, N=10)', async () => {
    const app = createApp()
    const email = nextEmail()
    const sharedIp = '203.0.113.77'
    const results = await Promise.all(
      Array.from({ length: 10 }, () => sendReq(app, payloadFor(email), sharedIp).then((r) => r.status))
    )
    const allowed = results.filter((s) => s !== 429).length
    const limited = results.filter((s) => s === 429).length
    expect(allowed).toBe(MAX)
    expect(limited).toBe(10 - MAX)
  })

  // ---------- Unit-level tests on the real checkRateLimit (injected clock) ----------

  it('expired windows reset correctly (injected timestamps, actual checkRateLimit)', () => {
    resetRequestAccessRateLimits()
    const req = ipReq('192.0.2.5')
    const email = 'expire@example.com'
    const t0 = 1_000_000
    for (let i = 0; i < MAX; i++) expect(checkRateLimit(req, email, t0 + i).ok).toBe(true)
    expect(checkRateLimit(req, email, t0 + 100).ok).toBe(false)
    // just before expiry
    expect(checkRateLimit(req, email, t0 + WINDOW_MS - 1).ok).toBe(false)
    // after expiry window (relative to first request's resetAt = t0 + WINDOW_MS)
    expect(checkRateLimit(req, email, t0 + WINDOW_MS + 1).ok).toBe(true)
  })

  it('expired windows reset correctly (endpoint shape, after window a rejected email works again on reset+expiry boundary)', () => {
    resetRequestAccessRateLimits()
    const req = ipReq('192.0.2.6')
    const email = 'expire2@example.com'
    const t0 = 5_000_000
    for (let i = 0; i < MAX; i++) checkRateLimit(req, email, t0)
    expect(checkRateLimit(req, email, t0 + 1).ok).toBe(false)
    expect(checkRateLimit(req, email, t0 + WINDOW_MS + 1).ok).toBe(true)
  })
})
