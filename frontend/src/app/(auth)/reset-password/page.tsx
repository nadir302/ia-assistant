'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import Link from 'next/link'
import { ArrowRight, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthShell } from '@/components/layout/auth-shell'

const schema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128, 'Password is too long.'),
  confirmPassword: z.string().min(1, 'Please confirm your password.'),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Passwords do not match.',
  path: ['confirmPassword'],
})

type FormValues = z.infer<typeof schema>

export default function ResetPasswordPage() {
  const router = useRouter()
  const [token, setToken] = useState<string>('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setToken(params.get('token') || '')
  }, [])

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', confirmPassword: '' },
  })

  const onSubmit = async (values: FormValues) => {
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: values.password }),
        credentials: 'include',
      })
      const data = await res.json()
      if (res.status === 200) {
        toast.success('Password reset successful.')
        router.push('/candidates/login')
      } else {
        toast.error(data.error?.message || 'Reset failed. The link may have expired.')
      }
    } catch {
      toast.error('Unable to reset password. Please try again.')
    }
  }

  if (!token) {
    return (
      <AuthShell title="Reset your password" subtitle="Invalid or missing reset link." accent="neutral">
        <p className="text-sm text-slate-600">
          The reset link is invalid or missing. Please request a new one.
        </p>
        <Link href="/forgot-password" className="text-primary hover:underline">Request reset link</Link>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Reset your password" subtitle="Set a new password for your account." accent="neutral">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="password">New password</Label>
          <Input id="password" type="password" placeholder="New password" error={!!errors.password} {...register('password')} />
          {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <Input id="confirmPassword" type="password" placeholder="Confirm new password" error={!!errors.confirmPassword} {...register('confirmPassword')} />
          {errors.confirmPassword && <p className="text-xs text-red-600">{errors.confirmPassword.message}</p>}
        </div>

        <Button type="submit" className="w-full" loading={isSubmitting}>
          Reset password <ArrowRight className="h-4 w-4" />
        </Button>
      </form>

      <p className="mt-6 text-sm text-slate-600">
        Remember your password?{' '}
        <Link href="/candidates/login" className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
    </AuthShell>
  )
}
