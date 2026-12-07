import Link from 'next/link'
import { Briefcase, UserCircle2, Building2, ArrowRight } from 'lucide-react'

export default function RegisterChooserPage() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-12">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white">
            <Briefcase className="h-5 w-5" />
          </div>
          <span className="text-xl font-semibold tracking-tight text-slate-900">HireFlow</span>
        </Link>
        <h1 className="mt-10 text-3xl font-semibold tracking-tight text-slate-900">Create your HireFlow account</h1>
        <p className="mt-3 text-slate-600">Choose how you want to use HireFlow.</p>

        <div className="mt-10 grid gap-6 sm:grid-cols-2">
          <Link href="/candidates/register" className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-emerald-300 hover:shadow-md">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <UserCircle2 className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">I'm a candidate</h2>
            <p className="mt-2 text-sm text-slate-600">Find your next role, apply, and track your progress.</p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-emerald-700">Get started <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" /></span>
          </Link>

          <Link href="/recruiters/register" className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-violet-300 hover:shadow-md">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
              <Building2 className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">I'm a recruiter</h2>
            <p className="mt-2 text-sm text-slate-600">Post jobs, review candidates, and hire with clarity.</p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-violet-700">Get started <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" /></span>
          </Link>
        </div>

        <p className="mt-8 text-sm text-slate-500">
          Already have an account? <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link>
        </p>
      </div>
    </div>
  )
}
