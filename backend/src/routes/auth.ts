import { Router } from 'express'
import { z } from 'zod'
import { UserRole } from '@prisma/client'
import { authenticate, requireRole, AuthRequest } from '../middleware/auth'
import {
  hashPassword,
  comparePassword,
  signToken,
} from '../lib/auth'
import { generateTemporaryPassword } from '../lib/password'
import { checkCandidateStartRateLimit } from '../lib/rateLimitCandidateStart'
import {
  createPasswordResetToken,
  resetPasswordWithToken,
  cleanupExpiredResetTokens,
} from '../lib/password'
import { emailSender, candidateAccountTemplate, passwordResetTemplate, logEmailFailure } from '../lib/email'
import { prisma } from '../lib/prisma'
import { resolvePortalUrl } from '../lib/publicUrl'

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

const loginSchema = z.object({
  email: z.string().email('Invalid email address.'),
  password: z.string().min(1, 'Password is required.'),
  expectedRole: z.enum([UserRole.CANDIDATE, UserRole.RECRUITER]).optional(),
})

const forgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address.'),
})

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
})

const candidateStartSchema = z.object({
  email: z.string().trim().email('Invalid email address.'),
})

// Candidate self-registration. The role is intentionally NOT part of the
// payload: every account created here is a CANDIDATE. Unknown keys (e.g. a
// client-supplied role) are stripped by Zod, so a caller can never create a
// recruiter (or any privileged) account through this endpoint.
const candidateRegisterSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(100, 'Full name is too long.'),
    email: z.string().trim().toLowerCase().email('Invalid email address.'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128, 'Password is too long.'),
    confirmPassword: z.string().min(1, 'Please confirm your password.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  })

// Rate limit keys for candidate start and recruiter request-access
function ipKey(req: any): string {
  return req.ip ?? req.connection?.remoteAddress ?? 'unknown'
}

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
        passwordIsTemporary: user.passwordIsTemporary,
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

// ---------- POST /api/auth/candidate/register ----------
//
// Candidate self-registration with a password chosen by the applicant.
// Existing architecture is reused: bcrypt hashing (lib/auth), Prisma models
// User + CandidateProfile, Zod validation and the standard error envelope.
// Email verification is not implemented anywhere in HireFlow, so no email is
// sent here: the account is immediately usable and the client redirects to
// the candidate login page.
router.post('/candidate/register', async (req, res) => {
  const parse = candidateRegisterSchema.safeParse(req.body)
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

  const { name, email, password } = parse.data

  try {
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    })
    if (existingUser) {
      res.status(409).json({
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account already exists with this email.',
          fields: { email: 'An account already exists with this email.' },
        },
      })
      return
    }

    const passwordHash = await hashPassword(password)

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          password: passwordHash,
          role: UserRole.CANDIDATE,
          passwordIsTemporary: false,
        },
        select: { id: true, email: true, role: true },
      })
      await tx.candidateProfile.create({
        data: { userId: created.id, name },
      })
      return created
    })

    // No session cookie: the candidate signs in on the login page with the
    // password they just chose. The response never contains the password or
    // its hash.
    res.status(201).json({
      user: { id: user.id, email: user.email, role: user.role, name },
    })
  } catch (err: any) {
    const target: string[] = Array.isArray(err?.meta?.target) ? err.meta.target : []
    // Unique-constraint race: another request created the same email between
    // the lookup above and this insert.
    if (err?.code === 'P2002' && target.includes('email')) {
      res.status(409).json({
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account already exists with this email.',
          fields: { email: 'An account already exists with this email.' },
        },
      })
      return
    }
    // Never log request bodies, passwords or hashes; the Prisma code is enough
    // to diagnose an unexpected failure.
    // eslint-disable-next-line no-console
    console.error('Candidate register error:', err?.code ?? 'unknown')
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Registration failed.' },
    })
  }
})

// ---------- POST /api/auth/forgot-password ----------

router.post('/forgot-password', async (req, res) => {
  const parse = forgotPasswordSchema.safeParse(req.body)
  if (!parse.success) {
    // Neutral response even on validation error
    res.status(200).json({ status: 'OK' })
    return
  }

  const { email } = parse.data

  try {
    const user = await prisma.user.findUnique({ where: { email } })

    if (user) {
      try {
        const { token } = await createPasswordResetToken(prisma, user.id)
        const candidate = await prisma.candidateProfile.findUnique({
          where: { userId: user.id },
          select: { name: true },
        })
        const recruiter = await prisma.recruiterProfile.findUnique({
          where: { userId: user.id },
          select: { name: true },
        })
        const name = candidate?.name ?? recruiter?.name ?? 'there'

        const portalUrl = resolvePortalUrl()
        const resetUrl = `${portalUrl}/reset-password?token=${token}`

        const emailMsg = passwordResetTemplate({
          name,
          email,
          resetUrl,
          locale: 'en',
        })

        const sendResult = await emailSender().send(emailMsg)
        if (!sendResult.ok) {
          logEmailFailure('password reset', sendResult.error)
          // Email failure: invalidate the token we just created
          await prisma.passwordResetToken.updateMany({
            where: { userId: user.id, used: false },
            data: { used: true },
          })
          res.status(503).json({
            error: { code: 'EMAIL_UNAVAILABLE', message: 'Email temporarily unavailable.' },
          })
          return
        }
      } catch (err) {
        // If token creation or email send fails, neutral response.
        logEmailFailure('password reset', err)
        res.status(200).json({ status: 'OK' })
        return
      }
    }

    // Always neutral: account may or may not exist
    res.status(200).json({ status: 'OK' })
  } catch (err) {
    // Never leak whether the account exists
    res.status(200).json({ status: 'OK' })
  }
})

