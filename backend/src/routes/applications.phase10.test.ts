process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.INTERNAL_API_KEY = 'test-internal-key'
process.env.AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://127.0.0.1:5056'
process.env.AI_SERVICE_TIMEOUT_MS = '5000'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import http from 'http'
import { authRouter } from './auth'
import { jobsRouter } from './jobs'
import { candidatesRouter } from './candidates'
import { applicationsRouter } from './applications'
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
  app.use('/api/candidates', candidatesRouter)
  app.use('/api/applications', applicationsRouter)
  app.use(notFound)
  app.use(errorHandler)
  return app
}

let seq = 0
const email = () => `p10_${++seq}_${Date.now()}@test.com`

async function register(app: any, role: 'CANDIDATE' | 'RECRUITER', name = 'User') {
  const e = email()
  const prisma = getPrisma()
  const passwordHash = await hashPassword('password123')

  const user = await prisma.user.create({
    data: { email: e, password: passwordHash, role: role === 'RECRUITER' ? UserRole.RECRUITER : UserRole.CANDIDATE },
  })

  if (role === 'RECRUITER') {
    await prisma.company.create({
      data: { name: `${name} Co`, slug: `p10-${name.toLowerCase()}-co-${seq}`, ice: `1234567890${seq.toString().padStart(5, '0')}`, email: e },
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

function makeSimpleTextPdf(text: string): Buffer {
  const safe = text.replace(/[()\\]/g, ' ').slice(0, 600)
  const lines = safe.split(/\n/).filter(Boolean).slice(0, 25)
  let content = 'BT /F1 10 Tf 50 750 Td 14 TL '
  for (const line of lines) { content += '(' + line.slice(0, 90) + ') Tj T* ' }
  content += 'ET'
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) { offsets.push(Buffer.byteLength(pdf, 'utf8')); pdf += obj + '\n' }
  const xrefPos = Buffer.byteLength(pdf, 'utf8')
  pdf += 'xref\n0 6\n0000000000 65535 f \n'
  for (let i=1;i<=5;i++) pdf += String(offsets[i]).padStart(10,'0') + ' 00000 n \n'
  pdf += `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`
  return Buffer.from(pdf, 'utf8')
}

const goodCvText = `Jane Candidate
Backend Developer
Skills
Python, Flask, PostgreSQL
Experience
Backend Developer - Acme (2020 - 2024)
Education
Bachelor Computer Science`

async function uploadCv(agent: any, buf?: Buffer, name='cv.pdf') {
  return agent.post('/api/candidates/me/cvs').attach('file', buf || makeSimpleTextPdf(goodCvText), { filename: name, contentType: 'application/pdf' })
}
async function createPublishedJob(recruiterAgent: any, overrides: any = {}) {
  const res = await recruiterAgent.post('/api/jobs').send({
    title: 'Backend Developer', description: 'Build backend APIs',
    responsibilities: [], requirements: [], requiredSkills: ['Python','Flask'], preferredSkills: ['Docker'],
    location: 'Paris', employmentType: 'Full-time', experienceLevel: 'Mid', educationRequirement: 'Bachelor degree',
    salaryMin: null, salaryMax: null, salaryCurrency: 'EUR', applicationDeadline: null, ...overrides,
  })
  expect(res.status).toBe(201)
  const pub = await recruiterAgent.post(`/api/jobs/${res.body.job.id}/publish`)
  expect(pub.status).toBe(200)
  return res.body.job
}
async function applyToJob(candidateAgent: any, jobId: string, cvId: string, msg='Hi') {
  const res = await candidateAgent.post('/api/applications').send({ jobId, cvId, motivationMessage: msg })
  expect(res.status).toBe(201)
  return res.body.application
}

function startStub(handler: (req: http.IncomingMessage, body: Buffer) => any | Promise<any>) {
  return new Promise<{ server: http.Server; url: string; requests: any[] }>((resolve) => {
    const requests: any[] = []
    const server = http.createServer(async (req, res) => {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      const body = Buffer.concat(chunks)
      requests.push({ url: req.url, method: req.method, headers: req.headers, body })
      try {
        const out = await handler(req, body)
        res.statusCode = out.status || 200
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(out.json ?? {}))
      } catch (e: any) {
        res.statusCode = 500
        res.end(JSON.stringify({ error: { code: 'STUB', message: e?.message || 'stub' } }))
      }
    })
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any
      resolve({ server, url: `http://127.0.0.1:${addr.port}`, requests })
    })
  })
}

