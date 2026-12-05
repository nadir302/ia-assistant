'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Search, MapPin, Briefcase, Clock, Filter, X, ChevronLeft, ChevronRight } from 'lucide-react'
import { apiFetch } from '@/lib/utils'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'

type Job = {
  id: string; title: string; location: string; employmentType: string; experienceLevel: string;
  requiredSkills: string[]; preferredSkills: string[]; createdAt: string; applicationDeadline: string | null;
  company: { name: string; location: string | null }; hasApplied?: boolean
}

export default function JobsDiscoveryPage() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [location, setLocation] = useState('')
  const [type, setType] = useState('')
  const [experience, setExperience] = useState('')
  const [skills, setSkills] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const load = async (p = page) => {
    setLoading(true); setError(null)
    try {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      if (location) params.set('location', location)
      if (type) params.set('type', type)
      if (experience) params.set('experience', experience)
      if (skills) params.set('skills', skills)
      params.set('sort', sort)
      params.set('page', String(p))
      params.set('pageSize', '10')
      const data = await apiFetch<{ jobs: Job[]; pagination: any }>(`/api/jobs?${params.toString()}`)
      setJobs(data.jobs)
      setTotalPages(data.pagination.totalPages || 1)
      setTotal(data.pagination.total || 0)
      setPage(data.pagination.page || p)
    } catch (e: any) { setError(e.message || 'Failed to load jobs.') }
    finally { setLoading(false) }
  }

  useEffect(() => { load(1) }, [sort]) // eslint-disable-line

  const applyFilters = () => { setFiltersOpen(false); load(1) }
  const clearFilters = () => { setLocation(''); setType(''); setExperience(''); setSkills(''); setQ(''); setPage(1); setTimeout(() => load(1), 0) }

  const Filters = (
    <div className="space-y-4">
      <div>
        <label className="text-sm font-medium text-slate-700">Location</label>
        <Input className="mt-1.5" placeholder="e.g. Paris" value={location} onChange={(e) => setLocation(e.target.value)} />
      </div>
      <div>
        <label className="text-sm font-medium text-slate-700">Employment type</label>
        <select value={type} onChange={(e) => setType(e.target.value)} className="mt-1.5 h-10 w-full rounded-lg border border-input bg-white px-3 text-sm">
          <option value="">Any type</option>
          <option>Full-time</option><option>Part-time</option><option>Contract</option><option>Internship</option><option>Freelance</option>
        </select>
      </div>
      <div>
        <label className="text-sm font-medium text-slate-700">Experience level</label>
        <select value={experience} onChange={(e) => setExperience(e.target.value)} className="mt-1.5 h-10 w-full rounded-lg border border-input bg-white px-3 text-sm">
          <option value="">Any level</option>
          <option>Junior</option><option>Mid</option><option>Senior</option><option>Lead</option>
        </select>
      </div>
      <div>
        <label className="text-sm font-medium text-slate-700">Skills (comma separated)</label>
        <Input className="mt-1.5" placeholder="e.g. React, Node.js" value={skills} onChange={(e) => setSkills(e.target.value)} />
      </div>
      <div className="flex gap-2 pt-2">
        <Button className="flex-1" onClick={applyFilters}>Apply filters</Button>
        <Button variant="outline" onClick={clearFilters}>Clear</Button>
      </div>
    </div>
  )

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-primary">Explore</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Find your next role</h1>
        <p className="mt-2 text-sm text-slate-600">Browse published opportunities. Use filters to narrow down what fits you.</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input className="pl-9" placeholder="Search by title, keyword, company, or skill..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') load(1) }} />
        </div>
        <div className="flex gap-2">
          <Button onClick={() => load(1)}>Search</Button>
          <Button variant="outline" className="lg:hidden" onClick={() => setFiltersOpen(true)}><Filter className="h-4 w-4" /> Filters</Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        {/* Desktop filters */}
        <aside className="hidden lg:block">
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900">Filters</h2>
                <button onClick={clearFilters} className="text-xs text-primary hover:underline">Clear all</button>
              </div>
              {Filters}
            </CardContent>
          </Card>
        </aside>

        {/* Mobile filter drawer */}
        {filtersOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-slate-900/40" onClick={() => setFiltersOpen(false)} />
            <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-white p-5 shadow-xl max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-slate-900">Filters</h2>
                <button onClick={() => setFiltersOpen(false)} className="p-2 text-slate-500"><X className="h-5 w-5" /></button>
              </div>
              {Filters}
            </div>
          </div>
        )}

        <div className="space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-slate-600">{loading ? 'Loading...' : `${total} job${total === 1 ? '' : 's'} found`}</p>
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 rounded-lg border border-input bg-white px-3 text-sm">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>

          {loading && <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-40 w-full" />)}</div>}
          {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error} <button className="underline ml-2" onClick={() => load(page)}>Retry</button></div>}
          {!loading && !error && jobs.length === 0 && (
            <Card><CardContent className="py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500"><Search className="h-5 w-5" /></div>
              <h3 className="mt-4 text-sm font-semibold text-slate-900">No jobs found</h3>
              <p className="mt-1 text-sm text-slate-600">Try adjusting your search or filters.</p>
            </CardContent></Card>
          )}
          {!loading && !error && jobs.map((job) => (
            <Link key={job.id} href={`/jobs/${job.id}`} className="block">
              <Card className="hover:shadow-md transition-shadow">
                <CardContent className="p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-slate-900">{job.title}</h3>
                      <p className="mt-1 text-sm text-slate-600">{job.company?.name}</p>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{job.location}</span>
                        <span className="inline-flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" />{job.employmentType}</span>
                        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />Posted {new Date(job.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-start shrink-0">
                      {job.hasApplied && <Badge variant="success">Applied</Badge>}
                      <Badge variant="secondary">{job.experienceLevel}</Badge>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(job.requiredSkills || []).slice(0, 5).map((s) => <Badge key={s} variant="outline">{s}</Badge>)}
                    {(job.requiredSkills || []).length > 5 && <Badge variant="outline">+{job.requiredSkills.length - 5}</Badge>}
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}

          {!loading && !error && totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => { const p = page - 1; setPage(p); load(p) }}><ChevronLeft className="h-4 w-4" /> Previous</Button>
              <p className="text-sm text-slate-600">Page {page} of {totalPages}</p>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => { const p = page + 1; setPage(p); load(p) }}>Next <ChevronRight className="h-4 w-4" /></Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
