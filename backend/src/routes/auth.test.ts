// Set test env BEFORE importing app modules
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import jwt from 'jsonwebtoken'
import { authRouter } from '../routes/auth'
import { errorHandler } from '../middleware/errorHandler'
import { notFound } from '../middleware/notFound'
import { authenticate, requireRole } from '../middleware/auth'
import { getPrisma, cleanupDb, disconnectPrisma, ensureTestDb } from '../test/setup'
import { hashPassword, comparePassword, signToken, verifyToken } from '../lib/auth'

function createTestApp() {
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/auth', authRouter)
  app.get('/api/auth/test/recruiter-only', authenticate, requireRole('RECRUITER'), (_req, res) => {
    res.json({ ok: true, role: 'RECRUITER' })
  })
  app.get('/api/auth/test/candidate-only', authenticate, requireRole('CANDIDATE'), (_req, res) => {
    res.json({ ok: true, role: 'CANDIDATE' })
  })
  app.use(notFound)
  app.use(errorHandler)
  return app
}

type AppType = ReturnType<typeof createTestApp>
let emailSeq = 0
const nextEmail = () => `user${++emailSeq}@test.com`

const registerCandidate = (app: AppType, email = nextEmail()) =>
  request(app).post('/api/auth/register').send({ email, password: 'password123', role: 'CANDIDATE', name: 'Jane Candidate' })

const registerRecruiter = (app: AppType, email = nextEmail()) =>
  request(app).post('/api/auth/register').send({ email, password: 'password123', role: 'RECRUITER', name: 'Bob Recruiter', companyName: 'Acme Corp' })

