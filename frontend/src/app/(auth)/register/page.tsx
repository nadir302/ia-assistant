'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { AuthShell } from '@/components/layout/auth-shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth, Role } from '@/lib/auth'
import { useEffect, Suspense } from 'react'

const schema = z.object({
  name: z.string().min(1, 'Name is required.').max(100),
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  role: z.enum(['CANDIDATE', 'RECRUITER']),
  companyName: z.string().optional(),
}).refine((data) => data.role !== 'RECRUITER' || (data.companyName && data.companyName.trim().length > 0), {
  message: 'Company name is required for recruiters.',
  path: ['companyName'],
})

type FormValues = z.infer<typeof schema>

function RegisterForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { register: registerUser } = useAuth()
  const { register, handleSubmit, watch, setValue, setError, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', password: '', role: 'CANDIDATE', companyName: '' },
  })

  const role = watch('role')

  useEffect(() => {
    const r = searchParams.get('role')
    if (r === 'RECRUITER' || r === 'CANDIDATE') setValue('role', r)
  }, [searchParams, setValue])

  const onSubmit = async (values: FormValues) => {
    try {
      const user = await registerUser({
        name: values.name,
        email: values.email,
        password: values.password,
        role: values.role as Role,
        companyName: values.role === 'RECRUITER' ? values.companyName : undefined,
      })
      toast.success('Account created successfully!')
      router.push('/dashboard')
    } catch (err: any) {
      if (err.fields) {
        Object.entries(err.fields).forEach(([field, message]) => {
          setError(field as keyof FormValues, { type: 'server', message: String(message) })
        })
      }
      toast.error(err.message || 'Registration failed.')
    }
  }

  return (
    <AuthShell title="Create your account" subtitle="Join HireFlow to hire better or find your next role.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-2">
          <Label>I am a</Label>
          <div className="grid grid-cols-2 gap-3">
            {(['CANDIDATE', 'RECRUITER'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setValue('role', r, { shouldValidate: true })}
                className={`rounded-lg border px-4 py-3 text-sm font-medium transition-colors ${role === r ? 'border-primary bg-primary/5 text-primary ring-1 ring-primary' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
              >
                {r === 'CANDIDATE' ? 'Candidate' : 'Recruiter'}
              </button>
            ))}
          </div>
          {errors.role && <p className="text-xs text-red-600">{errors.role.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="name">Full name</Label>
          <Input id="name" placeholder="Jane Doe" error={!!errors.name} {...register('name')} />
          {errors.name && <p className="text-xs text-red-600">{errors.name.message}</p>}
        </div>

        {role === 'RECRUITER' && (
          <div className="space-y-2">
            <Label htmlFor="companyName">Company name</Label>
            <Input id="companyName" placeholder="Acme Inc." error={!!errors.companyName} {...register('companyName')} />
            {errors.companyName && <p className="text-xs text-red-600">{errors.companyName.message}</p>}
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" error={!!errors.email} {...register('email')} />
          {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" autoComplete="new-password" placeholder="At least 8 characters" error={!!errors.password} {...register('password')} />
          {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
        </div>

        <Button type="submit" className="w-full" loading={isSubmitting}>Create account</Button>
        <p className="text-xs text-slate-500 leading-relaxed">
          By creating an account, you agree to use HireFlow responsibly. AI insights are decision support only.
        </p>
      </form>
      <p className="mt-6 text-sm text-slate-600">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
    </AuthShell>
  )
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F8FAFC]" />}>
      <RegisterForm />
    </Suspense>
  )
}
