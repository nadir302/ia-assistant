'use client'

export const dynamic = 'force-dynamic'

import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import Link from 'next/link'
import { ArrowRight, Building2, Mail, UserCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthShell } from '@/components/layout/auth-shell'

const schema = z.object({
  companyName: z.string().min(1, 'Company name is required.').max(200),
  companyEmail: z.string().email('Enter a valid company email address.'),
  ice: z.string().length(15, 'ICE must be exactly 15 digits.').regex(/^\d{15}$/, 'ICE must contain only digits.'),
  contactName: z.string().min(1, 'Contact name is required.').max(100),
})

type FormValues = z.infer<typeof schema>

export default function RecruiterRequestAccessPage() {
  const router = useRouter()
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { companyName: '', companyEmail: '', ice: '', contactName: '' },
  })

  const onSubmit = async (values: FormValues) => {
    try {
      const res = await fetch('/api/recruiters/request-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
        credentials: 'include',
      })
      const data = await res.json()
      if (res.status === 200) {
        toast.success('Request submitted. Check your email for login details.')
        router.push('/recruiters/login')
      } else if (res.status === 503) {
        toast.error('Email service temporarily unavailable. Please try again later.')
      } else {
        toast.error(data.error?.message || 'Request failed. Please try again.')
      }
    } catch {
      toast.error('Unable to submit request. Please try again.')
    }
  }

  return (
    <AuthShell
      title="Request recruiter access"
      subtitle="Post roles and hire with clarity. AI assists, you decide."
      accent="recruiter"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="contactName">Contact name</Label>
          <Input id="contactName" placeholder="Jane Doe" error={!!errors.contactName} {...register('contactName')} />
          {errors.contactName && <p className="text-xs text-red-600">{errors.contactName.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="companyName">Company name</Label>
          <Input id="companyName" placeholder="Acme Inc." error={!!errors.companyName} {...register('companyName')} />
          {errors.companyName && <p className="text-xs text-red-600">{errors.companyName.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="companyEmail">Company email</Label>
          <Input id="companyEmail" type="email" placeholder="hr@acme.com" error={!!errors.companyEmail} {...register('companyEmail')} />
          {errors.companyEmail && <p className="text-xs text-red-600">{errors.companyEmail.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="ice">ICE (15 digits)</Label>
          <Input id="ice" placeholder="123456789012345" error={!!errors.ice} {...register('ice')} />
          {errors.ice && <p className="text-xs text-red-600">{errors.ice.message}</p>}
          <p className="text-xs text-slate-500">
            Your company&apos;s ICE (Identifiant de l&apos;Entreprise) - exactly 15 digits.
          </p>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          Use a company email that is not already registered on HireFlow (an email can only belong to one account — candidate or recruiter).
        </p>
        <p className="text-sm text-slate-500">
          We&apos;ll send login details to your company email. No password needed now.
        </p>

        <Button type="submit" className="w-full" loading={isSubmitting}>
          Request access <ArrowRight className="h-4 w-4" />
        </Button>
      </form>

      <p className="mt-6 text-sm text-slate-600">
        Already have access?{' '}
        <Link href="/recruiters/login" className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
      <p className="mt-3 text-sm text-slate-500">
        Looking for a job? <Link href="/candidates/register" className="font-medium text-slate-700 hover:underline">Create candidate account</Link>
      </p>
    </AuthShell>
  )
}
