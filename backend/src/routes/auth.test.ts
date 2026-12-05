import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import jwt from 'jsonwebtoken'
import { authRouter } from '../routes/auth'
import { authenticate, requireRole } from '../middleware/auth'
import { getPrisma, cleanupDb, disconnectPrisma } from '../test/setup'
import { hashPassword, comparePassword, signToken, verifyToken } from '../lib/auth'

function createTestApp() {
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/auth', authRouter)
  app.get(
    '/api/auth/test/recruiter-only',
    authenticate,
    requireRole('RECRUITER'),
    (_req, res) => {
      res.json({ ok: true, role: 'RECRUITER' })
    }
  )
  app.get(
    '/api/auth/test/candidate-only',
    authenticate,
    requireRole('CANDIDATE'),
    (_req, res) => {
      res.json({ ok: true, role: 'CANDIDATE' })
    }
  )
  return app
}

type AppType = ReturnType<typeof createTestApp>

let emailSeq = 0
function nextEmail() {
  emailSeq += 1
  return `user${emailSeq}@test.com`
}

const registerCandidate = (app: AppType, email = nextEmail()) =>
  request(app).post('/api/auth/register').send({
    email,
    password: 'password123',
    role: 'CANDIDATE',
    name: 'Jane Candidate',
  })

const registerRecruiter = (app: AppType, email = nextEmail()) =>
  request(app).post('/api/auth/register').send({
    email,
    password: 'password123',
    role: 'RECRUITER',
    name: 'Bob Recruiter',
    companyName: 'Acme Corp',
  })

