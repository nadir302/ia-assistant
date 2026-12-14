import { Router } from 'express'
import { z } from 'zod'
import multer from 'multer'
import { prisma } from '../lib/prisma'
import { authenticate, requireRole, AuthRequest } from '../middleware/auth'
import { storage, cvUploadDir } from '../lib/storage'

const router = Router()

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
})

function formatZod(error: z.ZodError) {
  const fields: Record<string, string> = {}
  for (const i of error.errors) { const k = i.path.join('.') || 'form'; if (!fields[k]) fields[k] = i.message }
  return fields
}

const profileSchema = z.object({
  name: z.string().min(1, 'Name is required.').max(100).optional(),
  headline: z.string().max(200).optional().nullable(),
  bio: z.string().max(5000).optional().nullable(),
  location: z.string().max(200).optional().nullable(),
  skills: z.array(z.string().trim().min(1).max(80)).optional(),
  educationSummary: z.string().max(5000).optional().nullable(),
  experienceSummary: z.string().max(5000).optional().nullable(),
  certifications: z.string().max(5000).optional().nullable(),
  languages: z.string().max(1000).optional().nullable(),
  portfolioLinks: z.string().max(2000).optional().nullable(),
})

async function getCandidate(userId: string) {
  return prisma.candidateProfile.findUnique({ where: { userId } })
}

// GET /api/candidates/me
router.get('/me', authenticate, requireRole('CANDIDATE'), async (req: AuthRequest, res) => {
  const profile = await getCandidate(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })
  res.json({ profile })
})

// PATCH /api/candidates/me
router.patch('/me', authenticate, requireRole('CANDIDATE'), async (req: AuthRequest, res) => {
  const parse = profileSchema.safeParse(req.body)
  if (!parse.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: formatZod(parse.error) } })
  const profile = await getCandidate(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })
  const d = parse.data
  const data: any = {}
  for (const k of ['name','headline','bio','location','educationSummary','experienceSummary','certifications','languages','portfolioLinks'] as const) {
    if (d[k] !== undefined) data[k] = (d[k] as any) || null
  }
  if (d.skills !== undefined) data.skills = d.skills.map(s=>s.trim()).filter(Boolean)
  if (d.name !== undefined) data.name = d.name
  const updated = await prisma.candidateProfile.update({ where: { id: profile.id }, data })
  res.json({ profile: updated })
})

// DELETE /api/candidates/me (self-deletion: profile, CVs, applications, analyses)
router.delete('/me', authenticate, requireRole('CANDIDATE'), async (req: AuthRequest, res) => {
  const profile = await getCandidate(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })
  const [cvs, apps] = await Promise.all([
    prisma.cV.findMany({ where: { candidateId: profile.id }, select: { filePath: true } }),
    prisma.application.findMany({ where: { candidateId: profile.id }, select: { cvSnapshot: true } }),
  ])
  const paths = [...cvs.map((c) => c.filePath), ...apps.map((a) => a.cvSnapshot)].filter(Boolean) as string[]
  await prisma.user.delete({ where: { id: req.user!.userId } })
  for (const p of paths) {
    try { await storage.remove(p) } catch { /* best-effort file cleanup */ }
  }
  res.json({ ok: true })
})

// GET /api/candidates/me/cvs
router.get('/me/cvs', authenticate, requireRole('CANDIDATE'), async (req: AuthRequest, res) => {
  const profile = await getCandidate(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })
  const cvs = await prisma.cV.findMany({ where: { candidateId: profile.id }, orderBy: { createdAt: 'desc' } })
  res.json({ cvs: cvs.map(({ filePath, ...rest }) => rest) })
})

