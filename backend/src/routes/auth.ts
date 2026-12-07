import { Router } from 'express'
import { z } from 'zod'
import { UserRole } from '@prisma/client'
import { authenticate, requireRole, AuthRequest } from '../middleware/auth'
import { assertOwnership } from '../middleware/ownership'
import {
  hashPassword,
  comparePassword,
  signToken,
} from '../lib/auth'
import { prisma } from '../lib/prisma'

const router = Router()

const COOKIE_OPTIONS = {
  httpOnly: true,
  // Secure only in production over HTTPS. Allow COOKIE_SECURE=false for local
  // production-mode verification over plain HTTP.
  secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
} as const

function formatZodErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const issue of error.errors) {
    const key = issue.path.join('.') || 'form'
    if (!fields[key]) fields[key] = issue.message
  }
  return fields
}

// ---------- Zod schemas ----------

const registerSchema = z.object({
  email: z.string().email('Invalid email address.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
  role: z.enum([UserRole.CANDIDATE, UserRole.RECRUITER]),
  name: z.string().min(1, 'Name is required.').trim().max(100),
  companyName: z.string().trim().max(200).optional(),
})

const loginSchema = z.object({
  email: z.string().email('Invalid email address.'),
  password: z.string().min(1, 'Password is required.'),
  expectedRole: z.enum([UserRole.CANDIDATE, UserRole.RECRUITER]).optional(),
})

// ---------- POST /api/auth/register ----------

router.post('/register', async (req, res) => {
  const parse = registerSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid input',
        fields: formatZodErrors(parse.error),
      },
    })
    return
  }

  const { email, password, role, name, companyName } = parse.data

  try {
    const existingUser = await prisma.user.findUnique({ where: { email } })
    if (existingUser) {
      res.status(409).json({
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account with this email already exists.',
          fields: { email: 'An account with this email already exists.' },
        },
      })
      return
    }

    const passwordHash = await hashPassword(password)

    let userId: string

    if (role === UserRole.RECRUITER) {
      const companySlug = companyName
        ? companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
        : email.split('@')[0]

      let slug = companySlug || 'company'
      let counter = 1
      while (await prisma.company.findUnique({ where: { slug } })) {
        slug = `${companySlug || 'company'}-${counter}`
        counter += 1
      }

      const result = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            password: passwordHash,
            role: UserRole.RECRUITER,
          },
        })
        const company = await tx.company.create({
          data: {
            name: companyName || email.split('@')[0],
            slug,
          },
        })
        await tx.recruiterProfile.create({
          data: {
            userId: user.id,
            companyId: company.id,
            name,
          },
        })
        return { userId: user.id }
      })
      userId = result.userId
    } else {
      const result = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            password: passwordHash,
            role: UserRole.CANDIDATE,
          },
        })
        await tx.candidateProfile.create({
          data: {
            userId: user.id,
            name,
          },
        })
        return { userId: user.id }
      })
      userId = result.userId
    }

    const token = signToken({
      userId,
      email,
      role,
    })

    res.cookie('token', token, COOKIE_OPTIONS)

    res.status(201).json({
      user: {
        id: userId,
        email,
        role,
        name,
        ...(role === UserRole.RECRUITER && { companyName: companyName || email.split('@')[0] }),
      },
    })
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Register error:', err)
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Registration failed.' },
    })
  }
})

// ---------- POST /api/auth/login ----------

router.post('/login', async (req, res) => {
  const parse = loginSchema.safeParse(req.body)
  if (!parse.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid input',
        fields: formatZodErrors(parse.error),
      },
    })
    return
  }

  const { email, password, expectedRole } = parse.data

  try {
    const user = await prisma.user.findUnique({ where: { email } })

    // Always run bcrypt.compare (even if user not found) to prevent timing
    // attacks that reveal whether an email exists.
    const expectedHash = user?.password ?? (await hashPassword('dummy-password'))
    const passwordValid = user ? await comparePassword(password, expectedHash) : false

    if (!user || !passwordValid) {
      res.status(401).json({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
        },
      })
      return
    }

    // Only AFTER credentials are verified: if the caller specified a portal,
    // reject a role mismatch with a neutral message and NO session cookie.
    if (expectedRole && user.role !== expectedRole) {
      res.status(403).json({
        error: {
          code: 'WRONG_PORTAL',
          message: 'This account cannot sign in here. Please use the correct portal.',
        },
      })
      return
    }

    const token = signToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    })

    res.cookie('token', token, COOKIE_OPTIONS)

    let profileName: string | null = null
    let companyName: string | null = null

    if (user.role === UserRole.CANDIDATE) {
      const profile = await prisma.candidateProfile.findUnique({
        where: { userId: user.id },
        select: { name: true },
      })
      profileName = profile?.name ?? null
    } else {
      const profile = await prisma.recruiterProfile.findUnique({
        where: { userId: user.id },
        include: { company: { select: { name: true } } },
      })
      profileName = profile?.name ?? null
      companyName = profile?.company?.name ?? null
    }

    res.json({
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        name: profileName,
        ...(companyName && { companyName }),
      },
    })
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Login error:', err)
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Login failed.' },
    })
  }
})

// ---------- POST /api/auth/logout ----------

router.post('/logout', (_req, res) => {
  res.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
    sameSite: 'lax',
    path: '/',
  })
  res.json({ message: 'Logged out.' })
})

// ---------- GET /api/auth/me ----------

router.get('/me', authenticate, async (req: AuthRequest, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
      },
    })

    if (!user) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'User not found.' },
      })
      return
    }

    let profile: Record<string, unknown> | null = null

    if (user.role === UserRole.CANDIDATE) {
      const p = await prisma.candidateProfile.findUnique({
        where: { userId: user.id },
        select: { name: true, headline: true, location: true, skills: true },
      })
      profile = p ?? null
    } else {
      const p = await prisma.recruiterProfile.findUnique({
        where: { userId: user.id },
        include: { company: { select: { name: true, slug: true } } },
      })
      profile = p ?? null
    }

    res.json({ user: { ...user, profile } })
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Me error:', err)
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to load user.' },
    })
  }
})

export { router as authRouter }