describe('Auth API', () => {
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
      expect(res.body.user.email).toContain('@test.com')
      expect(res.body.user.role).toBe('CANDIDATE')
      expect(res.body.user.name).toBe('Jane Candidate')
      expect(res.body.user).not.toHaveProperty('password')

      const user = await getPrisma().user.findUnique({
        where: { email: res.body.user.email },
        include: { candidateProfile: true },
      })
      expect(user).not.toBeNull()
      expect(user?.candidateProfile?.name).toBe('Jane Candidate')
    })

    it('registers a recruiter with Company and RecruiterProfile', async () => {
      const app = createTestApp()
      const res = await registerRecruiter(app)
      expect(res.status).toBe(201)
      expect(res.body.user.role).toBe('RECRUITER')
      expect(res.body.user.companyName).toBe('Acme Corp')

      const user = await getPrisma().user.findUnique({
        where: { email: res.body.user.email },
        include: {
          recruiterProfile: { include: { company: true } },
        },
      })
      expect(user).not.toBeNull()
      expect(user?.recruiterProfile.company.name).toBe('Acme Corp')
    })

    it('rejects duplicate email with a generic message', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const res = await registerCandidate(app, email)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('EMAIL_ALREADY_EXISTS')
      expect(res.body.error.message).toContain('already exists')
    })

    it('rejects invalid input', async () => {
      const app = createTestApp()
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'not-an-email',
          password: 'short',
          role: 'CANDIDATE',
          name: '',
        })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
    })
  })

  describe('POST /api/auth/login', () => {
    it('logs in with correct credentials and sets an HttpOnly cookie', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'password123' })
      expect(res.status).toBe(200)
      expect(res.body.user.email).toBe(email)

      const setCookie = res.headers['set-cookie']
      expect(setCookie).toBeDefined()
      const list = Array.isArray(setCookie) ? setCookie : [setCookie]
      const tokenCookie = list.find((c: string) => c.startsWith('token='))
      expect(tokenCookie).toBeDefined()
      expect(tokenCookie).toContain('HttpOnly')
      expect(tokenCookie).toContain('Path=/')
    })

    it('rejects wrong password', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'wrongpassword' })
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS')
      expect(res.body.error.message).toBe('Invalid email or password.')
    })

    it('rejects non-existent email with the same generic message', async () => {
      const app = createTestApp()
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nonexistent@test.com', password: 'password123' })
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS')
      expect(res.body.error.message).toBe('Invalid email or password.')
    })
  })

  describe('GET /api/auth/me', () => {
    it('returns user profile with a valid cookie (via persistent agent)', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const agent = request.agent(app)
      await agent
        .post('/api/auth/login')
        .send({ email, password: 'password123' })
      const res = await agent.get('/api/auth/me')
      expect(res.status).toBe(200)
      expect(res.body.user.email).toBe(email)
      expect(res.body.user.role).toBe('CANDIDATE')
    })

    it('returns 401 without a cookie', async () => {
      const app = createTestApp()
      const res = await request(app).get('/api/auth/me')
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('UNAUTHORIZED')
    })

    it('returns 401 with an invalid token', async () => {
      const app = createTestApp()
      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', 'token=invalid.token.string')
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('UNAUTHORIZED')
    })
  })

  describe('POST /api/auth/logout', () => {
    it('clears the cookie', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'password123' })
      const setCookie = res.headers['set-cookie']
      expect(setCookie).toBeDefined()
      const list = Array.isArray(setCookie) ? setCookie : [setCookie]
      const tokenCookie = list.find((c: string) => c.startsWith('token='))
      expect(tokenCookie).toBeDefined()

      const logout = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', tokenCookie)
      expect(logout.status).toBe(200)

      const cleared = logout.headers['set-cookie']
      expect(cleared).toBeDefined()
      const clearedList = Array.isArray(cleared) ? cleared : [cleared]
      const clearedToken = clearedList.find((c: string) => c.startsWith('token='))
      expect(clearedToken).toBeDefined()
      expect(clearedToken).toContain('Expires=Thu, 01 Jan 1970')
    })
  })

  describe('Role-based access control', () => {
    it('allows a recruiter on a recruiter-only route', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerRecruiter(app, email)
      const agent = request.agent(app)
      await agent
        .post('/api/auth/login')
        .send({ email, password: 'password123' })
      const res = await agent.get('/api/auth/test/recruiter-only')
      expect(res.status).toBe(200)
      expect(res.body.role).toBe('RECRUITER')
    })

    it('allows a candidate on a candidate-only route', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const agent = request.agent(app)
      await agent
        .post('/api/auth/login')
        .send({ email, password: 'password123' })
      const res = await agent.get('/api/auth/test/candidate-only')
      expect(res.status).toBe(200)
      expect(res.body.role).toBe('CANDIDATE')
    })

    it('blocks a candidate from a recruiter-only route', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerCandidate(app, email)
      const agent = request.agent(app)
      const loginRes = await agent
        .post('/api/auth/login')
        .send({ email, password: 'password123' })
      expect(loginRes.status).toBe(200)
      const res = await agent.get('/api/auth/test/recruiter-only')
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('FORBIDDEN')
    })

    it('blocks a recruiter from a candidate-only route', async () => {
      const app = createTestApp()
      const email = nextEmail()
      await registerRecruiter(app, email)
      const agent = request.agent(app)
      const loginRes = await agent
        .post('/api/auth/login')
        .send({ email, password: 'password123' })
      expect(loginRes.status).toBe(200)
      const res = await agent.get('/api/auth/test/candidate-only')
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('FORBIDDEN')
    })
  })

  describe('JWT validation', () => {
    it('rejects an expired token', async () => {
      const app = createTestApp()
      const expiredToken = jwt.sign(
        { userId: 'test', email: 'test@test.com', role: 'CANDIDATE' },
        process.env.JWT_SECRET || 'change-me-in-production',
        { issuer: 'hireflow', audience: 'hireflow', expiresIn: -1 }
      )
      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `token=${expiredToken}`)
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('UNAUTHORIZED')
    })

    it('rejects a tampered token', async () => {
      const app = createTestApp()
      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', 'token=AAAA.BBBB.CCCC')
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('UNAUTHORIZED')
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
    const payload = { userId: 'u1', email: 'a@b.com', role: 'CANDIDATE' }
    const token = signToken(payload)
    const decoded = verifyToken(token)
    expect(decoded).not.toBeNull()
    expect(decoded?.userId).toBe('u1')
    expect(decoded?.role).toBe('CANDIDATE')
  })

  it('rejects an invalid token', () => {
    expect(verifyToken('not.a.valid.token')).toBeNull()
    expect(verifyToken('')).toBeNull()
  })
})
