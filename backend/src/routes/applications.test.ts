process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import fs from 'fs'
import { authRouter } from '../routes/auth'
import { companyRouter } from '../routes/companies'
import { jobsRouter } from '../routes/jobs'
import { candidatesRouter } from '../routes/candidates'
import { applicationsRouter } from '../routes/applications'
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
  app.use('/api/candidates', candidatesRouter)
  app.use('/api/applications', applicationsRouter)
  app.use(notFound)
  app.use(errorHandler)
  return app
}

let seq = 0
const email = () => `u${++seq}_${Date.now()}@test.com`

async function register(app: any, role: 'CANDIDATE' | 'RECRUITER', name = 'User') {
  const e = email()
  const prisma = getPrisma()
  const passwordHash = await hashPassword('password123')

  const user = await prisma.user.create({
    data: { email: e, password: passwordHash, role: role === 'RECRUITER' ? UserRole.RECRUITER : UserRole.CANDIDATE },
  })

  if (role === 'RECRUITER') {
    await prisma.company.create({
      data: { name: `${name} Co`, slug: `${name.toLowerCase()}-co-${seq}`, ice: `1234567890${seq.toString().padStart(5, '0')}`, email: e },
    })
    const company = await prisma.company.findUnique({ where: { email: e } })
    await prisma.recruiterProfile.create({
      data: { userId: user.id, companyId: company!.id, name },
    })
  } else {
    await prisma.candidateProfile.create({ data: { userId: user.id, name } })
  }

  const agent = request.agent(app)
  await agent.post('/api/auth/login').send({ email: e, password: 'password123' })
  return { agent, email: e }
}

const pdfBuf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(100, 0x20), Buffer.from('\n%%EOF')])

async function uploadCv(agent: any) {
  const res = await agent.post('/api/candidates/me/cvs').attach('file', pdfBuf, { filename: 'cv.pdf', contentType: 'application/pdf' })
  return res
}

async function createPublishedJob(recruiterAgent: any, overrides: any = {}) {
  const res = await recruiterAgent.post('/api/jobs').send({
    title: 'Job', description: 'Desc', responsibilities: [], requirements: [], requiredSkills: ['React'], preferredSkills: [],
    location: 'Paris', employmentType: 'Full-time', experienceLevel: 'Mid', educationRequirement: null,
    salaryMin: null, salaryMax: null, salaryCurrency: 'EUR', applicationDeadline: null, ...overrides,
  })
  const job = res.body.job
  await recruiterAgent.post(`/api/jobs/${job.id}/publish`)
  return job
}

