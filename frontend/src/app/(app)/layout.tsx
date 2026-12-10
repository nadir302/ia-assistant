'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import { AppShell } from '@/components/layout/app-shell'
import { Skeleton } from '@/components/ui/skeleton'

function isPublicPath(pathname: string): boolean {
  // Jobs list and detail are public
  if (pathname === '/jobs') return true
  if (/^\/jobs\/[^/]+$/.test(pathname)) return true
  return false
}

function loginPathFor(pathname: string): string | null {
  if (isPublicPath(pathname)) return null

  // Recruiter-only areas
  if (
    pathname.startsWith('/dashboard/company') ||
    pathname.startsWith('/dashboard/jobs')
  ) return '/recruiters/login'

  // Candidate-only areas
  if (
    pathname.startsWith('/dashboard/profile') ||
    /^\/jobs\/[^/]+\/apply/.test(pathname)
  ) return '/candidates/login'

  // Shared/unknown -> chooser
  return '/login'
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (!loading && !user) {
      const redirectTo = loginPathFor(pathname)
      if (redirectTo) router.replace(redirectTo)
    }
  }, [loading, user, router, pathname])

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-8">
        <div className="mx-auto max-w-7xl space-y-4">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    )
  }

  if (!user) {
    // Public access: render children without AppShell
    return <>{children}</>
  }

  return <AppShell>{children}</AppShell>
}
