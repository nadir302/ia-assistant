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
import { getPrisma, cleanupDb, disconnectPrisma, ensureTestDb } from '../test/setup'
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
const email = () => `u${++seq}@test.com`

async function register(app: any, role: 'CANDIDATE' | 'RECRUITER', name = 'User') {
  const e = email()
  const prisma = getPrisma()
  const passwordHash = await hashPassword('password123')

  const user = await prisma.user.create({
    data: { email: e, password: passwordHash, role: role === 'RECRUITER' ? UserRole.RECRUITER : UserRole.CANDIDATE },
  })

  if (role === 'RECRUITER') {
    await prisma.company.create({
      data: { name: `${name} Co`, slug: `jobs-${name.toLowerCase()}-co-${seq}`, ice: `1234567890${seq.toString().padStart(5, '0')}`, email: e },
    })
    const company = await prisma.company.findUnique({ where: { email: e } })
    await prisma.recruiterProfile.create({
      data: { userId: user.id, companyId: company!.id, name },
    })
  } else {
    await prisma.candidateProfile.create({ data: { userId: user.id, name } })
  }

  const agent = request.agent(app)
  const res = await agent.post('/api/auth/login').send({ email: e, password: 'password123' })
  return { agent, res, email: e }
}

const sampleJob = {
  title: 'Frontend Engineer',
  description: 'Build great UI',
  responsibilities: ['Build UI'],
  requirements: ['3+ years'],
  requiredSkills: ['React', 'TypeScript'],
  preferredSkills: ['Next.js'],
  location: 'Paris',
  employmentType: 'Full-time',
  experienceLevel: 'Mid',
  educationRequirement: 'Bachelor',
  salaryMin: 45000,
  salaryMax: 60000,
  salaryCurrency: 'EUR',
  applicationDeadline: null,
}

