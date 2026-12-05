'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Copy } from 'lucide-react'
import { apiFetch } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from 'sonner'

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
function statusLabel(status: string) { return status.replace(/_/g, ' ') }

type AppDetail = {
  id: string; reference: string; status: string; appliedAt: string; message: string | null; cvSnapshotName: string | null;
  job: { id: string; title: string; company: string; location: string }
  statusHistory: { id: string; previous: string | null; new: string; changedAt: string }[]
}

export default function ApplicationDetailPage() {
  const params = useParams<{ id: string }>()
  const [app, setApp] = useState<AppDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch<{ application: AppDetail }>(`/api/applications/${params.id}`)
        setApp(data.application)
      } catch (e: any) { setError(e.message || 'Failed to load application.') }
      finally { setLoading(false) }
    })()
  }, [params.id])

  if (loading) return <div className="space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-64 w-full" /></div>
  if (error || !app) return (
    <div className="space-y-4">
      <Link href="/dashboard/applications" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back to applications</Link>
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error || 'Application not found.'}</div>
    </div>
  )

  const copyRef = async () => {
    try { await navigator.clipboard.writeText(app.reference); toast.success('Reference copied.') } catch { toast.error('Could not copy reference.') }
  }

  return (
    <div className="space-y-6">
      <Link href="/dashboard/applications" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back to applications</Link>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Application</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{app.job.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{app.job.company} · {app.job.location}</p>
        </div>
        <Badge variant={statusVariant(app.status)} className="self-start">{statusLabel(app.status)}</Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader><CardTitle className="text-base">Status timeline</CardTitle></CardHeader>
          <CardContent>
            <ol className="space-y-4">
              {app.statusHistory.map((h, idx) => (
                <li key={h.id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <div className={`mt-1 h-2.5 w-2.5 rounded-full ${idx === app.statusHistory.length - 1 ? 'bg-primary' : 'bg-slate-300'}`} />
                    {idx < app.statusHistory.length - 1 && <div className="mt-1 w-px flex-1 bg-slate-200" />}
                  </div>
                  <div className="pb-4">
                    <p className="text-sm font-medium text-slate-900">{statusLabel(h.new)}</p>
                    <p className="text-xs text-slate-500">{new Date(h.changedAt).toLocaleString()}</p>
                    {h.previous && <p className="text-xs text-slate-500">From {statusLabel(h.previous)}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-slate-500">Reference</p>
                  <p className="font-mono font-medium text-slate-900">{app.reference}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={copyRef} title="Copy reference"><Copy className="h-4 w-4" /></Button>
              </div>
              <div><p className="text-slate-500">Submitted</p><p className="font-medium text-slate-900">{new Date(app.appliedAt).toLocaleString()}</p></div>
              <div><p className="text-slate-500">CV used</p><p className="font-medium text-slate-900">{app.cvSnapshotName || 'CV snapshot'}</p></div>
              <div>
                <p className="text-slate-500">Motivation message</p>
                <p className="mt-1 text-slate-700 whitespace-pre-line">{app.message || <span className="text-slate-400">No message provided.</span>}</p>
              </div>
              <Link href={`/jobs/${app.job.id}`} className="inline-block text-primary hover:underline">View job posting</Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
