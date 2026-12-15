import { Router } from 'express'
import { z } from 'zod'
import multer from 'multer'
import path from 'path'
import crypto from 'crypto'
import { Prisma, ApplicationStatus } from '@prisma/client'
import { prisma } from '../lib/prisma'
import { authenticate, requireRole, AuthRequest } from '../middleware/auth'
import { storage, sha256, cvSnapshotDir, cvUploadDir } from '../lib/storage'
import { getAiServiceUrl, getInternalApiKey, getAiTimeoutMs } from '../lib/aiConfig'
import { resolveCalibration } from '../lib/calibration'
import { analyzeRateLimiter } from '../middleware/rateLimiter'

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
async function getRecruiter(userId: string) {
  return prisma.recruiterProfile.findUnique({ where: { userId } })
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

const VALID_TRANSITIONS: Record<string, string[]> = {
  APPLIED: ['UNDER_REVIEW', 'REJECTED'],
  UNDER_REVIEW: ['SHORTLISTED', 'REJECTED'],
  SHORTLISTED: ['INTERVIEW', 'REJECTED'],
  INTERVIEW: ['HIRED', 'REJECTED'],
  HIRED: [],
  REJECTED: [],
}

function canTransition(from: string, to: string) {
  return (VALID_TRANSITIONS[from] || []).includes(to)
}

function parsePagination(query: any) {
  const page = Math.max(1, parseInt(String(query.page || '1'), 10) || 1)
  const pageSize = Math.min(50, Math.max(1, parseInt(String(query.pageSize || '10'), 10) || 10))
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize }
}

function safeCandidateProfile(c: any) {
  if (!c) return null
  return {
    id: c.id,
    name: c.name,
    headline: c.headline ?? null,
    location: c.location ?? null,
    skills: Array.isArray(c.candidateSkills) ? c.candidateSkills.map((s: any) => s.skill?.name).filter(Boolean) : (Array.isArray(c.skills) ? c.skills : []),
    educationSummary: c.educationSummary ?? null,
    experienceSummary: c.experienceSummary ?? null,
    certifications: c.certifications ?? null,
    languages: c.languages ?? null,
    portfolioLinks: c.portfolioLinks ?? null,
    education: (c.education || []).map((e: any) => ({ id: e.id, institution: e.institution, degree: e.degree, fieldOfStudy: e.fieldOfStudy, startDate: e.startDate, endDate: e.endDate })),
    experiences: (c.experience || []).map((e: any) => ({ id: e.id, company: e.company, title: e.title, location: e.location, startDate: e.startDate, endDate: e.endDate, current: e.current, description: e.description })),
  }
}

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

      let resolvedCvId = cvId
      let cvBuffer: Buffer
      let cvOriginalName: string

      if (file) {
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
        if (!(await storage.exists(cv.filePath))) {
          return res.status(400).json({ error: { code: 'CV_FILE_MISSING', message: 'The selected CV file is missing. Please upload it again.' } })
        }
        cvBuffer = await storage.read(cv.filePath)
        cvOriginalName = cv.originalName
      }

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
          data: { applicationId: app.id, previous: null, new: 'APPLIED', changedBy: req.user!.userId },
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
      console.error('Apply error:', e)
      return res.status(500).json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Application failed.' } })
    }
  })
})

