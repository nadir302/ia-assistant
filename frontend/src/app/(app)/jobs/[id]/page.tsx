'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { MapPin, Briefcase, Clock, Building2, Calendar, ArrowLeft, GraduationCap, CheckCircle2 } from 'lucide-react'
import { apiFetch } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/lib/auth'

type Job = {
  id: string; title: string; description: string; responsibilities: string[]; requirements: string[];
  requiredSkills: string[]; preferredSkills: string[]; location: string; employmentType: string;
  experienceLevel: string; educationRequirement: string | null; salaryMin: number | null; salaryMax: number | null;
  salaryCurrency: string | null; applicationDeadline: string | null; createdAt: string; status: string;
  company: { id: string; name: string; location: string | null; description: string | null; website: string | null; industry: string | null }
}

export default function JobDetailPage() {
  const params = useParams<{ id: string }>()
  const { user } = useAuth()
  const [job, setJob] = useState<Job | null>(null)
  const [hasApplied, setHasApplied] = useState(false)
  const [applicationId, setApplicationId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [cvCount, setCvCount] = useState<number | null>(null)

  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch<{ job: Job; hasApplied?: boolean; applicationId?: string | null }>(`/api/jobs/${params.id}`)
        setJob(data.job)
        setHasApplied(!!data.hasApplied)
        setApplicationId(data.applicationId || null)
      } catch (e: any) { setError(e.message || 'Failed to load job.') }
      finally { setLoading(false) }
    })()
  }, [params.id])

  useEffect(() => {
    if (user?.role === 'CANDIDATE') {
      apiFetch<{ cvs: any[] }>('/api/candidates/me/cvs').then(d => setCvCount((d.cvs || []).length)).catch(() => setCvCount(null))
    }
  }, [user?.role])

  if (loading) return <div className="space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-64 w-full" /></div>
  if (error || !job) return (
    <div className="space-y-4">
      <Link href="/jobs" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back to jobs</Link>
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error || 'Job not found.'}</div>
    </div>
  )

  const salary = job.salaryMin || job.salaryMax
    ? `${job.salaryCurrency || ''} ${job.salaryMin?.toLocaleString() ?? ''}${job.salaryMin && job.salaryMax ? ' - ' : ''}${job.salaryMax?.toLocaleString() ?? ''}`.trim()
    : null

  const noCv = user?.role === 'CANDIDATE' && cvCount === 0

  return (
    <div className="space-y-6">
      <Link href="/jobs" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Back to jobs</Link>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6 min-w-0">
          <Card>
            <CardContent className="p-6">
              <div className="flex flex-wrap gap-2 mb-3">
                <Badge variant="secondary">{job.employmentType}</Badge>
                <Badge variant="outline">{job.experienceLevel}</Badge>
                {hasApplied && <Badge variant="success">Already applied</Badge>}
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{job.title}</h1>
              <p className="mt-2 text-base text-slate-700">{job.company?.name}</p>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-slate-400" />{job.location}</span>
                <span className="inline-flex items-center gap-1.5"><Briefcase className="h-4 w-4 text-slate-400" />{job.employmentType}</span>
                <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4 text-slate-400" />Posted {new Date(job.createdAt).toLocaleDateString()}</span>
                {job.applicationDeadline && <span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4 text-slate-400" />Apply by {new Date(job.applicationDeadline).toLocaleDateString()}</span>}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">About the role</CardTitle></CardHeader>
            <CardContent className="space-y-5">
              <p className="text-sm text-slate-700 whitespace-pre-line">{job.description}</p>
              {job.responsibilities?.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 mb-2">Responsibilities</h3>
                  <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
                    {job.responsibilities.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}
              {job.requirements?.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 mb-2">Requirements</h3>
                  <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
                    {job.requirements.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Skills</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">Required</p>
                <div className="flex flex-wrap gap-2">
                  {(job.requiredSkills?.length ? job.requiredSkills : ['None specified']).map((s) => <Badge key={s} variant="default">{s}</Badge>)}
                </div>
              </div>
              {job.preferredSkills?.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">Nice to have</p>
                  <div className="flex flex-wrap gap-2">
                    {job.preferredSkills.map((s) => <Badge key={s} variant="outline">{s}</Badge>)}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">About {job.company?.name}</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-700">
              <div className="flex items-center gap-2 text-slate-600"><Building2 className="h-4 w-4" />{job.company?.name}{job.company?.industry ? ` · ${job.company.industry}` : ''}</div>
              {job.company?.location && <div className="flex items-center gap-2 text-slate-600"><MapPin className="h-4 w-4" />{job.company.location}</div>}
              {job.company?.description && <p className="pt-2 whitespace-pre-line">{job.company.description}</p>}
              {job.company?.website && <a href={job.company.website} target="_blank" rel="noreferrer" className="inline-block text-primary hover:underline">{job.company.website}</a>}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <div className="lg:sticky lg:top-20">
            <Card>
              <CardHeader><CardTitle className="text-base">Apply for this role</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {salary && <div><p className="text-xs text-slate-500">Salary range</p><p className="text-sm font-medium text-slate-900">{salary}</p></div>}
                {job.educationRequirement && <div className="flex items-start gap-2 text-sm text-slate-600"><GraduationCap className="h-4 w-4 mt-0.5 text-slate-400" /><span>{job.educationRequirement}</span></div>}
                {job.applicationDeadline && <div className="text-sm text-slate-600"><span className="text-slate-500">Deadline: </span>{new Date(job.applicationDeadline).toLocaleDateString()}</div>}

                {user?.role === 'CANDIDATE' ? (
                  hasApplied ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                        <CheckCircle2 className="h-4 w-4 flex-none" />
                        <span className="font-medium">Already applied</span>
                      </div>
                      <Link href={applicationId ? `/dashboard/applications/${applicationId}` : '/dashboard/applications'} className="block">
                        <Button variant="outline" className="w-full">View application</Button>
                      </Link>
                    </div>
                  ) : noCv ? (
                    <div className="space-y-3">
                      <p className="text-sm text-slate-600">You need a CV before applying. Upload one in your profile.</p>
                      <Link href="/dashboard/profile" className="block"><Button className="w-full">Upload a CV</Button></Link>
                    </div>
                  ) : (
                    <Link href={`/jobs/${job.id}/apply`} className="block">
                      <Button className="w-full">Apply now</Button>
                    </Link>
                  )
                ) : user ? (
                  <p className="text-sm text-slate-600">Sign in as a candidate to apply for this role.</p>
                ) : (
                  <div className="space-y-3">
                    <Link href={`/candidates/continue?next=${encodeURIComponent(`/jobs/${job.id}/apply`)}`} className="block">
                      <Button className="w-full">Apply now</Button>
                    </Link>
                    <p className="text-xs text-slate-500">
                      Already have a candidate account?{' '}
                      <Link href="/candidates/login" className="text-primary hover:underline">Sign in</Link>
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
