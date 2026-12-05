'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { apiFetch } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { FileText } from 'lucide-react'

type AppItem = {
  id: string; reference: string; status: string; appliedAt: string;
  job: { id: string; title: string; company: string }
}

function statusVariant(status: string): 'default' | 'secondary' | 'success' | 'warning' | 'danger' | 'info' | 'outline' {
  switch (status) {
    case 'APPLIED': return 'info'
    case 'UNDER_REVIEW': return 'warning'
    case 'SHORTLISTED': return 'success'
    case 'INTERVIEW': return 'default'
    case 'OFFER': return 'success'
    case 'REJECTED': return 'danger'
    case 'WITHDRAWN': return 'secondary'
    default: return 'secondary'
  }
}

function statusLabel(status: string) {
  return status.replace(/_/g, ' ')
}

export default function ApplicationsPage() {
  const [apps, setApps] = useState<AppItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch<{ applications: AppItem[] }>('/api/applications/me')
        setApps(data.applications || [])
      } catch (e: any) { setError(e.message || 'Failed to load applications.') }
      finally { setLoading(false) }
    })()
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-primary">Candidate</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">My applications</h1>
        <p className="mt-2 text-sm text-slate-600">Track the status of every job you&apos;ve applied to.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Application history</CardTitle>
        </CardHeader>
        <CardContent>
          {loading && <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>}
          {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
          {!loading && !error && apps.length === 0 && (
            <div className="py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500"><FileText className="h-5 w-5" /></div>
              <h3 className="mt-4 text-sm font-semibold text-slate-900">No applications yet</h3>
              <p className="mt-1 text-sm text-slate-600">When you apply to a job, it will show up here.</p>
              <Link href="/jobs" className="inline-block mt-4 text-sm font-medium text-primary hover:underline">Browse jobs</Link>
            </div>
          )}
          {!loading && !error && apps.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-3 pr-4 font-medium">Job</th>
                    <th className="py-3 pr-4 font-medium">Company</th>
                    <th className="py-3 pr-4 font-medium">Reference</th>
                    <th className="py-3 pr-4 font-medium">Status</th>
                    <th className="py-3 pr-4 font-medium">Applied</th>
                    <th className="py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {apps.map((a) => (
                    <tr key={a.id} className="border-b border-slate-100 last:border-0">
                      <td className="py-4 pr-4 font-medium text-slate-900">{a.job.title}</td>
                      <td className="py-4 pr-4 text-slate-600">{a.job.company}</td>
                      <td className="py-4 pr-4 font-mono text-xs text-slate-600">{a.reference}</td>
                      <td className="py-4 pr-4"><Badge variant={statusVariant(a.status)}>{statusLabel(a.status)}</Badge></td>
                      <td className="py-4 pr-4 text-slate-500">{new Date(a.appliedAt).toLocaleDateString()}</td>
                      <td className="py-4 text-right">
                        <Link href={`/dashboard/applications/${a.id}`} className="text-primary font-medium hover:underline">View</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
