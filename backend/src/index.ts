import fs from 'fs'
import path from 'path'

// Load .env if present (no-op when vars already set). Keeps local dev simple without adding deps.
try {
  const envPath = path.resolve(process.cwd(), '.env')
  if (fs.existsSync(envPath)) {
    // @ts-ignore Node 20+ API
    if (typeof (process as any).loadEnvFile === 'function') {
      // @ts-ignore
      process.loadEnvFile(envPath)
    } else {
      const raw = fs.readFileSync(envPath, 'utf8')
      for (const line of raw.split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
        if (!m || process.env[m[1]] !== undefined) continue
        let v = m[2]
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
        process.env[m[1]] = v
      }
    }
  }
} catch {
  // ignore; env may be provided by the runtime
}

import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'

// Patch Express to catch async errors in route handlers
import 'express-async-errors'

import { errorHandler } from './middleware/errorHandler'
import { notFound } from './middleware/notFound'
import { healthRouter } from './routes/health'
import { authRouter } from './routes/auth'
import { companyRouter } from './routes/companies'
import { jobsRouter } from './routes/jobs'
import { candidatesRouter } from './routes/candidates'
import { applicationsRouter } from './routes/applications'
import { dashboardRouter } from './routes/dashboard'
import { recruitersRouter } from './routes/recruiters'
import { authRateLimiter, registerRateLimiter } from './middleware/rateLimiter'
import { validateAiConfigForStartup } from './lib/aiConfig'
import { logEmailStartupDiagnostics, validateEmailConfigForStartup } from './lib/email'
import { getTrustProxyHops, isIpDebugEnabled } from './lib/rateLimitConfig'
import { debugRouter } from './routes/debug'
import { getCorsOrigins, isLocalhostUrl, normalizeBaseUrl, parseOriginList } from './lib/publicUrl'

validateAiConfigForStartup()
// Log the effective email setup first: if validation fails, the log still
// shows which driver is active (no secrets, sender domain only).
logEmailStartupDiagnostics()
validateEmailConfigForStartup()
validateProductionEnv()

const app = express()
const PORT = process.env.PORT || 4000

// Trust proxy hops (needed for secure cookies + real client IP behind
// Vercel rewrite -> Render proxy). Default 2; override TRUST_PROXY_HOPS.
app.set('trust proxy', getTrustProxyHops())

// Security headers
app.use(helmet())

// CORS — strict allowlist. CORS_ORIGIN may be a comma-separated list; each
// value is normalized (whitespace trimmed, trailing slashes removed). Outside
// production, an unset CORS_ORIGIN falls back to http://localhost:3000 only.
app.use(
  cors({
    origin: getCorsOrigins(),
    credentials: true,
  })
)

app.use(express.json())
app.use(express.urlencoded({ extended: true }))
app.use(cookieParser())

// Diagnostic IP endpoint: ONLY when ENABLE_IP_DEBUG=true (default off).
if (isIpDebugEnabled()) {
  app.use('/api/debug', debugRouter)
}

// Routes
app.use('/health', healthRouter)
app.use('/api/auth/login', authRateLimiter)
app.use('/api/auth/candidate/register', registerRateLimiter)
app.use('/api/auth', authRouter)
app.use('/api/recruiters', recruitersRouter)
app.use('/api/companies', companyRouter)
app.use('/api/jobs', jobsRouter)
app.use('/api/candidates', candidatesRouter)
app.use('/api/applications', applicationsRouter)
app.use('/api/dashboard', dashboardRouter)

// Placeholder root
app.get('/', (_req, res) => {
  res.json({ name: 'hireflow-api', version: '0.1.0', status: 'ok' })
})

// 404
app.use(notFound)

// Error handler (must be last)
app.use(errorHandler)

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`HireFlow backend listening on http://localhost:${PORT}`)
})

export default app

/**
 * Validate required production environment variables at startup.
 * Fails fast with clear messages and never prints secret values.
 */
function validateProductionEnv(): void {
  if ((process.env.NODE_ENV || '').toLowerCase() !== 'production') return

  const required: Array<{ name: string; value: string | undefined; minLength?: number }> = [
    { name: 'DATABASE_URL', value: process.env.DATABASE_URL },
    { name: 'DIRECT_URL', value: process.env.DIRECT_URL },
    { name: 'JWT_SECRET', value: process.env.JWT_SECRET, minLength: 16 },
    { name: 'INTERNAL_API_KEY', value: process.env.INTERNAL_API_KEY, minLength: 16 },
    { name: 'AI_SERVICE_URL', value: process.env.AI_SERVICE_URL },
    { name: 'CORS_ORIGIN', value: process.env.CORS_ORIGIN },
    { name: 'EMAIL_DRIVER', value: process.env.EMAIL_DRIVER },
    { name: 'EMAIL_FROM', value: process.env.EMAIL_FROM },
  ]

  const missing: string[] = []
  const tooShort: string[] = []

  for (const { name, value, minLength } of required) {
    if (!value) {
      missing.push(name)
    } else if (minLength && value.length < minLength) {
      tooShort.push(name)
    }
  }

  if (missing.length) {
    throw new Error(
      `Missing required production env vars: ${missing.join(', ')}. Set them before starting the backend.`
    )
  }
  if (tooShort.length) {
    throw new Error(
      `Production env vars too short (min length required): ${tooShort.join(', ')}. Use stronger secrets.`
    )
  }

  // Never use localhost URLs in production.
  const localhostUrlPattern = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i
  if (process.env.AI_SERVICE_URL && localhostUrlPattern.test(process.env.AI_SERVICE_URL)) {
    throw new Error('AI_SERVICE_URL must not point at localhost/127.0.0.1 in production.')
  }

  // CORS_ORIGIN may be a comma-separated list; every entry must be a valid
  // http(s) origin and none may point at localhost. Messages never echo values.
  const corsOrigins = parseOriginList(process.env.CORS_ORIGIN)
  if (corsOrigins.length === 0) {
    throw new Error('CORS_ORIGIN must be a valid http(s) origin (comma-separated list allowed).')
  }
  if (corsOrigins.some((origin) => isLocalhostUrl(origin))) {
    throw new Error('CORS_ORIGIN must not point at localhost in production.')
  }

  const appUrl = normalizeBaseUrl(process.env.NEXT_PUBLIC_APP_URL)
  if (appUrl && isLocalhostUrl(appUrl)) {
    throw new Error('NEXT_PUBLIC_APP_URL must not point at localhost in production.')
  }
  const frontendUrl = normalizeBaseUrl(process.env.FRONTEND_URL)
  if (frontendUrl && isLocalhostUrl(frontendUrl)) {
    throw new Error('FRONTEND_URL must not point at localhost in production.')
  }
}
