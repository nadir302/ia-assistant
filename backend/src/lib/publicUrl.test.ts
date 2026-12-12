import { describe, expect, it } from 'vitest'
import express from 'express'
import cors from 'cors'
import request from 'supertest'

import {
  FALLBACK_PUBLIC_APP_URL,
  LOCAL_DEV_APP_URL,
  getCorsOrigins,
  normalizeBaseUrl,
  parseOriginList,
  resolvePortalUrl,
} from './publicUrl'

const env = (values: Record<string, string>): NodeJS.ProcessEnv => values as NodeJS.ProcessEnv

describe('normalizeBaseUrl', () => {
  it('trims whitespace and strips trailing slashes', () => {
    expect(normalizeBaseUrl('  https://hireflow.example.com/  ')).toBe('https://hireflow.example.com')
    expect(normalizeBaseUrl('https://hireflow.example.com///')).toBe('https://hireflow.example.com')
    expect(normalizeBaseUrl('http://localhost:3000/')).toBe('http://localhost:3000')
  })

  it('rejects empty, schemeless and scheme-only values', () => {
    expect(normalizeBaseUrl(undefined)).toBeNull()
    expect(normalizeBaseUrl('   ')).toBeNull()
    expect(normalizeBaseUrl('hireflow.example.com')).toBeNull()
    expect(normalizeBaseUrl('https://')).toBeNull()
    expect(normalizeBaseUrl('ftp://hireflow.example.com')).toBeNull()
  })
})

describe('parseOriginList', () => {
  it('accepts a comma-separated list and normalizes each entry', () => {
    expect(
      parseOriginList(
        ' https://a.example.com/ , https://b.example.com ,https://a.example.com , not-a-url '
      )
    ).toEqual(['https://a.example.com', 'https://b.example.com'])
  })

  it('returns an empty list when nothing usable is configured', () => {
    expect(parseOriginList(undefined)).toEqual([])
    expect(parseOriginList('   ')).toEqual([])
    expect(parseOriginList('localhost:3000')).toEqual([])
  })
})

describe('getCorsOrigins', () => {
  it('strips the trailing slash from CORS_ORIGIN in production', () => {
    expect(
      getCorsOrigins(
        env({ NODE_ENV: 'production', CORS_ORIGIN: 'https://hireflow.example.com/' })
      )
    ).toEqual(['https://hireflow.example.com'])
  })

  it('supports several origins in production', () => {
    expect(
      getCorsOrigins(
        env({
          NODE_ENV: 'production',
          CORS_ORIGIN: 'https://a.example.com/, https://b.example.com',
        })
      )
    ).toEqual(['https://a.example.com', 'https://b.example.com'])
  })

  it('falls back to localhost only outside production', () => {
    expect(getCorsOrigins(env({ NODE_ENV: 'development' }))).toEqual([LOCAL_DEV_APP_URL])
    expect(getCorsOrigins(env({ NODE_ENV: 'test' }))).toEqual([LOCAL_DEV_APP_URL])
    expect(getCorsOrigins(env({ NODE_ENV: 'production' }))).toEqual([])
  })
})

describe('CORS middleware (browser Origin never carries a trailing slash)', () => {
  const buildApp = (corsOrigin: string) => {
    const app = express()
    app.use(
      cors({
        origin: getCorsOrigins(env({ NODE_ENV: 'production', CORS_ORIGIN: corsOrigin })),
        credentials: true,
      })
    )
    app.get('/probe', (_req, res) => {
      res.json({ ok: true })
    })
    return app
  }

  it('matches the request origin when CORS_ORIGIN has a trailing slash', async () => {
    const res = await request(buildApp('https://hireflow.example.com/'))
      .get('/probe')
      .set('Origin', 'https://hireflow.example.com')

    expect(res.status).toBe(200)
    expect(res.headers['access-control-allow-origin']).toBe('https://hireflow.example.com')
    expect(res.headers['access-control-allow-credentials']).toBe('true')
  })

  it('matches any entry of a comma-separated list', async () => {
    const res = await request(
      buildApp('https://a.example.com/, https://b.example.com/')
    )
      .get('/probe')
      .set('Origin', 'https://b.example.com')

    expect(res.headers['access-control-allow-origin']).toBe('https://b.example.com')
  })

  it('does not allow an origin outside the list', async () => {
    const res = await request(buildApp('https://hireflow.example.com/'))
      .get('/probe')
      .set('Origin', 'https://evil.example.com')

    expect(res.headers['access-control-allow-origin']).toBeUndefined()
  })
})

describe('resolvePortalUrl (email links)', () => {
  it('normalizes NEXT_PUBLIC_APP_URL before building links', () => {
    expect(
      resolvePortalUrl(
        env({ NODE_ENV: 'production', NEXT_PUBLIC_APP_URL: '  https://app.example.com/  ' })
      )
    ).toBe('https://app.example.com')
  })

  it('falls back to FRONTEND_URL when NEXT_PUBLIC_APP_URL is unusable', () => {
    expect(
      resolvePortalUrl(
        env({ NODE_ENV: 'production', FRONTEND_URL: 'https://frontend.example.com/' })
      )
    ).toBe('https://frontend.example.com')
  })

  it('uses the first normalized CORS_ORIGIN entry as the last resort', () => {
    expect(
      resolvePortalUrl(
        env({ NODE_ENV: 'production', CORS_ORIGIN: 'https://a.example.com/, https://b.example.com' })
      )
    ).toBe('https://a.example.com')
  })

  it('keeps localhost for local development only', () => {
    expect(resolvePortalUrl(env({ NODE_ENV: 'development' }))).toBe(LOCAL_DEV_APP_URL)
    expect(
      resolvePortalUrl(env({ NODE_ENV: 'production', CORS_ORIGIN: 'http://localhost:3000/' }))
    ).toBe(FALLBACK_PUBLIC_APP_URL)
  })
})
