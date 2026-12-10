'use client'

import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthShell } from '@/components/layout/auth-shell'

const schema = z.object({
  email: z.string().email('Enter a valid email address.'),
})

type FormValues = z.infer<typeof schema>

export default function ForgotPasswordPage() {
  const router = useRouter()
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
  })

  const onSubmit = async (values: FormValues) => {
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: values.email }),
        credentials: 'include',
      })
      const data = await res.json()
      // Always neutral response
      toast.success('If an account exists, a reset link has been sent to your email.')
      router.push('/candidates/login')
    } catch {
      // Always neutral
      toast.success('If an account exists, a reset link has been sent to your email.')
    }
  }

  return (
    <AuthShell title="Reset your password" subtitle="Enter your email and we&apos;ll send you a reset link." accent="neutral">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">Email address</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" error={!!errors.email} {...register('email')} />
          {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <p className="text-sm text-slate-500">
          We&apos;ll send you a single-use link to set a new password. The link expires in 30 minutes.
        </p>

        <Button type="submit" className="w-full" loading={isSubmitting}>
          Send reset link <ArrowRight className="h-4 w-4" />
        </Button>
      </form>

      <p className="mt-6 text-sm text-slate-600">
        Remember your password?{' '}
        <Link href="/candidates/login" className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
    </AuthShell>
  )
}
