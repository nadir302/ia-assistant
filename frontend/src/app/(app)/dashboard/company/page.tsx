'use client'

import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ChangePasswordForm } from '@/components/auth/change-password-form'

const schema = z.object({
  name: z.string().min(1, 'Company name is required.'),
  description: z.string().optional(),
  industry: z.string().optional(),
  website: z.string().url('Enter a valid URL.').optional().or(z.literal('')),
  location: z.string().optional(),
})
type FormValues = z.infer<typeof schema>

export default function CompanyPage() {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({ resolver: zodResolver(schema) })

  const load = async () => {
    setLoading(true); setLoadError(null)
    try {
      const data = await apiFetch<{ company: any }>('/api/companies/me')
      reset({
        name: data.company.name || '',
        description: data.company.description || '',
        industry: data.company.industry || '',
        website: data.company.website || '',
        location: data.company.location || '',
      })
    } catch (e: any) {
      setLoadError(e.message || 'Failed to load company.')
    } finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  const onSubmit = async (values: FormValues) => {
    try {
      await apiFetch('/api/companies/me', { method: 'PATCH', body: JSON.stringify(values) })
      toast.success('Company profile updated.')
    } catch (e: any) {
      toast.error(e.message || 'Failed to update company.')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-primary">Recruiter</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Company profile</h1>
        <p className="mt-2 text-sm text-slate-600">Manage how your company appears to candidates.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Company details</CardTitle>
          <CardDescription>Keep this information accurate and up to date.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading && <div className="space-y-4"><Skeleton className="h-10 w-full" /><Skeleton className="h-24 w-full" /><Skeleton className="h-10 w-1/2" /></div>}
          {loadError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {loadError} <button className="underline ml-2" onClick={load}>Retry</button>
            </div>
          )}
          {!loading && !loadError && (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 max-w-2xl">
              <div className="space-y-2">
                <Label htmlFor="name">Company name *</Label>
                <Input id="name" error={!!errors.name} {...register('name')} />
                {errors.name && <p className="text-xs text-red-600">{errors.name.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea id="description" rows={5} placeholder="Tell candidates about your company..." {...register('description')} />
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="industry">Industry</Label>
                  <Input id="industry" placeholder="e.g. Technology" {...register('industry')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="location">Location</Label>
                  <Input id="location" placeholder="e.g. Paris, France" {...register('location')} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="website">Website</Label>
                <Input id="website" placeholder="https://example.com" error={!!errors.website} {...register('website')} />
                {errors.website && <p className="text-xs text-red-600">{errors.website.message}</p>}
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={isSubmitting}>Save changes</Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card id="change-password">
        <CardHeader>
          <CardTitle className="text-base">Change password</CardTitle>
          <CardDescription>Use this if you are signing in with a generated temporary password.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-w-md">
            <ChangePasswordForm />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
