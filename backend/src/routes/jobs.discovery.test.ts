process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import { authRouter } from '../routes/auth'
import { companyRouter } from '../routes/companies'
import { jobsRouter } from '../routes/jobs'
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
  app.use('/api/companies', companyRouter)
  app.use('/api/jobs', jobsRouter)
  app.use(notFound)
  app.use(errorHandler)
  return app
}

let seq = 0
const email = () => `u${++seq}_${Date.now()}@test.com`

async function registerRecruiter(app: any, name = 'Rec') {
  const e = email()
  const prisma = getPrisma()
  const passwordHash = await hashPassword('password123')

  const user = await prisma.user.create({
    data: { email: e, password: passwordHash, role: UserRole.RECRUITER },
  })
  await prisma.company.create({
    data: { name: `${name} Co`, slug: `discovery-${name.toLowerCase()}-co-${seq}`, ice: `1234567890${seq.toString().padStart(5, '0')}`, email: e },
  })
  const company = await prisma.company.findUnique({ where: { email: e } })
  await prisma.recruiterProfile.create({
    data: { userId: user.id, companyId: company!.id, name },
  })

  const agent = request.agent(app)
  await agent.post('/api/auth/login').send({ email: e, password: 'password123' })
  return agent
}

const baseJob = {
  description: 'Build great products', responsibilities: ['Do work'], requirements: ['Be good'],
  preferredSkills: [], educationRequirement: null, salaryMin: null, salaryMax: null, salaryCurrency: 'EUR', applicationDeadline: null,
}

describe('Phase 6 - Job discovery', () => {
  beforeAll(() => { ensureTestDb() })
  beforeEach(async () => { await cleanupDb() })
  afterAll(async () => { await disconnectPrisma() })

  it('search and filters return correct results; draft/closed/expired never appear', async () => {
    const app = createApp()
    const agent = await registerRecruiter(app, 'Alice')

    const mk = async (overrides: any) => {
      const r = await agent.post('/api/jobs').send({
        ...baseJob,
        title: overrides.title || 'Job',
        location: overrides.location || 'Paris',
        employmentType: overrides.employmentType || 'Full-time',
        experienceLevel: overrides.experienceLevel || 'Mid',
        requiredSkills: overrides.requiredSkills || [],
        applicationDeadline: overrides.applicationDeadline ?? null,
      })
      expect(r.status).toBe(201)
      return r.body.job
    }

    const j1 = await mk({ title: 'React Developer', location: 'Paris', employmentType: 'Full-time', experienceLevel: 'Mid', requiredSkills: ['React', 'TypeScript'] })
    const j2 = await mk({ title: 'Node Backend', location: 'Remote', employmentType: 'Contract', experienceLevel: 'Senior', requiredSkills: ['Node.js'] })
    const jDraft = await mk({ title: 'Draft Job', location: 'Paris', requiredSkills: ['React'] })
    const jClosed = await mk({ title: 'Closed Job', location: 'Paris', requiredSkills: ['React'] })
    const jExpired = await mk({ title: 'Expired Job', location: 'Paris', requiredSkills: ['React'], applicationDeadline: '2000-01-01' })

    await agent.post(`/api/jobs/${j1.id}/publish`)
    await agent.post(`/api/jobs/${j2.id}/publish`)
    // jDraft stays draft
    await agent.post(`/api/jobs/${jClosed.id}/publish`)
    await agent.post(`/api/jobs/${jClosed.id}/close`)
    await agent.post(`/api/jobs/${jExpired.id}/publish`)

    // default list: only published non-expired
    const all = await request(app).get('/api/jobs')
    expect(all.status).toBe(200)
    const titles = all.body.jobs.map((j: any) => j.title)
    expect(titles).toContain('React Developer')
    expect(titles).toContain('Node Backend')
    expect(titles).not.toContain('Draft Job')
    expect(titles).not.toContain('Closed Job')
    expect(titles).not.toContain('Expired Job')

    // keyword search (title)
    const q = await request(app).get('/api/jobs?q=React')
    expect(q.body.jobs.length).toBe(1)
    expect(q.body.jobs[0].title).toBe('React Developer')

    // keyword search by skill
    const qs = await request(app).get('/api/jobs?q=Node.js')
    expect(qs.body.jobs.length).toBe(1)
    expect(qs.body.jobs[0].title).toBe('Node Backend')

    // location filter
    const loc = await request(app).get('/api/jobs?location=Remote')
    expect(loc.body.jobs.length).toBe(1)
    expect(loc.body.jobs[0].title).toBe('Node Backend')

    // type filter
    const type = await request(app).get('/api/jobs?type=Contract')
    expect(type.body.jobs.length).toBe(1)
    expect(type.body.jobs[0].title).toBe('Node Backend')

    // experience filter
    const exp = await request(app).get('/api/jobs?experience=Senior')
    expect(exp.body.jobs.length).toBe(1)
    expect(exp.body.jobs[0].title).toBe('Node Backend')

    // skills filter
    const sk = await request(app).get('/api/jobs?skills=React')
    expect(sk.body.jobs.length).toBe(1)
    expect(sk.body.jobs[0].title).toBe('React Developer')

    // pagination
    const page1 = await request(app).get('/api/jobs?page=1&pageSize=1')
    expect(page1.body.jobs.length).toBe(1)
    expect(page1.body.pagination.total).toBe(2)
    expect(page1.body.pagination.totalPages).toBe(2)
  })
})
