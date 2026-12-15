'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { apiFetch } from '@/lib/utils'
import { X } from 'lucide-react'

const schema = z.object({
  title: z.string().min(1, 'Title is required.'),
  description: z.string().min(1, 'Description is required.'),
  responsibilitiesText: z.string().optional(),
  requirementsText: z.string().optional(),
  location: z.string().min(1, 'Location is required.'),
  employmentType: z.string().min(1, 'Employment type is required.'),
  experienceLevel: z.string().min(1, 'Experience level is required.'),
  educationRequirement: z.string().optional(),
  salaryMin: z.string().optional(),
  salaryMax: z.string().optional(),
  salaryCurrency: z.string().optional(),
  applicationDeadline: z.string().optional(),
})

export type JobFormValues = z.infer<typeof schema>

function ChipsInput({ label, value, onChange, placeholder }: { label: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [input, setInput] = useState('')
  const add = () => {
    const v = input.trim()
    if (!v) return
    if (!value.map(s => s.toLowerCase()).includes(v.toLowerCase())) onChange([...value, v])
    setInput('')
  }
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder={placeholder} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
        <Button type="button" variant="outline" onClick={add}>Add</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {value.map((s) => (
          <span key={s} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
            {s}
            <button type="button" onClick={() => onChange(value.filter(x => x !== s))} className="text-slate-500 hover:text-slate-900"><X className="h-3 w-3" /></button>
          </span>
        ))}
        {value.length === 0 && <span className="text-xs text-slate-500">No skills added yet.</span>}
      </div>
    </div>
  )
}

