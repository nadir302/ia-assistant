'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { Briefcase } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import { AppShell } from '@/components/layout/app-shell'
import { Button } from '@/components/ui/button'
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
    if (isPublicPath(pathname)) {
      return (
        <div className="min-h-screen bg-[#F8FAFC]">
          <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur">
            <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
              <Link href="/" className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white">
                  <Briefcase className="h-5 w-5" />
                </div>
                <span className="text-xl font-semibold tracking-tight text-slate-900">HireFlow</span>
              </Link>
              <nav className="flex items-center gap-3">
                <Link href="/jobs" className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline-flex">Jobs</Link>
                <Link href="/candidates/login" className="inline-flex">
                  <Button variant="ghost">Sign in</Button>
                </Link>
                <Link href="/recruiters/register">
                  <Button>Hire talent</Button>
                </Link>
              </nav>
            </div>
          </header>
          <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
        </div>
      )
    }
    // Private path: redirect effect above sends the user to the right portal
    return <>{children}</>
  }

  return <AppShell>{children}</AppShell>
}