const GOOD_ANALYSIS = {
  match_score: 72,
  qualification_summary: 'Solid match.',
  matching_skills: [{ skill: 'python', evidence: 'Python', confidence: 'high' }],
  partial_matches: [],
  unverified_requirements: [],
  education_analysis: [{ requirement: 'Bachelor degree', status: 'matched', evidence: 'Bachelor of Science in Computer Science', note: 'ok' }],
  experience_analysis: [{ required_level: 'Mid', detected_years: 4, status: 'matched', evidence: 'Backend Developer - Acme (2020 - 2024)', note: 'ok' }],
  strengths: ['Python'],
  limitations: [],
  score_breakdown: { required_skills: 100, experience: 100, education: 100 },
  evidence: [{ text: 'Python', section: 'skills' }],
  analysis_version: '1.0.0',
}

describe('Phase 10 - recruiter review', () => {
  const app = createApp()
  beforeAll(async () => { await ensureTestDb() })
  beforeEach(async () => { await cleanupDb() })
  afterAll(async () => { await disconnectPrisma() })

  it('recruiter of another company gets 404 on list/detail/status/analysis', async () => {
    const r1 = await register(app, 'RECRUITER', 'R1')
    const r2 = await register(app, 'RECRUITER', 'R2')
    const c = await register(app, 'CANDIDATE', 'C1')
    const job = await createPublishedJob(r1.agent)
    const cv = await uploadCv(c.agent)
    const application = await applyToJob(c.agent, job.id, cv.body.cv.id)

    const list = await r2.agent.get('/api/applications')
    expect(list.status).toBe(200)
    expect(list.body.applications.find((a: any) => a.id === application.id)).toBeUndefined()

    const jobList = await r2.agent.get(`/api/jobs/${job.id}/applications`)
    expect(jobList.status).toBe(404)

    const detail = await r2.agent.get(`/api/applications/${application.id}`)
    expect(detail.status).toBe(404)

    const status = await r2.agent.patch(`/api/applications/${application.id}/status`).send({ status: 'UNDER_REVIEW' })
    expect(status.status).toBe(404)

    const analyze = await r2.agent.post(`/api/applications/${application.id}/analyze`)
    expect(analyze.status).toBe(404)

    const analysis = await r2.agent.get(`/api/applications/${application.id}/analysis`)
    expect(analysis.status).toBe(404)
  })

  it('candidate gets 403 on recruiter endpoints', async () => {
    const r = await register(app, 'RECRUITER', 'R')
    const c = await register(app, 'CANDIDATE', 'C')
    const job = await createPublishedJob(r.agent)
    const cv = await uploadCv(c.agent)
    const application = await applyToJob(c.agent, job.id, cv.body.cv.id)

    expect((await c.agent.get('/api/applications')).status).toBe(403)
    expect((await c.agent.get(`/api/jobs/${job.id}/applications`)).status).toBe(403)
    expect((await c.agent.patch(`/api/applications/${application.id}/status`).send({ status: 'UNDER_REVIEW' })).status).toBe(403)
    expect((await c.agent.post(`/api/applications/${application.id}/analyze`)).status).toBe(403)
  })

  it('valid and invalid status transitions + history rows written with changedBy', async () => {
    const r = await register(app, 'RECRUITER', 'R')
    const c = await register(app, 'CANDIDATE', 'C')
    const job = await createPublishedJob(r.agent)
    const cv = await uploadCv(c.agent)
    const application = await applyToJob(c.agent, job.id, cv.body.cv.id)

    // invalid
    const bad = await r.agent.patch(`/api/applications/${application.id}/status`).send({ status: 'HIRED' })
    expect(bad.status).toBe(400)
    expect(bad.body.error.code).toBe('INVALID_STATUS_TRANSITION')

    // valid APPLIED -> UNDER_REVIEW
    const ok1 = await r.agent.patch(`/api/applications/${application.id}/status`).send({ status: 'UNDER_REVIEW', note: 'Looks promising' })
    expect(ok1.status).toBe(200)
    expect(ok1.body.application.status).toBe('UNDER_REVIEW')
    const h1 = ok1.body.application.statusHistory
    expect(h1.length).toBe(2)
    expect(h1[1].previous).toBe('APPLIED')
    expect(h1[1].new).toBe('UNDER_REVIEW')
    expect(typeof h1[1].changedBy).toBe('string')
    expect(h1[1].note).toBe('Looks promising')

    // valid UNDER_REVIEW -> SHORTLISTED -> INTERVIEW -> HIRED (terminal)
    expect((await r.agent.patch(`/api/applications/${application.id}/status`).send({ status: 'SHORTLISTED' })).status).toBe(200)
    expect((await r.agent.patch(`/api/applications/${application.id}/status`).send({ status: 'INTERVIEW' })).status).toBe(200)
    const hired = await r.agent.patch(`/api/applications/${application.id}/status`).send({ status: 'HIRED' })
    expect(hired.status).toBe(200)
    expect(hired.body.application.status).toBe('HIRED')

    // terminal
    const afterTerminal = await r.agent.patch(`/api/applications/${application.id}/status`).send({ status: 'REJECTED' })
    expect(afterTerminal.status).toBe(400)
    expect(afterTerminal.body.error.code).toBe('INVALID_STATUS_TRANSITION')
  })

  it('analysis never changes status', async () => {
    const stub = await startStub(async () => ({ status: 200, json: GOOD_ANALYSIS }))
    process.env.AI_SERVICE_URL = stub.url
    try {
      const r = await register(app, 'RECRUITER', 'R')
      const c = await register(app, 'CANDIDATE', 'C')
      const job = await createPublishedJob(r.agent)
      const cv = await uploadCv(c.agent)
      const application = await applyToJob(c.agent, job.id, cv.body.cv.id)

      const before = await r.agent.get(`/api/applications/${application.id}`)
      expect(before.status).toBe(200)
      expect(before.body.application.status).toBe('APPLIED')

      const analyze = await r.agent.post(`/api/applications/${application.id}/analyze`)
      expect(analyze.status).toBe(200)

      const after = await r.agent.get(`/api/applications/${application.id}`)
      expect(after.status).toBe(200)
      expect(after.body.application.status).toBe('APPLIED') // unchanged by AI
      expect(after.body.application.hasAnalysis).toBe(true)
    } finally {
      await new Promise((r) => stub.server.close(() => r(null)))
    }
  })

  it('list default order is newest first and no endpoint accepts sort by score', async () => {
    const r = await register(app, 'RECRUITER', 'R')
    const c1 = await register(app, 'CANDIDATE', 'C1')
    const c2 = await register(app, 'CANDIDATE', 'C2')
    const job = await createPublishedJob(r.agent)
    const cv1 = await uploadCv(c1.agent); const app1 = await applyToJob(c1.agent, job.id, cv1.body.cv.id)
    // ensure different timestamps
    await new Promise((res) => setTimeout(res, 20))
    const cv2 = await uploadCv(c2.agent); const app2 = await applyToJob(c2.agent, job.id, cv2.body.cv.id)

    const list = await r.agent.get('/api/applications')
    expect(list.status).toBe(200)
    expect(list.body.applications[0].id).toBe(app2.id)
    expect(list.body.applications[1].id).toBe(app1.id)

    // attempt sort by score must NOT reorder / must be ignored
    const sorted = await r.agent.get('/api/applications?sort=matchScore&order=asc&sortBy=score')
    expect(sorted.status).toBe(200)
    expect(sorted.body.applications[0].id).toBe(app2.id)

    const jobList = await r.agent.get(`/api/jobs/${job.id}/applications?sort=matchScore`)
    expect(jobList.status).toBe(200)
    expect(jobList.body.applications[0].id).toBe(app2.id)
  })

  it('candidate cannot see other candidates applications', async () => {
    const r = await register(app, 'RECRUITER', 'R')
    const c1 = await register(app, 'CANDIDATE', 'C1')
    const c2 = await register(app, 'CANDIDATE', 'C2')
    const job = await createPublishedJob(r.agent)
    const cv1 = await uploadCv(c1.agent); const app1 = await applyToJob(c1.agent, job.id, cv1.body.cv.id)

    const other = await c2.agent.get(`/api/applications/${app1.id}`)
    expect(other.status).toBe(404)

    const mine = await c1.agent.get(`/api/applications/${app1.id}`)
    expect(mine.status).toBe(200)
    // candidate must not receive AI data
    expect(mine.body.application.matchScore).toBeUndefined()
    expect(mine.body.application.analysis).toBeUndefined()
    expect(mine.body.application.score_breakdown).toBeUndefined()
  })
})
