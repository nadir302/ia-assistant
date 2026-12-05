'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@/lib/auth'
import { apiFetch } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BriefcaseBusiness, Users, FileText, Sparkles, ArrowRight, Building2, Clock, Star } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

export default function DashboardPage() {
  const { user } = useAuth()
  const isRecruiter = user?.role === 'RECRUITER'
  const [stats, setStats] = useState<any>(null)
  const [loadingStats, setLoadingStats] = useState(false)

  useEffect(() => {
    setLoadingStats(true)
    if (isRecruiter) {
      apiFetch<{ jobs: any[] }>('/api/jobs/mine')
        .then((d) => {
          const jobs = d.jobs || []
          setStats({
            active: jobs.filter((j:any) => j.status === 'PUBLISHED').length,
            drafts: jobs.filter((j:any) => j.status === 'DRAFT').length,
            closed: jobs.filter((j:any) => j.status === 'CLOSED').length,
            total: jobs.length,
          })
        })
        .catch(() => setStats(null))
        .finally(() => setLoadingStats(false))
    } else {
      apiFetch<{ applications: any[] }>('/api/applications/me')
        .then((d) => {
          const apps = d.applications || []
          setStats({
            total: apps.length,
            underReview: apps.filter((a:any) => a.status === 'UNDER_REVIEW').length,
            shortlisted: apps.filter((a:any) => a.status === 'SHORTLISTED').length,
            applied: apps.filter((a:any) => a.status === 'APPLIED').length,
          })
        })
        .catch(() => setStats(null))
        .finally(() => setLoadingStats(false))
    }
  }, [isRecruiter])

  const cards = isRecruiter
    ? [
        { label: 'Active jobs', value: stats?.active, icon: BriefcaseBusiness, note: 'Published roles' },
        { label: 'Draft jobs', value: stats?.drafts, icon: FileText, note: 'Not yet published' },
        { label: 'Closed jobs', value: stats?.closed, icon: Building2, note: 'No longer accepting' },
        { label: 'Total jobs', value: stats?.total, icon: Users, note: 'All postings' },
      ]
    : [
        { label: 'Applications', value: stats?.total, icon: FileText, note: 'Total submitted' },
        { label: 'Under review', value: stats?.underReview, icon: Clock, note: 'Being reviewed' },
        { label: 'Shortlisted', value: stats?.shortlisted, icon: Star, note: 'Positive progress' },
        { label: 'Applied', value: stats?.applied, icon: BriefcaseBusiness, note: 'Awaiting review' },
      ]

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm font-medium text-primary">Dashboard</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Welcome back{user?.name ? `, ${user.name.split(' ')[0]}` : ''}
        </h1>
        <p className="mt-2 text-sm text-slate-600 max-w-2xl">
          {isRecruiter
            ? 'Manage your jobs, review applications, and use AI insights to support fair hiring decisions.'
            : 'Track your applications, discover opportunities, and manage your profile and CVs.'}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((s) => (
          <Card key={s.label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-slate-600">{s.label}</CardTitle>
              <s.icon className="h-4 w-4 text-slate-400" />
            </CardHeader>
            <CardContent>
              {loadingStats ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-semibold tabular-nums text-slate-900">{s.value ?? '—'}</div>}
              <p className="mt-1 text-xs text-slate-500">{s.note}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Getting started</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {isRecruiter ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Set up your company and post your first job</p>
                <p className="text-sm text-slate-600">Create a company profile, then publish a role to start receiving applications.</p>
              </div>
              <div className="flex gap-2">
                <Link href="/dashboard/company"><Button variant="outline">Company</Button></Link>
                <Link href="/dashboard/jobs"><Button>Jobs <ArrowRight className="h-4 w-4" /></Button></Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Find a role and track your applications</p>
                <p className="text-sm text-slate-600">Browse open jobs, apply with your CV, and follow your application status.</p>
              </div>
              <div className="flex gap-2">
                <Link href="/jobs"><Button variant="outline">Browse jobs</Button></Link>
                <Link href="/dashboard/applications"><Button>My applications <ArrowRight className="h-4 w-4" /></Button></Link>
              </div>
            </div>
          )}
          <div className="rounded-lg border border-violet-100 bg-violet-50/50 p-4 text-sm text-violet-800 flex gap-3">
            <Sparkles className="h-5 w-5 flex-none mt-0.5" />
            <p><span className="font-medium">Responsible AI:</span> HireFlow&apos;s AI provides evidence-based decision support. It never accepts, rejects, or ranks candidates automatically. Final decisions always belong to recruiters.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
