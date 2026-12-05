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
  defaultValues?: Partial<JobFormValues> & { requiredSkills?: string[]; preferredSkills?: string[] }
  submitLabel: string
  onSubmit: (payload: any) => Promise<void>
  isSubmitting?: boolean
}) {
  const [requiredSkills, setRequiredSkills] = useState<string[]>(defaultValues?.requiredSkills || [])
  const [preferredSkills, setPreferredSkills] = useState<string[]>(defaultValues?.preferredSkills || [])
  const { register, handleSubmit, formState: { errors } } = useForm<JobFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: '', description: '', responsibilitiesText: '', requirementsText: '', location: '', employmentType: 'Full-time',
      experienceLevel: 'Mid', educationRequirement: '', salaryMin: '', salaryMax: '', salaryCurrency: 'EUR', applicationDeadline: '',
      ...defaultValues,
    },
  })

  const submit = async (values: JobFormValues) => {
    const toList = (t?: string) => (t || '').split('\n').map(s => s.trim()).filter(Boolean)
    await onSubmit({
      title: values.title,
      description: values.description,
      responsibilities: toList(values.responsibilitiesText),
      requirements: toList(values.requirementsText),
      requiredSkills,
      preferredSkills,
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
