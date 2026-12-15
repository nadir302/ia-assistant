import { Router } from 'express'
import { z } from 'zod'
import { JobStatus, Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma'
import { authenticate, requireRole, optionalAuthenticate, AuthRequest } from '../middleware/auth'
import { getAiServiceUrl, getInternalApiKey, getAiTimeoutMs } from '../lib/aiConfig'

const router = Router()

const skillSchema = z.string().trim().min(1).max(80)

const jobSchema = z.object({
  title: z.string().min(1, 'Title is required.').max(200),
  description: z.string().min(1, 'Description is required.').max(10000),
  responsibilities: z.array(z.string().trim().min(1)).default([]),
  requirements: z.array(z.string().trim().min(1)).default([]),
  requiredSkills: z.array(skillSchema).default([]),
  preferredSkills: z.array(skillSchema).default([]),
  scoringWeights: z.object({
    required_skills: z.number().min(0).max(1),
    experience: z.number().min(0).max(1),
    education: z.number().min(0).max(1),
  }).refine((w) => Math.abs(w.required_skills + w.experience + w.education - 1) < 0.001, {
    message: 'Scoring weights must sum to 1.0.',
  }).optional().nullable(),
  mandatorySkills: z.array(skillSchema).default([]),
  calibrationTemplate: z.enum(['default', 'junior', 'senior', 'technical']).default('default'),
  certifications: z.array(z.string().trim().min(1).max(120)).default([]),
  languages: z.array(z.string().trim().min(1).max(80)).default([]),
  location: z.string().min(1, 'Location is required.').max(200),
  employmentType: z.string().min(1, 'Employment type is required.').max(100),
  experienceLevel: z.string().min(1, 'Experience level is required.').max(100),
  educationRequirement: z.string().max(200).optional().nullable(),
  salaryMin: z.number().int().nonnegative().optional().nullable(),
  salaryMax: z.number().int().nonnegative().optional().nullable(),
  salaryCurrency: z.string().max(10).optional().nullable(),
  applicationDeadline: z.string().optional().nullable(),
})

function formatZod(error: z.ZodError) {
  const fields: Record<string, string> = {}
  for (const i of error.errors) { const k = i.path.join('.') || 'form'; if (!fields[k]) fields[k] = i.message }
  return fields
}

async function getRecruiterProfile(userId: string) {
  return prisma.recruiterProfile.findUnique({ where: { userId } })
}

function normalizeSkills(skills: string[]) {
  const seen = new Set<string>()
  const out: string[] = []
  for (const s of skills) {
    const clean = s.trim()
    const key = clean.toLowerCase()
    if (clean && !seen.has(key)) { seen.add(key); out.push(clean) }
  }
  return out
}

async function syncJobSkills(jobId: string, requiredSkills: string[], preferredSkills: string[]) {
  const all = [...requiredSkills.map((name) => ({ name, required: true })), ...preferredSkills.map((name) => ({ name, required: false }))]
  // dedupe by name preferring required
  const map = new Map<string, { name: string; required: boolean }>()
  for (const s of all) {
    const k = s.name.toLowerCase()
    const existing = map.get(k)
    if (!existing || (s.required && !existing.required)) map.set(k, s)
  }
  const items = Array.from(map.values())

  await prisma.jobSkill.deleteMany({ where: { jobId } })
  for (const item of items) {
    const skill = await prisma.skill.upsert({
      where: { name: item.name.toLowerCase() },
      update: { name: item.name.toLowerCase() },
      create: { name: item.name.toLowerCase(), category: null },
    })
    await prisma.jobSkill.create({ data: { jobId, skillId: skill.id, required: item.required } })
  }
}

function parseDeadline(value?: string | null) {
  if (!value) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return null
  return d
}

const jobInclude = {
  company: { select: { id: true, name: true, location: true, logoUrl: true } },
  jobSkills: { include: { skill: true } },
} as const

function shapeJob(job: any) {
  // Prefer stored arrays (preserve original casing) when present; fall back to JobSkill relations.
  const requiredSkills =
    (job.requiredSkills && job.requiredSkills.length > 0)
      ? job.requiredSkills
      : (job.jobSkills?.filter((js: any) => js.required).map((js: any) => js.skill.name) ?? [])
  const preferredSkills =
    (job.preferredSkills && job.preferredSkills.length > 0)
      ? job.preferredSkills
      : (job.jobSkills?.filter((js: any) => !js.required).map((js: any) => js.skill.name) ?? [])
  return { ...job, requiredSkills, preferredSkills }
}

// Public list - published only, non-expired
router.get('/', optionalAuthenticate, async (req: AuthRequest, res) => {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1)
  const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.pageSize || '10'), 10) || 10))
  const q = String(req.query.q || '').trim()
  const location = String(req.query.location || '').trim()
  const type = String(req.query.type || req.query.employmentType || '').trim()
  const experience = String(req.query.experience || req.query.experienceLevel || '').trim()
  const sort = String(req.query.sort || 'newest').trim()
  const skillsParam = String(req.query.skills || '').trim()
  const skillList = skillsParam ? skillsParam.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : []

  const now = new Date()
  const where: Prisma.JobWhereInput = {
    status: JobStatus.PUBLISHED,
    AND: [
      { OR: [{ applicationDeadline: null }, { applicationDeadline: { gte: now } }] },
      q ? { OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { company: { name: { contains: q, mode: 'insensitive' } } },
        { requiredSkills: { has: q } },
        { preferredSkills: { has: q } },
        { jobSkills: { some: { skill: { name: { contains: q.toLowerCase(), mode: 'insensitive' } } } } },
      ] } : {},
      location ? { location: { contains: location, mode: 'insensitive' } } : {},
      type ? { employmentType: { equals: type, mode: 'insensitive' } } : {},
      experience ? { experienceLevel: { equals: experience, mode: 'insensitive' } } : {},
      skillList.length > 0 ? {
        AND: skillList.map((s) => ({
          OR: [
            { requiredSkills: { has: s } },
            { preferredSkills: { has: s } },
            { jobSkills: { some: { skill: { name: s } } } },
          ],
        })),
      } : {},
    ],
  }

  const orderBy: Prisma.JobOrderByWithRelationInput =
    sort === 'oldest' ? { createdAt: 'asc' } : { createdAt: 'desc' } // newest default

  const [total, jobs] = await Promise.all([
    prisma.job.count({ where }),
    prisma.job.findMany({ where, include: jobInclude, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
  ])

  let appliedSet = new Set<string>()
  if (req.user?.role === 'CANDIDATE') {
    const candidate = await prisma.candidateProfile.findUnique({ where: { userId: req.user.userId }, select: { id: true } })
    if (candidate && jobs.length > 0) {
      const apps = await prisma.application.findMany({
        where: { candidateId: candidate.id, jobId: { in: jobs.map((j) => j.id) } },
        select: { jobId: true },
      })
      appliedSet = new Set(apps.map((a) => a.jobId))
    }
  }

  const shaped = jobs.map((j) => ({ ...shapeJob(j), hasApplied: appliedSet.has(j.id) }))
  res.json({ jobs: shaped, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } })
})

