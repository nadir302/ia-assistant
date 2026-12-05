'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@/lib/auth'
import { apiFetch } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BriefcaseBusiness, Users, FileText, Sparkles, ArrowRight, Building2, Clock, Star } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'

function statusVariant(status: string): 'default' | 'secondary' | 'success' | 'warning' | 'danger' | 'info' | 'outline' {
  switch (status) {
    case 'APPLIED': return 'info'
    case 'UNDER_REVIEW': return 'warning'
    case 'SHORTLISTED': return 'success'
    case 'INTERVIEW': return 'default'
    case 'HIRED': return 'success'
    case 'REJECTED': return 'danger'
    default: return 'secondary'
  }
}
function statusLabel(status: string) { return status.replace(/_/g, ' ') }

export default function DashboardPage() {
  const { user } = useAuth()
  const isRecruiter = user?.role === 'RECRUITER'
  const [stats, setStats] = useState<any>(null)
  const [recent, setRecent] = useState<any[]>([])
  const [loadingStats, setLoadingStats] = useState(false)

  useEffect(() => {
    setLoadingStats(true)
    if (isRecruiter) {
      apiFetch<{ applications: any[]; pagination: any }>('/api/applications?page=1&pageSize=50')
        .then((d) => {
          const apps = d.applications || []
          setStats({
            total: d.pagination?.total ?? apps.length,
            awaiting: apps.filter((a:any) => a.status === 'APPLIED').length,
            underReview: apps.filter((a:any) => a.status === 'UNDER_REVIEW').length,
            shortlisted: apps.filter((a:any) => a.status === 'SHORTLISTED').length,
            interviews: apps.filter((a:any) => a.status === 'INTERVIEW').length,
          })
          setRecent(apps.slice(0, 5))
        })
        .catch(() => { setStats(null); setRecent([]) })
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
        { label: 'Total applications', value: stats?.total, icon: FileText, note: 'All company applications' },
        { label: 'Awaiting review', value: stats?.awaiting, icon: Clock, note: 'Status: Applied' },
        { label: 'Under review', value: stats?.underReview, icon: Users, note: 'Being reviewed' },
        { label: 'Shortlisted', value: stats?.shortlisted, icon: Star, note: 'Positive progress' },
      ]
    : [
        { label: 'Applications', value: stats?.total, icon: FileText, note: 'Total submitted' },
        { label: 'Awaiting review', value: stats?.applied, icon: Clock, note: 'Applied' },
        { label: 'Under review', value: stats?.underReview, icon: Users, note: 'Being reviewed' },
        { label: 'Shortlisted', value: stats?.shortlisted, icon: Star, note: 'Positive progress' },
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
              {loadingStats ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-semibold tabular-nums text-slate-900">{s.value ?? '-'}</div>}
              <p className="mt-1 text-xs text-slate-500">{s.note}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {isRecruiter && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Recent applications</CardTitle>
              <p className="mt-1 text-sm text-slate-500">Newest applications across your company jobs.</p>
            </div>
            <Link href="/dashboard/applications" className="text-sm font-medium text-primary hover:underline">View all</Link>
          </CardHeader>
          <CardContent>
            {loadingStats && <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-14 w-full" />)}</div>}
            {!loadingStats && recent.length === 0 && <p className="text-sm text-slate-500">No applications yet.</p>}
            {!loadingStats && recent.length > 0 && (
              <div className="divide-y divide-slate-100">
                {recent.map((a: any) => (
                  <Link key={a.id} href={`/dashboard/applications/${a.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{a.candidate?.name || 'Candidate'} <span className="text-slate-400 font-normal">· {a.job?.title}</span></p>
                      <p className="text-xs text-slate-500">{a.reference} · {new Date(a.appliedAt).toLocaleDateString()}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant={statusVariant(a.status)}>{statusLabel(a.status)}</Badge>
                    </div>
                  </Link>
                ))}
              </div>
            )}
            {!loadingStats && <p className="mt-4 text-xs text-slate-500">Interviews: {stats?.interviews ?? 0} (from loaded recent applications).</p>}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Getting started</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {isRecruiter ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Review applications and make informed decisions</p>
                <p className="text-sm text-slate-600">Open an application to view the candidate CV, AI analysis (decision support), and update status.</p>
              </div>
              <div className="flex gap-2">
                <Link href="/dashboard/jobs"><Button variant="outline">Jobs</Button></Link>
                <Link href="/dashboard/applications"><Button>Applications <ArrowRight className="h-4 w-4" /></Button></Link>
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
