'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, Copy, FileText, Upload } from 'lucide-react'
import { apiFetch } from '@/lib/utils'
import { useAuth } from '@/lib/auth'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'

type Job = { id: string; title: string; location: string; company: { name: string } }
type CV = { id: string; originalName: string; isDefault: boolean; createdAt: string; size: number }

type Step = 1 | 2 | 3 | 4

const steps = [
  { n: 1, label: 'Select CV' },
  { n: 2, label: 'Message' },
  { n: 3, label: 'Review' },
  { n: 4, label: 'Confirm' },
]

export default function ApplyPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const { user } = useAuth()
  const [job, setJob] = useState<Job | null>(null)
  const [hasApplied, setHasApplied] = useState(false)
  const [existingAppId, setExistingAppId] = useState<string | null>(null)
  const [cvs, setCvs] = useState<CV[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [step, setStep] = useState<Step>(1)
  const [selectedCvId, setSelectedCvId] = useState<string>('')
  const [tailoredFile, setTailoredFile] = useState<File | null>(null)
  const [useTailored, setUseTailored] = useState(false)
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<any>(null)

  useEffect(() => {
    (async () => {
      try {
        const [jobData, cvData] = await Promise.all([
          apiFetch<{ job: Job; hasApplied?: boolean; applicationId?: string | null }>(`/api/jobs/${params.id}`),
          apiFetch<{ cvs: CV[] }>('/api/candidates/me/cvs'),
        ])
        setJob(jobData.job)
        setHasApplied(!!jobData.hasApplied)
        setExistingAppId(jobData.applicationId || null)
        setCvs(cvData.cvs || [])
        const def = (cvData.cvs || []).find((c: CV) => c.isDefault) || (cvData.cvs || [])[0]
        if (def) setSelectedCvId(def.id)
      } catch (e: any) { setError(e.message || 'Failed to load application form.') }
      finally { setLoading(false) }
    })()
  }, [params.id])

  const selectedCv = useMemo(() => cvs.find(c => c.id === selectedCvId) || null, [cvs, selectedCvId])

  if (loading) return <div className="space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-64 w-full" /></div>
  if (error || !job) return (
    <div className="space-y-4">
      <Link href={`/jobs/${params.id}`} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back to job</Link>
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error || 'Job not found.'}</div>
    </div>
  )

  if (user?.role !== 'CANDIDATE') {
    return <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Only candidates can apply to jobs.</div>
  }

  if (hasApplied && !confirmation) {
    return (
      <div className="max-w-2xl space-y-4">
        <Link href={`/jobs/${params.id}`} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back to job</Link>
        <Card><CardContent className="p-6 space-y-4">
          <div className="flex items-center gap-2 text-emerald-700"><CheckCircle2 className="h-5 w-5" /><span className="font-medium">You have already applied to this job.</span></div>
          <Link href={existingAppId ? `/dashboard/applications/${existingAppId}` : '/dashboard/applications'}><Button>View application</Button></Link>
        </CardContent></Card>
      </div>
    )
  }

  const canNextFromStep1 = (useTailored ? !!tailoredFile : !!selectedCvId)
  const canNextFromStep2 = message.length <= 2000

  const submit = async () => {
    if (submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      let res: Response
      const url = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000') + '/api/applications'
      if (useTailored && tailoredFile) {
        const fd = new FormData()
        fd.append('jobId', job.id)
        fd.append('motivationMessage', message)
        fd.append('cvFile', tailoredFile)
        res = await fetch(url, { method: 'POST', body: fd, credentials: 'include' })
      } else {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ jobId: job.id, cvId: selectedCvId, motivationMessage: message || null }),
        })
      }
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (data?.error?.code === 'ALREADY_APPLIED') {
          setHasApplied(true)
          setSubmitError('You have already applied to this job.')
          return
        }
        throw new Error(data?.error?.message || data?.error?.fields?.cvFile || data?.error?.fields?.cvId || 'Application failed.')
      }
      setConfirmation(data.application)
      setStep(4)
    } catch (e: any) {
      setSubmitError(e.message || 'Application failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const copyRef = async () => {
    if (!confirmation?.reference) return
    try { await navigator.clipboard.writeText(confirmation.reference); toast.success('Reference copied.') } catch { toast.error('Could not copy reference.') }
  }

  if (confirmation) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><CheckCircle2 className="h-7 w-7" /></div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Application submitted</h1>
          <p className="mt-2 text-sm text-slate-600">Your application has been received. You can track its status from your applications page.</p>
        </div>
        <Card>
          <CardContent className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Reference number</p>
                <p className="mt-1 text-lg font-semibold text-slate-900">{confirmation.reference}</p>
              </div>
              <Button variant="outline" size="sm" onClick={copyRef}><Copy className="h-4 w-4" /> Copy</Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 text-sm">
              <div><p className="text-slate-500">Job</p><p className="font-medium text-slate-900">{confirmation.job?.title}</p></div>
              <div><p className="text-slate-500">Company</p><p className="font-medium text-slate-900">{confirmation.job?.company}</p></div>
              <div><p className="text-slate-500">Submitted</p><p className="font-medium text-slate-900">{new Date(confirmation.appliedAt).toLocaleString()}</p></div>
              <div><p className="text-slate-500">Status</p><Badge variant="info">{confirmation.status}</Badge></div>
            </div>
          </CardContent>
        </Card>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link href="/dashboard/applications"><Button>Go to Application History</Button></Link>
          <Link href="/jobs"><Button variant="outline">Browse more jobs</Button></Link>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <Link href={`/jobs/${params.id}`} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back to job</Link>
      <div>
        <p className="text-sm font-medium text-primary">Apply</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{job.title}</h1>
        <p className="mt-1 text-sm text-slate-600">{job.company?.name} · {job.location}</p>
      </div>

      {/* Stepper */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {steps.filter(s => s.n !== 4).map((s, i) => (
          <div key={s.n} className="flex items-center gap-2 shrink-0">
            <div className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${step >= s.n ? 'bg-primary text-white' : 'bg-slate-100 text-slate-500'}`}>{s.n}</div>
            <span className={`text-sm ${step === s.n ? 'text-slate-900 font-medium' : 'text-slate-500'}`}>{s.label}</span>
            {i < 2 && <div className="w-8 h-px bg-slate-200 mx-1" />}
          </div>
        ))}
      </div>

      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Select a CV</CardTitle>
            <CardDescription>Choose an existing CV or upload a tailored PDF for this application.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {cvs.length === 0 && !useTailored && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                You don&apos;t have a CV yet. Upload a tailored CV below, or <Link href="/dashboard/profile" className="underline font-medium">go to your profile</Link> to add one.
              </div>
            )}
            <div className="space-y-2">
              {cvs.map((cv) => (
                <label key={cv.id} className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer ${!useTailored && selectedCvId === cv.id ? 'border-primary bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <input type="radio" name="cv" className="mt-1" checked={!useTailored && selectedCvId === cv.id} onChange={() => { setUseTailored(false); setSelectedCvId(cv.id); setTailoredFile(null) }} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-slate-900">{cv.originalName}</span>
                      {cv.isDefault && <Badge variant="success">Default</Badge>}
                    </div>
                    <p className="text-xs text-slate-500">Uploaded {new Date(cv.createdAt).toLocaleDateString()}</p>
                  </div>
                </label>
              ))}
            </div>

            <div className="border-t border-slate-200 pt-4">
              <label className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer ${useTailored ? 'border-primary bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'}`}>
                <input type="radio" name="cv" className="mt-1" checked={useTailored} onChange={() => setUseTailored(true)} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><Upload className="h-4 w-4 text-slate-500" /><span className="text-sm font-medium text-slate-900">Upload a tailored CV (PDF)</span></div>
                  <p className="text-xs text-slate-500 mt-1">This PDF will be saved to your CVs (not default) and used for this application.</p>
                  {useTailored && (
                    <div className="mt-3">
                      <input type="file" accept="application/pdf,.pdf" onChange={(e) => {
                        const f = e.target.files?.[0] || null
                        if (f && f.type !== 'application/pdf') { toast.error('Only PDF files are allowed.'); e.target.value=''; return }
                        if (f && f.size > 5 * 1024 * 1024) { toast.error('Max size is 5 MB.'); e.target.value=''; return }
                        setTailoredFile(f)
                      }} className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-blue-700" />
                      {tailoredFile && <p className="mt-2 text-xs text-slate-600 flex items-center gap-1"><FileText className="h-3.5 w-3.5" />{tailoredFile.name}</p>}
                    </div>
                  )}
                </div>
              </label>
            </div>

            <div className="flex justify-end">
              <Button onClick={() => setStep(2)} disabled={!canNextFromStep1}>Continue</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Motivation message (optional)</CardTitle>
            <CardDescription>Add a short note for the recruiter. Keep it clear and relevant.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Textarea rows={6} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Why are you interested in this role? (optional)" maxLength={2100} />
              <div className="flex justify-between text-xs">
                <span className={message.length > 2000 ? 'text-red-600' : 'text-slate-500'}>{message.length} / 2000</span>
                {message.length > 2000 && <span className="text-red-600">Message is too long.</span>}
              </div>
            </div>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)}>Back</Button>
              <Button onClick={() => setStep(3)} disabled={!canNextFromStep2}>Continue to review</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Review your application</CardTitle>
            <CardDescription>Confirm everything looks right before submitting.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 text-sm">
              <div><p className="text-slate-500">Job</p><p className="font-medium text-slate-900">{job.title}</p></div>
              <div><p className="text-slate-500">Company</p><p className="font-medium text-slate-900">{job.company?.name}</p></div>
              <div>
                <p className="text-slate-500">CV</p>
                <p className="font-medium text-slate-900">{useTailored ? (tailoredFile?.name || 'Uploaded PDF') : (selectedCv?.originalName || '—')}</p>
                {!useTailored && selectedCv && <p className="text-xs text-slate-500">Uploaded {new Date(selectedCv.createdAt).toLocaleDateString()}</p>}
                {useTailored && <p className="text-xs text-slate-500">Tailored upload</p>}
              </div>
              <div><p className="text-slate-500">Status after submit</p><Badge variant="info">APPLIED</Badge></div>
            </div>
            <div>
              <p className="text-sm text-slate-500">Motivation message</p>
              <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 whitespace-pre-line min-h-[60px]">
                {message.trim() || <span className="text-slate-400">No message provided.</span>}
              </div>
            </div>

            {submitError && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{submitError}</div>}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
              <Button variant="outline" onClick={() => setStep(2)} disabled={submitting}>Back / Edit</Button>
              <Button onClick={submit} loading={submitting} disabled={submitting}>Submit application</Button>
            </div>
            <p className="text-xs text-slate-500">By submitting, a snapshot of your selected CV will be attached to this application. Future CV changes won&apos;t affect it.</p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
