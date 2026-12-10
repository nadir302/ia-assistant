'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Briefcase, LayoutDashboard, Building2, BriefcaseBusiness, Users, FileText, Search, UserCircle, LogOut, Menu, X, ChevronRight, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/utils'

type NavItem = { label: string; href: string; icon: any; roles?: Array<'CANDIDATE' | 'RECRUITER'> }

const navItems: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Company', href: '/dashboard/company', icon: Building2, roles: ['RECRUITER'] },
  { label: 'Jobs', href: '/dashboard/jobs', icon: BriefcaseBusiness, roles: ['RECRUITER'] },
  { label: 'Applications', href: '/dashboard/applications', icon: Users, roles: ['RECRUITER'] },
  { label: 'Find Jobs', href: '/jobs', icon: Search, roles: ['CANDIDATE'] },
  { label: 'My Applications', href: '/dashboard/applications', icon: FileText, roles: ['CANDIDATE'] },
  { label: 'Profile', href: '/dashboard/profile', icon: UserCircle, roles: ['CANDIDATE'] },
]

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { user, logout } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)

  const items = navItems.filter((i) => !i.roles || (user && i.roles.includes(user.role)))

  const handleLogout = async () => {
    const role = user?.role
    await logout()
    router.push(role === 'RECRUITER' ? '/recruiters/login' : role === 'CANDIDATE' ? '/candidates/login' : '/login')
  }

  const crumbs = pathname.split('/').filter(Boolean).map((s) => s.replace(/-/g, ' '))

  const SidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2 px-5 border-b border-slate-200">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white">
          <Briefcase className="h-5 w-5" />
        </div>
        <span className="text-lg font-semibold tracking-tight text-slate-900">HireFlow</span>
      </div>
      <nav className="flex-1 space-y-1 px-3 py-4">
        {items.map((item) => {
          const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href))
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                active ? 'bg-primary/10 text-primary' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          )
        })}
      </nav>
      <div className="border-t border-slate-200 p-4">
        <div className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary text-sm font-semibold">
            {(user?.name || user?.email || 'U').slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">{user?.name || 'User'}</p>
            <p className="truncate text-xs text-slate-500 capitalize">{user?.role?.toLowerCase()}</p>
          </div>
        </div>
        <button onClick={handleLogout} className="mt-3 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-900">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col border-r border-slate-200 bg-white">
        {SidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-xl">
            <button className="absolute right-3 top-4 p-2 text-slate-500" onClick={() => setMobileOpen(false)}><X className="h-5 w-5" /></button>
            {SidebarContent}
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button className="lg:hidden p-2 -ml-2 text-slate-600 shrink-0" onClick={() => setMobileOpen(true)}><Menu className="h-5 w-5" /></button>
            <div className="flex min-w-0 items-center gap-2 text-sm text-slate-500 overflow-hidden">
              <span className="hidden sm:inline shrink-0">HireFlow</span>
              {crumbs.map((c, i) => (
                <span key={i} className={cn('flex items-center gap-2 min-w-0', i < crumbs.length - 2 && 'hidden md:flex')}>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                  <span className={cn('capitalize truncate max-w-[140px] sm:max-w-[220px]', i === crumbs.length - 1 && 'text-slate-900 font-medium')}>{c}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2 rounded-lg border border-violet-100 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-700">
              <Sparkles className="h-3.5 w-3.5" /> AI assists. You decide.
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-white text-sm font-semibold">
              {(user?.name || user?.email || 'U').slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            {user?.passwordIsTemporary && (
              <div role="status" className="mb-6 flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                <span>You are using a generated password, change it</span>
                <Link
                  href={user.role === 'RECRUITER' ? '/dashboard/company#change-password' : '/dashboard/profile#change-password'}
                  className="shrink-0 font-medium text-amber-900 underline-offset-4 hover:underline"
                >
                  Change password
                </Link>
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
