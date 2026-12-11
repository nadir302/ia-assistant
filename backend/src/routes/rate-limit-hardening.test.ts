// Proxy-IP identity, debug endpoint gating, env-configurable limits, Retry-After.
// No production changes; no real emails (EMAIL_DRIVER=test).
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import { authRouter } from '../routes/auth'
import { recruitersRouter, resetRequestAccessRateLimits } from '../routes/recruiters'
import { debugRouter } from '../routes/debug'
import { errorHandler } from '../middleware/errorHandler'
import { notFound } from '../middleware/notFound'
import { cleanupDb, disconnectPrisma, ensureTestDb } from '../test/setup'
import {
  getTrustProxyHops,
  isIpDebugEnabled,
  getAuthRateLimit,
  getAnalyzeRateLimit,
  getCandidateStartRateLimit,
  getRecruiterRateLimit,
  countForwardedForEntries,
} from '../lib/rateLimitConfig'
import { resetCandidateStartRateLimits } from '../lib/rateLimitCandidateStart'
import { __setEmailSenderForTests, getTestEmailSender } from '../lib/email'
import type { EmailSender } from '../lib/email'

const ENV_KEYS = [
  'TRUST_PROXY_HOPS',
  'ENABLE_IP_DEBUG',
  'AUTH_RATE_LIMIT_MAX',
  'AUTH_RATE_LIMIT_WINDOW_MS',
  'ANALYZE_RATE_LIMIT_MAX',
  'ANALYZE_RATE_LIMIT_WINDOW_MS',
  'CANDIDATE_START_RATE_LIMIT_MAX',
  'CANDIDATE_START_RATE_LIMIT_WINDOW_MS',
  'RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_IP',
  'RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_EMAIL',
  'RECRUITER_REQUEST_ACCESS_RATE_LIMIT_WINDOW_MS',
] as const

let savedEnv: Record<string, string | undefined> = {}

function saveEnv() {
  savedEnv = {}
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k]
}

function restoreEnv() {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
}

function clearHardeningEnv() {
  for (const k of ENV_KEYS) delete process.env[k]
}

class SuccessEmailSender implements EmailSender {
  async send() { return { ok: true, providerMessageId: 'x' } }
}

