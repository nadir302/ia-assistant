'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import { apiFetch } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { FileText, Search, Sparkles } from 'lucide-react'

type CandidateApp = {
  id: string; reference: string; status: string; appliedAt: string;
  job: { id: string; title: string; company: string }
}
type RecruiterApp = {
  id: string; reference: string; status: string; appliedAt: string;
  candidate: { name: string }; job: { id: string; title: string }; hasAnalysis: boolean;
}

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

function CandidateApplications() {
  const [apps, setApps] = useState<CandidateApp[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch<{ applications: CandidateApp[] }>('/api/applications/me')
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
        <CardHeader><CardTitle className="text-base">Application history</CardTitle></CardHeader>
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
                      <td className="py-4 text-right"><Link href={`/dashboard/applications/${a.id}`} className="text-primary font-medium hover:underline">View</Link></td>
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

function RecruiterApplications() {
  const searchParams = useSearchParams()
  const jobId = searchParams.get('jobId') || ''
  const [apps, setApps] = useState<RecruiterApp[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [jobTitle, setJobTitle] = useState<string | null>(null)

  const load = async () => {
    setLoading(true); setError(null)
    try {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      if (status) params.set('status', status)
      params.set('page', String(page))
      params.set('pageSize', '10')
      const url = jobId ? `/api/jobs/${jobId}/applications?${params.toString()}` : `/api/applications?${params.toString()}`
      const data = await apiFetch<any>(url)
      setApps(data.applications || [])
      setTotalPages(data.pagination?.totalPages || 1)
      setTotal(data.pagination?.total || 0)
      setJobTitle(data.job?.title || null)
    } catch (e: any) { setError(e.message || 'Failed to load applications.') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [status, page, jobId]) // eslint-disable-line

  // Candidate comparison: same job enforced; ranking is an explicit
  // recruiter-triggered sort by the existing validated score only.
  const [ranked, setRanked] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [comparing, setComparing] = useState(false)
  const [compareError, setCompareError] = useState<string | null>(null)
  const [compareRows, setCompareRows] = useState<{ app: RecruiterApp; analysis: any }[]>([])
  const toggleCompare = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 3 ? prev : [...prev, id]))
  const loadCompare = async () => {
    setComparing(true); setCompareError(null)
    try {
      const picked = selectedIds
        .map((aid) => apps.find((a) => a.id === aid))
        .filter((a): a is RecruiterApp => !!a)
      if (new Set(picked.map((a) => a.job?.id)).size > 1) {
        setCompareError('Select applications for the same job so the same scoring configuration applies.')
        setCompareRows([])
        return
      }
      const rows: { app: RecruiterApp; analysis: any }[] = []
      for (const app of picked) {
        try {
          const d = await apiFetch<{ analysis: any }>(`/api/applications/${app.id}/analysis`)
          rows.push({ app, analysis: d.analysis })
        } catch { /* skip unloadable analysis */ }
      }
      setCompareRows(rows)
    } finally { setComparing(false) }
  }
  const fmtMetric = (v: any) => (v === null || v === undefined ? 'Not applicable / unverified' : String(v))
  const fmtPct = (v: any) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : 'Not applicable / unverified')
  const displayRows = ranked
    ? [...compareRows].sort((a, b) => (b.analysis?.match_score ?? 0) - (a.analysis?.match_score ?? 0))
    : compareRows
  const configSignatures = new Set(compareRows.map((r) => `${r.analysis?.scoring_version || ''}|${JSON.stringify(r.analysis?.scoring_config?.weights || {})}`))
  const notComparable = compareRows.length > 1 && configSignatures.size > 1

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Recruiter</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{jobTitle ? `Applications — ${jobTitle}` : 'Applications'}</h1>
          <p className="mt-2 text-sm text-slate-600">Review candidates for your company&apos;s jobs. AI insights are decision support only.</p>
        </div>
        {jobId && <Link href="/dashboard/applications" className="text-sm font-medium text-primary hover:underline">View all applications</Link>}
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Applications</CardTitle>
            <p className="mt-1 text-xs text-slate-500">{total} total</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input placeholder="Search candidate name..." className="pl-9 w-full sm:w-64" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setPage(1); load() } }} />
            </div>
            <select value={status} onChange={(e) => { setPage(1); setStatus(e.target.value) }} className="h-10 rounded-lg border border-input bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-ring">
              <option value="">All statuses</option>
              <option value="APPLIED">Applied</option>
              <option value="UNDER_REVIEW">Under review</option>
              <option value="SHORTLISTED">Shortlisted</option>
              <option value="INTERVIEW">Interview</option>
              <option value="HIRED">Hired</option>
              <option value="REJECTED">Rejected</option>
            </select>
            <Button variant="outline" onClick={() => { setPage(1); load() }}>Search</Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading && <div className="space-y-3">{[1,2,3,4].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>}
          {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error} <button className="underline ml-2" onClick={load}>Retry</button></div>}
          {!loading && !error && apps.length === 0 && (
            <div className="py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500"><FileText className="h-5 w-5" /></div>
              <h3 className="mt-4 text-sm font-semibold text-slate-900">No applications found</h3>
              <p className="mt-1 text-sm text-slate-600">Applications for your company&apos;s jobs will appear here.</p>
            </div>
          )}
          {!loading && !error && apps.length > 0 && (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-slate-500">
                      <th className="py-3 pr-4 font-medium">Candidate</th>
                      <th className="py-3 pr-4 font-medium">Job</th>
                      <th className="py-3 pr-4 font-medium">Reference</th>
                      <th className="py-3 pr-4 font-medium">Date</th>
                      <th className="py-3 pr-4 font-medium">Status</th>
                      <th className="py-3 pr-4 font-medium">AI</th>
                      <th className="py-3 pr-4 font-medium">Compare</th>
                      <th className="py-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {apps.map((a) => (
                      <tr key={a.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-4 pr-4 font-medium text-slate-900">{a.candidate?.name || 'Candidate'}</td>
                        <td className="py-4 pr-4 text-slate-700">{a.job?.title}</td>
                        <td className="py-4 pr-4 font-mono text-xs text-slate-600">{a.reference}</td>
                        <td className="py-4 pr-4 text-slate-500">{new Date(a.appliedAt).toLocaleDateString()}</td>
                        <td className="py-4 pr-4"><Badge variant={statusVariant(a.status)}>{statusLabel(a.status)}</Badge></td>
                        <td className="py-4 pr-4">
                          {a.hasAnalysis ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700"><Sparkles className="h-3 w-3" /> Available</span>
                          ) : (
                            <span className="text-xs text-slate-400">Not analyzed</span>
                          )}
                        </td>
                        <td className="py-4 pr-4">
                          <input type="checkbox" checked={selectedIds.includes(a.id)} disabled={!a.hasAnalysis} onChange={() => toggleCompare(a.id)} className="h-4 w-4" title={a.hasAnalysis ? 'Select for comparison (max 3)' : 'Analysis required'} />
                        </td>
                        <td className="py-4 text-right"><Link href={`/dashboard/applications/${a.id}`} className="text-primary font-medium hover:underline">Review</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile cards */}
              <div className="md:hidden space-y-3">
                {apps.map((a) => (
                  <Link key={a.id} href={`/dashboard/applications/${a.id}`} className="block rounded-lg border border-slate-200 p-4 hover:bg-slate-50">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium text-slate-900">{a.candidate?.name || 'Candidate'}</p>
                        <p className="text-sm text-slate-600">{a.job?.title}</p>
                      </div>
                      <Badge variant={statusVariant(a.status)}>{statusLabel(a.status)}</Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono">{a.reference}</span>
                      <span>·</span>
                      <span>{new Date(a.appliedAt).toLocaleDateString()}</span>
                      {a.hasAnalysis && <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 font-medium text-violet-700"><Sparkles className="h-3 w-3" /> AI analysis available</span>}
                    </div>
                  </Link>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between gap-3 text-sm">
                <p className="text-slate-500">Page {page} of {totalPages}</p>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</Button>
                  <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Candidate comparison</CardTitle>
            <p className="mt-1 text-xs text-slate-500">Select up to 3 analyzed applications for the same job. Ranking (when enabled) sorts by the existing validated score only; the recruiter always decides.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={compareRows.length < 2} onClick={() => setRanked((v) => !v)}>{ranked ? 'Ranking on — clear' : 'Rank by score'}</Button>
            <Button size="sm" disabled={selectedIds.length < 2 || comparing} onClick={loadCompare} loading={comparing}>Compare selected ({selectedIds.length}/3)</Button>
          </div>
        </CardHeader>
        <CardContent>
          {compareError && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{compareError}</div>}
          {!compareError && compareRows.length === 0 && (
            <p className="text-sm text-slate-500">No comparison loaded yet. Tick “Compare” on analyzed rows above, then compare.</p>
          )}
          {!compareError && compareRows.length > 0 && notComparable && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              These analyses were produced under different scoring configurations (version or weights differ) — their scores are not directly comparable.
            </div>
          )}
          {!compareError && compareRows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-3 pr-4 font-medium">Metric</th>
                    {displayRows.map((r, idx) => <th key={r.app.id} className="py-3 pr-4 font-medium">{ranked ? `#${idx + 1} ` : ''}{r.app.candidate?.name || 'Candidate'}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Match score', (a: any) => fmtMetric(a.match_score)],
                    ['Required skills', (a: any) => fmtMetric(a.score_breakdown?.required_skills)],
                    ['Experience', (a: any) => fmtMetric(a.score_breakdown?.experience)],
                    ['Education', (a: any) => fmtMetric(a.score_breakdown?.education)],
                    ['Preferred bonus', (a: any) => fmtMetric(a.score_breakdown?.preferred_bonus ?? 0)],
                    ['Confidence', (a: any) => fmtMetric(a.confidence_level)],
                    ['Evidence coverage', (a: any) => fmtPct(a.evidence_coverage)],
                    ['Verification coverage', (a: any) => fmtPct(a.verification_coverage)],
                    ['Scoring version', (a: any) => fmtMetric(a.scoring_version)],
                  ].map(([label, fn]: any) => (
                    <tr key={label} className="border-b border-slate-100 last:border-0">
                      <td className="py-3 pr-4 font-medium text-slate-900">{label}</td>
                      {displayRows.map((r) => <td key={r.app.id} className="py-3 pr-4 text-slate-700">{fn(r.analysis)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!compareError && ranked && displayRows.length > 1 && (
            <p className="mt-3 text-sm text-slate-600">
              Ranked by existing match score: <span className="font-medium">{displayRows[0].app.candidate?.name || 'Candidate'} ({displayRows[0].analysis?.match_score ?? '—'})</span>
              {displayRows[1] ? <> ahead of {displayRows[1].app.candidate?.name || 'Candidate'} ({displayRows[1].analysis?.match_score ?? '—'})</> : null}.
              Review the evidence and gaps above before deciding — ranking never accepts or rejects a candidate.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default function ApplicationsPage() {
  const { user } = useAuth()
  if (user?.role === 'RECRUITER') return <RecruiterApplications />
  return <CandidateApplications />
}
