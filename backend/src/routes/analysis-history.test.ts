// Versioned analysis history, interview feedback and candidate self-deletion
// (Master Prompt V3 §7/§8/§6). DB integration tests in the style of
// ai.integration.test.ts, but without the Flask service: analysis rows are
// seeded directly through Prisma.
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import { authRouter } from './auth'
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
  app.use('/api/candidates', candidatesRouter)
  app.use('/api/applications', applicationsRouter)
  app.use(notFound)
  app.use(errorHandler)
  return app
}

let seq = 0
const uniqEmail = (tag: string) => `hist${tag}${++seq}_${Date.now()}@test.com`

async function loginAgent(app: any, email: string) {
  const agent = request.agent(app)
  const res = await agent.post('/api/auth/login').send({ email, password: 'password123' })
  expect(res.status).toBe(200)
  return agent
}

async function seed() {
  const app = createApp()
  const prisma = getPrisma()
  const passwordHash = await hashPassword('password123')
  const n = ++seq

  const candidateEmail = uniqEmail('c')
  const candidateUser = await prisma.user.create({
    data: { email: candidateEmail, password: passwordHash, role: UserRole.CANDIDATE },
  })
  const candidate = await prisma.candidateProfile.create({
    data: { userId: candidateUser.id, name: 'History Candidate' },
  })

  const recruiterEmail = uniqEmail('r')
  const recruiterUser = await prisma.user.create({
    data: { email: recruiterEmail, password: passwordHash, role: UserRole.RECRUITER },
  })
  const company = await prisma.company.create({
    data: { name: `Hist Co ${n}`, slug: `hist-co-${n}-${Date.now()}`, ice: `9876543210${String(n).padStart(2, '0')}`, email: recruiterEmail },
  })
  const recruiter = await prisma.recruiterProfile.create({
    data: { userId: recruiterUser.id, companyId: company.id, name: 'History Recruiter' },
  })

  const otherEmail = uniqEmail('o')
  const otherUser = await prisma.user.create({
    data: { email: otherEmail, password: passwordHash, role: UserRole.RECRUITER },
  })
  const otherCompany = await prisma.company.create({
    data: { name: `Other Co ${n}`, slug: `other-co-${n}-${Date.now()}`, ice: `1112223334${String(n).padStart(2, '0')}`, email: otherEmail },
  })
  await prisma.recruiterProfile.create({
    data: { userId: otherUser.id, companyId: otherCompany.id, name: 'Other Recruiter' },
  })

  const job = await prisma.job.create({
    data: {
      companyId: company.id,
      recruiterId: recruiter.id,
      title: 'Frontend Engineer',
      description: 'Build React apps',
      responsibilities: [],
      requirements: [],
      requiredSkills: ['react'],
      preferredSkills: [],
      scoringWeights: { required_skills: 0.5, experience: 0.3, education: 0.2 } as any,
      mandatorySkills: ['react'],
      calibrationTemplate: 'default',
      location: 'Paris',
      employmentType: 'Full-time',
      experienceLevel: 'Mid',
    },
  })

  const cv = await prisma.cV.create({
    data: {
      candidateId: candidate.id,
      fileName: 'hist-seed.pdf',
      originalName: 'hist-seed.pdf',
      filePath: 'cvs/hist-seed-does-not-exist.pdf',
      mimeType: 'application/pdf',
      size: 1024,
      isDefault: true,
    },
  })

  const application = await prisma.application.create({
    data: {
      candidateId: candidate.id,
      jobId: job.id,
      cvId: cv.id,
      cvSnapshot: 'snapshots/hist-seed-does-not-exist.pdf',
      cvSnapshotName: 'hist-seed.pdf',
      reference: `HF-HIST-${n}`,
    },
  })

  // Two historical versions: newest must win on GET /analysis.
  await prisma.aIAnalysis.create({
    data: {
      applicationId: application.id,
      matchScore: 40,
      qualificationSummary: 'older summary',
      scoreBreakdown: { required_skills: 40, experience: null, education: null },
      analysis: { match_score: 40, qualification_summary: 'older summary' },
      analysisVersion: '1.0',
      scoringVersion: '1.0',
      createdAt: new Date('2026-01-01T00:00:00Z'),
    },
  })
  const newest = await prisma.aIAnalysis.create({
    data: {
      applicationId: application.id,
      matchScore: 70,
      qualificationSummary: 'newer summary',
      scoreBreakdown: { required_skills: 70, experience: 60, education: null },
      analysis: { match_score: 70, qualification_summary: 'newer summary' },
      analysisVersion: '1.0',
      scoringVersion: '2.0',
      scoringConfig: { weights: { required_skills: 0.5, experience: 0.3, education: 0.2 } },
      createdAt: new Date('2026-02-01T00:00:00Z'),
    },
  })

  return {
    app,
    application,
    newest,
    candidateAgent: await loginAgent(app, candidateEmail),
    recruiterAgent: await loginAgent(app, recruiterEmail),
    otherRecruiterAgent: await loginAgent(app, otherEmail),
  }
}

