import { Router } from 'express'
import { prisma } from '../lib/prisma'
import { authenticate, requireRole, AuthRequest } from '../middleware/auth'

const router = Router()

// GET /api/dashboard/recruiter - aggregate counts scoped to recruiter's company
router.get('/recruiter', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const recruiter = await prisma.recruiterProfile.findUnique({ where: { userId: req.user!.userId }, select: { companyId: true } })
  if (!recruiter) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  const companyId = recruiter.companyId

  const [totalApplications, awaitingReview, underReview, shortlisted, interviews, activeJobs, recent] = await Promise.all([
    prisma.application.count({ where: { job: { companyId } } }),
    prisma.application.count({ where: { job: { companyId }, status: 'APPLIED' } }),
    prisma.application.count({ where: { job: { companyId }, status: 'UNDER_REVIEW' } }),
    prisma.application.count({ where: { job: { companyId }, status: 'SHORTLISTED' } }),
    prisma.application.count({ where: { job: { companyId }, status: 'INTERVIEW' } }),
    prisma.job.count({ where: { companyId, status: 'PUBLISHED' } }),
    prisma.application.findMany({
      where: { job: { companyId } },
      include: { candidate: { select: { name: true } }, job: { select: { id: true, title: true } } },
      orderBy: { appliedAt: 'desc' },
      take: 5,
    }),
  ])

  res.json({
    counts: {
      totalApplications,
      awaitingReview,
      underReview,
      shortlisted,
      interviews,
      activeJobs,
    },
    recentApplications: recent.map((a) => ({
      id: a.id,
      reference: a.reference,
      status: a.status,
      appliedAt: a.appliedAt,
      candidate: { name: a.candidate.name },
      job: { id: a.job.id, title: a.job.title },
    })),
  })
})

// GET /api/dashboard/candidate - aggregate counts scoped to candidate
router.get('/candidate', authenticate, requireRole('CANDIDATE'), async (req: AuthRequest, res) => {
  const candidate = await prisma.candidateProfile.findUnique({ where: { userId: req.user!.userId }, select: { id: true } })
  if (!candidate) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Candidate profile not found.' } })

  const [total, applied, underReview, shortlisted, interviews, hired, rejected] = await Promise.all([
    prisma.application.count({ where: { candidateId: candidate.id } }),
    prisma.application.count({ where: { candidateId: candidate.id, status: 'APPLIED' } }),
    prisma.application.count({ where: { candidateId: candidate.id, status: 'UNDER_REVIEW' } }),
    prisma.application.count({ where: { candidateId: candidate.id, status: 'SHORTLISTED' } }),
    prisma.application.count({ where: { candidateId: candidate.id, status: 'INTERVIEW' } }),
    prisma.application.count({ where: { candidateId: candidate.id, status: 'HIRED' } }),
    prisma.application.count({ where: { candidateId: candidate.id, status: 'REJECTED' } }),
  ])

  res.json({
    counts: { total, applied, underReview, shortlisted, interviews, hired, rejected },
  })
})

export { router as dashboardRouter }
