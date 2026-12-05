'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/utils'
import { JobForm } from '@/components/jobs/job-form'
import { Skeleton } from '@/components/ui/skeleton'

export default function EditJobPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const [job, setJob] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch<{ job: any }>(`/api/jobs/${params.id}/manage`)
        setJob(data.job)
      } catch (e: any) { setError(e.message || 'Failed to load job.') }
      finally { setLoading(false) }
    })()
  }, [params.id])

  if (loading) return <div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-64 w-full" /></div>
  if (error) return <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
  if (!job) return null

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-primary">Recruiter</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Edit job</h1>
        <p className="mt-2 text-sm text-slate-600">Update the job details. Publishing is managed from the jobs list.</p>
      </div>
      <JobForm
        submitLabel="Save changes"
        defaultValues={{
          title: job.title,
          description: job.description,
          responsibilitiesText: (job.responsibilities || []).join('\n'),
          requirementsText: (job.requirements || []).join('\n'),
          requiredSkills: job.requiredSkills || [],
          preferredSkills: job.preferredSkills || [],
          location: job.location,
          employmentType: job.employmentType,
          experienceLevel: job.experienceLevel,
          educationRequirement: job.educationRequirement || '',
          salaryMin: job.salaryMin?.toString() || '',
          salaryMax: job.salaryMax?.toString() || '',
          salaryCurrency: job.salaryCurrency || 'EUR',
          applicationDeadline: job.applicationDeadline ? String(job.applicationDeadline).slice(0,10) : '',
        }}
        onSubmit={async (payload) => {
          try {
            await apiFetch(`/api/jobs/${params.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
            toast.success('Job updated.')
            router.push('/dashboard/jobs')
          } catch (e: any) {
            toast.error(e.message || 'Failed to update job.')
            throw e
          }
        }}
      />
    </div>
  )
}