// ---------- POST /api/auth/reset-password ----------

const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
})

router.post('/reset-password', async (req, res) => {
  const parse = resetPasswordSchema.safeParse(req.body)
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

  const { token, password } = parse.data

  try {
    const passwordHash = await hashPassword(password)

    // Atomic single-use consumption + password update + sibling invalidation.
    const consumed = await resetPasswordWithToken(prisma, token, passwordHash)
    if (!consumed) {
      res.status(400).json({
        error: { code: 'INVALID_TOKEN', message: 'Invalid or expired reset token.' },
      })
      return
    }

    res.json({ message: 'Password reset successful.' })
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Reset password error:', err)
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Password reset failed.' },
    })
  }
})

// ---------- POST /api/auth/change-password ----------

router.post('/change-password', authenticate, async (req: AuthRequest, res) => {
  const parse = changePasswordSchema.safeParse(req.body)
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

  const { currentPassword, newPassword } = parse.data
  const userId = req.user!.userId

  try {
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'User not found.' },
      })
      return
    }

    const passwordValid = await comparePassword(currentPassword, user.password)
    if (!passwordValid) {
      res.status(401).json({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid current password.',
        },
      })
      return
    }

    const passwordHash = await hashPassword(newPassword)

    await prisma.user.update({
      where: { id: userId },
      data: {
        password: passwordHash,
        passwordIsTemporary: false,
      },
    })

    // Invalidate any unused reset tokens for this user
    await prisma.passwordResetToken.updateMany({
      where: { userId, used: false },
      data: { used: true },
    })

    res.json({ message: 'Password changed successfully.' })
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Change password error:', err)
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Password change failed.' },
    })
  }
})

// ---------- POST /api/auth/candidate/start ----------

router.post('/candidate/start', async (req, res) => {
  const parse = candidateStartSchema.safeParse(req.body)
  if (!parse.success) {
    // Always neutral response
    res.status(200).json({ status: 'PASSWORD_REQUIRED' })
    return
  }

  const { email } = parse.data

  // Per-email hourly rate limit (default 3/hr), checked atomically before any awaits.
  const candidateRateLimit = checkCandidateStartRateLimit(email)
  if (!candidateRateLimit.ok) {
    if (candidateRateLimit.retryAfter !== undefined) {
      res.setHeader('Retry-After', String(candidateRateLimit.retryAfter))
    }
    res.status(429).json({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many requests, please try again later.',
        retryAfter: candidateRateLimit.retryAfter,
      },
    })
    return
  }

  try {
    const existingUser = await prisma.user.findUnique({ where: { email } })

    if (!existingUser) {
      // Create a new candidate account with a generated temporary password
      const temporaryPassword = generateTemporaryPassword()
      const passwordHash = await hashPassword(temporaryPassword)

      let userId: string
      try {
        const result = await prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              email,
              password: passwordHash,
              role: UserRole.CANDIDATE,
              passwordIsTemporary: true,
            },
          })
          await tx.candidateProfile.create({
            data: {
              userId: user.id,
              name: email.split('@')[0],
            },
          })
          return { userId: user.id }
        })
        userId = result.userId
      } catch (err) {
        res.status(500).json({
          error: { code: 'INTERNAL_SERVER_ERROR', message: 'Account creation failed.' },
        })
        return
      }

      // Send the temporary password by email
      try {
        const portalUrl = resolvePortalUrl()
        const emailMsg = candidateAccountTemplate({
          name: email.split('@')[0],
          email,
          temporaryPassword,
          portalUrl,
          locale: 'en',
        })

        const sendResult = await emailSender().send(emailMsg)
        if (!sendResult.ok) {
          logEmailFailure('candidate account', sendResult.error)
          // Email failure: delete the just-created account
          await prisma.user.delete({ where: { id: userId } })
          await prisma.candidateProfile.deleteMany({ where: { userId } })
          res.status(503).json({
            error: { code: 'EMAIL_UNAVAILABLE', message: 'Email temporarily unavailable.' },
          })
          return
        }
      } catch (err) {
        logEmailFailure('candidate account', err)
        // Email send threw: delete the account
        try {
          await prisma.user.delete({ where: { id: userId } })
          await prisma.candidateProfile.deleteMany({ where: { userId } })
        } catch { /* ignore */ }
        res.status(503).json({
          error: { code: 'EMAIL_UNAVAILABLE', message: 'Email temporarily unavailable.' },
        })
        return
      }
    } else {
      // Account exists: send nothing. If they have a temporary password and
      // haven't changed it, they need to use the emailed one or reset.
      // Neutral response either way.
    }

    // Always return the same neutral response
    res.status(200).json({ status: 'PASSWORD_REQUIRED' })
  } catch (err) {
    // Never leak whether the account exists
    res.status(200).json({ status: 'PASSWORD_REQUIRED' })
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
        passwordIsTemporary: true,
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