export function JobForm({
  defaultValues,
  submitLabel,
  onSubmit,
  isSubmitting,
}: {
  defaultValues?: Partial<JobFormValues> & { requiredSkills?: string[]; preferredSkills?: string[]; mandatorySkills?: string[]; calibrationTemplate?: string; certifications?: string[]; languages?: string[]; scoringWeights?: { required_skills: number; experience: number; education: number } | null }
  submitLabel: string
  onSubmit: (payload: any) => Promise<void>
  isSubmitting?: boolean
}) {
  const [requiredSkills, setRequiredSkills] = useState<string[]>(defaultValues?.requiredSkills || [])
  const [preferredSkills, setPreferredSkills] = useState<string[]>(defaultValues?.preferredSkills || [])
  const [mandatorySkills, setMandatorySkills] = useState<string[]>(defaultValues?.mandatorySkills || [])
  const [calibrationTemplate, setCalibrationTemplate] = useState(defaultValues?.calibrationTemplate || 'default')
  const [weightSkills, setWeightSkills] = useState(String(Math.round((defaultValues?.scoringWeights?.required_skills ?? 0.6) * 100)))
  const [weightExperience, setWeightExperience] = useState(String(Math.round((defaultValues?.scoringWeights?.experience ?? 0.25) * 100)))
  const [weightEducation, setWeightEducation] = useState(String(Math.round((defaultValues?.scoringWeights?.education ?? 0.15) * 100)))
  const [certifications, setCertifications] = useState<string[]>(defaultValues?.certifications || [])
  const [languages, setLanguages] = useState<string[]>(defaultValues?.languages || [])
  const [jdText, setJdText] = useState('')
  const [jdAnalyzing, setJdAnalyzing] = useState(false)
  const [jdError, setJdError] = useState<string | null>(null)
  const [jdNote, setJdNote] = useState<string | null>(null)
  const { register, handleSubmit, setValue, getValues, formState: { errors } } = useForm<JobFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: '', description: '', responsibilitiesText: '', requirementsText: '', location: '', employmentType: 'Full-time',
      experienceLevel: 'Mid', educationRequirement: '', salaryMin: '', salaryMax: '', salaryCurrency: 'EUR', applicationDeadline: '',
      ...defaultValues,
    },
  })

  const analyzeDescription = async () => {
    setJdError(null); setJdNote(null)
    if (!jdText.trim()) { setJdError('Paste a job description first.'); return }
    setJdAnalyzing(true)
    try {
      const data = await apiFetch<{ draft: any }>('/api/jobs/parse-description', {
        method: 'POST',
        body: JSON.stringify({ description: jdText }),
      })
      const draft = data.draft || {}
      const union = (current: string[], incoming: string[]) => {
        const seen = new Set(current.map((s) => s.toLowerCase()))
        const out = [...current]
        for (const item of incoming) {
          if (item && !seen.has(item.toLowerCase())) { out.push(item); seen.add(item.toLowerCase()) }
        }
        return out
      }
      if (draft.detected_title && !getValues('title')) setValue('title', draft.detected_title)
      if (Array.isArray(draft.required_skills)) {
        setRequiredSkills((cur) => union(cur, draft.required_skills.map((s: any) => s.skill).filter(Boolean)))
      }
      if (Array.isArray(draft.preferred_skills)) {
        setPreferredSkills((cur) => union(cur, draft.preferred_skills.map((s: any) => s.skill).filter(Boolean)))
      }
      if (Array.isArray(draft.certifications)) {
        setCertifications((cur) => union(cur, draft.certifications.map((c: any) => c.name).filter(Boolean)))
      }
      if (Array.isArray(draft.languages)) {
        setLanguages((cur) => union(cur, draft.languages.map((l: any) => l.name).filter(Boolean)))
      }
      if (draft.min_experience_years != null) setValue('experienceLevel', `${draft.min_experience_years} years`)
      else if (draft.seniority) setValue('experienceLevel', draft.seniority)
      if (draft.education_requirement && !getValues('educationRequirement')) {
        setValue('educationRequirement', draft.education_requirement)
      }
      if (Array.isArray(draft.responsibilities) && draft.responsibilities.length && !getValues('responsibilitiesText')) {
        setValue('responsibilitiesText', draft.responsibilities.join('\n'))
      }
      setJdNote('Draft extracted below — review and edit everything before saving. Nothing was made mandatory automatically.')
    } catch (e: any) {
      setJdError(e.message || 'Could not analyze the description.')
    } finally { setJdAnalyzing(false) }
  }

  const submit = async (values: JobFormValues) => {
    const toList = (t?: string) => (t || '').split('\n').map(s => s.trim()).filter(Boolean)
    const wSum = Number(weightSkills) + Number(weightExperience) + Number(weightEducation)
    const scoringWeights = wSum === 100
      ? { required_skills: Number(weightSkills) / 100, experience: Number(weightExperience) / 100, education: Number(weightEducation) / 100 }
      : null
    const reqSet = new Set(requiredSkills.map(s => s.toLowerCase()))
    await onSubmit({
      title: values.title,
      description: values.description,
      responsibilities: toList(values.responsibilitiesText),
      requirements: toList(values.requirementsText),
      requiredSkills,
      preferredSkills,
      scoringWeights,
      mandatorySkills: mandatorySkills.filter(s => reqSet.has(s.toLowerCase())),
      calibrationTemplate,
      certifications,
      languages,
      location: values.location,
      employmentType: values.employmentType,
      experienceLevel: values.experienceLevel,
      educationRequirement: values.educationRequirement || null,
      salaryMin: values.salaryMin ? Number(values.salaryMin) : null,
      salaryMax: values.salaryMax ? Number(values.salaryMax) : null,
      salaryCurrency: values.salaryCurrency || null,
      applicationDeadline: values.applicationDeadline || null,
    })
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-base">Describe the role</CardTitle><CardDescription>Paste a natural-language description and extract a draft of the structured requirements below. Review and edit everything before saving — nothing becomes mandatory automatically.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <Textarea value={jdText} onChange={(e) => setJdText(e.target.value)} rows={5} placeholder="We are looking for a Web Developer with strong JavaScript and React skills, experience developing REST APIs, knowledge of databases, and at least two years of relevant professional experience." />
          <div className="flex items-center gap-3">
            <Button type="button" size="sm" onClick={analyzeDescription} loading={jdAnalyzing}>Analyze description</Button>
            {jdNote && <p className="text-xs text-slate-600">{jdNote}</p>}
          </div>
          {jdError && <p className="text-sm text-red-600">{jdError}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Basics</CardTitle><CardDescription>Core information about the role.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Job title *</Label>
            <Input id="title" error={!!errors.title} {...register('title')} placeholder="e.g. Senior Frontend Engineer" />
            {errors.title && <p className="text-xs text-red-600">{errors.title.message}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="location">Location *</Label>
              <Input id="location" error={!!errors.location} {...register('location')} placeholder="e.g. Paris, France (or Remote)" />
              {errors.location && <p className="text-xs text-red-600">{errors.location.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="employmentType">Employment type *</Label>
              <select id="employmentType" {...register('employmentType')} className="h-10 w-full rounded-lg border border-input bg-white px-3 text-sm">
                <option>Full-time</option><option>Part-time</option><option>Contract</option><option>Internship</option><option>Freelance</option>
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="experienceLevel">Experience level *</Label>
              <select id="experienceLevel" {...register('experienceLevel')} className="h-10 w-full rounded-lg border border-input bg-white px-3 text-sm">
                <option>Junior</option><option>Mid</option><option>Senior</option><option>Lead</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="educationRequirement">Education requirement</Label>
              <Input id="educationRequirement" {...register('educationRequirement')} placeholder="e.g. Bachelor's in CS (or equivalent)" />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Description & requirements</CardTitle><CardDescription>Be clear and specific. One item per line for lists.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="description">Job description *</Label>
            <Textarea id="description" rows={6} error={!!errors.description} {...register('description')} placeholder="Describe the role, team, and impact..." />
            {errors.description && <p className="text-xs text-red-600">{errors.description.message}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="responsibilitiesText">Responsibilities (one per line)</Label>
              <Textarea id="responsibilitiesText" rows={5} {...register('responsibilitiesText')} placeholder={"Build product features\nCollaborate with design"} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="requirementsText">Requirements (one per line)</Label>
              <Textarea id="requirementsText" rows={5} {...register('requirementsText')} placeholder={"3+ years experience\nStrong communication"} />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Skills</CardTitle><CardDescription>Structured skills help the AI match candidates fairly and transparently.</CardDescription></CardHeader>
        <CardContent className="space-y-5">
          <ChipsInput label="Required skills" value={requiredSkills} onChange={setRequiredSkills} placeholder="e.g. React" />
          <ChipsInput label="Preferred skills" value={preferredSkills} onChange={setPreferredSkills} placeholder="e.g. GraphQL" />
          <ChipsInput label="Mandatory skills (subset of required)" value={mandatorySkills} onChange={setMandatorySkills} placeholder="e.g. React" />
          <ChipsInput label="Certifications (displayed, not scored)" value={certifications} onChange={setCertifications} placeholder="e.g. AWS Certified" />
          <ChipsInput label="Languages (displayed, not scored)" value={languages} onChange={setLanguages} placeholder="e.g. French" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Scoring calibration</CardTitle><CardDescription>Defaults reproduce the historical weights (60/25/15). Weights must sum to 100; the calibration used is recorded with each analysis.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 max-w-xs">
            <Label htmlFor="calibrationTemplate">Template</Label>
            <select id="calibrationTemplate" value={calibrationTemplate} onChange={(e) => { setCalibrationTemplate(e.target.value); setWeightSkills('60'); setWeightExperience('25'); setWeightEducation('15') }} className="h-10 w-full rounded-lg border border-input bg-white px-3 text-sm">
              <option value="default">Default (historical)</option>
              <option value="junior">Junior</option>
              <option value="senior">Senior</option>
              <option value="technical">Technical</option>
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="weightSkills">Skills %</Label><Input id="weightSkills" type="number" min="0" max="100" value={weightSkills} onChange={(e) => setWeightSkills(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="weightExperience">Experience %</Label><Input id="weightExperience" type="number" min="0" max="100" value={weightExperience} onChange={(e) => setWeightExperience(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="weightEducation">Education %</Label><Input id="weightEducation" type="number" min="0" max="100" value={weightEducation} onChange={(e) => setWeightEducation(e.target.value)} /></div>
          </div>
          {Number(weightSkills) + Number(weightExperience) + Number(weightEducation) !== 100 && (
            <p className="text-xs text-red-600">Weights must sum to 100 — otherwise the historical defaults apply.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Compensation & deadline</CardTitle><CardDescription>Optional, but helpful for candidates.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="salaryMin">Salary min</Label><Input id="salaryMin" type="number" min="0" {...register('salaryMin')} /></div>
            <div className="space-y-2"><Label htmlFor="salaryMax">Salary max</Label><Input id="salaryMax" type="number" min="0" {...register('salaryMax')} /></div>
            <div className="space-y-2"><Label htmlFor="salaryCurrency">Currency</Label><Input id="salaryCurrency" {...register('salaryCurrency')} placeholder="EUR" /></div>
          </div>
          <div className="space-y-2 max-w-xs">
            <Label htmlFor="applicationDeadline">Application deadline</Label>
            <Input id="applicationDeadline" type="date" {...register('applicationDeadline')} />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-3">
        <Button type="submit" loading={isSubmitting}>{submitLabel}</Button>
      </div>
    </form>
  )
}
