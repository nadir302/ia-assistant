// Structured job criteria (certifications/languages) + JD parse proxy.
// DB integration tests in the style of analysis-history.test.ts; the AI
// service is stubbed with a local HTTP server (no external calls).
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'
process.env.INTERNAL_API_KEY = 'test-internal-key'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import http from 'http'
import { jobsRouter } from './jobs'
import { authRouter } from './auth'
import { errorHandler } from '../middleware/errorHandler'
import { notFound } from '../middleware/notFound'
import { cleanupDb, disconnectPrisma, ensureTestDb, getPrisma } from '../test/setup'
import { hashPassword } from '../lib/auth'
import { UserRole } from '@prisma/client'

function createApp() {
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/auth', authRouter)
  app.use('/api/jobs', jobsRouter)
  app.use(notFound)
  app.use(errorHandler)
  return app
}

let seq = 0

async function seedRecruiter(app: any) {
  const prisma = getPrisma()
  const n = ++seq
  const email = `jc${n}_${Date.now()}@test.com`
  const user = await prisma.user.create({
    data: { email, password: await hashPassword('password123'), role: UserRole.RECRUITER },
  })
  const company = await prisma.company.create({
    data: { name: `JC Co ${n}`, slug: `jc-co-${n}-${Date.now()}`, ice: `5550001112${String(n % 100).padStart(2, '0')}`, email },
  })
  await prisma.recruiterProfile.create({ data: { userId: user.id, companyId: company.id, name: 'JC Recruiter' } })
  const agent = request.agent(app)
  const login = await agent.post('/api/auth/login').send({ email, password: 'password123' })
  expect(login.status).toBe(200)
  return { agent, company }
}

const baseJob = {
  title: 'Backend Developer',
  description: 'Build REST APIs with Python',
  responsibilities: ['Develop REST APIs'],
  requirements: [],
  requiredSkills: ['Python'],
  preferredSkills: [],
  location: 'Paris',
  employmentType: 'Full-time',
  experienceLevel: 'Mid',
  educationRequirement: 'Licence',
}

describe('Job criteria fields + parse-description proxy', () => {
  beforeAll(async () => { await ensureTestDb() })
  beforeEach(async () => { await cleanupDb() })
  afterAll(async () => { await disconnectPrisma() })

  it('creates a job with certifications and languages and returns them', async () => {
    const app = createApp()
    const { agent } = await seedRecruiter(app)
    const res = await agent.post('/api/jobs').send({
      ...baseJob,
      certifications: ['AWS Certified'],
      languages: ['French', 'English'],
    })
    expect(res.status).toBe(201)
    expect(res.body.job.certifications).toEqual(['AWS Certified'])
    expect(res.body.job.languages).toEqual(['French', 'English'])

    const published = await agent.post(`/api/jobs/${res.body.job.id}/publish`)
    expect(published.status).toBe(200)
    const got = await agent.get(`/api/jobs/${res.body.job.id}`)
    expect(got.status).toBe(200)
    expect(got.body.job.certifications).toEqual(['AWS Certified'])
  })

  it('defaults certifications/languages to empty arrays and patches them', async () => {
    const app = createApp()
    const { agent } = await seedRecruiter(app)
    const created = await agent.post('/api/jobs').send({ ...baseJob })
    expect(created.status).toBe(201)
    expect(created.body.job.certifications).toEqual([])
    expect(created.body.job.languages).toEqual([])

    const patched = await agent.patch(`/api/jobs/${created.body.job.id}`).send({ languages: ['Arabic'] })
    expect(patched.status).toBe(200)
    expect(patched.body.job.languages).toEqual(['Arabic'])
  })

  it('parse-description proxies the AI draft and requires recruiter auth', async () => {
    const app = createApp()
    const { agent } = await seedRecruiter(app)
    const draft = {
      detected_title: 'Backend Developer', seniority: 'senior', domain: 'web_development',
      required_skills: [{ skill: 'python', evidence: 'Python' }],
      preferred_skills: [], certifications: [], languages: [],
      min_experience_years: 3, education_requirement: 'Master', responsibilities: [],
    }
    const server = http.createServer((req, res) => {
      if (req.headers['x-internal-api-key'] !== 'test-internal-key') {
        res.writeHead(401, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { code: 'UNAUTHORIZED' } }))
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(draft))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const addr: any = server.address()
    const prevUrl = process.env.AI_SERVICE_URL
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${addr.port}`
    try {
      const unauth = await request(app).post('/api/jobs/parse-description').send({ description: 'Looking for a Python developer' })
      expect(unauth.status).toBe(401)

      const res = await agent.post('/api/jobs/parse-description').send({ description: 'Looking for a Python developer with SQL, at least 3 years' })
      expect(res.status).toBe(200)
      expect(res.body.draft.detected_title).toBe('Backend Developer')
      expect(res.body.draft.required_skills[0].skill).toBe('python')

      const invalid = await agent.post('/api/jobs/parse-description').send({ description: '' })
      expect(invalid.status).toBe(400)
    } finally {
      process.env.AI_SERVICE_URL = prevUrl
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
