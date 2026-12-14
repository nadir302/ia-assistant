'use client'

import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useRouter } from 'next/navigation'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { apiFetch, API_URL } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { ChangePasswordForm } from '@/components/auth/change-password-form'
import { useAuth } from '@/lib/auth'
import { Upload, FileText, Trash2, Star, Download, X } from 'lucide-react'

const profileSchema = z.object({
  name: z.string().min(1, 'Name is required.'),
  headline: z.string().optional(),
  bio: z.string().optional(),
  location: z.string().optional(),
  skillsText: z.string().optional(),
  educationSummary: z.string().optional(),
  experienceSummary: z.string().optional(),
  certifications: z.string().optional(),
  languages: z.string().optional(),
  portfolioLinks: z.string().optional(),
})
type ProfileValues = z.infer<typeof profileSchema>

type CV = { id: string; originalName: string; size: number; isDefault: boolean; createdAt: string; mimeType: string }

function formatBytes(n: number) {
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / (1024 * 1024)).toFixed(1) + ' MB'
}

export default function CandidateProfilePage() {
  const router = useRouter()
  const { logout } = useAuth()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [cvs, setCvs] = useState<CV[]>([])
  const [cvsLoading, setCvsLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<CV | null>(null)
  const [actingId, setActingId] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewName, setPreviewName] = useState<string | null>(null)
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
  })

  const loadProfile = async () => {
    setLoading(true); setLoadError(null)
    try {
      const data = await apiFetch<{ profile: any }>('/api/candidates/me')
      const p = data.profile
      reset({
        name: p.name || '',
        headline: p.headline || '',
        bio: p.bio || '',
        location: p.location || '',
        skillsText: (p.skills || []).join(', '),
        educationSummary: p.educationSummary || '',
        experienceSummary: p.experienceSummary || '',
        certifications: p.certifications || '',
        languages: p.languages || '',
        portfolioLinks: p.portfolioLinks || '',
      })
    } catch (e: any) { setLoadError(e.message || 'Failed to load profile.') }
    finally { setLoading(false) }
  }

  const loadCvs = async () => {
    setCvsLoading(true)
    try {
      const data = await apiFetch<{ cvs: CV[] }>('/api/candidates/me/cvs')
      setCvs(data.cvs)
    } catch { /* ignore */ }
    finally { setCvsLoading(false) }
  }

  useEffect(() => { loadProfile(); loadCvs() }, [])

  const onSubmit = async (values: ProfileValues) => {
    try {
      const skills = (values.skillsText || '').split(',').map(s => s.trim()).filter(Boolean)
      await apiFetch('/api/candidates/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: values.name,
          headline: values.headline || null,
          bio: values.bio || null,
          location: values.location || null,
          skills,
          educationSummary: values.educationSummary || null,
          experienceSummary: values.experienceSummary || null,
          certifications: values.certifications || null,
          languages: values.languages || null,
          portfolioLinks: values.portfolioLinks || null,
        }),
      })
      toast.success('Profile saved.')
    } catch (e: any) {
      toast.error(e.message || 'Failed to save profile.')
    }
  }

  const onUpload = async (file: File | null) => {
    if (!file) return
    setUploadError(null)
    if (file.type !== 'application/pdf') { setUploadError('Only PDF files are allowed.'); return }
    if (file.size > 5 * 1024 * 1024) { setUploadError('File is too large. Max size is 5 MB.'); return }
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch(`${API_URL}/api/candidates/me/cvs`, {
        method: 'POST',
        body: fd,
        credentials: 'include',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error?.message || data?.error?.fields?.file || 'Upload failed.')
      toast.success('CV uploaded.')
      await loadCvs()
    } catch (e: any) {
      setUploadError(e.message || 'Upload failed.')
    } finally { setUploading(false) }
  }

  const setDefault = async (id: string) => {
    setActingId(id)
    try {
      await apiFetch(`/api/candidates/me/cvs/${id}/default`, { method: 'PATCH' })
      toast.success('Default CV updated.')
      await loadCvs()
    } catch (e: any) { toast.error(e.message || 'Failed to set default.') }
    finally { setActingId(null) }
  }

  const deleteCv = async () => {
    if (!confirmDelete) return
    setActingId(confirmDelete.id)
    try {
      await apiFetch(`/api/candidates/me/cvs/${confirmDelete.id}`, { method: 'DELETE' })
      toast.success('CV deleted.')
      setConfirmDelete(null)
      await loadCvs()
    } catch (e: any) { toast.error(e.message || 'Failed to delete CV.') }
    finally { setActingId(null) }
  }

  const deleteAccount = async () => {
    setDeletingAccount(true)
    try {
      await apiFetch('/api/candidates/me', { method: 'DELETE' })
      toast.success('Account and associated data deleted.')
      await logout()
      router.push('/')
    } catch (e: any) {
      toast.error(e.message || 'Failed to delete account.')
    } finally { setDeletingAccount(false) }
  }

  const downloadCv = async (cv: CV) => {
    try {
      const res = await fetch(`${API_URL}/api/candidates/me/cvs/${cv.id}/download`, { credentials: 'include' })
      if (!res.ok) { const d = await res.json().catch(()=>({})); throw new Error(d?.error?.message || 'Download failed.') }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = cv.originalName || 'cv.pdf'; a.click()
      URL.revokeObjectURL(url)
    } catch (e: any) { toast.error(e.message || 'Download failed.') }
  }

  const previewCv = async (cv: CV) => {
    try {
      const res = await fetch(`${API_URL}/api/candidates/me/cvs/${cv.id}/download`, { credentials: 'include' })
      if (!res.ok) { const d = await res.json().catch(()=>({})); throw new Error(d?.error?.message || 'Preview failed.') }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      setPreviewUrl(url); setPreviewName(cv.originalName)
    } catch (e: any) { toast.error(e.message || 'Preview failed.') }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-primary">Candidate</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">My profile</h1>
        <p className="mt-2 text-sm text-slate-600">Keep your profile and CVs up to date so recruiters can understand your fit.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Personal information</CardTitle>
          <CardDescription>Basic details visible in your applications.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading && <div className="space-y-4"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-24 w-full" /></div>}
          {loadError && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{loadError} <button className="underline ml-2" onClick={loadProfile}>Retry</button></div>}
          {!loading && !loadError && (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 max-w-3xl">
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="name">Full name *</Label>
                  <Input id="name" error={!!errors.name} {...register('name')} />
                  {errors.name && <p className="text-xs text-red-600">{errors.name.message}</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="headline">Headline</Label>
                  <Input id="headline" placeholder="e.g. Frontend Engineer" {...register('headline')} />
                </div>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="location">Location</Label>
                  <Input id="location" placeholder="e.g. Paris, France" {...register('location')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="languages">Languages</Label>
                  <Input id="languages" placeholder="e.g. English, French" {...register('languages')} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="bio">Bio</Label>
                <Textarea id="bio" rows={4} placeholder="A short summary about you..." {...register('bio')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="skillsText">Skills (comma separated)</Label>
                <Input id="skillsText" placeholder="React, TypeScript, Node.js" {...register('skillsText')} />
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="experienceSummary">Experience</Label>
                  <Textarea id="experienceSummary" rows={4} placeholder="Summarize your experience..." {...register('experienceSummary')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="educationSummary">Education</Label>
                  <Textarea id="educationSummary" rows={4} placeholder="Degrees, schools..." {...register('educationSummary')} />
                </div>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="certifications">Certifications</Label>
                  <Textarea id="certifications" rows={3} placeholder="Relevant certifications..." {...register('certifications')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="portfolioLinks">Portfolio / links</Label>
                  <Textarea id="portfolioLinks" rows={3} placeholder="https://github.com/..., https://..." {...register('portfolioLinks')} />
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={isSubmitting}>Save profile</Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">CVs</CardTitle>
          <CardDescription>Upload a PDF (max 5 MB). Your first CV becomes the default. CVs used in applications cannot be deleted.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
            <Upload className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-900">Upload a CV (PDF)</p>
            <p className="mt-1 text-xs text-slate-500">PDF only, up to 5 MB. Stored privately.</p>
            <div className="mt-4 flex items-center justify-center gap-3">
              <label className="inline-flex cursor-pointer">
                <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0] || null; e.target.value=''; onUpload(f) }} disabled={uploading} />
                <span className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">{uploading ? 'Uploading...' : 'Choose PDF'}</span>
              </label>
            </div>
            {uploadError && <p className="mt-3 text-sm text-red-600">{uploadError}</p>}
          </div>

          {cvsLoading && <div className="space-y-2"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>}
          {!cvsLoading && cvs.length === 0 && (
            <p className="text-sm text-slate-500">No CVs uploaded yet.</p>
          )}
          {!cvsLoading && cvs.length > 0 && (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {cvs.map((cv) => (
                <div key={cv.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><FileText className="h-4 w-4" /></div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-slate-900 truncate">{cv.originalName}</p>
                        {cv.isDefault && <Badge variant="success">Default</Badge>}
                      </div>
                      <p className="text-xs text-slate-500">{formatBytes(cv.size)} · Uploaded {new Date(cv.createdAt).toLocaleDateString()}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button variant="ghost" size="sm" onClick={() => previewCv(cv)} title="Preview"><EyeIcon /></Button>
                    <Button variant="ghost" size="sm" onClick={() => downloadCv(cv)} title="Download"><Download className="h-4 w-4" /></Button>
                    {!cv.isDefault && <Button variant="ghost" size="sm" onClick={() => setDefault(cv.id)} disabled={actingId===cv.id} title="Set default"><Star className="h-4 w-4" /></Button>}
                    <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(cv)} disabled={actingId===cv.id} title="Delete"><Trash2 className="h-4 w-4 text-red-500" /></Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {previewUrl && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="flex items-center justify-between bg-slate-50 px-4 py-2 border-b border-slate-200">
                <p className="text-sm font-medium text-slate-700 truncate">{previewName}</p>
                <button onClick={() => { URL.revokeObjectURL(previewUrl); setPreviewUrl(null); setPreviewName(null); }} className="p-1 text-slate-500 hover:text-slate-900"><X className="h-4 w-4" /></button>
              </div>
              <iframe src={previewUrl} className="w-full h-[500px] bg-white" title="CV preview" />
            </div>
          )}
        </CardContent>
      </Card>

      <Card id="change-password">
        <CardHeader>
          <CardTitle className="text-base">Change password</CardTitle>
          <CardDescription>Use this if you are signing in with a generated temporary password.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-w-md">
            <ChangePasswordForm />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Privacy &amp; account</CardTitle>
          <CardDescription>Your profile, CVs, applications and their analyses are stored only for recruitment processing. You can request deletion of your account and associated data at any time.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-slate-600">Deleting your account permanently removes your profile, uploaded CVs, applications (including CV snapshots) and analysis history. This cannot be undone.</p>
          <Button variant="destructive" onClick={() => setConfirmDeleteAccount(true)}>Delete my account and data</Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!confirmDelete}
        title="Delete CV"
        description={`Delete "${confirmDelete?.originalName}"? This cannot be undone. CVs attached to applications cannot be deleted.`}
        confirmLabel="Delete"
        confirmVariant="destructive"
        loading={!!actingId}
        onConfirm={deleteCv}
        onClose={() => setConfirmDelete(null)}
      />
      <ConfirmDialog
        open={confirmDeleteAccount}
        title="Delete account"
        description="Permanently delete your account, profile, CVs, applications and analysis history? This cannot be undone."
        confirmLabel="Delete everything"
        confirmVariant="destructive"
        loading={deletingAccount}
        onConfirm={deleteAccount}
        onClose={() => setConfirmDeleteAccount(false)}
      />
    </div>
  )
}

function EyeIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
  )
}
