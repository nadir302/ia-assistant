'use client'

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { apiFetch } from './utils'

export type Role = 'CANDIDATE' | 'RECRUITER'

export interface AuthUser {
  id: string
  email: string
  role: Role
  name?: string | null
  companyName?: string | null
  passwordIsTemporary?: boolean
  profile?: any
}

interface AuthContextValue {
  user: AuthUser | null
  loading: boolean
  login: (email: string, password: string, expectedRole?: Role) => Promise<AuthUser>
  register: (payload: { email: string; password: string; role: Role; name: string; companyName?: string }) => Promise<AuthUser>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: AuthUser }>('/api/auth/me')
      setUser(data.user)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const login = async (email: string, password: string, expectedRole?: Role) => {
    const data = await apiFetch<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, ...(expectedRole ? { expectedRole } : {}) }),
    })
    setUser(data.user)
    return data.user
  }

  const register = async (payload: { email: string; password: string; role: Role; name: string; companyName?: string }) => {
    const data = await apiFetch<{ user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    // After register, cookie is set by server; set user
    setUser(data.user)
    return data.user
  }

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' })
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
