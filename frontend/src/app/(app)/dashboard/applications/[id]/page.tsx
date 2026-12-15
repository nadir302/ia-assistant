'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Copy, Sparkles, Info, ChevronDown, ChevronUp, Download, AlertCircle, Loader2 } from 'lucide-react'
import { apiFetch, API_URL } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useAuth } from '@/lib/auth'
import { toast } from 'sonner'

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

type HistoryItem = { id: string; previous: string | null; new: string; changedAt: string; note?: string | null }
type AppBase = {
  id: string; reference: string; status: string; appliedAt: string; message: string | null; cvSnapshotName: string | null;
  job: { id: string; title: string; company: string; location: string }
  statusHistory: HistoryItem[]
}
type CandidateProfile = {
  name: string; headline?: string|null; location?: string|null; skills: string[];
  educationSummary?: string|null; experienceSummary?: string|null; certifications?: string|null; languages?: string|null; portfolioLinks?: string|null;
  education: { id: string; institution: string; degree: string; fieldOfStudy?: string|null; startDate?: string|null; endDate?: string|null }[];
  experiences: { id: string; company: string; title: string; location?: string|null; startDate?: string|null; endDate?: string|null; current: boolean; description?: string|null }[];
}
type RecruiterApp = AppBase & { hasAnalysis: boolean; candidate: CandidateProfile }

type Analysis = {
  match_score: number
  qualification_summary: string
  matching_skills: { skill: string; evidence: string; confidence: string; evidence_category?: string | null; contexts?: string[] }[]
  partial_matches: { requirement: string; found: string; explanation: string }[]
  unverified_requirements: { requirement: string; reason: string }[]
  education_analysis: { requirement: string; status: string; evidence: string; note: string }[]
  experience_analysis: { required_level: string; detected_years: number | null; status: string; evidence: string; note: string }[]
  strengths: string[]
  limitations: string[]
  score_breakdown: { required_skills: number | null; experience: number | null; education: number | null; preferred_bonus?: number }
  evidence: { text: string; section: string }[]
  analysis_version: string
  score_coverage?: number | null
  detected_language?: string
  gaps?: string[]
  interview_questions?: string[]
  confidence_level?: string
  evidence_coverage?: number | null
  verification_coverage?: number | null
  scoring_version?: string
  experience_roles?: { title: string; company: string; start_year: number | null; end_year: number | null; currently_employed: boolean; duration_years: number | null; relevance: string; skills_used: string[]; evidence: string; responsibilities?: string[]; employment_type?: string; management_evidence?: string[] }[]
  achievements?: { text: string; section?: string }[]
  languages?: { name: string; evidence?: string }[]
  certifications?: { name: string; evidence?: string }[]
  projects?: { name: string; skills_used: string[]; evidence?: string }[]
  interview_structure?: { requirement: string; category: string; status: string; question: string; mandatory?: boolean }[]
  requirements_report?: { requirement: string; category: string; status: string; evidence?: string; confidence?: string | null; kind?: string | null; section?: string | null; found?: string | null; explanation?: string; unified_status?: string; mandatory?: boolean; page?: number | null; evidence_category?: string | null }[]
  candidate_domains?: { domain: string; domain_key?: string; strength?: string; evidence?: string[]; sources?: string[] }[]
  target_domain?: string | null
  domain_alignment?: string
  contradictions?: string[]
  responsibility_matches?: { requirement: string; evidence?: string; match_type?: string }[]
  career_progression?: { title: string; start_year?: number | null; seniority_hint?: string }[]
  applicable_components?: string[]
  not_applicable_components?: string[]
  createdAt?: string
}

const VALID_NEXT: Record<string, string[]> = {
  APPLIED: ['UNDER_REVIEW','REJECTED'],
  UNDER_REVIEW: ['SHORTLISTED','REJECTED'],
  SHORTLISTED: ['INTERVIEW','REJECTED'],
  INTERVIEW: ['HIRED','REJECTED'],
  HIRED: [],
  REJECTED: [],
}

function ScoreGauge({ value }: { value: number }) {
  const r = 42
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(100, value))
  const offset = c - (pct / 100) * c
  return (
    <div className="flex flex-col items-center">
      <svg width="120" height="120" viewBox="0 0 120 120" className="overflow-visible">
        <circle cx="60" cy="60" r={r} fill="none" stroke="#EDE9FE" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke="#7C3AED" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={offset} transform="rotate(-90 60 60)" />
        <text x="60" y="58" textAnchor="middle" className="fill-slate-900" fontSize="26" fontWeight="700">{value}</text>
        <text x="60" y="76" textAnchor="middle" className="fill-slate-500" fontSize="11">/ 100</text>
      </svg>
      <p className="mt-1 text-sm font-medium text-slate-700">Match indicator</p>
      <p className="text-xs text-slate-500">Decision support only</p>
    </div>
  )
}

