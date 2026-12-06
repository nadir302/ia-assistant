import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })

  const data = await res.json().catch(() => ({}))

  if (!res.ok) {
    const error = (data as any)?.error || { code: 'UNKNOWN', message: 'Request failed' }
    const err = new Error(error.message || 'Request failed') as Error & {
      status?: number
      code?: string
      fields?: Record<string, string>
    }
    err.status = res.status
    err.code = error.code
    err.fields = error.fields
    throw err
  }

  return data as T
}
