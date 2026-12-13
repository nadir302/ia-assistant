'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { AuthShell } from '@/components/layout/auth-shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth, Role } from '@/lib/auth'

const schema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
})

type FormValues = z.infer<typeof schema>

type Portal = 'candidate' | 'recruiter'

export function LoginForm({ portal }: { portal: Portal }) {
  const router = useRouter()
  const { login } = useAuth()
  const [registered, setRegistered] = useState(false)

  // Read the flag in an effect (not useSearchParams) to keep the statically
  // rendered login page free of a Suspense requirement.
  useEffect(() => {
    setRegistered(new URLSearchParams(window.location.search).get('registered') === '1')
  }, [])
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  })

  const expectedRole: Role = portal === 'candidate' ? 'CANDIDATE' : 'RECRUITER'
  const title = portal === 'candidate' ? 'Candidate sign in' : 'Recruiter sign in'
  const subtitle = portal === 'candidate'
    ? 'Sign in to find your next role and track your applications.'
    : 'Sign in to manage jobs and review candidates with clarity.'
  const otherPortal = portal === 'candidate' ? '/recruiters/login' : '/candidates/login'
  const otherLabel = portal === 'candidate' ? 'Recruiter sign in' : 'Candidate sign in'
  const registerHref = portal === 'candidate' ? '/candidates/register' : '/recruiters/register'

  const onSubmit = async (values: FormValues) => {
    try {
      await login(values.email, values.password, expectedRole)
      toast.success('Welcome back!')
      router.push('/dashboard')
    } catch (err: any) {
      if (err.code === 'WRONG_PORTAL') {
        toast.error('This account cannot sign in here. Please use the correct portal.')
      } else {
        toast.error(err.message || 'Login failed.')
      }
    }
  }

  return (
    <AuthShell title={title} subtitle={subtitle} accent={portal}>
      {registered && (
        <div
          role="status"
          className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          Account created successfully. Please sign in with your new password.
        </div>
      )}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" error={!!errors.email} {...register('email')} />
          {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">Forgot password?</Link>
          </div>
          <Input id="password" type="password" autoComplete="current-password" placeholder="Enter your password" error={!!errors.password} {...register('password')} />
          {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
        </div>
        <Button type="submit" className="w-full" loading={isSubmitting}>Sign in</Button>
      </form>
      <p className="mt-6 text-sm text-slate-600">
        Don&apos;t have an account?{' '}
        <Link href={registerHref} className="font-medium text-primary hover:underline">Create one</Link>
      </p>
      <p className="mt-3 text-sm text-slate-500">
        {portal === 'candidate' ? 'Hiring instead?' : 'Looking for a job?'}{' '}
        <Link href={otherPortal} className="font-medium text-slate-700 hover:underline">{otherLabel}</Link>
      </p>
    </AuthShell>
  )
}
