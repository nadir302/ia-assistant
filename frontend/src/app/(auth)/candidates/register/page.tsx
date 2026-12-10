'use client'

export const dynamic = 'force-dynamic'

import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import Link from 'next/link'
import { ArrowRight, Mail, UserCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthShell } from '@/components/layout/auth-shell'

const schema = z.object({
  email: z.string().email('Enter a valid email address.'),
  name: z.string().min(1, 'Full name is required.').max(100),
})

type FormValues = z.infer<typeof schema>

export default function CandidateRegisterPage() {
  const router = useRouter()
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', name: '' },
  })

  const onSubmit = async (values: FormValues) => {
    try {
      const res = await fetch('/api/auth/candidate/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: values.email }),
        credentials: 'include',
      })
      const data = await res.json()
      if (data.status === 'PASSWORD_REQUIRED') {
        toast.success('Check your email for sign-in instructions.')
        router.push(`/candidates/continue?next=/dashboard/applications`)
      } else {
        toast.error('Unexpected response. Please try again.')
      }
    } catch {
      toast.error('Unable to create account. Please try again.')
    }
  }

  return (
    <AuthShell
      title="Create a candidate account"
      subtitle="Find your next role and track every application in one place."
      accent="candidate"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="name">Full name</Label>
          <Input id="name" placeholder="Jane Doe" error={!!errors.name} {...register('name')} />
          {errors.name && <p className="text-xs text-red-600">{errors.name.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email address</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" error={!!errors.email} {...register('email')} />
          {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <p className="text-sm text-slate-500">
          No password needed. We&apos;ll send you a temporary password by email.
        </p>

        <Button type="submit" className="w-full" loading={isSubmitting}>
          Create account <ArrowRight className="h-4 w-4" />
        </Button>
      </form>

      <p className="mt-6 text-sm text-slate-600">
        Already have an account?{' '}
        <Link href="/candidates/login" className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
      <p className="mt-3 text-sm text-slate-500">
        Hiring instead? <Link href="/recruiters/register" className="font-medium text-slate-700 hover:underline">Request recruiter access</Link>
      </p>
    </AuthShell>
  )
}