describe('Rate-limit hardening: proxy hops + debug endpoint + env config + Retry-After', () => {
  beforeAll(() => { ensureTestDb(); saveEnv() })
  beforeEach(async () => {
    await cleanupDb()
    clearHardeningEnv()
    resetCandidateStartRateLimits()
    resetRequestAccessRateLimits()
    getTestEmailSender()?.clear()
    __setEmailSenderForTests(new SuccessEmailSender())
  })
  afterEach(() => { restoreEnv(); resetCandidateStartRateLimits(); resetRequestAccessRateLimits(); vi.restoreAllMocks(); vi.resetModules() })
  afterAll(async () => { __setEmailSenderForTests(null); restoreEnv(); await disconnectPrisma() })

  it('TRUST_PROXY_HOPS defaults to 2, honors env, falls back on invalid values', () => {
    clearHardeningEnv()
    expect(getTrustProxyHops()).toBe(2)
    process.env.TRUST_PROXY_HOPS = '3'
    expect(getTrustProxyHops()).toBe(3)
    process.env.TRUST_PROXY_HOPS = '0'
    expect(getTrustProxyHops()).toBe(0)
    process.env.TRUST_PROXY_HOPS = 'not-a-number'
    expect(getTrustProxyHops()).toBe(2)
    process.env.TRUST_PROXY_HOPS = '-1'
    expect(getTrustProxyHops()).toBe(2)
  })

  it('debug-IP helper defaults off; only exactly "true" enables it', () => {
    clearHardeningEnv()
    expect(isIpDebugEnabled()).toBe(false)
    process.env.ENABLE_IP_DEBUG = 'false'
    expect(isIpDebugEnabled()).toBe(false)
    process.env.ENABLE_IP_DEBUG = '1'
    expect(isIpDebugEnabled()).toBe(false)
    process.env.ENABLE_IP_DEBUG = 'true'
    expect(isIpDebugEnabled()).toBe(true)
  })

  it('debug endpoint is absent (404) by default when not mounted', async () => {
    const app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use(notFound)
    const res = await request(app).get('/api/debug/ip')
    expect(res.status).toBe(404)
  })

  it('when mounted (ENABLE_IP_DEBUG=true path), returns req.ip + XFF entry count only (no values)', async () => {
    clearHardeningEnv()
    process.env.ENABLE_IP_DEBUG = 'true'
    expect(isIpDebugEnabled()).toBe(true)

    const app = express()
    app.set('trust proxy', getTrustProxyHops())
    app.use('/api/debug', debugRouter)

    const res = await request(app)
      .get('/api/debug/ip')
      .set('X-Forwarded-For', '203.0.113.7, 198.51.100.9')
    expect(res.status).toBe(200)
    expect(typeof res.body.ip).toBe('string')
    expect(res.body.xForwardedForEntries).toBe(2)
    // req.ip is the resolved client IP (first XFF entry under trust=2);
    // the raw forwarded list / other entries must never be returned.
    expect(res.body.ip).toBe('203.0.113.7')
    const bodyText = JSON.stringify(res.body)
    expect(bodyText).not.toContain('198.51.100.9')
    expect(bodyText).not.toContain('forwardedFor')
    expect(Object.keys(res.body).sort()).toEqual(['ip', 'xForwardedForEntries'])
  })

  it('countForwardedForEntries counts entries without exposing values', () => {
    expect(countForwardedForEntries({ headers: {} })).toBe(0)
    expect(countForwardedForEntries({ headers: { 'x-forwarded-for': '1.2.3.4' } })).toBe(1)
    expect(countForwardedForEntries({ headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8, 9.9.9.9' } })).toBe(3)
    expect(countForwardedForEntries({ headers: { 'x-forwarded-for': ['1.2.3.4, 5.6.7.8', '9.9.9.9'] } })).toBe(3)
  })

  it('rate-limit config getters honor env overrides with documented defaults', () => {
    clearHardeningEnv()
    // defaults (test env)
    expect(getAuthRateLimit().max).toBe(100)
    expect(getAnalyzeRateLimit().max).toBe(50)
    expect(getCandidateStartRateLimit()).toEqual({ windowMs: 60 * 60 * 1000, max: 3 })
    expect(getRecruiterRateLimit()).toEqual({ windowMs: 60 * 60 * 1000, maxPerIp: 5, maxPerEmail: 5 })

    process.env.AUTH_RATE_LIMIT_MAX = '7'
    process.env.AUTH_RATE_LIMIT_WINDOW_MS = '120000'
    process.env.ANALYZE_RATE_LIMIT_MAX = '9'
    process.env.CANDIDATE_START_RATE_LIMIT_MAX = '4'
    process.env.CANDIDATE_START_RATE_LIMIT_WINDOW_MS = '7200000'
    process.env.RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_IP = '11'
    process.env.RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_EMAIL = '12'
    process.env.RECRUITER_REQUEST_ACCESS_RATE_LIMIT_WINDOW_MS = '1800000'
    expect(getAuthRateLimit()).toEqual({ windowMs: 120000, max: 7 })
    expect(getAnalyzeRateLimit().max).toBe(9)
    expect(getCandidateStartRateLimit()).toEqual({ windowMs: 7200000, max: 4 })
    expect(getRecruiterRateLimit()).toEqual({ windowMs: 1800000, maxPerIp: 11, maxPerEmail: 12 })
  })

  it('candidate start: env-configured limit (MAX=2) enforced with Retry-After header + body', async () => {
    process.env.CANDIDATE_START_RATE_LIMIT_MAX = '2'
    resetCandidateStartRateLimits()

    const app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api/auth', authRouter)
    app.use(notFound)
    app.use(errorHandler)

    const email = `cfg.${Date.now()}@example.com`
    const send = () => request(app).post('/api/auth/candidate/start').send({ email })
    expect((await send()).status).toBe(200)
    expect((await send()).status).toBe(200)
    const blocked = await send()
    expect(blocked.status).toBe(429)
    expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS')
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0)
    expect(blocked.body.error.retryAfter).toBeGreaterThan(0)
  })

  it('recruiter request-access: 429 carries Retry-After header', async () => {
    const app = express()
    app.use(express.json())
    app.use(cookieParser())
    app.set('trust proxy', 2)
    app.use('/api/recruiters', recruitersRouter)
    app.use(notFound)
    app.use(errorHandler)

    const email = `recretry.${Date.now()}@example.com`
    const payload = (i: number) => ({
      companyName: `Retry Co ${Date.now()} ${i}`,
      companyEmail: email,
      ice: `321${String(Date.now() + i).padStart(12, '0')}`.slice(0, 15),
      contactName: 'Retry Contact',
    })

    let last: any
    for (let i = 1; i <= 6; i++) {
      last = await request(app)
        .post('/api/recruiters/request-access')
        .set('X-Forwarded-For', '203.0.113.7')
        .send(payload(i))
    }
    expect(last.status).toBe(429)
    expect(Number(last.headers['retry-after'])).toBeGreaterThan(0)
    expect(last.body.error.retryAfter).toBeGreaterThan(0)
  })

  it('auth limiter (fresh import with AUTH_RATE_LIMIT_MAX=1) returns 429 with Retry-After', async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '1'
    process.env.AUTH_RATE_LIMIT_WINDOW_MS = '60000'
    vi.resetModules()
    const fresh = await import('../middleware/rateLimiter')

    const app = express()
    app.set('trust proxy', 2)
    app.post('/api/auth/login', fresh.authRateLimiter, (_req: any, res: any) => res.json({ ok: true }))
    app.use(errorHandler)

    const first = await request(app).post('/api/auth/login').send({})
    expect(first.status).toBe(200)
    const second = await request(app).post('/api/auth/login').send({})
    expect(second.status).toBe(429)
    expect(second.body.error.code).toBe('TOO_MANY_REQUESTS')
    expect(Number(second.headers['retry-after'])).toBeGreaterThan(0)
    expect(second.body.error.retryAfter).toBeGreaterThan(0)
  })
})
