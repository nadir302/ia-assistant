import Link from 'next/link'
import { ArrowRight, Briefcase, ShieldCheck, Sparkles, Users, CheckCircle2, Search, FileText, BarChart3 } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white">
              <Briefcase className="h-5 w-5" />
            </div>
            <span className="text-xl font-semibold tracking-tight text-slate-900">HireFlow</span>
          </Link>
          <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex">
            <a href="#how" className="hover:text-slate-900 transition-colors">How it works</a>
            <a href="#features" className="hover:text-slate-900 transition-colors">Features</a>
            <a href="#responsible-ai" className="hover:text-slate-900 transition-colors">Responsible AI</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link href="/candidates/login" className="hidden sm:inline-flex text-sm font-medium text-slate-600 hover:text-slate-900">Candidate sign in</Link>
            <Link href="/recruiters/login" className="hidden sm:inline-flex">
              <Button variant="ghost">Recruiter sign in</Button>
            </Link>
            <Link href="/register">
              <Button>Get started <ArrowRight className="h-4 w-4" /></Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(30,58,138,0.08),_transparent_60%)]" />
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:items-center lg:px-8 lg:py-28">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-medium text-violet-700">
              <Sparkles className="h-3.5 w-3.5" />
              AI-assisted, human-decided hiring
            </div>
            <h1 className="mt-6 text-4xl font-semibold leading-tight tracking-tight text-slate-900 sm:text-5xl text-balance">
              Hire with clarity.
              <span className="text-primary"> Decide with confidence.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
              HireFlow connects companies and candidates through a structured, transparent hiring workflow. 
              Our AI explains how a CV matches a role — but recruiters always make the final call.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link href="/recruiters/register">
                <Button size="lg">Hire talent <ArrowRight className="h-4 w-4" /></Button>
              </Link>
              <Link href="/candidates/register">
                <Button size="lg" variant="outline">Find a job</Button>
              </Link>
            </div>
            <div className="mt-4 flex flex-wrap gap-4 text-sm text-slate-500">
              <Link href="/recruiters/login" className="hover:text-slate-900 underline-offset-4 hover:underline">Recruiter sign in</Link>
              <span className="text-slate-300">|</span>
              <Link href="/candidates/login" className="hover:text-slate-900 underline-offset-4 hover:underline">Candidate sign in</Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-500">
              <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" />Free to get started</span>
              <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" />No AI auto-decisions</span>
              <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" />Evidence-based matching</span>
            </div>
          </div>
          <div className="relative">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-lg shadow-slate-200/50">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="text-sm font-medium text-slate-900">Senior Frontend Engineer</p>
                  <p className="text-xs text-slate-500">Acme Corp · Paris · Full-time</p>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">Published</span>
              </div>
              <div className="mt-5 space-y-4">
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">JL</div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-slate-900">Jane Lee</p>
                      <span className="text-xs text-slate-500">Applied 2h ago</span>
                    </div>
                    <p className="text-xs text-slate-500">5 years experience · React, TypeScript</p>
                  </div>
                </div>
                <div className="rounded-xl border border-violet-100 bg-violet-50/50 p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-medium text-violet-800">
                      <Sparkles className="h-4 w-4" /> AI match analysis
                    </div>
                    <span className="text-2xl font-semibold tabular-nums text-violet-700">82</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-violet-700/80">Strong match on required skills (React, TypeScript). Experience aligned. Education unverified.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">React ✓</span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">TypeScript ✓</span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">GraphQL ~</span>
                  </div>
                  <p className="mt-3 text-[11px] text-slate-500">AI-generated decision support. Final decisions belong to the recruiter.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-y border-slate-200 bg-white py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-wide text-primary">How it works</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">A hiring flow that respects everyone</h2>
            <p className="mt-4 text-slate-600">Three simple steps to structured, transparent recruitment.</p>
          </div>
          <div className="mt-14 grid gap-8 md:grid-cols-3">
            {[
              { icon: Briefcase, title: '1. Post a role', desc: 'Recruiters create clear job posts with structured requirements so candidates know exactly what matters.' },
              { icon: FileText, title: '2. Apply with confidence', desc: 'Candidates choose the right CV, review their application, and submit with a clear confirmation.' },
              { icon: Sparkles, title: '3. Review with insight', desc: 'AI highlights evidence and gaps. Recruiters review the facts and make the final decision.' },
            ].map((s) => (
              <div key={s.title} className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <s.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-900">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-wide text-primary">Features</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">Everything you need to hire well</h2>
          </div>
          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: Search, title: 'Smart job discovery', desc: 'Candidates search and filter real opportunities by location, type, skills, and experience.' },
              { icon: Users, title: 'Role-based workspaces', desc: 'Dedicated experiences for recruiters and candidates with secure, server-side access control.' },
              { icon: FileText, title: 'CV management', desc: 'Upload multiple PDFs, set a default, and submit a tailored CV per application.' },
              { icon: Sparkles, title: 'Explainable AI analysis', desc: 'See matching skills, evidence, gaps, and a weighted score — never a black-box verdict.' },
              { icon: BarChart3, title: 'Application tracking', desc: 'Clear statuses and timelines keep candidates informed and recruiters organized.' },
              { icon: ShieldCheck, title: 'Secure by design', desc: 'Server-side authorization, protected files, and validated inputs at every layer.' },
            ].map((f) => (
              <div key={f.title} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-slate-900">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Responsible AI */}
      <section id="responsible-ai" className="border-y border-slate-200 bg-white py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center lg:px-8">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-violet-50 px-3 py-1 text-xs font-medium text-violet-700">
              <Sparkles className="h-3.5 w-3.5" /> Responsible AI
            </div>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight text-slate-900">AI that assists. Humans that decide.</h2>
            <p className="mt-4 text-slate-600 leading-relaxed max-w-xl">
              HireFlow&apos;s AI is built to be transparent and helpful — never to replace human judgment. Every analysis shows its evidence and its limits.
            </p>
            <ul className="mt-6 space-y-3">
              {[
                'Evidence-based matching with visible citations from the CV',
                'Clear "unverified" labels when information is missing',
                'No automatic accept, reject, shortlist, or ranking',
                'No inference of personality or protected characteristics',
                'The score is informational — not a hiring probability',
              ].map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm text-slate-700">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-emerald-600" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-violet-100 bg-violet-50/40 p-6">
            <p className="text-sm font-medium text-violet-900 flex items-center gap-2"><Sparkles className="h-4 w-4" /> What our AI never does</p>
            <div className="mt-4 space-y-3">
              {['Make hiring decisions', 'Rank candidates automatically', 'Invent skills or experience', 'Use protected traits in scoring'].map((t) => (
                <div key={t} className="flex items-center gap-3 rounded-lg bg-white px-4 py-3 text-sm text-slate-700 border border-violet-100">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-slate-500 text-xs">✕</span>
                  {t}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
          <h2 className="text-3xl font-semibold tracking-tight text-slate-900">Ready to hire with clarity?</h2>
          <p className="mt-4 text-slate-600">Create your account and start building a fairer, more transparent hiring process.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Link href="/register"><Button size="lg">Create an account <ArrowRight className="h-4 w-4" /></Button></Link>
            <Link href="/login"><Button size="lg" variant="outline">Sign in</Button></Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-sm text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-white"><Briefcase className="h-4 w-4" /></div>
            <span className="font-medium text-slate-700">HireFlow</span>
          </div>
          <p>© {new Date().getFullYear()} HireFlow. AI assists. Humans decide.</p>
        </div>
      </footer>
    </div>
  )
}
