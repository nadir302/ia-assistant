'use client'

'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import Link from 'next/link'
import { ArrowRight, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/lib/auth'

const emailSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
})

const passwordSchema = z.object({
  password: z.string().min(1, 'Enter your password.'),
})

type Step = 'email' | 'password' | 'success'

export default function CandidateContinuePage() {
  const router = useRouter()
  const { login } = useAuth()
  const [step, setStep] = React.useState<Step>('email')
  const [next, setNext] = useState<string>('/dashboard/applications')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setNext(params.get('next') || '/dashboard/applications')
  }, [])

  const handleEmailSubmit = async (values: { email: string }) => {
    try {
      const res = await fetch('/api/auth/candidate/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: values.email }),
        credentials: 'include',
      })
      const data = await res.json()
      if (data.status === 'PASSWORD_REQUIRED') {
        setStep('password')
      } else {
        toast.error('Unexpected response. Please try again.')
      }
    } catch {
      toast.error('Unable to start application. Please try again.')
    }
  }

  const handlePasswordSubmit = async (values: { password: string }) => {
    try {
      await login(emailForm.getValues().email, passwordForm.getValues().password, 'CANDIDATE')
      toast.success('Signed in!')
      router.push(next)
    } catch (err: any) {
      if (err.code === 'WRONG_PORTAL') {
        toast.error('This account cannot sign in here. Please use the correct portal.')
      } else {
        toast.error(err.message || 'Invalid password. Please try again.')
      }
    }
  }

  const emailForm = useForm<{ email: string }>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: '' },
  })
  const emailOnSubmit = emailForm.handleSubmit(handleEmailSubmit)

  const passwordForm = useForm<{ password: string }>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: '' },
  })
  const passwordOnSubmit = passwordForm.handleSubmit(handlePasswordSubmit)

  const renderEmailStep = () => (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="email">Email address</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          error={!!emailForm.formState.errors.email}
          {...emailForm.register('email')}
        />
        {emailForm.formState.errors.email && (
          <p className="text-xs text-red-600">{emailForm.formState.errors.email.message}</p>
        )}
      </div>
      <Button
        onClick={emailOnSubmit}
        className="w-full"
        loading={emailForm.formState.isSubmitting}
      >
        Send sign-in link <ArrowRight className="h-4 w-4" />
      </Button>
      <p className="text-sm text-slate-500">
        We&apos;ll send you a temporary password if you&apos;re new to HireFlow.
      </p>
    </div>
  )

  const renderPasswordStep = () => (
    <div className="space-y-5">
      <p className="text-sm text-slate-600">
        Check your inbox for a temporary password (if you&apos;re new). Then enter your password below.
      </p>
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          error={!!passwordForm.formState.errors.password}
          {...passwordForm.register('password')}
        />
        {passwordForm.formState.errors.password && (
          <p className="text-xs text-red-600">{passwordForm.formState.errors.password.message}</p>
        )}
      </div>
      <Button
        onClick={passwordOnSubmit}
        className="w-full"
        loading={passwordForm.formState.isSubmitting}
      >
        Continue <ChevronRight className="h-4 w-4" />
      </Button>
      <p className="text-sm text-slate-500">
        Didn&apos;t receive an email?{' '}
        <Link href="/forgot-password" className="text-primary hover:underline">
          Reset password
        </Link>
      </p>
    </div>
  )

  const renderSuccessStep = () => (
    <div className="text-center py-10">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 mx-auto mb-4">
        <CheckCircle2 className="h-6 w-6" />
      </div>
      <h3 className="text-lg font-semibold text-slate-900">You&apos;re signed in</h3>
      <p className="mt-2 text-sm text-slate-600">Redirecting to your application...</p>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-12">
      <div className="mx-auto max-w-md">
        <Link href="/" className="inline-flex items-center gap-2 mb-8">
          <span className="text-xl font-semibold tracking-tight text-slate-900">HireFlow</span>
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 mb-2">
          Continue your application
        </h1>
        <p className="text-slate-600 mb-8">Sign in to complete your job application.</p>

        <Card>
          <CardContent className="p-6">
            {step === 'email' && renderEmailStep()}
            {step === 'password' && renderPasswordStep()}
            {step === 'success' && renderSuccessStep()}
          </CardContent>
        </Card>

        <p className="mt-6 text-sm text-slate-500">
          Already have an account?{' '}
          <Link href="/candidates/login" className="font-medium text-primary hover:underline">
            Sign in directly
          </Link>
        </p>
      </div>
    </div>
  )
}

function CheckCircle2({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
  )
}
