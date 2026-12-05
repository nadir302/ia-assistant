'use client'

import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/utils'
import { JobForm } from '@/components/jobs/job-form'

export default function NewJobPage() {
  const router = useRouter()
  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-primary">Recruiter</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Create job</h1>
        <p className="mt-2 text-sm text-slate-600">Create a draft, then publish when ready.</p>
      </div>
      <JobForm
        submitLabel="Create draft"
        onSubmit={async (payload) => {
          try {
            await apiFetch('/api/jobs', { method: 'POST', body: JSON.stringify(payload) })
            toast.success('Job draft created.')
            router.push('/dashboard/jobs')
          } catch (e: any) {
            toast.error(e.message || 'Failed to create job.')
            throw e
          }
        }}
      />
    </div>
  )
}
