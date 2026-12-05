import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { authenticate, requireRole, AuthRequest } from '../middleware/auth'

const router = Router()

const companySchema = z.object({
  name: z.string().min(1, 'Company name is required.').max(200),
  description: z.string().max(5000).optional().nullable(),
  industry: z.string().max(200).optional().nullable(),
  website: z.string().url('Enter a valid URL.').max(500).optional().nullable().or(z.literal('')),
  location: z.string().max(200).optional().nullable(),
  logoUrl: z.string().url('Enter a valid URL.').max(500).optional().nullable().or(z.literal('')),
})

function formatZod(error: z.ZodError) {
  const fields: Record<string, string> = {}
  for (const i of error.errors) { const k = i.path.join('.') || 'form'; if (!fields[k]) fields[k] = i.message }
  return fields
}

async function getRecruiterCompany(userId: string) {
  const profile = await prisma.recruiterProfile.findUnique({ where: { userId }, include: { company: true } })
  return profile
}

// GET /api/companies/me
router.get('/me', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const profile = await getRecruiterCompany(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })
  res.json({ company: profile.company })
})

// PATCH /api/companies/me
router.patch('/me', authenticate, requireRole('RECRUITER'), async (req: AuthRequest, res) => {
  const parse = companySchema.partial().safeParse(req.body)
  if (!parse.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input', fields: formatZod(parse.error) } })

  const profile = await getRecruiterCompany(req.user!.userId)
  if (!profile) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recruiter profile not found.' } })

  const data = parse.data
  const update: any = {}
  if (data.name !== undefined) update.name = data.name
  if (data.description !== undefined) update.description = data.description || null
  if (data.industry !== undefined) update.industry = data.industry || null
  if (data.website !== undefined) update.website = data.website || null
  if (data.location !== undefined) update.location = data.location || null
  if (data.logoUrl !== undefined) update.logoUrl = data.logoUrl || null

  const company = await prisma.company.update({ where: { id: profile.companyId }, data: update })
  res.json({ company })
})

export { router as companyRouter }