function BreakdownBar({ label, value }: { label: string; value: number | null }) {
  const isNull = value === null || value === undefined
  return (
    <div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-slate-700">{label}</span>
        {isNull ? <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">Not verified</span> : <span className="font-medium text-slate-900">{value}/100</span>}
      </div>
      <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
        {!isNull && <div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />}
      </div>
      {isNull && <p className="mt-1 text-xs text-slate-500">No reliable evidence found; this component was not scored.</p>}
    </div>
  )
}

function EvidenceText({ text, highlight }: { text: string; highlight: string }) {
  if (!text) return null
  const idx = text.toLowerCase().indexOf((highlight || '').toLowerCase())
  if (idx < 0) return <span className="text-sm text-slate-700">{text}</span>
  const before = text.slice(0, idx)
  const mid = text.slice(idx, idx + highlight.length)
  const after = text.slice(idx + highlight.length)
  return <span className="text-sm text-slate-700">{before}<mark className="bg-violet-100 text-violet-900 rounded px-0.5">{mid}</mark>{after}</span>
}

function formatError(code?: string, message?: string) {
  switch (code) {
    case 'NO_TEXT_EXTRACTED':
    case 'UNREADABLE_PDF':
      return { title: 'CV text could not be read', body: 'This CV has no readable text, probably a scanned image; review it manually.', neutral: true }
    case 'AI_TIMEOUT':
      return { title: 'Analysis timed out', body: 'The AI analysis took too long. You can try again.', neutral: true }
    case 'AI_UNAVAILABLE':
    case 'AI_SERVICE_ERROR':
      return { title: 'AI service unavailable', body: 'The AI analysis service is temporarily unavailable. Please try again later.', neutral: true }
    case 'ANALYSIS_IN_PROGRESS':
      return { title: 'Analysis in progress', body: 'An analysis is already running for this application. Please wait a moment.', neutral: true }
    case 'AI_INVALID_RESPONSE':
      return { title: 'Invalid AI response', body: 'The AI service returned an unexpected response. Please try again.', neutral: true }
    default:
      return { title: 'Analysis failed', body: message || 'Something went wrong while analyzing this CV.', neutral: true }
  }
}

function CandidateView({ id }: { id: string }) {
  const [app, setApp] = useState<AppBase | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { (async () => {
    try { const data = await apiFetch<{ application: AppBase }>(`/api/applications/${id}`); setApp(data.application) }
    catch (e: any) { setError(e.message || 'Failed to load application.') }
    finally { setLoading(false) }
  })() }, [id])

  if (loading) return <div className="space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-64 w-full" /></div>
  if (error || !app) return <div className="space-y-4"><Link href="/dashboard/applications" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back</Link><div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error || 'Application not found.'}</div></div>

  const copyRef = async () => { try { await navigator.clipboard.writeText(app.reference); toast.success('Reference copied.') } catch { toast.error('Could not copy reference.') } }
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
        <Card>
          <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <div><p className="text-slate-500">Reference</p><p className="font-mono font-medium text-slate-900">{app.reference}</p></div>
              <Button variant="ghost" size="sm" onClick={copyRef} title="Copy reference"><Copy className="h-4 w-4" /></Button>
            </div>
            <div><p className="text-slate-500">Submitted</p><p className="font-medium text-slate-900">{new Date(app.appliedAt).toLocaleString()}</p></div>
            <div><p className="text-slate-500">CV used</p><p className="font-medium text-slate-900">{app.cvSnapshotName || 'CV snapshot'}</p></div>
            <div><p className="text-slate-500">Motivation message</p><p className="mt-1 text-slate-700 whitespace-pre-line">{app.message || <span className="text-slate-400">No message provided.</span>}</p></div>
            <Link href={`/jobs/${app.job.id}`} className="inline-block text-primary hover:underline">View job posting</Link>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function RecruiterView({ id }: { id: string }) {
  const [app, setApp] = useState<RecruiterApp | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [analysisLoading, setAnalysisLoading] = useState(false)
  const [analysisError, setAnalysisError] = useState<{ code?: string; message?: string } | null>(null)
  const [showHow, setShowHow] = useState(false)
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [confirmStatus, setConfirmStatus] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [cvUrl, setCvUrl] = useState<string | null>(null)
  const [cvError, setCvError] = useState<string | null>(null)
  const [feedbackItems, setFeedbackItems] = useState<any[]>([])
  const [fbRating, setFbRating] = useState('3')
  const [fbFocus, setFbFocus] = useState('')
  const [fbComment, setFbComment] = useState('')
  const [fbSubmitting, setFbSubmitting] = useState(false)
  const [analysisHistory, setAnalysisHistory] = useState<{ id: string; matchScore: number; analysisVersion: string; scoringVersion: string; createdAt: string }[]>([])

  const load = async () => {
    setLoading(true); setError(null)
    try {
      const data = await apiFetch<{ application: RecruiterApp }>(`/api/applications/${id}`)
      setApp(data.application)
      if (data.application.hasAnalysis) {
        try {
          const a = await apiFetch<{ analysis: Analysis }>(`/api/applications/${id}/analysis`)
          setAnalysis(a.analysis)
        } catch { /* analysis may not be loadable yet */ }
        try {
          const h = await apiFetch<{ analyses: { id: string; matchScore: number; analysisVersion: string; scoringVersion: string; createdAt: string }[] }>(`/api/applications/${id}/analyses`)
          setAnalysisHistory(Array.isArray(h.analyses) ? h.analyses : [])
        } catch { /* history is optional */ }
      }
      try {
        const fb = await apiFetch<{ feedback: any[] }>(`/api/applications/${id}/interview-feedback`)
        setFeedbackItems(Array.isArray(fb.feedback) ? fb.feedback : [])
      } catch { /* feedback is optional */ }
    } catch (e: any) { setError(e.message || 'Failed to load application.') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [id]) // eslint-disable-line

  // Load CV as blob URL (keeps auth cookie)
  useEffect(() => {
    let revoke: string | null = null
    ;(async () => {
      try {
        const base = API_URL
        const res = await fetch(`${base}/api/applications/${id}/cv`, { credentials: 'include' })
        if (!res.ok) throw new Error('Could not load CV preview.')
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        revoke = url
        setCvUrl(url)
      } catch (e: any) { setCvError(e.message || 'Could not load CV preview.') }
    })()
    return () => { if (revoke) URL.revokeObjectURL(revoke) }
  }, [id])

  const runAnalysis = async () => {
    setAnalysisLoading(true); setAnalysisError(null)
    try {
      const data = await apiFetch<{ analysis: Analysis }>(`/api/applications/${id}/analyze`, { method: 'POST' })
      setAnalysis(data.analysis)
      setApp((prev) => prev ? { ...prev, hasAnalysis: true } : prev)
      toast.success('AI analysis completed.')
    } catch (e: any) {
      setAnalysisError({ code: e?.code, message: e?.message })
    } finally { setAnalysisLoading(false) }
  }

  const submitFeedback = async () => {
    setFbSubmitting(true)
    try {
      const data = await apiFetch<{ feedback: any }>(`/api/applications/${id}/interview-feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating: Number(fbRating), focusArea: fbFocus || undefined, comment: fbComment || undefined }),
      })
      setFeedbackItems((prev) => [data.feedback, ...prev])
      setFbComment('')
      toast.success('Interview feedback saved.')
    } catch (e: any) {
      toast.error(e.message || 'Failed to save feedback.')
    } finally { setFbSubmitting(false) }
  }

  const doStatusChange = async (next: string) => {
    setStatusLoading(true)
    try {
      const data = await apiFetch<{ application: any }>(`/api/applications/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next, note: note || undefined }) })
      setApp((prev) => prev ? { ...prev, status: data.application.status, statusHistory: data.application.statusHistory } : prev)
      setConfirmStatus(null); setNote('')
      toast.success(`Status updated to ${statusLabel(next)}.`)
    } catch (e: any) {
      toast.error(e.message || 'Could not update status.')
    } finally { setStatusLoading(false) }
  }

  const onStatusClick = (next: string) => {
    if (next === 'REJECTED' || next === 'HIRED') { setConfirmStatus(next); return }
    void doStatusChange(next)
  }

  if (loading) return <div className="space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-64 w-full" /></div>
  if (error || !app) return <div className="space-y-4"><Link href="/dashboard/applications" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back</Link><div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error || 'Application not found.'}</div></div>

  const nextStatuses = VALID_NEXT[app.status] || []
  const err = analysisError ? formatError(analysisError.code, analysisError.message) : null

  return (
    <div className="space-y-6">
      <Link href="/dashboard/applications" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back to applications</Link>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Application review</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{app.candidate?.name || 'Candidate'}</h1>
          <p className="mt-1 text-sm text-slate-600">{app.job.title} · {app.job.company}</p>
          <p className="mt-1 text-xs font-mono text-slate-500">{app.reference}</p>
        </div>
        <Badge variant={statusVariant(app.status)} className="self-start">{statusLabel(app.status)}</Badge>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* LEFT */}
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Candidate profile</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div><p className="text-slate-500">Name</p><p className="font-medium text-slate-900">{app.candidate?.name}</p></div>
                <div><p className="text-slate-500">Headline</p><p className="text-slate-700">{app.candidate?.headline || <span className="text-slate-400">Not provided</span>}</p></div>
                <div><p className="text-slate-500">Location</p><p className="text-slate-700">{app.candidate?.location || <span className="text-slate-400">Not provided</span>}</p></div>
                <div><p className="text-slate-500">Languages</p><p className="text-slate-700">{app.candidate?.languages || <span className="text-slate-400">Not provided</span>}</p></div>
              </div>
              <div>
                <p className="text-slate-500">Skills</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(app.candidate?.skills || []).length > 0 ? app.candidate.skills.map((s) => <span key={s} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{s}</span>) : <span className="text-slate-400">No skills listed</span>}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><p className="text-slate-500">Education summary</p><p className="text-slate-700 whitespace-pre-line">{app.candidate?.educationSummary || <span className="text-slate-400">Not provided</span>}</p></div>
                <div><p className="text-slate-500">Experience summary</p><p className="text-slate-700 whitespace-pre-line">{app.candidate?.experienceSummary || <span className="text-slate-400">Not provided</span>}</p></div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><p className="text-slate-500">Certifications</p><p className="text-slate-700 whitespace-pre-line">{app.candidate?.certifications || <span className="text-slate-400">Not provided</span>}</p></div>
                <div><p className="text-slate-500">Links</p><p className="text-slate-700 break-words whitespace-pre-line">{app.candidate?.portfolioLinks || <span className="text-slate-400">Not provided</span>}</p></div>
              </div>
              {(app.candidate?.education || []).length > 0 && (
                <div>
                  <p className="text-slate-500 mb-2">Education</p>
                  <div className="space-y-2">
                    {app.candidate.education.map((e) => (
                      <div key={e.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <p className="font-medium text-slate-900">{e.degree}{e.fieldOfStudy ? ` · ${e.fieldOfStudy}` : ''}</p>
                        <p className="text-slate-600">{e.institution}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {(app.candidate?.experiences || []).length > 0 && (
                <div>
                  <p className="text-slate-500 mb-2">Experience</p>
                  <div className="space-y-2">
                    {app.candidate.experiences.map((e) => (
                      <div key={e.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <p className="font-medium text-slate-900">{e.title} · {e.company}</p>
                        <p className="text-xs text-slate-500">{e.location || ''}{e.current ? ' · Current' : ''}</p>
                        {e.description && <p className="mt-1 text-slate-600 whitespace-pre-line">{e.description}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Motivation message</CardTitle></CardHeader>
            <CardContent>
              <p className="text-sm text-slate-700 whitespace-pre-line">{app.message || <span className="text-slate-400">No message provided.</span>}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Status history</CardTitle></CardHeader>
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
                      {h.note && <p className="mt-1 text-xs text-slate-600">Note: {h.note}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <CardTitle className="text-base">CV (snapshot)</CardTitle>
              {cvUrl && <a href={cvUrl} download={app.cvSnapshotName || 'cv.pdf'} className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"><Download className="h-4 w-4" /> Download</a>}
            </CardHeader>
            <CardContent>
              {cvError && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{cvError}</div>}
              {!cvError && !cvUrl && <Skeleton className="h-96 w-full" />}
              {cvUrl && (
                <iframe src={cvUrl} title="Candidate CV" className="h-[520px] w-full rounded-lg border border-slate-200 bg-white" />
              )}
            </CardContent>
          </Card>
        </div>

        {/* RIGHT */}
        <div className="space-y-6">
          <Card className="border-violet-200">
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base flex items-center gap-2"><Sparkles className="h-4 w-4 text-violet-600" /> AI-assisted analysis</CardTitle>
                  <p className="mt-2 text-sm text-slate-600">Decision support only. The AI never accepts, rejects or ranks candidates. The final decision belongs to the recruiter.</p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              {!analysis && !analysisLoading && !analysisError && (
                <div className="rounded-lg border border-violet-100 bg-violet-50/50 p-5">
                  <p className="text-sm font-medium text-slate-900">No analysis yet</p>
                  <p className="mt-1 text-sm text-slate-600">Run an evidence-based analysis of this CV against the job requirements. It can take several seconds.</p>
                  <Button className="mt-4" onClick={runAnalysis}><Sparkles className="h-4 w-4" /> Analyze CV</Button>
                </div>
              )}

              {analysisLoading && (
                <div className="rounded-lg border border-violet-100 bg-violet-50/50 p-6 flex items-center gap-3 text-sm text-violet-800">
                  <Loader2 className="h-5 w-5 animate-spin" /> Analyzing CV... this can take a few seconds.
                </div>
              )}

              {err && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 mt-0.5 flex-none" />
                    <div>
                      <p className="font-medium">{err.title}</p>
                      <p className="mt-1 text-red-700">{err.body}</p>
                      <Button variant="outline" size="sm" className="mt-3" onClick={runAnalysis} disabled={analysisLoading}>Retry analysis</Button>
                    </div>
                  </div>
                </div>
              )}

              {analysis && !analysisLoading && (
                <>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <ScoreGauge value={analysis.match_score} />
                    <div className="flex-1 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-violet-700 hover:underline" onClick={() => setShowHow(v => !v)}>
                          <Info className="h-3.5 w-3.5" /> How is this calculated? {showHow ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                        <Button variant="outline" size="sm" onClick={runAnalysis} disabled={analysisLoading}><Sparkles className="h-4 w-4" /> Re-analyze</Button>
                      </div>
                      {showHow && (
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
                          <p><span className="font-medium text-slate-700">Weights:</span> required skills 60%, experience 25%, education 15%.</p>
                          <p>Preferred skills can add a small bonus (up to 5 points). Unverified items add no points but are not penalties.</p>
                          <p>The result is a match indicator (0–100), not a hiring decision or probability.</p>
                        </div>
                      )}
                      <div className="space-y-3">
                        <BreakdownBar label="Required skills" value={analysis.score_breakdown?.required_skills ?? null} />
                        <BreakdownBar label="Experience" value={analysis.score_breakdown?.experience ?? null} />
                        <BreakdownBar label="Education" value={analysis.score_breakdown?.education ?? null} />
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="text-sm font-medium text-slate-900">Summary</p>
                    <p className="mt-1 text-sm text-slate-700">{analysis.qualification_summary}</p>
                  </div>

                  <div>
                    <p className="text-sm font-medium text-slate-900">Matching skills (verified evidence)</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {analysis.matching_skills.length === 0 && <span className="text-sm text-slate-500">No verified skill matches.</span>}
                      {analysis.matching_skills.map((m) => (
                        <button key={m.skill} type="button" onClick={() => setExpandedSkill(expandedSkill === m.skill ? null : m.skill)} className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100">
                          {m.skill}
                        </button>
                      ))}
                    </div>
                    {expandedSkill && (() => {
                      const m = analysis.matching_skills.find(x => x.skill === expandedSkill)
                      if (!m) return null
                      return (
                        <div className="mt-3 rounded-lg border border-emerald-100 bg-emerald-50/50 p-3">
                          <p className="text-xs font-medium text-emerald-900 mb-1">Evidence for "{m.skill}"</p>
                          <EvidenceText text={m.evidence} highlight={m.skill} />
                        </div>
                      )
                    })()}
                  </div>

                  <div>
                    <p className="text-sm font-medium text-slate-900">Partial matches</p>
                    <div className="mt-2 space-y-2">
                      {analysis.partial_matches.length === 0 && <p className="text-sm text-slate-500">None.</p>}
                      {analysis.partial_matches.map((p, i) => (
                        <div key={i} className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
                          <p className="font-medium text-amber-900">{p.requirement}</p>
                          <p className="text-amber-800 mt-1">Found: {p.found}</p>
                          <p className="text-slate-700 mt-1">{p.explanation}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-sm font-medium text-slate-900">Unverified requirements</p>
                    <div className="mt-2 space-y-2">
                      {analysis.unverified_requirements.length === 0 && <p className="text-sm text-slate-500">None.</p>}
                      {analysis.unverified_requirements.map((u, i) => (
                        <div key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                          <p className="font-medium text-slate-800">{u.requirement}</p>
                          <p className="text-slate-600 mt-1">Not confirmed in the CV. {u.reason}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-sm font-medium text-slate-900">Education analysis</p>
                    <div className="mt-2 space-y-2">
                      {analysis.education_analysis.map((e, i) => (
                        <div key={i} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                          <div className="flex items-center justify-between gap-2"><p className="font-medium text-slate-900">{e.requirement}</p><span className="text-xs rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{e.status}</span></div>
                          {e.evidence && <p className="mt-1 text-slate-600">Evidence: <span className="font-mono text-xs">{e.evidence}</span></p>}
                          <p className="mt-1 text-slate-600">{e.note}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-sm font-medium text-slate-900">Experience analysis</p>
                    <div className="mt-2 space-y-2">
                      {analysis.experience_analysis.map((e, i) => (
                        <div key={i} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                          <div className="flex items-center justify-between gap-2"><p className="font-medium text-slate-900">Level: {e.required_level}</p><span className="text-xs rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{e.status}</span></div>
                          <p className="mt-1 text-slate-600">Detected years: {e.detected_years ?? 'Not verified'}</p>
                          {e.evidence && <p className="mt-1 text-slate-600">Evidence: <span className="font-mono text-xs">{e.evidence}</span></p>}
                          <p className="mt-1 text-slate-600">{e.note}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-sm font-medium text-slate-900">Strengths</p>
                      <ul className="mt-2 space-y-1 text-sm text-slate-700 list-disc pl-5">
                        {analysis.strengths.length === 0 ? <li className="text-slate-500">None noted.</li> : analysis.strengths.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-900">Limitations</p>
                      <ul className="mt-2 space-y-1 text-sm text-slate-700 list-disc pl-5">
                        {analysis.limitations.length === 0 ? <li className="text-slate-500">None noted.</li> : analysis.limitations.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    </div>
                  </div>

                  {typeof analysis.score_coverage === 'number' && (
                    <p className="text-sm text-slate-600">Score coverage: {Math.round(analysis.score_coverage * 100)}% of applicable criteria verified{analysis.detected_language ? ` · CV detected language: ${analysis.detected_language}` : ''}</p>
                  )}
                  {Array.isArray(analysis.requirements_report) && analysis.requirements_report.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-slate-900">Requirement-by-requirement evaluation</p>
                      <div className="mt-2 space-y-2">
                        {analysis.requirements_report.map((r, i) => (
                          <div key={i} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium text-slate-900">{r.requirement}</p>
                              {r.mandatory && <Badge variant="warning">Mandatory</Badge>}
                              {r.unified_status && <span className="text-xs rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{r.unified_status}</span>}
                              {r.evidence_category && <span className="text-xs rounded-full bg-blue-50 px-2 py-0.5 text-blue-700">{r.evidence_category}</span>}
                              {typeof r.page === 'number' && <span className="text-xs text-slate-500">CV page {r.page}</span>}
                            </div>
                            {r.evidence ? <p className="mt-1 text-slate-600">Evidence: <span className="font-mono text-xs">{r.evidence}</span>{r.section ? <span className="text-xs text-slate-500"> ({r.section})</span> : null}</p> : null}
                            {r.explanation && <p className="mt-1 text-slate-600">{r.explanation}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {Array.isArray(analysis.gaps) && analysis.gaps.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-slate-900">Gaps to verify</p>
                      <ul className="mt-2 space-y-1 text-sm text-slate-700 list-disc pl-5">
                        {analysis.gaps.map((g, i) => <li key={i}>{g}</li>)}
                      </ul>
                    </div>
                  )}
                  {Array.isArray(analysis.interview_questions) && analysis.interview_questions.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-slate-900">Suggested interview questions</p>
                      <ul className="mt-2 space-y-1 text-sm text-slate-700 list-disc pl-5">
                        {analysis.interview_questions.map((q, i) => <li key={i}>{q}</li>)}
                      </ul>
                    </div>
                  )}

                  {(typeof analysis.evidence_coverage === 'number' || typeof analysis.verification_coverage === 'number' || analysis.confidence_level) && (
                    <p className="text-sm text-slate-600">
                      {analysis.confidence_level ? `Confidence: ${analysis.confidence_level}` : ''}
                      {typeof analysis.evidence_coverage === 'number' ? ` · Evidence coverage: ${Math.round(analysis.evidence_coverage * 100)}%` : ''}
                      {typeof analysis.verification_coverage === 'number' ? ` · Verification coverage: ${Math.round(analysis.verification_coverage * 100)}%` : ''}
                      {analysis.scoring_version ? ` · Scoring v${analysis.scoring_version}` : ''}
                    </p>
                  )}
                  {Array.isArray(analysis.not_applicable_components) && analysis.not_applicable_components.length > 0 && (
                    <p className="text-sm text-slate-500">
                      Not applicable (not specified in this job, excluded from coverage): {analysis.not_applicable_components.map((c) => c.replace(/_/g, ' ')).join(', ')}
                    </p>
                  )}
                  {Array.isArray(analysis.candidate_domains) && analysis.candidate_domains.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-slate-900">Professional domains (evidence-based, not scored)</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {analysis.candidate_domains.map((d, i) => (
                          <span key={i} className="text-xs rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">{d.domain}{d.strength ? ` · ${d.strength}` : ''}</span>
                        ))}
                      </div>
                      {analysis.domain_alignment && <p className="mt-1 text-sm text-slate-600">{analysis.domain_alignment}{analysis.target_domain ? ` Target domain: ${analysis.target_domain}.` : ''}</p>}
                    </div>
                  )}
                  {Array.isArray(analysis.contradictions) && analysis.contradictions.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                      <p className="text-sm font-medium text-amber-900">Contradictions to verify</p>
                      <ul className="mt-1 space-y-1 text-sm text-amber-800 list-disc pl-5">
                        {analysis.contradictions.map((c, i) => <li key={i}>{c}</li>)}
                      </ul>
                    </div>
                  )}
                  {Array.isArray(analysis.responsibility_matches) && analysis.responsibility_matches.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-slate-900">Related responsibility evidence</p>
                      <ul className="mt-1 space-y-1 text-sm text-slate-700 list-disc pl-5">
                        {analysis.responsibility_matches.map((m, i) => <li key={i}><span className="font-medium">{m.requirement}</span> — related evidence: <span className="font-mono text-xs">{m.evidence}</span></li>)}
                      </ul>
                    </div>
                  )}
                  {Array.isArray(analysis.experience_roles) && analysis.experience_roles.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-slate-900">Professional experience by role</p>
                      <ul className="mt-2 space-y-1 text-sm text-slate-700 list-disc pl-5">
                        {analysis.experience_roles.map((r, i) => (
                          <li key={i}>{r.title}{r.company ? ` — ${r.company}` : ''}{r.start_year ? ` (${r.start_year}–${r.end_year ?? 'present'})` : ''} · {r.relevance}{typeof r.duration_years === 'number' ? ` · ${r.duration_years} yrs` : ''}{r.employment_type && r.employment_type !== 'unknown' ? ` · ${r.employment_type}` : ''}{r.skills_used?.length ? ` · Skills: ${r.skills_used.join(', ')}` : ''}
                            {Array.isArray(r.responsibilities) && r.responsibilities.length > 0 && (
                              <span className="block text-xs text-slate-500">Responsibilities: {r.responsibilities.join('; ')}</span>
                            )}
                            {Array.isArray(r.management_evidence) && r.management_evidence.length > 0 && (
                              <span className="block text-xs text-slate-500">Management: {r.management_evidence.join('; ')}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {Array.isArray(analysis.achievements) && analysis.achievements.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-slate-900">Measurable achievements (from CV text)</p>
                      <ul className="mt-2 space-y-1 text-sm text-slate-700 list-disc pl-5">
                        {analysis.achievements.map((a, i) => <li key={i}>{a.text}</li>)}
                      </ul>
                    </div>
                  )}
                  {(Array.isArray(analysis.languages) && analysis.languages.length > 0) && (
                    <p className="text-sm text-slate-600">Languages: {analysis.languages.map((l) => l.name).join(', ')}</p>
                  )}
                  {Array.isArray(analysis.certifications) && analysis.certifications.length > 0 && (
                    <p className="text-sm text-slate-600">Certifications: {analysis.certifications.map((c) => c.name).join('; ')}</p>
                  )}
                  {Array.isArray(analysis.projects) && analysis.projects.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-slate-900">Projects</p>
                      <ul className="mt-2 space-y-1 text-sm text-slate-700 list-disc pl-5">
                        {analysis.projects.map((p, i) => <li key={i}>{p.name}{p.skills_used?.length ? ` · ${p.skills_used.join(', ')}` : ''}</li>)}
                      </ul>
                    </div>
                  )}

                  <div className="space-y-3 border-t border-slate-200 pt-4">
                    <p className="text-sm font-medium text-slate-900">Interview feedback</p>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="space-y-1">
                        <label className="text-xs text-slate-600">Rating (1–5)</label>
                        <select value={fbRating} onChange={(e) => setFbRating(e.target.value)} className="h-9 rounded-lg border border-input bg-white px-2 text-sm">
                          {[1,2,3,4,5].map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </div>
                      <div className="space-y-1 flex-1 min-w-40">
                        <label className="text-xs text-slate-600">Focus area (optional)</label>
                        <input value={fbFocus} onChange={(e) => setFbFocus(e.target.value)} placeholder="Requirement or topic" className="h-9 w-full rounded-lg border border-input bg-white px-3 text-sm" />
                      </div>
                      <Button type="button" size="sm" onClick={submitFeedback} loading={fbSubmitting}>Add feedback</Button>
                    </div>
                    <input value={fbComment} onChange={(e) => setFbComment(e.target.value)} placeholder="Structured note (optional)" className="h-9 w-full rounded-lg border border-input bg-white px-3 text-sm" />
                    {feedbackItems.length > 0 ? (
                      <ul className="space-y-1 text-sm text-slate-700">
                        {feedbackItems.map((f: any, i: number) => <li key={f.id || i}>★ {f.rating}{f.focusArea ? ` · ${f.focusArea}` : ''}{f.comment ? ` — ${f.comment}` : ''} <span className="text-xs text-slate-500">({new Date(f.createdAt).toLocaleString()})</span></li>)}
                      </ul>
                    ) : <p className="text-xs text-slate-500">No interview feedback recorded yet.</p>}
                  </div>

                  <p className="text-xs text-slate-500">Analysis version: {analysis.analysis_version}{analysis.scoring_version ? ` · Scoring v${analysis.scoring_version}` : ''}{analysis.createdAt ? ` · ${new Date(analysis.createdAt).toLocaleString()}` : ''}</p>
                  {analysisHistory.length > 1 && (
                    <div>
                      <p className="text-sm font-medium text-slate-900">Analysis history (previous versions preserved)</p>
                      <ul className="mt-1 space-y-1 text-xs text-slate-600">
                        {analysisHistory.map((h) => (
                          <li key={h.id}>{new Date(h.createdAt).toLocaleString()} · score {h.matchScore} · analysis v{h.analysisVersion} · scoring v{h.scoringVersion}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Status actions</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-slate-600">Status changes are recorded as a human recruiter action. The AI never changes application status.</p>
              {nextStatuses.length === 0 ? (
                <p className="text-sm text-slate-500">This application is in a terminal state ({statusLabel(app.status)}).</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {nextStatuses.map((s) => (
                    <Button key={s} variant={s === 'REJECTED' ? 'outline' : 'default'} className={s === 'REJECTED' ? 'border-red-200 text-red-700 hover:bg-red-50' : ''} disabled={statusLoading} onClick={() => onStatusClick(s)}>
                      {statusLabel(s)}
                    </Button>
                  ))}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700">Optional note (saved with status change)</label>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className="mt-2 w-full rounded-lg border border-input bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring" placeholder="Add a short note for the timeline (optional)..." />
                <p className="mt-1 text-xs text-slate-500">{note.length}/500</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmStatus}
        title={confirmStatus === 'HIRED' ? 'Mark as hired?' : 'Reject application?'}
        description={confirmStatus === 'HIRED'
          ? 'This will mark the application as Hired. Hired is a final status and cannot be changed later.'
          : 'This will mark the application as Rejected. Rejected is a final status and cannot be changed later.'}
        confirmLabel={confirmStatus === 'HIRED' ? 'Confirm hired' : 'Confirm rejection'}
        confirmVariant={confirmStatus === 'REJECTED' ? 'destructive' : 'default'}
        loading={statusLoading}
        onConfirm={() => confirmStatus && doStatusChange(confirmStatus)}
        onClose={() => setConfirmStatus(null)}
      />
    </div>
  )
}

export default function ApplicationDetailPage() {
  const params = useParams<{ id: string }>()
  const { user } = useAuth()
  if (user?.role === 'RECRUITER') return <RecruiterView id={params.id} />
  return <CandidateView id={params.id} />
}