// GET /api/applications  (RECRUITER: all company applications) - NO score sort/filter
router.get('/', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const recruiter = await getRecruiter(req.user!.userId)
  if (!recruiter) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const { page, pageSize, skip, take } = parsePagination(req.query)
  const status = String(req.query.status || '').trim()
  const q = String(req.query.q || '').trim()

  const where: Prisma.ApplicationWhereInput = {
    job: { companyId: recruiter.companyId },
    ...(status && ['APPLIED','UNDER_REVIEW','SHORTLISTED','INTERVIEW','HIRED','REJECTED'].includes(status) ? { status: status as ApplicationStatus } : {}),
    ...(q ? { candidate: { name: { contains: q, mode: 'insensitive' } } } : {}),
  }

  const [total, apps] = await Promise.all([
    prisma.application.count({ where }),
    prisma.application.findMany({
      where,
      include: {
        candidate: { select: { name: true } },
        job: { select: { id: true, title: true } },
        aiAnalysis: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { appliedAt: 'desc' }, // submission date newest first (default)
      skip, take,
    }),
  ])

  res.json({
    applications: apps.map((a) => ({
      id: a.id,
      reference: a.reference,
      status: a.status,
      appliedAt: a.appliedAt,
      candidate: { name: a.candidate.name },
      job: { id: a.job.id, title: a.job.title },
      hasAnalysis: Array.isArray(a.aiAnalysis) ? a.aiAnalysis.length > 0 : !!a.aiAnalysis,
    })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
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

// GET /api/applications/:id (owner candidate OR recruiter of job's company)
router.get('/:id', authenticate, requireRole('CANDIDATE', 'RECRUITER'), async (req: AuthRequest, res) => {
  if (req.user!.role === 'CANDIDATE') {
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
    return res.json({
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
  }

  // RECRUITER
  const recruiter = await getRecruiter(req.user!.userId)
  if (!recruiter) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const app = await prisma.application.findUnique({
    where: { id: req.params.id },
    include: {
      job: { include: { company: { select: { id: true, name: true, location: true } } } },
      candidate: {
        include: {
          candidateSkills: { include: { skill: true } },
          education: { orderBy: { startDate: 'desc' } },
          experience: { orderBy: { startDate: 'desc' } },
        },
      },
      statusHistory: { orderBy: { changedAt: 'asc' } },
      aiAnalysis: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
  })
  if (!app || app.job.companyId !== recruiter.companyId) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  }
  return res.json({
    application: {
      id: app.id,
      reference: app.reference,
      status: app.status,
      appliedAt: app.appliedAt,
      message: app.message,
      cvSnapshotName: app.cvSnapshotName,
      hasAnalysis: Array.isArray(app.aiAnalysis) ? app.aiAnalysis.length > 0 : !!app.aiAnalysis,
      job: { id: app.job.id, title: app.job.title, company: app.job.company.name, location: app.job.location },
      candidate: safeCandidateProfile(app.candidate),
      statusHistory: app.statusHistory.map((h) => ({ id: h.id, previous: h.previous, new: h.new, changedBy: h.changedBy, changedAt: h.changedAt, note: (h as any).note ?? null })),
    },
  })
})

const statusUpdateSchema = z.object({
  status: z.enum(['APPLIED','UNDER_REVIEW','SHORTLISTED','INTERVIEW','HIRED','REJECTED']),
  note: z.string().max(500).optional().nullable(),
})

// PATCH /api/applications/:id/status (RECRUITER of company) - human action only
router.patch('/:id/status', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const parse = statusUpdateSchema.safeParse(req.body)
  if (!parse.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: formatZod(parse.error) } })

  const recruiter = await getRecruiter(req.user!.userId)
  if (!recruiter) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })

  const app = await prisma.application.findUnique({ where: { id: req.params.id }, include: { job: true } })
  if (!app || app.job.companyId !== recruiter.companyId) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  }

  const next = parse.data.status
  if (!canTransition(app.status, next)) {
    return res.status(400).json({ error: { code: 'INVALID_STATUS_TRANSITION', message: `Cannot transition from ${app.status} to ${next}.` } })
  }

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.application.update({
      where: { id: app.id },
      data: { status: next as ApplicationStatus },
    })
    await tx.applicationStatusHistory.create({
      data: {
        applicationId: app.id,
        previous: app.status,
        new: next as ApplicationStatus,
        changedBy: req.user!.userId,
            note: parse.data.note || null,
          },
    })
    return u
  })

  const full = await prisma.application.findUnique({
    where: { id: updated.id },
    include: { statusHistory: { orderBy: { changedAt: 'asc' } }, job: { select: { id: true, title: true } } },
  })

  return res.json({
    application: {
      id: full!.id,
      status: full!.status,
      reference: full!.reference,
      statusHistory: full!.statusHistory.map((h) => ({ id: h.id, previous: h.previous, new: h.new, changedBy: h.changedBy, changedAt: h.changedAt, note: (h as any).note ?? null })),
    },
  })
})

