import { Router } from 'express'
import { z } from 'zod'
import { UserRole } from '@prisma/client'
import { hashPassword } from '../lib/auth'
import { generateTemporaryPassword } from '../lib/password'
import { emailSender, logEmailFailure, recruiterAccessTemplate, validateEmailConfigForStartup } from '../lib/email'
import { prisma } from '../lib/prisma'
import { getClientIp, getRecruiterRateLimit } from '../lib/rateLimitConfig'
import { resolvePortalUrl } from '../lib/publicUrl'

const router = Router()

function formatZodErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const issue of error.errors) {
    const key = issue.path.join('.') || 'form'
    if (!fields[key]) fields[key] = issue.message
  }
  return fields
}

const requestAccessSchema = z.object({
  companyName: z.string().trim().min(1, 'Company name is required.').max(200),
  companyEmail: z.string().trim().toLowerCase().email('Invalid email address.'),
  ice: z.string().trim().regex(/^\d{15}$/, 'ICE must be exactly 15 digits.'),
  contactName: z.string().trim().min(1, 'Contact name is required.').max(100),
})

function isFreeEmailDomain(email: string): boolean {
  const freeDomains = [
    'gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com',
    'aol.com', 'protonmail.com', 'icloud.com', 'mail.com', 'gmx.com',
  ]
  const domain = email.split('@')[1]?.toLowerCase()
  return domain ? freeDomains.includes(domain) : false
}

function getRateLimitKey(req: any, suffix: string): string {
  return `${getClientIp(req)}:${suffix}`
}

// In-memory rate limit counters (per IP and per email) for request-access.
// Reset on process restart; acceptable for MVP.
const requestAccessIpCounters = new Map<string, { count: number; resetAt: number }>()
const requestAccessEmailCounters = new Map<string, { count: number; resetAt: number }>()

export const REQUEST_ACCESS_WINDOW_MS = 60 * 60 * 1000 // 1 hour (default; see rateLimitConfig)
export const REQUEST_ACCESS_MAX = 5 // default per dimension (IP and email separately)

/** Reset rate limit counters (test only). */
export function resetRequestAccessRateLimits(): void {
  requestAccessIpCounters.clear()
  requestAccessEmailCounters.clear()
}

export function checkRateLimit(req: any, email: string, now: number = Date.now()): { ok: boolean; retryAfter?: number } {
  const { windowMs, maxPerIp, maxPerEmail } = getRecruiterRateLimit()

  const ipKey = getRateLimitKey(req, 'ip')
  const ipEntry = requestAccessIpCounters.get(ipKey)
  if (ipEntry && now < ipEntry.resetAt) {
    if (ipEntry.count >= maxPerIp) {
      return { ok: false, retryAfter: Math.max(1, Math.ceil((ipEntry.resetAt - now) / 1000)) }
    }
    ipEntry.count += 1
  } else {
    requestAccessIpCounters.set(ipKey, { count: 1, resetAt: now + windowMs })
  }

  const emailKey = email.trim().toLowerCase()
  const emailEntry = requestAccessEmailCounters.get(emailKey)
  if (emailEntry && now < emailEntry.resetAt) {
    if (emailEntry.count >= maxPerEmail) {
      return { ok: false, retryAfter: Math.max(1, Math.ceil((emailEntry.resetAt - now) / 1000)) }
    }
    emailEntry.count += 1
  } else {
    requestAccessEmailCounters.set(emailKey, { count: 1, resetAt: now + windowMs })
  }

  return { ok: true }
}

// ---------- POST /api/recruiters/request-access ----------