describe('Versioned analysis history + interview feedback + self-deletion', () => {
  beforeAll(async () => { await ensureTestDb() })
  beforeEach(async () => { await cleanupDb() })
  afterAll(async () => { await disconnectPrisma() })

  it('GET /analysis returns the latest version; GET /analyses lists history newest-first', async () => {
    const { recruiterAgent, application, newest } = await seed()
    const latest = await recruiterAgent.get(`/api/applications/${application.id}/analysis`)
    expect(latest.status).toBe(200)
    expect(latest.body.analysis.id).toBe(newest.id)
    expect(latest.body.analysis.matchScore).toBe(70)
    expect(latest.body.analysis.scoringVersion).toBe('2.0')

    const history = await recruiterAgent.get(`/api/applications/${application.id}/analyses`)
    expect(history.status).toBe(200)
    expect(history.body.analyses.length).toBe(2)
    expect(history.body.analyses[0].id).toBe(newest.id)
    expect(history.body.analyses[1].matchScore).toBe(40)
    // History summaries must not leak full payloads.
    expect(history.body.analyses[0].analysis).toBeUndefined()
  })

  it('another company gets 404 on analysis, history and feedback', async () => {
    const { otherRecruiterAgent, application } = await seed()
    expect((await otherRecruiterAgent.get(`/api/applications/${application.id}/analysis`)).status).toBe(404)
    expect((await otherRecruiterAgent.get(`/api/applications/${application.id}/analyses`)).status).toBe(404)
    expect((await otherRecruiterAgent.post(`/api/applications/${application.id}/interview-feedback`).send({ rating: 4 })).status).toBe(404)
  })

  it('candidates get 403 on recruiter analysis endpoints', async () => {
    const { candidateAgent, application } = await seed()
    expect((await candidateAgent.get(`/api/applications/${application.id}/analyses`)).status).toBe(403)
    expect((await candidateAgent.post(`/api/applications/${application.id}/interview-feedback`).send({ rating: 4 })).status).toBe(403)
  })

  it('interview feedback can be recorded and listed; rating is validated 1-5', async () => {
    const { recruiterAgent, application } = await seed()
    const created = await recruiterAgent
      .post(`/api/applications/${application.id}/interview-feedback`)
      .send({ rating: 4, focusArea: 'react', comment: 'Strong project evidence.' })
    expect(created.status).toBe(201)
    expect(created.body.feedback.rating).toBe(4)
    expect(created.body.feedback.focusArea).toBe('react')

    const listed = await recruiterAgent.get(`/api/applications/${application.id}/interview-feedback`)
    expect(listed.status).toBe(200)
    expect(listed.body.feedback.length).toBe(1)

    const invalid = await recruiterAgent
      .post(`/api/applications/${application.id}/interview-feedback`)
      .send({ rating: 6 })
    expect(invalid.status).toBe(400)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('candidate self-deletion removes user, profile, CVs, applications, analyses and snapshots rows', async () => {
    const { candidateAgent, application } = await seed()
    const prisma = getPrisma()
    const res = await candidateAgent.delete('/api/candidates/me')
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)
    expect(await prisma.application.findUnique({ where: { id: application.id } })).toBeNull()
    expect(await prisma.aIAnalysis.findMany({ where: { applicationId: application.id } })).toEqual([])
    expect(await prisma.cV.findMany()).toEqual([])
    expect(await prisma.candidateProfile.findMany()).toEqual([])
  })
})
