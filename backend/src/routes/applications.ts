import { Router } from 'express'
import { z } from 'zod'
import multer from 'multer'
import path from 'path'
import fs from 'fs'
import crypto from 'crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma'
import { authenticate, requireRole, AuthRequest } from '../middleware/auth'
import { storage, sha256, cvSnapshotDir, cvUploadDir } from '../lib/storage'
import { getAiServiceUrl, getInternalApiKey, getAiTimeoutMs } from '../lib/aiConfig'

const router = Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } })

function formatZod(error: z.ZodError) {
  const fields: Record<string, string> = {}
  for (const i of error.errors) { const k = i.path.join('.') || 'form'; if (!fields[k]) fields[k] = i.message }
  return fields
}

async function getCandidate(userId: string) {
  return prisma.candidateProfile.findUnique({ where: { userId } })
}

function makeReference() {
  const year = new Date().getFullYear()
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6)
  return `HF-${year}-${rand}`
}

async function generateUniqueReference() {
  for (let i = 0; i < 10; i++) {
    const ref = makeReference()
    const exists = await prisma.application.findUnique({ where: { reference: ref }, select: { id: true } })
    if (!exists) return ref
  }
  // fallback ultra-safe
  return `HF-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
}

function isPdf(file: Express.Multer.File) {
  if (file.mimetype !== 'application/pdf') return false
  const header = file.buffer.subarray(0, 4).toString('utf8')
  return header === '%PDF'
}

const applySchema = z.object({
  jobId: z.string().uuid('Invalid job.'),
  cvId: z.string().uuid('Invalid CV.').optional(),
  motivationMessage: z.string().max(2000, 'Motivation message must be 2000 characters or less.').optional().nullable(),
})

// POST /api/applications
router.post('/', authenticate, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
  upload.single('cvFile')(req as any, res as any, async (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: { code: 'FILE_TOO_LARGE', message: 'File is too large. Max size is 5 MB.', fields: { cvFile: 'File is too large. Max size is 5 MB.' } } })
      return res.status(400).json({ error: { code: 'UPLOAD_ERROR', message: 'Upload failed.' } })
    }
    try {
      const candidate = await getCandidate(req.user!.userId)
      if (!candidate) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })

      const body = req.body || {}
      const parse = applySchema.safeParse({
        jobId: body.jobId,
        cvId: body.cvId || undefined,
        motivationMessage: body.motivationMessage ?? undefined,
      })
      if (!parse.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: formatZod(parse.error) } })

      const { jobId, cvId, motivationMessage } = parse.data
      const file = (req as any).file as Express.Multer.File | undefined

      if (!cvId && !file) {
        return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: { cvId: 'Select a CV or upload a tailored PDF.' } } })
      }
      if (file && !isPdf(file)) {
        return res.status(400).json({ error: { code: 'INVALID_FILE_TYPE', message: 'Only valid PDF files are allowed.', fields: { cvFile: 'Only a valid PDF file is allowed.' } } })
      }

      const job = await prisma.job.findUnique({ where: { id: jobId } })
      if (!job) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found.' } })
      if (job.status !== 'PUBLISHED') {
        return res.status(400).json({ error: { code: 'JOB_NOT_OPEN', message: 'This job is not open for applications.' } })
      }
      if (job.applicationDeadline && job.applicationDeadline < new Date()) {
        return res.status(400).json({ error: { code: 'JOB_EXPIRED', message: 'This job is no longer accepting applications.' } })
      }

      // Resolve CV (existing or tailored upload)
      let resolvedCvId = cvId
      let cvBuffer: Buffer
      let cvOriginalName: string

      if (file) {
        // store as a non-default CV for the candidate (as specified) then use it
        cvBuffer = file.buffer
        cvOriginalName = file.originalname || 'cv.pdf'
        const saved = await storage.save(cvBuffer, cvUploadDir, '.pdf')
        const newCv = await prisma.cV.create({
          data: {
            candidateId: candidate.id,
            fileName: saved.fileName,
            originalName: cvOriginalName,
            filePath: saved.filePath,
            mimeType: 'application/pdf',
            size: file.size,
            isDefault: false,
          },
        })
        resolvedCvId = newCv.id
      } else {
        const cv = await prisma.cV.findUnique({ where: { id: cvId! } })
        if (!cv || cv.candidateId !== candidate.id) {
          return res.status(400).json({ error: { code: 'INVALID_CV', message: 'Selected CV was not found.', fields: { cvId: 'Select a valid CV from your profile.' } } })
        }
        resolvedCvId = cv.id
        if (!fs.existsSync(cv.filePath)) {
          return res.status(400).json({ error: { code: 'CV_FILE_MISSING', message: 'The selected CV file is missing. Please upload it again.' } })
        }
        cvBuffer = fs.readFileSync(cv.filePath)
        cvOriginalName = cv.originalName
      }

      // Create immutable snapshot (separate folder, new uuid name)
      const snapshot = await storage.save(cvBuffer, cvSnapshotDir, '.pdf')
      const hash = sha256(cvBuffer)
      const reference = await generateUniqueReference()

      const application = await prisma.$transaction(async (tx) => {
        const app = await tx.application.create({
          data: {
            candidateId: candidate.id,
            jobId,
            cvId: resolvedCvId!,
            cvSnapshot: snapshot.filePath,
            cvSnapshotHash: hash,
            cvSnapshotName: cvOriginalName,
            message: motivationMessage || null,
            reference,
            status: 'APPLIED',
          },
        })
        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            previous: null,
            new: 'APPLIED',
            changedBy: req.user!.userId,
          },
        })
        return app
      })

      const full = await prisma.application.findUnique({
        where: { id: application.id },
        include: { job: { include: { company: { select: { name: true } } } } },
      })

      res.status(201).json({
        application: {
          id: full!.id,
          reference: full!.reference,
          status: full!.status,
          appliedAt: full!.appliedAt,
          message: full!.message,
          cvSnapshotName: full!.cvSnapshotName,
          job: { id: full!.job.id, title: full!.job.title, company: full!.job.company.name },
        },
      })
    } catch (e: any) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return res.status(409).json({ error: { code: 'ALREADY_APPLIED', message: 'You have already applied to this job.' } })
      }
      // eslint-disable-next-line no-console
      console.error('Apply error:', e)
      return res.status(500).json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Application failed.' } })
    }
  })
})

// GET /api/applications/me
router.get('/me', authenticate, requireRole('CANDIDATE'), async (req: AuthRequest, res) => {
  const candidate = await getCandidate(req.user!.userId)
  if (!candidate) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })
  const apps = await prisma.application.findMany({
    where: { candidateId: candidate.id },
    include: { job: { include: { company: { select: { name: true } } } } },
    orderBy: { appliedAt: 'desc' },
  })
  res.json({
    applications: apps.map((a) => ({
      id: a.id,
      reference: a.reference,
      status: a.status,
      appliedAt: a.appliedAt,
      job: { id: a.job.id, title: a.job.title, company: a.job.company.name },
    })),
  })
})

// GET /api/applications/:id
router.get('/:id', authenticate, requireRole('CANDIDATE'), async (req: AuthRequest, res) => {
  const candidate = await getCandidate(req.user!.userId)
  if (!candidate) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })
  const app = await prisma.application.findUnique({
    where: { id: req.params.id },
    include: {
      job: { include: { company: { select: { name: true, location: true } } } },
      statusHistory: { orderBy: { changedAt: 'asc' } },
    },
  })
  if (!app || app.candidateId !== candidate.id) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  }
  res.json({
    application: {
      id: app.id,
      reference: app.reference,
      status: app.status,
      appliedAt: app.appliedAt,
      message: app.message,
      cvSnapshotName: app.cvSnapshotName,
      job: { id: app.job.id, title: app.job.title, company: app.job.company.name, location: app.job.location },
      statusHistory: app.statusHistory.map((h) => ({ id: h.id, previous: h.previous, new: h.new, changedAt: h.changedAt })),
    },
  })
})


// -------------------- AI ANALYSIS --------------------

const aiInFlight = new Set<string>()

const scoreBreakdownSchema = z.object({
  required_skills: z.number().int().min(0).max(100).nullable(),
  experience: z.number().int().min(0).max(100).nullable(),
  education: z.number().int().min(0).max(100).nullable(),
})

const aiAnalysisSchema = z.object({
  match_score: z.number().int().min(0).max(100),
  qualification_summary: z.string(),
  matching_skills: z.array(z.object({
    skill: z.string(),
    evidence: z.string(),
    confidence: z.enum(['high','medium','low']),
  })),
  partial_matches: z.array(z.object({
    requirement: z.string(),
    found: z.string(),
    explanation: z.string(),
  })),
  unverified_requirements: z.array(z.object({
    requirement: z.string(),
    reason: z.string(),
  })),
  education_analysis: z.array(z.object({
    requirement: z.string(),
    status: z.enum(['matched','partial','unverified']),
    evidence: z.string(),
    note: z.string(),
  })),
  experience_analysis: z.array(z.object({
    required_level: z.string(),
    detected_years: z.number().nullable(),
    status: z.enum(['matched','partial','unverified']),
    evidence: z.string(),
    note: z.string(),
  })),
  strengths: z.array(z.string()),
  limitations: z.array(z.string()),
  score_breakdown: scoreBreakdownSchema,
  evidence: z.array(z.object({ text: z.string(), section: z.string() })),
  analysis_version: z.string(),
})

type AiAnalysis = z.infer<typeof aiAnalysisSchema>

function isConnectionError(e: any) {
  const code = e?.cause?.code || e?.code
  return ['ECONNREFUSED','ECONNRESET','EHOSTUNREACH','ENOTFOUND','ECONNABORTED'].includes(code) || e?.name === 'FetchError'
}

async function callAiService(pdfBuffer: Buffer, fileName: string, job: any): Promise<{ ok: true; data: AiAnalysis } | { ok: false; status: number; body: any }> {
  const jobPayload = {
    title: job.title || '',
    description: job.description || '',
    required_skills: Array.isArray(job.requiredSkills) ? job.requiredSkills : [],
    preferred_skills: Array.isArray(job.preferredSkills) ? job.preferredSkills : [],
    experience_level: job.experienceLevel || '',
    education_requirement: job.educationRequirement || '',
  }

  const makeRequest = async () => {
    const form = new FormData()
    // Use a safe generic filename; never leak candidate name/email
    form.append('cv', new Blob([pdfBuffer], { type: 'application/pdf' }), 'cv.pdf')
    form.append('job', JSON.stringify(jobPayload))
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), getAiTimeoutMs())
    try {
      const res = await fetch(`${getAiServiceUrl()}/analyze`, {
        method: 'POST',
        headers: { 'X-Internal-Api-Key': getInternalApiKey() },
        body: form,
        signal: controller.signal,
      })
      const text = await res.text()
      let json: any = null
      try { json = text ? JSON.parse(text) : null } catch { json = null }
      return { res, json, text }
    } finally {
      clearTimeout(timeout)
    }
  }

  let attempt = 0
  while (true) {
    attempt++
    try {
      const { res, json } = await makeRequest()
      if (res.status === 422) {
        const code = json?.error?.code || 'UNREADABLE_PDF'
        const message = json?.error?.message || 'The CV could not be analyzed.'
        return { ok: false, status: 422, body: { error: { code, message } } }
      }
      if (res.status === 401) {
        return { ok: false, status: 500, body: { error: { code: 'AI_SERVICE_ERROR', message: 'AI analysis is temporarily unavailable.' } } }
      }
      if (!res.ok) {
        return { ok: false, status: 502, body: { error: { code: 'AI_SERVICE_ERROR', message: 'AI analysis failed.' } } }
      }
      const parsed = aiAnalysisSchema.safeParse(json)
      if (!parsed.success) {
        return { ok: false, status: 502, body: { error: { code: 'AI_INVALID_RESPONSE', message: 'AI service returned an invalid response.' } } }
      }
      return { ok: true, data: parsed.data }
    } catch (e: any) {
      const isTimeout = e?.name === 'AbortError'
      if (isTimeout) {
        return { ok: false, status: 504, body: { error: { code: 'AI_TIMEOUT', message: 'AI analysis timed out. Please try again.' } } }
      }
      if (attempt < 2 && isConnectionError(e)) {
        continue // one retry only on connection errors
      }
      if (isConnectionError(e)) {
        return { ok: false, status: 503, body: { error: { code: 'AI_UNAVAILABLE', message: 'AI analysis service is unavailable. Please try again later.' } } }
      }
      return { ok: false, status: 503, body: { error: { code: 'AI_UNAVAILABLE', message: 'AI analysis service is unavailable. Please try again later.' } } }
    }
  }
}

async function getRecruiterCompanyId(userId: string) {
  const recruiter = await prisma.recruiterProfile.findUnique({ where: { userId }, select: { companyId: true } })
  return recruiter?.companyId || null
}

// POST /api/applications/:id/analyze
router.post('/:id/analyze', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const appRow = await prisma.application.findUnique({
    where: { id: req.params.id },
    include: { job: true },
  })
  if (!appRow) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })

  const companyId = await getRecruiterCompanyId(req.user!.userId)
  if (!companyId || appRow.job.companyId !== companyId) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  }

  if (aiInFlight.has(appRow.id)) {
    return res.status(409).json({ error: { code: 'ANALYSIS_IN_PROGRESS', message: 'Analysis is already in progress for this application.' } })
  }

  aiInFlight.add(appRow.id)
  try {
    // Read CV SNAPSHOT (not live CV) through storage interface
    const exists = await storage.exists(appRow.cvSnapshot)
    if (!exists) {
      return res.status(400).json({ error: { code: 'CV_SNAPSHOT_MISSING', message: 'The application CV snapshot is missing.' } })
    }
    const pdfBuffer = await storage.read(appRow.cvSnapshot)

    const result = await callAiService(pdfBuffer, appRow.cvSnapshotName || 'cv.pdf', appRow.job)
    if (!result.ok) {
      return res.status(result.status).json(result.body)
    }

    const analysis = result.data
    // Re-analysis replaces previous result and records new timestamp
    const saved = await prisma.aIAnalysis.upsert({
      where: { applicationId: appRow.id },
      create: {
        applicationId: appRow.id,
        matchScore: analysis.match_score,
        qualificationSummary: analysis.qualification_summary,
        scoreBreakdown: analysis.score_breakdown as any,
        analysis: analysis as any,
        analysisVersion: analysis.analysis_version,
      },
      update: {
        matchScore: analysis.match_score,
        qualificationSummary: analysis.qualification_summary,
        scoreBreakdown: analysis.score_breakdown as any,
        analysis: analysis as any,
        analysisVersion: analysis.analysis_version,
        createdAt: new Date(),
      },
    })

    return res.status(200).json({
      analysis: {
        id: saved.id,
        applicationId: saved.applicationId,
        matchScore: saved.matchScore,
        analysisVersion: saved.analysisVersion,
        createdAt: saved.createdAt,
        ...analysis,
      },
    })
  } finally {
    aiInFlight.delete(appRow.id)
  }
})

// GET /api/applications/:id/analysis
router.get('/:id/analysis', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const appRow = await prisma.application.findUnique({
    where: { id: req.params.id },
    include: { job: true, aiAnalysis: true },
  })
  if (!appRow) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })

  const companyId = await getRecruiterCompanyId(req.user!.userId)
  if (!companyId || appRow.job.companyId !== companyId) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  }

  if (!appRow.aiAnalysis) {
    return res.status(404).json({ error: { code: 'NOT_ANALYZED', message: 'This application has not been analyzed yet.' } })
  }

  const saved = appRow.aiAnalysis
  const payload = saved.analysis as any
  return res.status(200).json({
    analysis: {
      id: saved.id,
      applicationId: saved.applicationId,
      matchScore: saved.matchScore,
      analysisVersion: saved.analysisVersion,
      createdAt: saved.createdAt,
      ...(payload && typeof payload === 'object' ? payload : {
        qualification_summary: saved.qualificationSummary,
        score_breakdown: saved.scoreBreakdown,
      }),
    },
  })
})

// GET /api/applications/:id/cv - serves SNAPSHOT (owner candidate or recruiter of job's company)
router.get('/:id/cv', authenticate, requireRole('CANDIDATE', 'RECRUITER'), async (req: AuthRequest, res) => {
  const app = await prisma.application.findUnique({ where: { id: req.params.id }, include: { job: true } })
  if (!app) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })

  if (req.user!.role === 'CANDIDATE') {
    const candidate = await getCandidate(req.user!.userId)
    if (!candidate || app.candidateId !== candidate.id) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Forbidden.' } })
  } else {
    const recruiter = await prisma.recruiterProfile.findUnique({ where: { userId: req.user!.userId } })
    if (!recruiter || app.job.companyId !== recruiter.companyId) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Forbidden.' } })
  }

  if (!app.cvSnapshot || !fs.existsSync(app.cvSnapshot)) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Snapshot file not found.' } })
  }
  const name = (app.cvSnapshotName || 'cv.pdf').replace(/[^a-zA-Z0-9._-]/g, '_')
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `inline; filename="${name}"`)
  fs.createReadStream(app.cvSnapshot).pipe(res)
})

export { router as applicationsRouter }
