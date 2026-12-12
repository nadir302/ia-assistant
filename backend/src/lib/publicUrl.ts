/**
 * Public URL resolution for links embedded in emails.
 *
 * Bug this fixes: the backend falls back to `http://localhost:3000` when
 * NEXT_PUBLIC_APP_URL / CORS_ORIGIN are missing or still point at localhost.
 * On a deployed service that produces dead links in every email
 * (e.g. http://localhost:3000/recruiters/login). Deployed environments must
 * never use a localhost URL for outbound links.
 *
 * All URL/origin values are normalized before use: surrounding whitespace is
 * trimmed and trailing slashes are removed, so a value like
 * `https://app.example.com/` never leaks into a CORS header or an email link.
 */

export const FALLBACK_PUBLIC_APP_URL = 'https://hireflow-frontend-rho.vercel.app'
export const LOCAL_DEV_APP_URL = 'http://localhost:3000'

const LOCALHOST_URL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i
const HTTP_URL = /^https?:\/\/[^/\s]+/i

export function isLocalhostUrl(value: string): boolean {
  return LOCALHOST_URL.test(value.trim())
}

/** True when running on a deployed service (production mode or Render). */
export function isDeployedEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  const nodeEnv = (env.NODE_ENV || '').toLowerCase()
  if (nodeEnv === 'production') return true
  const render = (env.RENDER || '').toLowerCase()
  return render === 'true' || render === '1'
}

/**
 * Normalize a single base URL / origin: trim whitespace, require an http(s)
 * scheme, strip trailing slashes. Returns null when the value is unusable.
 */
export function normalizeBaseUrl(raw: string | undefined | null): string | null {
  const value = (raw ?? '').trim().replace(/[\s/]+$/, '')
  if (!value) return null
  if (!HTTP_URL.test(value)) return null
  return value
}

/**
 * Parse CORS_ORIGIN: a comma-separated list is accepted. Every entry is
 * normalized (trimmed, trailing slashes removed); invalid entries are dropped
 * and duplicates are removed.
 */
export function parseOriginList(raw: string | undefined | null): string[] {
  const origins: string[] = []
  for (const part of (raw ?? '').split(',')) {
    const origin = normalizeBaseUrl(part)
    if (origin && !origins.includes(origin)) origins.push(origin)
  }
  return origins
}

/**
 * Effective CORS allowlist.
 *
 * - Production: only the configured origins. CORS_ORIGIN is required and
 *   validated at startup, so the empty list never reaches the middleware.
 * - Development/test: when CORS_ORIGIN is unset, fall back to the local
 *   frontend (http://localhost:3000) only.
 */
export function getCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const origins = parseOriginList(env.CORS_ORIGIN)
  if (origins.length > 0) return origins
  return (env.NODE_ENV || '').toLowerCase() === 'production' ? [] : [LOCAL_DEV_APP_URL]
}

/**
 * Resolve the frontend base URL used in emails.
 * Order: NEXT_PUBLIC_APP_URL, then FRONTEND_URL, then the first CORS_ORIGIN
 * entry; localhost is skipped when deployed. Falls back to the public demo URL
 * when deployed, otherwise http://localhost:3000 for local development.
 */
export function resolvePortalUrl(env: NodeJS.ProcessEnv = process.env): string {
  const deployed = isDeployedEnv(env)
  const candidates = [
    env.NEXT_PUBLIC_APP_URL,
    env.FRONTEND_URL,
    parseOriginList(env.CORS_ORIGIN)[0],
  ]
  for (const raw of candidates) {
    const value = normalizeBaseUrl(raw)
    if (!value) continue
    if (deployed && isLocalhostUrl(value)) continue
    return value
  }
  return deployed ? FALLBACK_PUBLIC_APP_URL : LOCAL_DEV_APP_URL
}
