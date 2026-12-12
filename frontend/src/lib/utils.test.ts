import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { getApiUrl } from './utils'

const originalApiUrl = process.env.NEXT_PUBLIC_API_URL
const originalNodeEnv = process.env.NODE_ENV

afterEach(() => {
  process.env.NEXT_PUBLIC_API_URL = originalApiUrl
  Object.assign(process.env, { NODE_ENV: originalNodeEnv })
})

describe('getApiUrl helper', () => {
  it('uses NEXT_PUBLIC_API_URL when set to a non-empty string', () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com'
    Object.assign(process.env, { NODE_ENV: 'production' })
    expect(getApiUrl()).toBe('https://api.example.com')
  })

  it('uses relative URLs (empty string) in production when NEXT_PUBLIC_API_URL is unset', () => {
    delete process.env.NEXT_PUBLIC_API_URL
    Object.assign(process.env, { NODE_ENV: 'production' })
    expect(getApiUrl()).toBe('')
  })

  it('uses relative URLs (empty string) in production when NEXT_PUBLIC_API_URL is empty', () => {
    process.env.NEXT_PUBLIC_API_URL = ''
    Object.assign(process.env, { NODE_ENV: 'production' })
    expect(getApiUrl()).toBe('')
  })

  it('uses localhost fallback only outside production', () => {
    delete process.env.NEXT_PUBLIC_API_URL
    Object.assign(process.env, { NODE_ENV: 'development' })
    expect(getApiUrl()).toBe('http://localhost:4000')
  })
})