// -------------------- AI ANALYSIS --------------------

const aiInFlight = new Set<string>()

const scoreBreakdownSchema = z.object({
  required_skills: z.number().int().min(0).max(100).nullable(),
  experience: z.number().int().min(0).max(100).nullable(),
  education: z.number().int().min(0).max(100).nullable(),
  // H2.2 additive (decision D4): preferred-skills bonus points, made visible
  preferred_bonus: z.number().int().min(0).max(100).optional(),
})

const aiAnalysisSchema = z.object({
  match_score: z.number().int().min(0).max(100),
  qualification_summary: z.string(),
  matching_skills: z.array(z.object({
    skill: z.string(),
    evidence: z.string(),
    confidence: z.enum(['high','medium','low']),
    // H1.4 additive traceability (optional: older AI deployments omit them)
    kind: z.enum(['declared','project','experience']).nullable().optional(),
    section: z.string().nullable().optional(),
    evidence_category: z.string().nullable().optional(),
    contexts: z.array(z.string()).optional(),
    matching_method: z.string().nullable().optional(),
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
  evidence: z.array(z.object({
    text: z.string(), section: z.string(),
    skill: z.string().nullable().optional(),
    kind: z.enum(['declared','project','experience']).nullable().optional(),
    page: z.number().int().positive().nullable().optional(),
  })),
  analysis_version: z.string(),
  // H1.2 additive: persisted inside the AIAnalysis.analysis Json. Optional so
  // older AI deployments (without the field) keep validating.
  document_quality: z.object({
    status: z.enum(['OK', 'LIMITED', 'UNRELIABLE']),
    reasons: z.array(z.string()),
    total_chars: z.number().int().nonnegative(),
    word_count: z.number().int().nonnegative(),
    pages: z.number().int().positive().nullable(),
    chars_per_page: z.number().nonnegative().nullable(),
    replacement_ratio: z.number().min(0).max(1),
    duplication_ratio: z.number().min(0).max(1),
    avg_line_chars: z.number().nonnegative(),
  }).optional(),
  // H2.1a additive coverage reporting (optional: older AI deployments omit them)
  score_coverage: z.number().min(0).max(1).nullable().optional(),
  component_coverage: z.object({
    required_skills: z.string().optional(),
    experience: z.string().optional(),
    education: z.string().optional(),
  }).nullable().optional(),
  // Full-implementation pass (additive, optional)
  detected_language: z.string().optional(),
  requirements_report: z.array(z.object({
    requirement: z.string(),
    category: z.string(),
    status: z.string(),
    evidence: z.string().optional(),
    confidence: z.string().nullable().optional(),
    kind: z.string().nullable().optional(),
    section: z.string().nullable().optional(),
    found: z.string().nullable().optional(),
    explanation: z.string().optional(),
    unified_status: z.string().optional(),
    mandatory: z.boolean().optional(),
    page: z.number().int().positive().nullable().optional(),
    evidence_category: z.string().nullable().optional(),
    matching_method: z.string().nullable().optional(),
  })).optional(),
  gaps: z.array(z.string()).optional(),
  interview_questions: z.array(z.string()).optional(),
  // Full-implementation pass (additive, optional)
  confidence_level: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  evidence_coverage: z.number().min(0).max(1).nullable().optional(),
  verification_coverage: z.number().min(0).max(1).nullable().optional(),
  scoring_version: z.string().optional(),
  scoring_config: z.object({}).passthrough().nullable().optional(),
  experience_roles: z.array(z.object({
    title: z.string().optional(), company: z.string().optional(),
    start_year: z.number().int().nullable().optional(), end_year: z.number().int().nullable().optional(),
    currently_employed: z.boolean().optional(), duration_years: z.number().nullable().optional(),
    relevance: z.string().optional(), skills_used: z.array(z.string()).optional(), evidence: z.string().optional(),
    responsibilities: z.array(z.string()).optional(), employment_type: z.string().optional(),
    management_evidence: z.array(z.string()).optional(),
  })).optional(),
  achievements: z.array(z.object({ text: z.string(), section: z.string().optional() })).optional(),
  languages: z.array(z.object({ name: z.string(), evidence: z.string().optional(), section: z.string().optional() })).optional(),
  certifications: z.array(z.object({ name: z.string(), evidence: z.string().optional(), section: z.string().optional() })).optional(),
  projects: z.array(z.object({
    name: z.string(), skills_used: z.array(z.string()).optional(), evidence: z.string().optional(), section: z.string().optional(),
  })).optional(),
  interview_structure: z.array(z.object({
    requirement: z.string(), category: z.string(), status: z.string(), question: z.string(), mandatory: z.boolean().optional(),
  })).optional(),
  // Implementation pass (additive, optional)
  candidate_domains: z.array(z.object({
    domain: z.string(), domain_key: z.string().optional(), strength: z.string().optional(),
    evidence: z.array(z.string()).optional(), sources: z.array(z.string()).optional(),
  })).optional(),
  target_domain: z.string().nullable().optional(),
  domain_alignment: z.string().optional(),
  contradictions: z.array(z.string()).optional(),
  responsibility_matches: z.array(z.object({
    requirement: z.string(), evidence: z.string().optional(), match_type: z.string().optional(),
  })).optional(),
  career_progression: z.array(z.object({
    title: z.string().optional(), start_year: z.number().int().nullable().optional(), seniority_hint: z.string().optional(),
  })).optional(),
  applicable_components: z.array(z.string()).optional(),
  not_applicable_components: z.array(z.string()).optional(),
})

type AiAnalysis = z.infer<typeof aiAnalysisSchema>

function isConnectionError(e: any) {
  const code = e?.cause?.code || e?.code
  return ['ECONNREFUSED','ECONNRESET','EHOSTUNREACH','ENOTFOUND','ECONNABORTED'].includes(code) || e?.name === 'FetchError'
}

async function callAiService(pdfBuffer: Buffer, fileName: string, job: any): Promise<{ ok: true; data: AiAnalysis } | { ok: false; status: number; body: any }> {
  const calibration = resolveCalibration(job)
  const jobPayload = {
    title: job.title || '',
    description: job.description || '',
    required_skills: Array.isArray(job.requiredSkills) ? job.requiredSkills : [],
    preferred_skills: Array.isArray(job.preferredSkills) ? job.preferredSkills : [],
    experience_level: job.experienceLevel || '',
    education_requirement: job.educationRequirement || '',
    scoring_weights: calibration.scoringWeights,
    mandatory_skills: calibration.mandatorySkills,
    calibration_template: calibration.template,
    responsibilities: Array.isArray(job.responsibilities) ? job.responsibilities : [],
    certifications: Array.isArray((job as any).certifications) ? (job as any).certifications : [],
    languages: Array.isArray((job as any).languages) ? (job as any).languages : [],
  }

  const makeRequest = async () => {
    const form = new FormData()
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
        continue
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
router.post('/:id/analyze', analyzeRateLimiter, authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const appRow = await prisma.application.findUnique({ where: { id: req.params.id }, include: { job: true } })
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
    const exists = await storage.exists(appRow.cvSnapshot)
    if (!exists) {
      return res.status(400).json({ error: { code: 'CV_SNAPSHOT_MISSING', message: 'The application CV snapshot is missing.' } })
    }
    const pdfBuffer = await storage.read(appRow.cvSnapshot)
    const result = await callAiService(pdfBuffer, appRow.cvSnapshotName || 'cv.pdf', appRow.job)
    if (!result.ok) return res.status(result.status).json(result.body)
    const analysis = result.data
    // Versioned history (never overwrite): each analysis is a new row carrying
    // its scoring version + the calibration actually used.
    const saved = await prisma.aIAnalysis.create({
      data: {
        applicationId: appRow.id,
        matchScore: analysis.match_score,
        qualificationSummary: analysis.qualification_summary,
        scoreBreakdown: analysis.score_breakdown as any,
        analysis: analysis as any,
        analysisVersion: analysis.analysis_version,
        scoringVersion: (analysis as any).scoring_version ?? '1.0',
        scoringConfig: ((analysis as any).scoring_config ?? null) as any,
      },
    })
    return res.status(200).json({ analysis: { id: saved.id, applicationId: saved.applicationId, matchScore: saved.matchScore, analysisVersion: saved.analysisVersion, scoringVersion: saved.scoringVersion, createdAt: saved.createdAt, ...analysis } })
  } finally {
    aiInFlight.delete(appRow.id)
  }
})

// GET /api/applications/:id/analysis (latest version)
router.get('/:id/analysis', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const appRow = await prisma.application.findUnique({ where: { id: req.params.id }, include: { job: true } })
  if (!appRow) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  const companyId = await getRecruiterCompanyId(req.user!.userId)
  if (!companyId || appRow.job.companyId !== companyId) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  }
  const saved = await prisma.aIAnalysis.findFirst({
    where: { applicationId: appRow.id },
    orderBy: { createdAt: 'desc' },
  })
  if (!saved) {
    return res.status(404).json({ error: { code: 'NOT_ANALYZED', message: 'This application has not been analyzed yet.' } })
  }
  const payload = saved.analysis as any
  return res.status(200).json({ analysis: { id: saved.id, applicationId: saved.applicationId, matchScore: saved.matchScore, analysisVersion: saved.analysisVersion, scoringVersion: saved.scoringVersion, createdAt: saved.createdAt, ...(payload && typeof payload === 'object' ? payload : { qualification_summary: saved.qualificationSummary, score_breakdown: saved.scoreBreakdown }) } })
})

// GET /api/applications/:id/analyses (version history, summaries only)
router.get('/:id/analyses', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const appRow = await prisma.application.findUnique({ where: { id: req.params.id }, include: { job: true } })
  if (!appRow) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  const companyId = await getRecruiterCompanyId(req.user!.userId)
  if (!companyId || appRow.job.companyId !== companyId) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  }
  const rows = await prisma.aIAnalysis.findMany({
    where: { applicationId: appRow.id },
    orderBy: { createdAt: 'desc' },
    select: { id: true, matchScore: true, analysisVersion: true, scoringVersion: true, createdAt: true },
  })
  return res.status(200).json({ analyses: rows })
})