// Recruiter own jobs
router.get('/mine', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const profile = await getRecruiterProfile(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const status = String(req.query.status || '').trim()
  const q = String(req.query.q || '').trim()
  const where: Prisma.JobWhereInput = {
    companyId: profile.companyId,
    ...(status && ['DRAFT', 'PUBLISHED', 'CLOSED'].includes(status) ? { status: status as JobStatus } : {}),
    ...(q ? { title: { contains: q, mode: 'insensitive' } } : {}),
  }
  const jobs = await prisma.job.findMany({ where, include: jobInclude, orderBy: { createdAt: 'desc' } })
  res.json({ jobs: jobs.map(shapeJob) })
})

// Public get by id (only published) - but also allow owner recruiter to view their own
// POST /api/jobs/parse-description — deterministic JD draft extraction (AI service proxy).
// The draft is returned for recruiter review only; nothing is saved or made mandatory here.
const parseDescriptionSchema = z.object({
  description: z.string().trim().min(1, 'Description is required.').max(20000),
})

router.post('/parse-description', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const parse = parseDescriptionSchema.safeParse(req.body)
  if (!parse.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: formatZod(parse.error) } })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), getAiTimeoutMs())
  try {
    const upstream = await fetch(`${getAiServiceUrl()}/analyze-job-description`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Api-Key': getInternalApiKey() },
      body: JSON.stringify({ description: parse.data.description }),
      signal: controller.signal,
    })
    const text = await upstream.text()
    let json: any = null
    try { json = text ? JSON.parse(text) : null } catch { json = null }
    if (upstream.status === 401) {
      return res.status(500).json({ error: { code: 'AI_SERVICE_ERROR', message: 'AI analysis is temporarily unavailable.' } })
    }
    if (!upstream.ok || !json || typeof json !== 'object') {
      return res.status(502).json({ error: { code: 'AI_INVALID_RESPONSE', message: 'AI service returned an invalid response.' } })
    }
    return res.status(200).json({ draft: json })
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      return res.status(504).json({ error: { code: 'AI_TIMEOUT', message: 'AI analysis timed out. Please try again.' } })
    }
    return res.status(503).json({ error: { code: 'AI_UNAVAILABLE', message: 'AI analysis service is unavailable. Please try again later.' } })
  } finally {
    clearTimeout(timer)
  }
})

