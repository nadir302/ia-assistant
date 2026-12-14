process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.INTERNAL_API_KEY = 'test-internal-key'
process.env.AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://127.0.0.1:5055'
process.env.AI_SERVICE_TIMEOUT_MS = '5000'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import http from 'http'
import fs from 'fs'
import path from 'path'
import { spawn, ChildProcess } from 'child_process'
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
const email = () => `ai${++seq}_${Date.now()}@test.com`

async function register(app: any, role: 'CANDIDATE' | 'RECRUITER', name = 'User') {
  const e = email()
  const prisma = getPrisma()
  const passwordHash = await hashPassword('password123')

  const user = await prisma.user.create({
    data: { email: e, password: passwordHash, role: role === 'RECRUITER' ? UserRole.RECRUITER : UserRole.CANDIDATE },
  })

  if (role === 'RECRUITER') {
    await prisma.company.create({
      data: { name: `${name} Co`, slug: `ai-${name.toLowerCase()}-co-${seq}`, ice: `1234567890${seq.toString().padStart(5, '0')}`, email: e },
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
Summary
Backend developer with 4 years of experience building APIs.
Skills
Python, Flask, PostgreSQL, Docker, REST API, Git
Experience
Backend Developer - Acme Corp (2020 - 2024)
- Built REST APIs with Python and Flask
- Designed PostgreSQL schemas
- Deployed with Docker
Education
Bachelor of Science in Computer Science`

async function uploadCv(agent: any, buf?: Buffer, name='cv.pdf') {
  return agent.post('/api/candidates/me/cvs').attach('file', buf || makeSimpleTextPdf(goodCvText), { filename: name, contentType: 'application/pdf' })
}

async function createPublishedJob(recruiterAgent: any, overrides: any = {}) {
  const res = await recruiterAgent.post('/api/jobs').send({
    title: 'Backend Developer', description: 'Build backend APIs with Python and Flask',
    responsibilities: [], requirements: [], requiredSkills: ['Python','Flask','PostgreSQL'], preferredSkills: ['Docker'],
    location: 'Paris', employmentType: 'Full-time', experienceLevel: 'Mid', educationRequirement: 'Bachelor degree',
    salaryMin: null, salaryMax: null, salaryCurrency: 'EUR', applicationDeadline: null, ...overrides,
  })
  expect(res.status).toBe(201)
  const pub = await recruiterAgent.post(`/api/jobs/${res.body.job.id}/publish`)
  expect(pub.status).toBe(200)
  return res.body.job
}

async function createApplication(app: any, { withPdf, jobOverrides }: { withPdf?: Buffer; jobOverrides?: any } = {}) {
  const recruiter = await register(app, 'RECRUITER', 'Rec')
  const candidate = await register(app, 'CANDIDATE', 'Cand')
  const job = await createPublishedJob(recruiter.agent, jobOverrides)
  const cvRes = await uploadCv(candidate.agent, withPdf)
  expect(cvRes.status).toBe(201)
  const applyRes = await candidate.agent.post('/api/applications').send({ jobId: job.id, cvId: cvRes.body.cv.id, motivationMessage: 'Hi' })
  expect(applyRes.status).toBe(201)
  return { recruiter, candidate, job, cvId: cvRes.body.cv.id, application: applyRes.body.application }
}

function startStub(handler: (req: http.IncomingMessage, body: Buffer) => any | Promise<any>) {
  return new Promise<{ server: http.Server; url: string; requests: any[] }>((resolve) => {
    const requests: any[] = []
    const server = http.createServer(async (req, res) => {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      const body = Buffer.concat(chunks)
      requests.push({ method: req.method, url: req.url, headers: req.headers, body, bodyText: body.toString('utf8') })
      try {
        const out = await handler(req, body)
        const payload = out.rawBody !== undefined ? out.rawBody : (typeof out.body === 'string' ? out.body : JSON.stringify(out.body))
        res.writeHead(out.status, { 'content-type': out.contentType || 'application/json', ...(out.headers||{}) })
        res.end(payload)
      } catch (e: any) {
        res.writeHead(500); res.end(JSON.stringify({error:String(e?.message||e)}))
      }
    })
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any
      resolve({ server, url: `http://127.0.0.1:${addr.port}`, requests })
    })
  })
}
async function stopStub(server: http.Server) { await new Promise<void>((r) => server.close(() => r())) }

