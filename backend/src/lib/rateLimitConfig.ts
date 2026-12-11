/**
 * Central runtime configuration for proxy trust and rate limits.
 *
 * All values are env-configurable with documented defaults that preserve the
 * previous behaviour. Env changes for `express-rate-limit` limiters
 * (windowMs/max) take effect on process restart (Render redeploy); the
 * in-memory candidate/recruiter checkers read env on every check.
 *
 * TRUST_PROXY_HOPS: number of trusted proxy hops in front of Express.
 * Chain in production is client -> Vercel rewrite -> Render proxy -> Express,
 * so the sensible default is 2. Verify with GET /api/debug/ip (see
 * ENABLE_IP_DEBUG) from two different networks before trusting a different
 * value: TRUST_PROXY_HOPS should match the number of X-Forwarded-For entries
 * your edge proxies append.
 */

export function parsePositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number(raw)
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return fallback
  return n
}

export function getTrustProxyHops(): number {
  const raw = process.env.TRUST_PROXY_HOPS
  if (raw === undefined || raw.trim() === '') return 2
  const n = Number(raw)
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) return 2
  return n
}

/** Real client IP as resolved by Express from the trusted proxy chain. */
export function getClientIp(req: any): string {
  return req?.ip ?? req?.socket?.remoteAddress ?? 'unknown'
}

const isDevOrTest =
  process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test' || !process.env.NODE_ENV

export function getAuthRateLimit(): { windowMs: number; max: number } {
  return {
    windowMs: parsePositiveIntEnv('AUTH_RATE_LIMIT_WINDOW_MS', isDevOrTest ? 60 * 1000 : 15 * 60 * 1000),
    max: parsePositiveIntEnv('AUTH_RATE_LIMIT_MAX', isDevOrTest ? 100 : 5),
  }
}

export function getAnalyzeRateLimit(): { windowMs: number; max: number } {
  return {
    windowMs: parsePositiveIntEnv('ANALYZE_RATE_LIMIT_WINDOW_MS', isDevOrTest ? 60 * 1000 : 15 * 60 * 1000),
    max: parsePositiveIntEnv('ANALYZE_RATE_LIMIT_MAX', isDevOrTest ? 50 : 10),
  }
}

export function getCandidateStartRateLimit(): { windowMs: number; max: number } {
  return {
    windowMs: parsePositiveIntEnv('CANDIDATE_START_RATE_LIMIT_WINDOW_MS', 60 * 60 * 1000),
    max: parsePositiveIntEnv('CANDIDATE_START_RATE_LIMIT_MAX', 3),
  }
}

export function getRecruiterRateLimit(): { windowMs: number; maxPerIp: number; maxPerEmail: number } {
  return {
    windowMs: parsePositiveIntEnv('RECRUITER_REQUEST_ACCESS_RATE_LIMIT_WINDOW_MS', 60 * 60 * 1000),
    maxPerIp: parsePositiveIntEnv('RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_IP', 5),
    maxPerEmail: parsePositiveIntEnv('RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_EMAIL', 5),
  }
}

/** Debug IP endpoint is off unless explicitly enabled. */
export function isIpDebugEnabled(): boolean {
  return process.env.ENABLE_IP_DEBUG === 'true'
}

/** Count X-Forwarded-For entries without exposing their values. */
export function countForwardedForEntries(req: any): number {
  const header = req?.headers?.['x-forwarded-for']
  if (!header) return 0
  const values = Array.isArray(header) ? header : [header]
  return values
    .flatMap((v) => String(v).split(','))
    .map((v) => v.trim())
    .filter((v) => v.length > 0).length
}