// POST /api/candidates/me/cvs
router.post('/me/cvs', authenticate, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
  upload.single('file')(req as any, res as any, async (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: { code: 'FILE_TOO_LARGE', message: 'File is too large. Max size is 5 MB.', fields: { file: 'File is too large. Max size is 5 MB.' } } })
      return res.status(400).json({ error: { code: 'UPLOAD_ERROR', message: 'Upload failed.' } })
    }
    try {
      const profile = await getCandidate(req.user!.userId)
      if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })
      const file = (req as any).file as Express.Multer.File | undefined
      if (!file) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: { file: 'PDF file is required.' } } })

      // Validate MIME
      if (file.mimetype !== 'application/pdf') {
        return res.status(400).json({ error: { code: 'INVALID_FILE_TYPE', message: 'Only PDF files are allowed.', fields: { file: 'Only PDF files are allowed.' } } })
      }
      // Validate magic bytes %PDF
      const header = file.buffer.subarray(0, 4).toString('utf8')
      if (header !== '%PDF') {
        return res.status(400).json({ error: { code: 'INVALID_FILE_TYPE', message: 'Invalid PDF file.', fields: { file: 'The uploaded file is not a valid PDF.' } } })
      }

      const saved = await storage.save(file.buffer, cvUploadDir, '.pdf')

      // If first CV, make default
      const existingCount = await prisma.cV.count({ where: { candidateId: profile.id } })
      const isDefault = existingCount === 0

      const cv = await prisma.cV.create({
        data: {
          candidateId: profile.id,
          fileName: saved.fileName,
          originalName: file.originalname || 'cv.pdf',
          filePath: saved.filePath,
          mimeType: 'application/pdf',
          size: file.size,
          isDefault,
        },
      })

      const { filePath: _fp, ...safe } = cv
      res.status(201).json({ cv: safe })
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('CV upload error:', e)
      res.status(500).json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Upload failed.' } })
    }
  })
})

// PATCH /api/candidates/me/cvs/:id/default
router.patch('/me/cvs/:id/default', authenticate, requireRole('CANDIDATE'), async (req: AuthRequest, res) => {
  const profile = await getCandidate(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })
  const cv = await prisma.cV.findUnique({ where: { id: req.params.id } })
  if (!cv || cv.candidateId !== profile.id) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'CV not found.' } })
  await prisma.$transaction([
    prisma.cV.updateMany({ where: { candidateId: profile.id }, data: { isDefault: false } }),
    prisma.cV.update({ where: { id: cv.id }, data: { isDefault: true } }),
  ])
  const updated = await prisma.cV.findUnique({ where: { id: cv.id } })
  const { filePath: _fp, ...safe } = updated as any
  res.json({ cv: safe })
})

// DELETE /api/candidates/me/cvs/:id
router.delete('/me/cvs/:id', authenticate, requireRole('CANDIDATE'), async (req: AuthRequest, res) => {
  const profile = await getCandidate(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })
  const cv = await prisma.cV.findUnique({ where: { id: req.params.id }, include: { _count: { select: { applications: true } } } })
  if (!cv || cv.candidateId !== profile.id) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'CV not found.' } })
  if (cv._count.applications > 0) {
    return res.status(409).json({ error: { code: 'CV_IN_USE', message: 'This CV is attached to an application and cannot be deleted.' } })
  }
  await prisma.cV.delete({ where: { id: cv.id } })
  // remove file from storage (driver-aware; legacy disk files handled by fallback)
  try { await storage.remove(cv.filePath) } catch { /* ignore */ }
  // if deleted default, promote most recent
  if (cv.isDefault) {
    const next = await prisma.cV.findFirst({ where: { candidateId: profile.id }, orderBy: { createdAt: 'desc' } })
    if (next) await prisma.cV.update({ where: { id: next.id }, data: { isDefault: true } })
  }
  res.json({ ok: true })
})

// GET /api/candidates/me/cvs/:id/download (owner candidate)
router.get('/me/cvs/:id/download', authenticate, requireRole('CANDIDATE', 'RECRUITER'), async (req: AuthRequest, res) => {
  const cv = await prisma.cV.findUnique({ where: { id: req.params.id }, include: { candidate: true } })
  if (!cv) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'CV not found.' } })

  if (req.user!.role === 'CANDIDATE') {
    const profile = await getCandidate(req.user!.userId)
    if (!profile || cv.candidateId !== profile.id) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not own this CV.' } })
  } else {
    // Recruiter: allowed only if there is an application using this CV for a job in their company (P10 will use this)
    const recruiter = await prisma.recruiterProfile.findUnique({ where: { userId: req.user!.userId } })
    if (!recruiter) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Forbidden.' } })
    const app = await prisma.application.findFirst({
      where: { cvId: cv.id, job: { companyId: recruiter.companyId } },
      select: { id: true },
    })
    if (!app) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not have access to this CV.' } })
  }

  if (!(await storage.exists(cv.filePath))) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'File not found.' } })
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `inline; filename="${cv.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`)
  const buffer = await storage.read(cv.filePath)
  res.send(buffer)
})

export { router as candidatesRouter }