async function waitForHealth(url: string, timeoutMs = 20000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(`${url}/health`); if (r.ok) return } catch {}
    await new Promise(r => setTimeout(r, 300))
  }
  throw new Error('AI service did not become healthy: ' + url)
}

describe('Phase 9 - AI integration', () => {
  let flaskProc: ChildProcess | null = null
  let flaskUrl = ''
  let originalAiUrl = ''

  beforeAll(async () => {
    ensureTestDb()
    originalAiUrl = process.env.AI_SERVICE_URL || ''
    const venvPython = path.resolve(process.cwd(), '../ai-service/venv/Scripts/python.exe')
    const python = fs.existsSync(venvPython) ? venvPython : 'python'
    const aiDir = path.resolve(process.cwd(), '../ai-service')
    flaskUrl = 'http://127.0.0.1:5056'
    flaskProc = spawn(python, ['app.py'], {
      cwd: aiDir,
      env: { ...process.env, INTERNAL_API_KEY: 'test-internal-key', PORT: '5056', FLASK_ENV: 'development' },
      stdio: ['ignore','ignore','ignore'],
    })
    await waitForHealth(flaskUrl, 20000)
    process.env.AI_SERVICE_URL = flaskUrl
  }, 30000)

  beforeEach(async () => { await cleanupDb(); process.env.AI_SERVICE_URL = flaskUrl; process.env.AI_SERVICE_TIMEOUT_MS = '5000' })

  afterAll(async () => {
    process.env.AI_SERVICE_URL = originalAiUrl
    if (flaskProc) { try { flaskProc.kill() } catch {} }
    await disconnectPrisma()
  })

  it('analyze success persists the result (real Flask)', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app)
    const res = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
    expect(res.status).toBe(200)
    expect(res.body.analysis).toBeTruthy()
    expect(res.body.analysis.matchScore).toBeGreaterThanOrEqual(0)
    expect(res.body.analysis.matchScore).toBeLessThanOrEqual(100)
    expect(res.body.analysis.analysis_version).toBe('1.0')
    expect(res.body.analysis.score_breakdown).toBeTruthy()

    const db = await getPrisma().aIAnalysis.findFirst({ where: { applicationId: application.id }, orderBy: { createdAt: 'desc' } })
    expect(db).toBeTruthy()
    expect(db!.matchScore).toBe(res.body.analysis.matchScore)
    expect(db!.analysisVersion).toBe('1.0')
    expect((db!.analysis as any).match_score).toBe(res.body.analysis.matchScore)

    const getRes = await recruiter.agent.get(`/api/applications/${application.id}/analysis`)
    expect(getRes.status).toBe(200)
    expect(getRes.body.analysis.matchScore).toBe(res.body.analysis.matchScore)
  })

  it('re-analysis preserves previous result as versioned history', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app)
    const r1 = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
    expect(r1.status).toBe(200)
    const r2 = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
    expect(r2.status).toBe(200)
    // Versioned history (Master Prompt V3 §7): a new row per analysis, the
    // previous result is never overwritten.
    const rows = await getPrisma().aIAnalysis.findMany({ where: { applicationId: application.id }, orderBy: { createdAt: 'asc' } })
    expect(rows.length).toBe(2)
    expect(rows[0].id).not.toBe(rows[1].id)
    expect(new Date(r2.body.analysis.createdAt).getTime()).toBeGreaterThanOrEqual(new Date(r1.body.analysis.createdAt).getTime())
    // Latest-version endpoint returns the newest row; history lists both.
    const latest = await recruiter.agent.get(`/api/applications/${application.id}/analysis`)
    expect(latest.status).toBe(200)
    expect(latest.body.analysis.id).toBe(r2.body.analysis.id)
    const history = await recruiter.agent.get(`/api/applications/${application.id}/analyses`)
    expect(history.status).toBe(200)
    expect(history.body.analyses.length).toBe(2)
    expect(history.body.analyses[0].id).toBe(r2.body.analysis.id)
  })

  it('another company recruiter gets 404', async () => {
    const app = createApp()
    const { application } = await createApplication(app)
    const other = await register(app, 'RECRUITER', 'Other')
    const res = await other.agent.post(`/api/applications/${application.id}/analyze`)
    expect(res.status).toBe(404)
  })

  it('candidate gets 403 on analyze and analysis', async () => {
    const app = createApp()
    const { candidate, application } = await createApplication(app)
    const res = await candidate.agent.post(`/api/applications/${application.id}/analyze`)
    expect(res.status).toBe(403)
    const res2 = await candidate.agent.get(`/api/applications/${application.id}/analysis`)
    expect(res2.status).toBe(403)
  })

  it('unauthenticated gets 401', async () => {
    const app = createApp()
    const { application } = await createApplication(app)
    const res = await request(app).post(`/api/applications/${application.id}/analyze`)
    expect(res.status).toBe(401)
  })

  it('candidate payloads contain no AI data', async () => {
    const app = createApp()
    const { recruiter, candidate, application } = await createApplication(app)
    const analyzeRes = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
    expect(analyzeRes.status).toBe(200)

    const list = await candidate.agent.get('/api/applications/me')
    expect(list.status).toBe(200)
    const item = list.body.applications[0]
    expect(item).toBeTruthy()
    expect(item.aiAnalysis).toBeUndefined()
    expect(item.matchScore).toBeUndefined()
    expect(item.analysis).toBeUndefined()
    const s = JSON.stringify(item).toLowerCase()
    expect(s).not.toContain('match_score')
    expect(s).not.toContain('qualification_summary')

    const detail = await candidate.agent.get(`/api/applications/${application.id}`)
    expect(detail.status).toBe(200)
    const s2 = JSON.stringify(detail.body.application).toLowerCase()
    expect(detail.body.application.aiAnalysis).toBeUndefined()
    expect(s2).not.toContain('match_score')
  })

  it('analysis uses snapshot even after candidate changes default CV', async () => {
    const app = createApp()
    const { recruiter, candidate, application } = await createApplication(app)
    const newCv = await uploadCv(candidate.agent, makeSimpleTextPdf('Totally different CV with no skills listed'), 'new.pdf')
    expect(newCv.status).toBe(201)
    const setDef = await candidate.agent.patch(`/api/candidates/me/cvs/${newCv.body.cv.id}/default`)
    expect(setDef.status).toBe(200)

    const res = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
    expect(res.status).toBe(200)
    const skills = (res.body.analysis.matching_skills || []).map((s:any)=>s.skill)
    expect(skills).toContain('python')
  })

  it('concurrent calls: only one analysis, other gets 409', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app)
    const stub = await startStub(async () => {
      await new Promise(r => setTimeout(r, 800))
      return { status: 200, body: {
        match_score: 50, qualification_summary: 'ok', matching_skills: [], partial_matches: [], unverified_requirements: [],
        education_analysis: [], experience_analysis: [], strengths: [], limitations: [], score_breakdown: {required_skills:50,experience:null,education:null},
        evidence: [], analysis_version: '1.0'
      }}
    })
    process.env.AI_SERVICE_URL = stub.url
    try {
      const [a,b] = await Promise.all([
        recruiter.agent.post(`/api/applications/${application.id}/analyze`),
        recruiter.agent.post(`/api/applications/${application.id}/analyze`),
      ])
      const statuses = [a.status, b.status].sort()
      expect(statuses).toEqual([200, 409])
      const conflict = a.status === 409 ? a : b
      expect(conflict.body.error.code).toBe('ANALYSIS_IN_PROGRESS')
      const rows = await getPrisma().aIAnalysis.findMany({ where: { applicationId: application.id } })
      expect(rows.length).toBe(1)
    } finally {
      await stopStub(stub.server)
      process.env.AI_SERVICE_URL = flaskUrl
    }
  })

  it('Zod rejects malformed AI output (502)', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app)
    const stub = await startStub(() => ({ status: 200, body: { nope: true } }))
    process.env.AI_SERVICE_URL = stub.url
    try {
      const res = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
      expect(res.status).toBe(502)
      expect(res.body.error.code).toBe('AI_INVALID_RESPONSE')
    } finally { await stopStub(stub.server); process.env.AI_SERVICE_URL = flaskUrl }
  })

  it('error mapping: Flask 422 passes through code', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app)
    const stub = await startStub(() => ({ status: 422, body: { error: { code: 'NO_TEXT_EXTRACTED', message: 'No readable text.' } } }))
    process.env.AI_SERVICE_URL = stub.url
    try {
      const res = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
      expect(res.status).toBe(422)
      expect(res.body.error.code).toBe('NO_TEXT_EXTRACTED')
    } finally { await stopStub(stub.server); process.env.AI_SERVICE_URL = flaskUrl }
  })

  it('error mapping: Flask 500 -> 502', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app)
    const stub = await startStub(() => ({ status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'boom' } } }))
    process.env.AI_SERVICE_URL = stub.url
    try {
      const res = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
      expect(res.status).toBe(502)
      expect(res.body.error.code).toBe('AI_SERVICE_ERROR')
    } finally { await stopStub(stub.server); process.env.AI_SERVICE_URL = flaskUrl }
  })

  it('error mapping: Flask 401 -> 500 generic (no details leaked)', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app)
    const stub = await startStub(() => ({ status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'bad key' } } }))
    process.env.AI_SERVICE_URL = stub.url
    try {
      const res = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
      expect(res.status).toBe(500)
      expect(res.body.error.code).toBe('AI_SERVICE_ERROR')
      expect(JSON.stringify(res.body)).not.toContain('bad key')
      expect(JSON.stringify(res.body)).not.toContain('UNAUTHORIZED')
    } finally { await stopStub(stub.server); process.env.AI_SERVICE_URL = flaskUrl }
  })

  it('error mapping: timeout -> 504', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app)
    const stub = await startStub(async () => {
      await new Promise(r => setTimeout(r, 7000))
      return { status: 200, body: {} }
    })
    process.env.AI_SERVICE_URL = stub.url
    process.env.AI_SERVICE_TIMEOUT_MS = '200'
    try {
      const res = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
      expect(res.status).toBe(504)
      expect(res.body.error.code).toBe('AI_TIMEOUT')
    } finally { await stopStub(stub.server); process.env.AI_SERVICE_URL = flaskUrl; process.env.AI_SERVICE_TIMEOUT_MS = '5000' }
  }, 15000)

  it('error mapping: connection refused -> 503 (after one retry)', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app)
    process.env.AI_SERVICE_URL = 'http://127.0.0.1:59999'
    const res = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
    expect(res.status).toBe(503)
    expect(res.body.error.code).toBe('AI_UNAVAILABLE')
    process.env.AI_SERVICE_URL = flaskUrl
  })

  it('error mapping: invalid JSON from AI -> 502', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app)
    const stub = await startStub(() => ({ status: 200, rawBody: 'not json {{{', contentType: 'text/plain' }))
    process.env.AI_SERVICE_URL = stub.url
    try {
      const res = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
      expect(res.status).toBe(502)
      expect(res.body.error.code).toBe('AI_INVALID_RESPONSE')
    } finally { await stopStub(stub.server); process.env.AI_SERVICE_URL = flaskUrl }
  })

  it('request to Flask contains no personal data (assert on stub)', async () => {
    const app = createApp()
    const { recruiter, application } = await createApplication(app, { jobOverrides: { title: 'Backend Dev' } })
    const stub = await startStub(() => ({ status: 200, body: {
      match_score: 42, qualification_summary: 'ok', matching_skills: [], partial_matches: [], unverified_requirements: [],
      education_analysis: [], experience_analysis: [], strengths: [], limitations: [], score_breakdown: {required_skills:42,experience:null,education:null},
      evidence: [], analysis_version: '1.0'
    }}))
    process.env.AI_SERVICE_URL = stub.url
    try {
      const res = await recruiter.agent.post(`/api/applications/${application.id}/analyze`)
      expect(res.status).toBe(200)
      expect(stub.requests.length).toBe(1)
      const reqSent = stub.requests[0]
      expect(reqSent.headers['x-internal-api-key']).toBe('test-internal-key')
      const bodyText = reqSent.bodyText.toLowerCase()
      expect(bodyText).toContain('backend dev')
      expect(bodyText).not.toContain('candco') // company name not in job payload
      expect(bodyText).not.toContain('@test.com')
      expect(bodyText).not.toContain('"email"')
      expect(bodyText).not.toContain('"name"')
    } finally { await stopStub(stub.server); process.env.AI_SERVICE_URL = flaskUrl }
  })
})