describe('Phase 7 - Applications', () => {
  beforeAll(() => { ensureTestDb() })
  beforeEach(async () => { await cleanupDb() })
  afterAll(async () => { await disconnectPrisma() })

  it('apply success creates application + snapshot + history + reference', async () => {
    const app = createApp()
    const recruiter = await register(app, 'RECRUITER', 'Rec')
    const candidate = await register(app, 'CANDIDATE', 'Cand')
    const job = await createPublishedJob(recruiter.agent, { title: 'Frontend Dev' })
    const cvRes = await uploadCv(candidate.agent)
    expect(cvRes.status).toBe(201)

    const applyRes = await candidate.agent.post('/api/applications').send({ jobId: job.id, cvId: cvRes.body.cv.id, motivationMessage: 'Hello' })
    expect(applyRes.status).toBe(201)
    expect(applyRes.body.application.reference).toMatch(/^HF-\d{4}-[A-Z0-9]+$/)
    expect(applyRes.body.application.status).toBe('APPLIED')
    expect(applyRes.body.application.job.title).toBe('Frontend Dev')

    // snapshot + history in DB
    const dbApp = await getPrisma().application.findUnique({ where: { id: applyRes.body.application.id }, include: { statusHistory: true } })
    expect(dbApp).toBeTruthy()
    expect(dbApp!.cvSnapshot).toBeTruthy()
    expect(dbApp!.cvSnapshotHash).toBeTruthy()
    expect(dbApp!.cvSnapshotName).toBe('cv.pdf')
    expect(fs.existsSync(dbApp!.cvSnapshot)).toBe(true)
    expect(dbApp!.statusHistory.length).toBe(1)
    expect(dbApp!.statusHistory[0].new).toBe('APPLIED')
    expect(dbApp!.statusHistory[0].previous).toBeNull()
  })

  it('duplicate application -> 409 and concurrent double submit creates only one', async () => {
    const app = createApp()
    const recruiter = await register(app, 'RECRUITER', 'Rec')
    const candidate = await register(app, 'CANDIDATE', 'Cand')
    const job = await createPublishedJob(recruiter.agent)
    const cvRes = await uploadCv(candidate.agent)
    const cvId = cvRes.body.cv.id

    const first = await candidate.agent.post('/api/applications').send({ jobId: job.id, cvId })
    expect(first.status).toBe(201)

    const dup = await candidate.agent.post('/api/applications').send({ jobId: job.id, cvId })
    expect(dup.status).toBe(409)
    expect(dup.body.error.code).toBe('ALREADY_APPLIED')

    // concurrent double submit
    const job2 = await createPublishedJob(recruiter.agent, { title: 'Job2' })
    const [r1, r2] = await Promise.all([
      candidate.agent.post('/api/applications').send({ jobId: job2.id, cvId }),
      candidate.agent.post('/api/applications').send({ jobId: job2.id, cvId }),
    ])
    const statuses = [r1.status, r2.status].sort()
    expect(statuses).toEqual([201, 409])
    const count = await getPrisma().application.count({ where: { jobId: job2.id, candidateId: (await getPrisma().candidateProfile.findFirst({ where: { name: 'Cand' } }))!.id } })
    expect(count).toBe(1)
  })

  it('recruiter cannot apply; applying to draft/closed/expired job rejected; CV from another candidate rejected', async () => {
    const app = createApp()
    const recruiter = await register(app, 'RECRUITER', 'Rec')
    const cand1 = await register(app, 'CANDIDATE', 'Cand1')
    const cand2 = await register(app, 'CANDIDATE', 'Cand2')
    const cv2 = await uploadCv(cand2.agent)

    const draft = await recruiter.agent.post('/api/jobs').send({
      title: 'Draft', description: 'Desc', responsibilities: [], requirements: [], requiredSkills: [], preferredSkills: [],
      location: 'Paris', employmentType: 'Full-time', experienceLevel: 'Mid', educationRequirement: null,
      salaryMin: null, salaryMax: null, salaryCurrency: 'EUR', applicationDeadline: null,
    })
    const draftId = draft.body.job.id

    // recruiter cannot apply
    const recApply = await recruiter.agent.post('/api/applications').send({ jobId: draftId, cvId: cv2.body.cv.id })
    expect(recApply.status).toBe(403)

    // draft rejected
    const draftApply = await cand2.agent.post('/api/applications').send({ jobId: draftId, cvId: cv2.body.cv.id })
    expect(draftApply.status).toBe(400)

    // publish then close
    await recruiter.agent.post(`/api/jobs/${draftId}/publish`)
    await recruiter.agent.post(`/api/jobs/${draftId}/close`)
    const closedApply = await cand2.agent.post('/api/applications').send({ jobId: draftId, cvId: cv2.body.cv.id })
    expect(closedApply.status).toBe(400)

    // expired
    const expired = await recruiter.agent.post('/api/jobs').send({
      title: 'Expired', description: 'Desc', responsibilities: [], requirements: [], requiredSkills: [], preferredSkills: [],
      location: 'Paris', employmentType: 'Full-time', experienceLevel: 'Mid', educationRequirement: null,
      salaryMin: null, salaryMax: null, salaryCurrency: 'EUR', applicationDeadline: '2000-01-01',
    })
    await recruiter.agent.post(`/api/jobs/${expired.body.job.id}/publish`)
    const expApply = await cand2.agent.post('/api/applications').send({ jobId: expired.body.job.id, cvId: cv2.body.cv.id })
    expect(expApply.status).toBe(400)

    // CV from another candidate rejected
    const published = await createPublishedJob(recruiter.agent, { title: 'Open' })
    const otherCv = await uploadCv(cand1.agent)
    const wrongCv = await cand2.agent.post('/api/applications').send({ jobId: published.id, cvId: otherCv.body.cv.id })
    expect(wrongCv.status).toBe(400)
    expect(wrongCv.body.error.code).toBe('INVALID_CV')
  })

  it('snapshot survives default CV change and original CV file deletion', async () => {
    const app = createApp()
    const recruiter = await register(app, 'RECRUITER', 'Rec')
    const candidate = await register(app, 'CANDIDATE', 'Cand')
    const job = await createPublishedJob(recruiter.agent)
    const cv1 = await uploadCv(candidate.agent)
    const cv2 = await uploadCv(candidate.agent) // second cv
    expect(cv1.status).toBe(201)
    expect(cv2.status).toBe(201)

    // apply using cv1
    const applyRes = await candidate.agent.post('/api/applications').send({ jobId: job.id, cvId: cv1.body.cv.id })
    expect(applyRes.status).toBe(201)
    const applicationId = applyRes.body.application.id

    // change default to cv2
    const defRes = await candidate.agent.patch(`/api/candidates/me/cvs/${cv2.body.cv.id}/default`)
    expect(defRes.status).toBe(200)

    // delete original CV file from disk (simulate loss of original)
    const cv1Db = await getPrisma().cV.findUnique({ where: { id: cv1.body.cv.id } })
    expect(cv1Db).toBeTruthy()
    if (fs.existsSync(cv1Db!.filePath)) fs.unlinkSync(cv1Db!.filePath)
    expect(fs.existsSync(cv1Db!.filePath)).toBe(false)

    // snapshot should still be downloadable
    const snapRes = await candidate.agent.get(`/api/applications/${applicationId}/cv`)
    expect(snapRes.status).toBe(200)
    expect(snapRes.headers['content-type']).toContain('application/pdf')
    expect(snapRes.body.length).toBeGreaterThan(0)

    // CV record delete is still blocked because referenced
    const del = await candidate.agent.delete(`/api/candidates/me/cvs/${cv1.body.cv.id}`)
    expect(del.status).toBe(409)
  })

  it('candidate cannot read another candidate application; history lists only own applications', async () => {
    const app = createApp()
    const recruiter = await register(app, 'RECRUITER', 'Rec')
    const c1 = await register(app, 'CANDIDATE', 'Cand1')
    const c2 = await register(app, 'CANDIDATE', 'Cand2')
    const job = await createPublishedJob(recruiter.agent)
    const job2 = await createPublishedJob(recruiter.agent, { title: 'Job2' })
    const cv1 = await uploadCv(c1.agent)
    const cv2 = await uploadCv(c2.agent)

    const a1 = await c1.agent.post('/api/applications').send({ jobId: job.id, cvId: cv1.body.cv.id })
    await c2.agent.post('/api/applications').send({ jobId: job2.id, cvId: cv2.body.cv.id })
    expect(a1.status).toBe(201)

    // c2 cannot read c1's application
    const forbidden = await c2.agent.get(`/api/applications/${a1.body.application.id}`)
    expect(forbidden.status).toBe(404) // not found in own scope

    // history lists only own
    const h1 = await c1.agent.get('/api/applications/me')
    expect(h1.status).toBe(200)
    expect(h1.body.applications.length).toBe(1)
    expect(h1.body.applications[0].id).toBe(a1.body.application.id)

    const h2 = await c2.agent.get('/api/applications/me')
    expect(h2.status).toBe(200)
    expect(h2.body.applications.length).toBe(1)
    expect(h2.body.applications[0].job.title).toBe('Job2')
  })
})