router.get('/:id', optionalAuthenticate, async (req: AuthRequest, res) => {
  const job = await prisma.job.findUnique({ where: { id: req.params.id }, include: { ...jobInclude, company: true } })
  if (!job) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found.' } })
  // If not published, only owner can see (checked loosely here; full owner check happens in recruiter routes)
  if (job.status !== JobStatus.PUBLISHED) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found.' } })
  }

  let hasApplied = false
  let applicationId: string | null = null
  if (req.user?.role === 'CANDIDATE') {
    const candidate = await prisma.candidateProfile.findUnique({ where: { userId: req.user.userId }, select: { id: true } })
    if (candidate) {
      const existing = await prisma.application.findUnique({
        where: { candidateId_jobId: { candidateId: candidate.id, jobId: job.id } },
        select: { id: true },
      })
      if (existing) { hasApplied = true; applicationId = existing.id }
    }
  }

  res.json({ job: shapeJob(job), hasApplied, applicationId })
})

// Recruiter get own job by id (including drafts)
router.get('/:id/manage', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const profile = await getRecruiterProfile(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const job = await prisma.job.findUnique({ where: { id: req.params.id }, include: jobInclude })
  if (!job || job.companyId !== profile.companyId) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found.' } })
  res.json({ job: shapeJob(job) })
})

// Create
router.post('/', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const parse = jobSchema.safeParse(req.body)
  if (!parse.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: formatZod(parse.error) } })
  const profile = await getRecruiterProfile(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })

  const d = parse.data
  const requiredSkills = normalizeSkills(d.requiredSkills)
  const preferredSkills = normalizeSkills(d.preferredSkills)
  const mandatorySkills = normalizeSkills(d.mandatorySkills || [])
  {
    const reqSet = new Set(requiredSkills.map((s) => s.toLowerCase()))
    if (!mandatorySkills.every((s) => reqSet.has(s.toLowerCase()))) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: { mandatorySkills: 'Mandatory skills must be a subset of required skills.' } } })
    }
  }
  const deadline = parseDeadline(d.applicationDeadline)

  const job = await prisma.job.create({
    data: {
      companyId: profile.companyId,
      recruiterId: profile.id,
      title: d.title,
      description: d.description,
      responsibilities: d.responsibilities,
      requirements: d.requirements,
      requiredSkills,
      preferredSkills,
      scoringWeights: (d.scoringWeights ?? null) as any,
      mandatorySkills,
      calibrationTemplate: d.calibrationTemplate || 'default',
      certifications: normalizeSkills(d.certifications || []),
      languages: normalizeSkills(d.languages || []),
      location: d.location,
      employmentType: d.employmentType,
      experienceLevel: d.experienceLevel,
      educationRequirement: d.educationRequirement || null,
      salaryMin: d.salaryMin ?? null,
      salaryMax: d.salaryMax ?? null,
      salaryCurrency: d.salaryCurrency || null,
      applicationDeadline: deadline,
      status: JobStatus.DRAFT,
    },
  })
  await syncJobSkills(job.id, requiredSkills, preferredSkills)
  const full = await prisma.job.findUnique({ where: { id: job.id }, include: jobInclude })
  res.status(201).json({ job: shapeJob(full) })
})

// Update
router.patch('/:id', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const parse = jobSchema.partial().safeParse(req.body)
  if (!parse.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: formatZod(parse.error) } })
  const profile = await getRecruiterProfile(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const job = await prisma.job.findUnique({ where: { id: req.params.id } })
  if (!job || job.companyId !== profile.companyId) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found.' } })

  const d = parse.data
  const data: any = {}
  if (d.title !== undefined) data.title = d.title
  if (d.description !== undefined) data.description = d.description
  if (d.responsibilities !== undefined) data.responsibilities = d.responsibilities
  if (d.requirements !== undefined) data.requirements = d.requirements
  if (d.location !== undefined) data.location = d.location
  if (d.employmentType !== undefined) data.employmentType = d.employmentType
  if (d.experienceLevel !== undefined) data.experienceLevel = d.experienceLevel
  if (d.educationRequirement !== undefined) data.educationRequirement = d.educationRequirement || null
  if (d.salaryMin !== undefined) data.salaryMin = d.salaryMin ?? null
  if (d.salaryMax !== undefined) data.salaryMax = d.salaryMax ?? null
  if (d.salaryCurrency !== undefined) data.salaryCurrency = d.salaryCurrency || null
  if (d.applicationDeadline !== undefined) data.applicationDeadline = parseDeadline(d.applicationDeadline)

  let requiredSkills = job.requiredSkills
  let preferredSkills = job.preferredSkills
  if (d.requiredSkills !== undefined) { requiredSkills = normalizeSkills(d.requiredSkills); data.requiredSkills = requiredSkills }
  if (d.preferredSkills !== undefined) { preferredSkills = normalizeSkills(d.preferredSkills); data.preferredSkills = preferredSkills }
  if (d.scoringWeights !== undefined) data.scoringWeights = d.scoringWeights ?? null
  if (d.calibrationTemplate !== undefined) data.calibrationTemplate = d.calibrationTemplate
  if (d.certifications !== undefined) data.certifications = normalizeSkills(d.certifications)
  if (d.languages !== undefined) data.languages = normalizeSkills(d.languages)
  if (d.mandatorySkills !== undefined || d.requiredSkills !== undefined) {
    const mandatorySkills = normalizeSkills(d.mandatorySkills ?? job.mandatorySkills ?? [])
    const reqSet = new Set(requiredSkills.map((s: string) => s.toLowerCase()))
    if (!mandatorySkills.every((s: string) => reqSet.has(s.toLowerCase()))) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: { mandatorySkills: 'Mandatory skills must be a subset of required skills.' } } })
    }
    data.mandatorySkills = mandatorySkills
  }

  await prisma.job.update({ where: { id: job.id }, data })
  if (d.requiredSkills !== undefined || d.preferredSkills !== undefined) {
    await syncJobSkills(job.id, requiredSkills, preferredSkills)
  }
  const full = await prisma.job.findUnique({ where: { id: job.id }, include: jobInclude })
  res.json({ job: shapeJob(full) })
})

