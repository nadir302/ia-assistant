/**
 * Public URL resolution for links embedded in emails.
 *
 * Bug this fixes: the backend falls back to `http://localhost:3000` when
 * NEXT_PUBLIC_APP_URL / CORS_ORIGIN are missing or still point at localhost.
 * On a deployed service that produces dead links in every email
 * (e.g. http://localhost:3000/recruiters/login). Deployed environments must
 * never use a localhost URL for outbound links.
 */

export const FALLBACK_PUBLIC_APP_URL = 'https://hireflow-frontend-rho.vercel.app'

const LOCALHOST_URL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i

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
 * Resolve the frontend base URL used in emails.
 * Order: NEXT_PUBLIC_APP_URL, then CORS_ORIGIN; localhost is skipped when
 * deployed. Falls back to the public demo URL when deployed, otherwise
 * http://localhost:3000 for local development.
 */
export function resolvePortalUrl(env: NodeJS.ProcessEnv = process.env): string {
  const deployed = isDeployedEnv(env)
  for (const raw of [env.NEXT_PUBLIC_APP_URL, env.CORS_ORIGIN]) {
    const value = (raw || '').trim()
    if (!value) continue
    if (!/^https?:\/\//i.test(value)) continue
    if (deployed && isLocalhostUrl(value)) continue
    return value.replace(/\/+$/, '')
  }
  return deployed ? FALLBACK_PUBLIC_APP_URL : 'http://localhost:3000'
}
