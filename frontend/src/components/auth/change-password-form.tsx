'use client'

import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiFetch } from '@/lib/utils'
import { useAuth } from '@/lib/auth'

const schema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters.').max(128, 'Password is too long.'),
})

type FormValues = z.infer<typeof schema>

export function ChangePasswordForm() {
  const { refresh } = useAuth()
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '' },
  })

  const onSubmit = async (values: FormValues) => {
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(values),
      })
      toast.success('Password changed successfully.')
      reset()
      await refresh()
    } catch (err: any) {
      toast.error(err.message || 'Password change failed.')
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="currentPassword">Current password</Label>
        <Input id="currentPassword" type="password" autoComplete="current-password" placeholder="Current password" error={!!errors.currentPassword} {...register('currentPassword')} />
        {errors.currentPassword && <p className="text-xs text-red-600">{errors.currentPassword.message}</p>}
      </div>
      <div className="space-y-2">
        <Label htmlFor="newPassword">New password</Label>
        <Input id="newPassword" type="password" autoComplete="new-password" placeholder="At least 8 characters" error={!!errors.newPassword} {...register('newPassword')} />
        {errors.newPassword && <p className="text-xs text-red-600">{errors.newPassword.message}</p>}
      </div>
      <Button type="submit" loading={isSubmitting}>Change password</Button>
    </form>
  )
}