// Delete (draft only, and only when no applications exist)
router.delete('/:id', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const profile = await getRecruiterProfile(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const job = await prisma.job.findUnique({ where: { id: req.params.id }, include: { _count: { select: { applications: true } } } })
  if (!job || job.companyId !== profile.companyId) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found.' } })
  if (job.status !== JobStatus.DRAFT) {
    return res.status(400).json({ error: { code: 'INVALID_STATUS_TRANSITION', message: 'Only draft jobs can be deleted. Close published jobs instead.' } })
  }
  if (job._count.applications > 0) {
    return res.status(409).json({ error: { code: 'JOB_HAS_APPLICATIONS', message: 'Cannot delete a job that has applications.' } })
  }
  await prisma.job.delete({ where: { id: job.id } })
  res.json({ ok: true })
})

// Publish
router.post('/:id/publish', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const profile = await getRecruiterProfile(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const job = await prisma.job.findUnique({ where: { id: req.params.id } })
  if (!job || job.companyId !== profile.companyId) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found.' } })
  if (job.status !== JobStatus.DRAFT) return res.status(400).json({ error: { code: 'INVALID_STATUS_TRANSITION', message: 'Only draft jobs can be published.' } })
  const updated = await prisma.job.update({ where: { id: job.id }, data: { status: JobStatus.PUBLISHED }, include: jobInclude })
  res.json({ job: shapeJob(updated) })
})

// Close
router.post('/:id/close', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const profile = await getRecruiterProfile(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const job = await prisma.job.findUnique({ where: { id: req.params.id } })
  if (!job || job.companyId !== profile.companyId) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found.' } })
  if (job.status !== JobStatus.PUBLISHED) return res.status(400).json({ error: { code: 'INVALID_STATUS_TRANSITION', message: 'Only published jobs can be closed.' } })
  const updated = await prisma.job.update({ where: { id: job.id }, data: { status: JobStatus.CLOSED }, include: jobInclude })
  res.json({ job: shapeJob(updated) })
})

// Recruiter: list applications for a job (own company only)
router.get('/:id/applications', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const profile = await getRecruiterProfile(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const job = await prisma.job.findUnique({ where: { id: req.params.id }, select: { id: true, companyId: true, title: true } })
  if (!job || job.companyId !== profile.companyId) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found.' } })

  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1)
  const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.pageSize || '10'), 10) || 10))
  const status = String(req.query.status || '').trim()
  const q = String(req.query.q || '').trim()
  const where: any = {
    jobId: job.id,
    ...(status && ['APPLIED','UNDER_REVIEW','SHORTLISTED','INTERVIEW','HIRED','REJECTED'].includes(status) ? { status } : {}),
    ...(q ? { candidate: { name: { contains: q, mode: 'insensitive' } } } : {}),
  }
  const [total, apps] = await Promise.all([
    prisma.application.count({ where }),
    prisma.application.findMany({
      where,
      include: { candidate: { select: { name: true } }, aiAnalysis: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { appliedAt: 'desc' }, // submission date newest first; NO score sort
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ])

  res.json({
    job: { id: job.id, title: job.title },
    applications: apps.map((a: any) => ({
      id: a.id,
      reference: a.reference,
      status: a.status,
      appliedAt: a.appliedAt,
      candidate: { name: a.candidate.name },
      hasAnalysis: Array.isArray(a.aiAnalysis) ? a.aiAnalysis.length > 0 : !!a.aiAnalysis,
    })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  })
})

export { router as jobsRouter }