describe('Phase 5 - Companies & Jobs', () => {
  beforeAll(() => { ensureTestDb() })
  beforeEach(async () => { await cleanupDb() })
  afterAll(async () => { await disconnectPrisma() })

  it('recruiter can get and update own company', async () => {
    const app = createApp()
    const { agent } = await register(app, 'RECRUITER', 'Alice')
    const me = await agent.get('/api/companies/me')
    expect(me.status).toBe(200)
    expect(me.body.company.name).toBe('Alice Co')

    const upd = await agent.patch('/api/companies/me').send({ description: 'We hire', location: 'Paris' })
    expect(upd.status).toBe(200)
    expect(upd.body.company.description).toBe('We hire')
    expect(upd.body.company.location).toBe('Paris')
  })

  it('candidate is blocked from company/job management', async () => {
    const app = createApp()
    const { agent } = await register(app, 'CANDIDATE', 'Cand')
    const c = await agent.get('/api/companies/me')
    expect(c.status).toBe(403)
    const j = await agent.post('/api/jobs').send(sampleJob)
    expect(j.status).toBe(403)
  })

  it('recruiter can create draft job with structured skills and list own jobs', async () => {
    const app = createApp()
    const { agent } = await register(app, 'RECRUITER', 'Alice')
    const created = await agent.post('/api/jobs').send(sampleJob)
    expect(created.status).toBe(201)
    expect(created.body.job.status).toBe('DRAFT')
    expect(created.body.job.requiredSkills).toContain('React')
    expect(created.body.job.preferredSkills).toContain('Next.js')

    // JobSkill rows exist
    const dbJob = await getPrisma().job.findUnique({ where: { id: created.body.job.id }, include: { jobSkills: { include: { skill: true } } } })
    expect(dbJob?.jobSkills.length).toBe(3)
    const req = dbJob?.jobSkills.filter(s => s.required).map(s => s.skill.name)
    expect(req).toContain('react') // stored lowercase in Skill table

    const mine = await agent.get('/api/jobs/mine')
    expect(mine.status).toBe(200)
    expect(mine.body.jobs.length).toBe(1)
  })

  it('enforces ownership: recruiter B cannot edit/publish/delete recruiter A job', async () => {
    const app = createApp()
    const a = await register(app, 'RECRUITER', 'Alice')
    const b = await register(app, 'RECRUITER', 'Bob')
    const created = await a.agent.post('/api/jobs').send(sampleJob)
    const jobId = created.body.job.id

    const edit = await b.agent.patch(`/api/jobs/${jobId}`).send({ title: 'Hacked' })
    expect(edit.status).toBe(404) // not found in their company scope

    const publish = await b.agent.post(`/api/jobs/${jobId}/publish`)
    expect(publish.status).toBe(404)

    const del = await b.agent.delete(`/api/jobs/${jobId}`)
    expect(del.status).toBe(404)

    // original unchanged
    const mine = await a.agent.get('/api/jobs/mine')
    expect(mine.body.jobs[0].title).toBe('Frontend Engineer')
  })

  it('validates status transitions (draft->publish ok, publish->publish no, draft->close no, publish->close ok)', async () => {
    const app = createApp()
    const { agent } = await register(app, 'RECRUITER', 'Alice')
    const created = await agent.post('/api/jobs').send(sampleJob)
    const id = created.body.job.id

    const closeDraft = await agent.post(`/api/jobs/${id}/close`)
    expect(closeDraft.status).toBe(400)
    expect(closeDraft.body.error.code).toBe('INVALID_STATUS_TRANSITION')

    const pub = await agent.post(`/api/jobs/${id}/publish`)
    expect(pub.status).toBe(200)
    expect(pub.body.job.status).toBe('PUBLISHED')

    const pubAgain = await agent.post(`/api/jobs/${id}/publish`)
    expect(pubAgain.status).toBe(400)

    const close = await agent.post(`/api/jobs/${id}/close`)
    expect(close.status).toBe(200)
    expect(close.body.job.status).toBe('CLOSED')
  })

  it('public list shows only published jobs', async () => {
    const app = createApp()
    const { agent } = await register(app, 'RECRUITER', 'Alice')
    const draft = await agent.post('/api/jobs').send({ ...sampleJob, title: 'Draft Job' })
    const pub = await agent.post('/api/jobs').send({ ...sampleJob, title: 'Public Job' })
    await agent.post(`/api/jobs/${pub.body.job.id}/publish`)

    const list = await request(app).get('/api/jobs')
    expect(list.status).toBe(200)
    expect(list.body.jobs.length).toBe(1)
    expect(list.body.jobs[0].title).toBe('Public Job')

    // public cannot fetch draft by id
    const draftGet = await request(app).get(`/api/jobs/${draft.body.job.id}`)
    expect(draftGet.status).toBe(404)
  })

  it('validates job input', async () => {
    const app = createApp()
    const { agent } = await register(app, 'RECRUITER', 'Alice')
    const res = await agent.post('/api/jobs').send({ title: '' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.fields.title).toBeTruthy()
  })

  it('blocks deleting non-draft jobs and jobs with applications', async () => {
    const app = createApp()
    const { agent } = await register(app, 'RECRUITER', 'Alice')
    const created = await agent.post('/api/jobs').send(sampleJob)
    const id = created.body.job.id

    // publish then try delete -> blocked
    await agent.post(`/api/jobs/${id}/publish`)
    const delPub = await agent.delete(`/api/jobs/${id}`)
    expect(delPub.status).toBe(400)
    expect(delPub.body.error.code).toBe('INVALID_STATUS_TRANSITION')

    // create a draft job with an application -> blocked
    const draft = await agent.post('/api/jobs').send({ ...sampleJob, title: 'Draft With App' })
    const draftId = draft.body.job.id
    // create candidate + CV + application directly
    const cand = await getPrisma().user.create({ data: { email: `cand${Date.now()}@t.com`, password: 'x', role: 'CANDIDATE', candidateProfile: { create: { name: 'Cand' } } }, include: { candidateProfile: true } })
    const cv = await getPrisma().cV.create({ data: { candidateId: cand.candidateProfile!.id, fileName: 'cv.pdf', originalName: 'cv.pdf', filePath: 'uploads/cv.pdf', mimeType: 'application/pdf', size: 100 } })
    await getPrisma().application.create({ data: { candidateId: cand.candidateProfile!.id, jobId: draftId, cvId: cv.id, cvSnapshot: 'snap', reference: 'REF-1', status: 'APPLIED' } })
    const delApp = await agent.delete(`/api/jobs/${draftId}`)
    expect(delApp.status).toBe(409)
    expect(delApp.body.error.code).toBe('JOB_HAS_APPLICATIONS')
  })
})
