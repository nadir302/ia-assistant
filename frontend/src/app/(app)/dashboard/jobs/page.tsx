'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus, Search, Pencil, Eye, Trash2, Megaphone, Lock, Users } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'

type Job = {
  id: string; title: string; location: string; employmentType: string; status: 'DRAFT'|'PUBLISHED'|'CLOSED';
  createdAt: string; requiredSkills: string[]
}

const statusBadge = (s: Job['status']) => {
  if (s === 'PUBLISHED') return <Badge variant="success">Published</Badge>
  if (s === 'CLOSED') return <Badge variant="secondary">Closed</Badge>
  return <Badge variant="warning">Draft</Badge>
}

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [confirm, setConfirm] = useState<{ action: 'publish'|'close'|'delete'; job: Job } | null>(null)
  const [acting, setActing] = useState(false)

  const load = async () => {
    setLoading(true); setError(null)
    try {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      if (status) params.set('status', status)
      const data = await apiFetch<{ jobs: Job[] }>(`/api/jobs/mine?${params.toString()}`)
      setJobs(data.jobs)
    } catch (e: any) { setError(e.message || 'Failed to load jobs.') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [status]) // eslint-disable-line

  const doAction = async () => {
    if (!confirm) return
    setActing(true)
    try {
      if (confirm.action === 'delete') await apiFetch(`/api/jobs/${confirm.job.id}`, { method: 'DELETE' })
      if (confirm.action === 'publish') await apiFetch(`/api/jobs/${confirm.job.id}/publish`, { method: 'POST' })
      if (confirm.action === 'close') await apiFetch(`/api/jobs/${confirm.job.id}/close`, { method: 'POST' })
      toast.success(confirm.action === 'delete' ? 'Job deleted.' : confirm.action === 'publish' ? 'Job published.' : 'Job closed.')
      setConfirm(null)
      load()
    } catch (e: any) { toast.error(e.message || 'Action failed.') }
    finally { setActing(false) }
  }

  const filtered = jobs.filter(j => !q || j.title.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Recruiter</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Jobs</h1>
          <p className="mt-2 text-sm text-slate-600">Create, publish, and manage your job postings.</p>
        </div>
        <Link href="/dashboard/jobs/new"><Button><Plus className="h-4 w-4" /> New job</Button></Link>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">Your job postings</CardTitle>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input placeholder="Search jobs..." className="pl-9 w-full sm:w-64" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 rounded-lg border border-input bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-ring">
              <option value="">All statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PUBLISHED">Published</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {loading && <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>}
          {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error} <button className="underline ml-2" onClick={load}>Retry</button></div>}
          {!loading && !error && filtered.length === 0 && (
            <div className="py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500"><Search className="h-5 w-5" /></div>
              <h3 className="mt-4 text-sm font-semibold text-slate-900">No jobs found</h3>
              <p className="mt-1 text-sm text-slate-600">Create your first job posting to start receiving applications.</p>
              <Link href="/dashboard/jobs/new" className="inline-block mt-4"><Button size="sm"><Plus className="h-4 w-4" /> Create job</Button></Link>
            </div>
          )}
          {!loading && !error && filtered.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-3 pr-4 font-medium">Title</th>
                    <th className="py-3 pr-4 font-medium">Location</th>
                    <th className="py-3 pr-4 font-medium">Type</th>
                    <th className="py-3 pr-4 font-medium">Status</th>
                    <th className="py-3 pr-4 font-medium">Created</th>
                    <th className="py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((job) => (
                    <tr key={job.id} className="border-b border-slate-100 last:border-0">
                      <td className="py-4 pr-4">
                        <div className="font-medium text-slate-900">{job.title}</div>
                        <div className="mt-1 text-xs text-slate-500 line-clamp-1">{job.requiredSkills?.slice(0,3).join(', ')}</div>
                      </td>
                      <td className="py-4 pr-4 text-slate-600">{job.location}</td>
                      <td className="py-4 pr-4 text-slate-600">{job.employmentType}</td>
                      <td className="py-4 pr-4">{statusBadge(job.status)}</td>
                      <td className="py-4 pr-4 text-slate-500">{new Date(job.createdAt).toLocaleDateString()}</td>
                      <td className="py-4">
                        <div className="flex justify-end gap-2">
                          <Link href={`/dashboard/applications?jobId=${job.id}`}><Button variant="ghost" size="sm" title="Applications"><Users className="h-4 w-4 text-slate-600" /></Button></Link>
                          <Link href={`/dashboard/jobs/${job.id}/edit`}><Button variant="ghost" size="sm"><Pencil className="h-4 w-4" /></Button></Link>
                          {job.status === 'DRAFT' && <Button variant="ghost" size="sm" onClick={() => setConfirm({ action: 'publish', job })} title="Publish"><Megaphone className="h-4 w-4 text-emerald-600" /></Button>}
                          {job.status === 'PUBLISHED' && <Button variant="ghost" size="sm" onClick={() => setConfirm({ action: 'close', job })} title="Close"><Lock className="h-4 w-4 text-amber-600" /></Button>}
                          {job.status === 'DRAFT' && <Button variant="ghost" size="sm" onClick={() => setConfirm({ action: 'delete', job })} title="Delete"><Trash2 className="h-4 w-4 text-red-500" /></Button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.action === 'delete' ? 'Delete job' : confirm?.action === 'publish' ? 'Publish job' : 'Close job'}
        description={
          confirm?.action === 'delete' ? `Delete "${confirm.job.title}"? This cannot be undone.`
          : confirm?.action === 'publish' ? `Publish "${confirm.job.title}"? It will become visible to candidates.`
          : `Close "${confirm?.job.title}"? Candidates will no longer be able to apply.`
        }
        confirmLabel={confirm?.action === 'delete' ? 'Delete' : confirm?.action === 'publish' ? 'Publish' : 'Close job'}
        confirmVariant={confirm?.action === 'delete' ? 'destructive' : 'default'}
        loading={acting}
        onConfirm={doAction}
        onClose={() => setConfirm(null)}
      />
    </div>
  )
}