// Interview feedback (structured recruiter notes tied to requirements)
const interviewFeedbackSchema = z.object({
  focusArea: z.string().max(120).optional().nullable(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(1000).optional().nullable(),
})

async function getApplicationForRecruiter(req: AuthRequest, id: string) {
  const appRow = await prisma.application.findUnique({ where: { id }, include: { job: true } })
  if (!appRow) return null
  const companyId = await getRecruiterCompanyId(req.user!.userId)
  if (!companyId || appRow.job.companyId !== companyId) return null
  return appRow
}

router.post('/:id/interview-feedback', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const parse = interviewFeedbackSchema.safeParse(req.body)
  if (!parse.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: formatZod(parse.error) } })
  const appRow = await getApplicationForRecruiter(req, req.params.id)
  if (!appRow) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  const recruiter = await getRecruiter(req.user!.userId)
  if (!recruiter) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const feedback = await prisma.interviewFeedback.create({
    data: {
      applicationId: appRow.id,
      recruiterId: recruiter.id,
      focusArea: parse.data.focusArea || null,
      rating: parse.data.rating,
      comment: parse.data.comment || null,
    },
  })
  return res.status(201).json({ feedback })
})

router.get('/:id/interview-feedback', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const appRow = await getApplicationForRecruiter(req, req.params.id)
  if (!appRow) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } })
  const rows = await prisma.interviewFeedback.findMany({
    where: { applicationId: appRow.id },
    orderBy: { createdAt: 'desc' },
  })
  return res.status(200).json({ feedback: rows })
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

  if (!app.cvSnapshot || !(await storage.exists(app.cvSnapshot))) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Snapshot file not found.' } })
  }
  const name = (app.cvSnapshotName || 'cv.pdf').replace(/[^a-zA-Z0-9._-]/g, '_')
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `inline; filename="${name}"`)
  const buffer = await storage.read(app.cvSnapshot)
  res.send(buffer)
})

export { router as applicationsRouter }