router.post('/request-access', async (req, res) => {
  const parse = requestAccessSchema.safeParse(req.body)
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

  const { companyName, companyEmail, ice, contactName } = parse.data

  // Optional: block free email domains
  if (process.env.BLOCK_FREE_EMAIL_DOMAINS === 'true' && isFreeEmailDomain(companyEmail)) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'A company email address is required.',
        fields: { companyEmail: 'Please use a company domain email address.' },
      },
    })
    return
  }

  // Rate limit per IP and per email
  const rateLimit = checkRateLimit(req, companyEmail)
  if (!rateLimit.ok) {
    if (rateLimit.retryAfter !== undefined) {
      res.setHeader('Retry-After', String(rateLimit.retryAfter))
    }
    res.status(429).json({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many requests, please try again later.',
        retryAfter: rateLimit.retryAfter,
      },
    })
    return
  }

  try {
    // Check for duplicate ICE or email (neutral: no leak about which one)
    const existingCompany = await prisma.company.findFirst({
      where: {
        OR: [
          { ice },
          { email: companyEmail },
        ],
      },
      select: { id: true },
    })

    if (existingCompany) {
      // Neutral response: no information about which field is duplicated
      res.status(200).json({
        status: 'REQUEST_RECEIVED',
        message: 'If the details are valid, login details were sent to the company email.',
      })
      return
    }

    // An email can only belong to ONE account (candidate OR recruiter).
    // If a user already exists with this email (e.g. a candidate account),
    // creating the recruiter would fail silently — tell the visitor clearly.
    const existingUser = await prisma.user.findUnique({
      where: { email: companyEmail },
      select: { id: true },
    })
    if (existingUser) {
      res.status(409).json({
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account already exists with this email. Use a different company email, or sign in through your existing portal.',
          fields: { companyEmail: 'An account already exists with this email.' },
        },
      })
      return
    }

    const temporaryPassword = generateTemporaryPassword()
    const passwordHash = await hashPassword(temporaryPassword)

    const baseSlug = companyName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'company'

    const uniquifySlug = async (): Promise<string> => {
      let slug = baseSlug
      let n = 2
      while (await prisma.company.findUnique({ where: { slug }, select: { id: true } })) {
        slug = `${baseSlug}-${n}`
        n += 1
      }
      return slug
    }

    const neutralReceived = () =>
      res.status(200).json({
        status: 'REQUEST_RECEIVED',
        message: 'If the details are valid, login details were sent to the company email.',
      })

    let userId: string | null = null
    for (let attempt = 0; attempt < 5 && !userId; attempt++) {
      try {
        const companySlug = await uniquifySlug()
        const result = await prisma.$transaction(async (tx) => {
          const company = await tx.company.create({
            data: {
              name: companyName,
              slug: companySlug,
              ice,
              email: companyEmail,
            },
          })
          const user = await tx.user.create({
            data: {
              email: companyEmail,
              password: passwordHash,
              role: UserRole.RECRUITER,
              passwordIsTemporary: true,
            },
          })
          await tx.recruiterProfile.create({
            data: {
              userId: user.id,
              companyId: company.id,
              name: contactName,
            },
          })
          return { userId: user.id }
        })
        userId = result.userId
      } catch (err: any) {
        const target: string[] = Array.isArray(err?.meta?.target) ? err.meta.target : []
        // Server-side diagnostic only (code + field names, never values/passwords)
        console.error('Request access create failed:', err?.code ?? 'unknown', target.join(','))
        if (err?.code === 'P2002' && target.includes('slug') && attempt < 4) {
          continue // slug race: retry with a fresh uniquified slug
        }
        if (err?.code === 'P2002' && target.includes('email')) {
          // Race: a competing company was created -> neutral; otherwise the
          // email belongs to an existing user account -> clear 409.
          const racedCompany = await prisma.company.findUnique({ where: { email: companyEmail }, select: { id: true } }).catch(() => null)
          if (racedCompany) { neutralReceived(); return }
          res.status(409).json({
            error: {
              code: 'EMAIL_ALREADY_EXISTS',
              message: 'An account already exists with this email. Use a different company email, or sign in through your existing portal.',
              fields: { companyEmail: 'An account already exists with this email.' },
            },
          })
          return
        }
        // ICE race / other conflicts: neutral by design
        neutralReceived()
        return
      }
    }
    if (!userId) { neutralReceived(); return }

    // Send the temporary password by email
    try {
      const portalUrl = resolvePortalUrl()
      const emailMsg = recruiterAccessTemplate({
        name: contactName,
        company: companyName,
        ice,
        email: companyEmail,
        temporaryPassword,
        portalUrl,
        locale: 'en',
      })

      const sendResult = await emailSender().send(emailMsg)
      if (!sendResult.ok) {
        logEmailFailure('recruiter request-access', sendResult.error)
        // Email failure: roll back - delete the user and company
        await prisma.user.delete({ where: { id: userId } }).catch(() => { /* ignore */ })
        await prisma.recruiterProfile.deleteMany({ where: { userId } }).catch(() => { /* ignore */ })
        await prisma.company.delete({ where: { ice } }).catch(() => { /* ignore */ })
        res.status(503).json({
          error: { code: 'EMAIL_UNAVAILABLE', message: 'Email temporarily unavailable.' },
        })
        return
      }
    } catch (err) {
      logEmailFailure('recruiter request-access', err)
      // Email send threw: roll back
      try {
        await prisma.user.delete({ where: { id: userId } }).catch(() => { /* ignore */ })
        await prisma.recruiterProfile.deleteMany({ where: { userId } }).catch(() => { /* ignore */ })
        await prisma.company.delete({ where: { ice } }).catch(() => { /* ignore */ })
      } catch { /* ignore */ }
      res.status(503).json({
        error: { code: 'EMAIL_UNAVAILABLE', message: 'Email temporarily unavailable.' },
      })
      return
    }

    // Neutral response: no password in the HTTP body
    res.status(200).json({
      status: 'REQUEST_RECEIVED',
      message: 'If the details are valid, login details were sent to the company email.',
    })
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Request access error:', err)
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Request failed.' },
    })
  }
})

export { router as recruitersRouter }
