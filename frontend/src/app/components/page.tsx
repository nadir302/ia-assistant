import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import { Sparkles, Mail, Search, AlertCircle, CheckCircle2, Clock } from 'lucide-react'
import Link from 'next/link'

export default function ComponentsShowcase() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] py-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-primary">Design System</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">HireFlow Components</h1>
            <p className="mt-2 text-slate-600 max-w-2xl">Core UI building blocks used across the product. Tokens, spacing, and states follow the HireFlow design system.</p>
          </div>
          <Link href="/" className="text-sm text-primary hover:underline">Back to home</Link>
        </div>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Buttons</h2>
          <Card><CardContent className="pt-6 flex flex-wrap gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive">Destructive</Button>
            <Button loading>Loading</Button>
            <Button disabled>Disabled</Button>
          </CardContent></Card>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Inputs</h2>
          <Card><CardContent className="pt-6 grid gap-6 sm:grid-cols-2 max-w-3xl">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" placeholder="you@example.com" />
              <p className="text-xs text-slate-500">Helper text goes here.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="err">Email (error)</Label>
              <Input id="err" placeholder="you@example.com" error defaultValue="bad-email" />
              <p className="text-xs text-red-600">Enter a valid email address.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="search">Search</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input id="search" placeholder="Search jobs..." className="pl-9" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="disabled">Disabled</Label>
              <Input id="disabled" disabled placeholder="Disabled input" />
            </div>
          </CardContent></Card>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Badges & Status</h2>
          <Card><CardContent className="pt-6 flex flex-wrap gap-3">
            <Badge>Default</Badge>
            <Badge variant="secondary">Secondary</Badge>
            <Badge variant="success">Shortlisted</Badge>
            <Badge variant="warning">Under Review</Badge>
            <Badge variant="danger">Rejected</Badge>
            <Badge variant="info">Interview</Badge>
            <Badge variant="accent" className="gap-1"><Sparkles className="h-3 w-3" />AI Analyzed</Badge>
            <Badge variant="outline">Draft</Badge>
          </CardContent></Card>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Cards</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Job Card</CardTitle>
                <CardDescription>Acme Corp · Paris · Full-time</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-slate-600">Build thoughtful interfaces for a hiring platform used by real teams.</p>
                <div className="flex flex-wrap gap-2"><Badge variant="secondary">React</Badge><Badge variant="secondary">TypeScript</Badge></div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Application status</CardTitle>
                  <CardDescription>Ref: HF-2026-0012</CardDescription>
                </div>
                <Badge variant="warning" className="gap-1"><Clock className="h-3 w-3" />Under Review</Badge>
              </CardHeader>
              <CardContent><p className="text-sm text-slate-600">Your application is being reviewed by the recruiter.</p></CardContent>
            </Card>
            <Card className="border-violet-100 bg-violet-50/40">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2 text-violet-900"><Sparkles className="h-4 w-4 text-violet-600" />AI Match Analysis</CardTitle>
                <CardDescription className="text-violet-700/80">Decision support only</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-end gap-2"><span className="text-3xl font-semibold tabular-nums text-violet-700">82</span><span className="text-sm text-violet-600 mb-1">/ 100</span></div>
                <p className="mt-2 text-xs text-slate-600">Strong skill match. Experience aligned. Some requirements unverified.</p>
              </CardContent>
            </Card>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Feedback states</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Card><CardContent className="pt-6 flex items-start gap-3"><CheckCircle2 className="h-5 w-5 text-emerald-600 mt-0.5" /><div><p className="text-sm font-medium text-slate-900">Success</p><p className="text-sm text-slate-600">Application submitted successfully.</p></div></CardContent></Card>
            <Card><CardContent className="pt-6 flex items-start gap-3"><AlertCircle className="h-5 w-5 text-red-600 mt-0.5" /><div><p className="text-sm font-medium text-slate-900">Error</p><p className="text-sm text-slate-600">Something went wrong. Please try again.</p></div></CardContent></Card>
            <Card><CardContent className="pt-6 flex items-start gap-3"><Mail className="h-5 w-5 text-sky-600 mt-0.5" /><div><p className="text-sm font-medium text-slate-900">Info</p><p className="text-sm text-slate-600">Check your email for next steps.</p></div></CardContent></Card>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Skeleton / Loading</h2>
          <Card><CardContent className="pt-6 space-y-3 max-w-md">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-10 w-32" />
          </CardContent></Card>
        </section>

        <Separator />
        <p className="text-xs text-slate-500">HireFlow Design System · Phase 4</p>
      </div>
    </div>
  )
}
