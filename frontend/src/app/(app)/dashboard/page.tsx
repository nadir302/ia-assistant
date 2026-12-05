'use client'

import { useAuth } from '@/lib/auth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BriefcaseBusiness, Users, FileText, Sparkles, ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function DashboardPage() {
  const { user } = useAuth()
  const isRecruiter = user?.role === 'RECRUITER'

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
        {(isRecruiter
          ? [
              { label: 'Active jobs', value: '—', icon: BriefcaseBusiness, note: 'Published roles' },
              { label: 'Applications', value: '—', icon: Users, note: 'Total received' },
              { label: 'Under review', value: '—', icon: FileText, note: 'Need attention' },
              { label: 'AI analyses', value: '—', icon: Sparkles, note: 'Decision support' },
            ]
          : [
              { label: 'Applications', value: '—', icon: FileText, note: 'Total submitted' },
              { label: 'In review', value: '—', icon: Users, note: 'Being reviewed' },
              { label: 'Saved jobs', value: '—', icon: BriefcaseBusiness, note: 'Coming soon' },
              { label: 'Profile', value: 'Active', icon: Sparkles, note: 'Keep it updated' },
            ]
        ).map((s) => (
          <Card key={s.label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-slate-600">{s.label}</CardTitle>
              <s.icon className="h-4 w-4 text-slate-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold tabular-nums text-slate-900">{s.value}</div>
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
              <Link href="/dashboard/jobs"><Button variant="outline">Go to jobs <ArrowRight className="h-4 w-4" /></Button></Link>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Complete your profile and upload a CV</p>
                <p className="text-sm text-slate-600">A strong profile and a clear CV help recruiters understand your fit.</p>
              </div>
              <Link href="/dashboard/profile"><Button variant="outline">Go to profile <ArrowRight className="h-4 w-4" /></Button></Link>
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
