import Link from 'next/link'
import { Briefcase, CheckCircle2, UserCircle2, Building2 } from 'lucide-react'

type Accent = 'candidate' | 'recruiter' | 'neutral'

export function AuthShell({ children, title, subtitle, accent = 'neutral' }: { children: React.ReactNode; title: string; subtitle: string; accent?: Accent }) {
  const Icon = accent === 'candidate' ? UserCircle2 : accent === 'recruiter' ? Building2 : Briefcase
  const accentLabel = accent === 'candidate' ? 'Candidate portal' : accent === 'recruiter' ? 'Recruiter portal' : null
  const accentColor = accent === 'candidate' ? 'text-emerald-300' : accent === 'recruiter' ? 'text-violet-300' : 'text-blue-200'
  return (
    <div className="min-h-screen bg-[#F8FAFC] grid lg:grid-cols-2">
      {/* Left panel */}
      <div className="hidden lg:flex flex-col justify-between bg-primary px-12 py-10 text-white relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,_rgba(124,58,237,0.35),_transparent_60%)]" />
        <div className="relative">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 text-white">
              <Briefcase className="h-5 w-5" />
            </div>
            <span className="text-xl font-semibold tracking-tight">HireFlow</span>
          </Link>
        </div>
        <div className="relative max-w-md">
          <p className="text-sm font-medium uppercase tracking-wide text-blue-200">The transparent hiring platform</p>
          <h2 className="mt-4 text-4xl font-semibold leading-tight">Hire with clarity. Decide with confidence.</h2>
          <p className="mt-4 text-blue-100/90 leading-relaxed">
            Structured workflows, explainable AI insights, and human decisions — all in one calm workspace.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-blue-50">
            {['Evidence-based AI analysis', 'Secure, role-based access', 'Clear application tracking'].map((t) => (
              <li key={t} className="flex items-center gap-3"><CheckCircle2 className="h-4 w-4 text-violet-300" />{t}</li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-blue-200/80">© {new Date().getFullYear()} HireFlow. AI assists. Humans decide.</p>
      </div>

      {/* Right panel */}
      <div className="flex flex-col justify-center px-4 py-10 sm:px-6 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Link href="/" className="inline-flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white">
                <Briefcase className="h-5 w-5" />
              </div>
              <span className="text-xl font-semibold tracking-tight text-slate-900">HireFlow</span>
            </Link>
          </div>
          {accentLabel && (
            <div className={`mb-4 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${accent === 'candidate' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-violet-200 bg-violet-50 text-violet-700'}`}>
              <Icon className="h-3.5 w-3.5" />
              {accentLabel}
            </div>
          )}
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-2 text-sm text-slate-600">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  )
}
