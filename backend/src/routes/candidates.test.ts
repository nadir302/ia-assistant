process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import { authRouter } from '../routes/auth'
import { candidatesRouter } from '../routes/candidates'
import { jobsRouter } from '../routes/jobs'
import { companyRouter } from '../routes/companies'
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
  app.use('/api/candidates', candidatesRouter)
  app.use('/api/jobs', jobsRouter)
  app.use('/api/companies', companyRouter)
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
      data: { name: `${name} Co`, slug: `cand-${name.toLowerCase()}-co-${seq}`, ice: `1234567890${seq.toString().padStart(5, '0')}`, email: e },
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

const pdfBuf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(100, 0x20), Buffer.from('\n%%EOF')])
const fakePdfBuf = Buffer.concat([Buffer.from('NOTPDF!!'), Buffer.alloc(50, 0x20)])
const bigPdfBuf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5 * 1024 * 1024 + 10, 0x61)])

describe('Phase 6 - Candidates profile & CVs', () => {
  beforeAll(() => { ensureTestDb() })
  beforeEach(async () => { await cleanupDb() })
  afterAll(async () => { await disconnectPrisma() })

  it('candidate can get and update own profile', async () => {
    const app = createApp()
    const { agent } = await register(app, 'CANDIDATE', 'Alice')
    const me = await agent.get('/api/candidates/me')
    expect(me.status).toBe(200)
    expect(me.body.profile.name).toBe('Alice')

    const upd = await agent.patch('/api/candidates/me').send({
      name: 'Alice Updated',
      headline: 'Frontend Engineer',
      location: 'Paris',
      skills: ['React', 'TypeScript'],
      bio: 'Hello',
      educationSummary: 'BSc CS',
      experienceSummary: '3 years',
      certifications: 'AWS',
      languages: 'English, French',
      portfolioLinks: 'https://github.com/alice',
    })
    expect(upd.status).toBe(200)
    expect(upd.body.profile.name).toBe('Alice Updated')
    expect(upd.body.profile.headline).toBe('Frontend Engineer')
    expect(upd.body.profile.skills).toContain('React')
  })

  it('recruiter is blocked from candidate profile/CV endpoints', async () => {
    const app = createApp()
    const { agent } = await register(app, 'RECRUITER', 'Bob')
    const me = await agent.get('/api/candidates/me')
    expect(me.status).toBe(403)
    const cvs = await agent.get('/api/candidates/me/cvs')
    expect(cvs.status).toBe(403)
  })

  it('rejects non-PDF, fake PDF (wrong magic bytes), and oversize', async () => {
    const app = createApp()
    const { agent } = await register(app, 'CANDIDATE', 'Alice')

    const nonPdf = await agent.post('/api/candidates/me/cvs')
      .attach('file', Buffer.from('hello world'), { filename: 'cv.txt', contentType: 'text/plain' })
    expect(nonPdf.status).toBe(400)
    expect(nonPdf.body.error.code).toBe('INVALID_FILE_TYPE')

    const fake = await agent.post('/api/candidates/me/cvs')
      .attach('file', fakePdfBuf, { filename: 'cv.pdf', contentType: 'application/pdf' })
    expect(fake.status).toBe(400)
    expect(fake.body.error.code).toBe('INVALID_FILE_TYPE')

    const big = await agent.post('/api/candidates/me/cvs')
      .attach('file', bigPdfBuf, { filename: 'big.pdf', contentType: 'application/pdf' })
    expect(big.status).toBe(400)
    expect(big.body.error.code).toBe('FILE_TOO_LARGE')
  })

  it('uploads CV (first becomes default), switches default, blocks delete when referenced', async () => {
    const app = createApp()
    const { agent } = await register(app, 'CANDIDATE', 'Alice')

    const up1 = await agent.post('/api/candidates/me/cvs')
      .attach('file', pdfBuf, { filename: 'one.pdf', contentType: 'application/pdf' })
    expect(up1.status).toBe(201)
    expect(up1.body.cv.isDefault).toBe(true)

    const up2 = await agent.post('/api/candidates/me/cvs')
      .attach('file', pdfBuf, { filename: 'two.pdf', contentType: 'application/pdf' })
    expect(up2.status).toBe(201)
    expect(up2.body.cv.isDefault).toBe(false)

    // switch default
    const makeDef = await agent.patch(`/api/candidates/me/cvs/${up2.body.cv.id}/default`)
    expect(makeDef.status).toBe(200)
    expect(makeDef.body.cv.isDefault).toBe(true)

    const list = await agent.get('/api/candidates/me/cvs')
    expect(list.status).toBe(200)
    const cvs = list.body.cvs
    expect(cvs.find((c: any) => c.id === up2.body.cv.id).isDefault).toBe(true)
    expect(cvs.find((c: any) => c.id === up1.body.cv.id).isDefault).toBe(false)

    // reference cv1 by an application then try delete
    const recruiter = await register(app, 'RECRUITER', 'Rec')
    const jobRes = await recruiter.agent.post('/api/jobs').send({
      title: 'Job1', description: 'Desc', responsibilities: [], requirements: [], requiredSkills: [], preferredSkills: [],
      location: 'Paris', employmentType: 'Full-time', experienceLevel: 'Mid', educationRequirement: null,
      salaryMin: null, salaryMax: null, salaryCurrency: 'EUR', applicationDeadline: null,
    })
    await recruiter.agent.post(`/api/jobs/${jobRes.body.job.id}/publish`)
    // create application directly in DB referencing cv1
    const candidateProfile = await getPrisma().candidateProfile.findFirst({ where: { name: 'Alice' } })
    await getPrisma().application.create({
      data: {
        candidateId: candidateProfile!.id,
        jobId: jobRes.body.job.id,
        cvId: up1.body.cv.id,
        cvSnapshot: 'snap',
        reference: 'REF-TEST-1',
        status: 'APPLIED',
      },
    })

    const delBlocked = await agent.delete(`/api/candidates/me/cvs/${up1.body.cv.id}`)
    expect(delBlocked.status).toBe(409)
    expect(delBlocked.body.error.code).toBe('CV_IN_USE')

    // non-referenced cv can be deleted
    // (up2 is default now, delete should work and promote)
    const delOk = await agent.delete(`/api/candidates/me/cvs/${up2.body.cv.id}`)
    expect(delOk.status).toBe(200)
  })

  it("candidate cannot download another candidate's CV; recruiter blocked without application", async () => {
    const app = createApp()
    const a = await register(app, 'CANDIDATE', 'Alice')
    const b = await register(app, 'CANDIDATE', 'Bob')
    const recruiter = await register(app, 'RECRUITER', 'Rec')

    const up = await a.agent.post('/api/candidates/me/cvs')
      .attach('file', pdfBuf, { filename: 'one.pdf', contentType: 'application/pdf' })
    expect(up.status).toBe(201)
    const cvId = up.body.cv.id

    // other candidate cannot download
    const bDl = await b.agent.get(`/api/candidates/me/cvs/${cvId}/download`)
    expect(bDl.status).toBe(403)

    // recruiter cannot download (no application on their job)
    const rDl = await recruiter.agent.get(`/api/candidates/me/cvs/${cvId}/download`)
    expect(rDl.status).toBe(403)

    // owner can download
    const aDl = await a.agent.get(`/api/candidates/me/cvs/${cvId}/download`)
    expect(aDl.status).toBe(200)
    expect(aDl.headers['content-type']).toContain('application/pdf')
  })
})
