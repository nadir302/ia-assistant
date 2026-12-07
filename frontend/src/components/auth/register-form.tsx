'use client'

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

const base = {
  name: z.string().min(1, 'Name is required.').max(100),
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
}

const candidateSchema = z.object({ ...base })
const recruiterSchema = z.object({ ...base, companyName: z.string().min(1, 'Company name is required.').max(200) })

type CandidateValues = z.infer<typeof candidateSchema>
type RecruiterValues = z.infer<typeof recruiterSchema>

type Portal = 'candidate' | 'recruiter'

export function RegisterForm({ portal }: { portal: Portal }) {
  const router = useRouter()
  const { register: registerUser } = useAuth()
  const isRecruiter = portal === 'recruiter'
  const schema = isRecruiter ? recruiterSchema : candidateSchema

  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<any>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', password: '', companyName: '' },
  })

  const title = isRecruiter ? 'Create a recruiter account' : 'Create a candidate account'
  const subtitle = isRecruiter
    ? 'Post roles and hire with clarity. AI assists, you decide.'
    : 'Find your next role and track every application in one place.'
  const otherPortal = isRecruiter ? '/candidates/register' : '/recruiters/register'
  const otherLabel = isRecruiter ? 'Candidate sign up' : 'Recruiter sign up'
  const loginHref = isRecruiter ? '/recruiters/login' : '/candidates/login'

  const onSubmit = async (values: any) => {
    try {
      await registerUser({
        name: values.name,
        email: values.email,
        password: values.password,
        role: (isRecruiter ? 'RECRUITER' : 'CANDIDATE') as Role,
        companyName: isRecruiter ? values.companyName : undefined,
      })
      toast.success('Account created successfully!')
      router.push('/dashboard')
    } catch (err: any) {
      if (err.fields) {
        Object.entries(err.fields).forEach(([field, message]) => {
          setError(field as any, { type: 'server', message: String(message) })
        })
      }
      toast.error(err.message || 'Registration failed.')
    }
  }

  return (
    <AuthShell title={title} subtitle={subtitle} accent={portal}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="name">Full name</Label>
          <Input id="name" placeholder="Jane Doe" error={!!errors.name} {...register('name')} />
          {errors.name && <p className="text-xs text-red-600">{String(errors.name.message)}</p>}
        </div>

        {isRecruiter && (
          <div className="space-y-2">
            <Label htmlFor="companyName">Company name</Label>
            <Input id="companyName" placeholder="Acme Inc." error={!!errors.companyName} {...register('companyName')} />
            {errors.companyName && <p className="text-xs text-red-600">{String(errors.companyName.message)}</p>}
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" error={!!errors.email} {...register('email')} />
          {errors.email && <p className="text-xs text-red-600">{String(errors.email.message)}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" autoComplete="new-password" placeholder="At least 8 characters" error={!!errors.password} {...register('password')} />
          {errors.password && <p className="text-xs text-red-600">{String(errors.password.message)}</p>}
        </div>

        <Button type="submit" className="w-full" loading={isSubmitting}>Create account</Button>
        <p className="text-xs text-slate-500 leading-relaxed">
          By creating an account, you agree to use HireFlow responsibly. AI insights are decision support only.
        </p>
      </form>
      <p className="mt-6 text-sm text-slate-600">
        Already have an account?{' '}
        <Link href={loginHref} className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
      <p className="mt-3 text-sm text-slate-500">
        {isRecruiter ? 'Looking for a job?' : 'Hiring instead?'}{' '}
        <Link href={otherPortal} className="font-medium text-slate-700 hover:underline">{otherLabel}</Link>
      </p>
    </AuthShell>
  )
}