describe('Auth API', () => {
  beforeAll(() => {
    ensureTestDb()
  })

  beforeEach(async () => {
    await cleanupDb()
  })

  afterAll(async () => {
    await disconnectPrisma()
  })

  describe('POST /api/auth/register', () => {
    it('registers a candidate and creates a CandidateProfile', async () => {
      const app = createTestApp()
      const res = await registerCandidate(app)
      expect(res.status).toBe(201)
      expect(res.body.user.role).toBe('CANDIDATE')
      expect(res.body.user.name).toBe('Jane Candidate')
      expect(res.body.user).not.toHaveProperty('password')
      const user = await getPrisma().user.findUnique({ where: { email: res.body.user.email }, include: { candidateProfile: true } })
      expect(user?.candidateProfile?.name).toBe('Jane Candidate')
    })

    it('registers a recruiter with Company and RecruiterProfile', async () => {
      const app = createTestApp()
      const res = await registerRecruiter(app)
      expect(res.status).toBe(201)
      expect(res.body.user.role).toBe('RECRUITER')
      expect(res.body.user.companyName).toBe('Acme Corp')
      const user = await getPrisma().user.findUnique({ where: { email: res.body.user.email }, include: { recruiterProfile: { include: { company: true } } } })
      expect(user?.recruiterProfile?.company.name).toBe('Acme Corp')
    })

    it('rejects duplicate email', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const res = await registerCandidate(app, email)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('EMAIL_ALREADY_EXISTS')
      expect(res.body.error.fields.email).toBeTruthy()
    })

    it('returns field-level validation errors', async () => {
      const app = createTestApp()
      const res = await request(app).post('/api/auth/register').send({ email: 'bad', password: 'short', role: 'CANDIDATE', name: '' })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
      expect(res.body.error.message).toBe('Invalid input')
      expect(res.body.error.fields.email).toBeTruthy()
      expect(res.body.error.fields.password).toBeTruthy()
      expect(res.body.error.fields.name).toBeTruthy()
    })
  })

  describe('POST /api/auth/login', () => {
    it('logs in with correct credentials and sets HttpOnly cookie', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const res = await request(app).post('/api/auth/login').send({ email, password: 'password123' })
      expect(res.status).toBe(200)
      const setCookie = res.headers['set-cookie']
      const list = Array.isArray(setCookie) ? setCookie : [setCookie]
      const tokenCookie = list.find((c: string) => c.startsWith('token='))
      expect(tokenCookie).toContain('HttpOnly')
      expect(tokenCookie).toContain('Path=/')
    })

    it('rejects wrong password with generic message', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const res = await request(app).post('/api/auth/login').send({ email, password: 'wrongpassword' })
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS')
      expect(res.body.error.message).toBe('Invalid email or password.')
    })

    it('rejects non-existent email with same generic message', async () => {
      const app = createTestApp()
      const res = await request(app).post('/api/auth/login').send({ email: 'none@test.com', password: 'password123' })
      expect(res.status).toBe(401)
      expect(res.body.error.message).toBe('Invalid email or password.')
    })
  })

  describe('GET /api/auth/me', () => {
    it('returns user profile with valid cookie', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const agent = request.agent(app)
      await agent.post('/api/auth/login').send({ email, password: 'password123' })
      const res = await agent.get('/api/auth/me')
      expect(res.status).toBe(200)
      expect(res.body.user.email).toBe(email)
      expect(res.body.user.role).toBe('CANDIDATE')
    })

    it('returns 401 without cookie', async () => {
      const app = createTestApp()
      const res = await request(app).get('/api/auth/me')
      expect(res.status).toBe(401)
    })

    it('returns 401 with invalid token', async () => {
      const app = createTestApp()
      const res = await request(app).get('/api/auth/me').set('Cookie', 'token=invalid.token')
      expect(res.status).toBe(401)
    })
  })

  describe('POST /api/auth/logout', () => {
    it('clears the cookie', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const login = await request(app).post('/api/auth/login').send({ email, password: 'password123' })
      const setCookie = login.headers['set-cookie']
      const list = Array.isArray(setCookie) ? setCookie : [setCookie]
      const tokenCookie = list.find((c: string) => c.startsWith('token='))
      const res = await request(app).post('/api/auth/logout').set('Cookie', tokenCookie as string)
      expect(res.status).toBe(200)
      const cleared = res.headers['set-cookie']
      const clearedList = Array.isArray(cleared) ? cleared : [cleared]
      const clearedToken = clearedList.find((c: string) => c.startsWith('token='))
      expect(clearedToken).toContain('Expires=Thu, 01 Jan 1970')
    })
  })

  describe('Role-based access control', () => {
    it('allows recruiter on recruiter-only route', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerRecruiter(app, email)
      const agent = request.agent(app)
      await agent.post('/api/auth/login').send({ email, password: 'password123' })
      const res = await agent.get('/api/auth/test/recruiter-only')
      expect(res.status).toBe(200)
    })

    it('allows candidate on candidate-only route', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const agent = request.agent(app)
      await agent.post('/api/auth/login').send({ email, password: 'password123' })
      const res = await agent.get('/api/auth/test/candidate-only')
      expect(res.status).toBe(200)
    })

    it('blocks candidate from recruiter-only route', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const agent = request.agent(app)
      await agent.post('/api/auth/login').send({ email, password: 'password123' })
      const res = await agent.get('/api/auth/test/recruiter-only')
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('FORBIDDEN')
    })

    it('blocks recruiter from candidate-only route', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerRecruiter(app, email)
      const agent = request.agent(app)
      await agent.post('/api/auth/login').send({ email, password: 'password123' })
      const res = await agent.get('/api/auth/test/candidate-only')
      expect(res.status).toBe(403)
    })
  })

  describe('Portal-aware login', () => {
    it('rejects candidate credentials on recruiter portal (403 WRONG_PORTAL, no cookie)', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'password123', expectedRole: 'RECRUITER' })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('WRONG_PORTAL')
      expect(res.headers['set-cookie']).toBeUndefined()
    })

    it('rejects recruiter credentials on candidate portal (403 WRONG_PORTAL, no cookie)', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerRecruiter(app, email)
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'password123', expectedRole: 'CANDIDATE' })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('WRONG_PORTAL')
      expect(res.headers['set-cookie']).toBeUndefined()
    })

    it('allows correct portal login with expectedRole', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerRecruiter(app, email)
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'password123', expectedRole: 'RECRUITER' })
      expect(res.status).toBe(200)
      expect(res.body.user.role).toBe('RECRUITER')
      const setCookie = res.headers['set-cookie']
      const list = Array.isArray(setCookie) ? setCookie : [setCookie]
      expect(list.some((c: string) => c.startsWith('token='))).toBe(true)
    })

    it('keeps wrong password generic even when expectedRole is sent (no role enumeration)', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'wrong-password', expectedRole: 'RECRUITER' })
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS')
      expect(res.headers['set-cookie']).toBeUndefined()
    })
  })

  describe('JWT validation', () => {
    it('rejects expired token', async () => {
      const app = createTestApp()
      const expiredToken = jwt.sign(
        { userId: 'test', email: 't@t.com', role: 'CANDIDATE' },
        process.env.JWT_SECRET || 'test-secret',
        { issuer: 'hireflow', audience: 'hireflow', expiresIn: -1 }
      )
      const res = await request(app).get('/api/auth/me').set('Cookie', `token=${expiredToken}`)
      expect(res.status).toBe(401)
    })

    it('rejects tampered token', async () => {
      const app = createTestApp()
      const res = await request(app).get('/api/auth/me').set('Cookie', 'token=AAAA.BBBB.CCCC')
      expect(res.status).toBe(401)
    })
  })

  describe('Backend fixes', () => {
    it('returns 400 INVALID_JSON for malformed JSON body', async () => {
      const app = createTestApp()
      const res = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"email": broken')
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('INVALID_JSON')
    })

    it('does not include stack in production mode', async () => {
      const prev = process.env.NODE_ENV
      process.env.NODE_ENV = 'production'
      const app = express()
      app.get('/boom', () => { throw new Error('boom') })
      app.use(errorHandler)
      const res = await request(app).get('/boom')
      expect(res.status).toBe(500)
      expect(res.body.error.stack).toBeUndefined()
      expect(res.body.error.message).toBe('Something went wrong')
      process.env.NODE_ENV = prev
    })
  })
})

describe('Auth library unit tests', () => {
  it('hashes and compares a password', async () => {
    const hash = await hashPassword('secret123')
    expect(hash).not.toBe('secret123')
    expect(await comparePassword('secret123', hash)).toBe(true)
    expect(await comparePassword('wrong', hash)).toBe(false)
  })

  it('signs and verifies a token', () => {
    const token = signToken({ userId: 'u1', email: 'a@b.com', role: 'CANDIDATE' })
    const decoded = verifyToken(token)
    expect(decoded?.userId).toBe('u1')
  })

  it('rejects invalid token', () => {
    expect(verifyToken('not.valid')).toBeNull()
  })
})
