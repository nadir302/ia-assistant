/**
 * Recruiter scoring calibration (Master Prompt V3 §3.11).
 *
 * Templates only prefill provenance: every template resolves to the historical
 * weights (60/25/15) until real-CV calibration (H2.3) justifies otherwise.
 * A job-specific override is accepted only when fully valid (all components
 * present, each in [0,1], sum == 1.0); the AI service re-validates
 * deterministically and falls back to the historical weights otherwise.
 */

export type ScoringWeights = {
  required_skills: number
  experience: number
  education: number
}

export const DEFAULT_WEIGHTS: ScoringWeights = {
  required_skills: 0.6,
  experience: 0.25,
  education: 0.15,
}

export const CALIBRATION_TEMPLATES: Record<string, ScoringWeights> = {
  default: { ...DEFAULT_WEIGHTS },
  junior: { ...DEFAULT_WEIGHTS },
  senior: { ...DEFAULT_WEIGHTS },
  technical: { ...DEFAULT_WEIGHTS },
}

export function isValidWeights(v: unknown): v is ScoringWeights {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  const keys = ['required_skills', 'experience', 'education'] as const
  let sum = 0
  for (const k of keys) {
    const val = o[k]
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 1) return false
    sum += val
  }
  return Math.abs(sum - 1) < 0.001
}

export function normalizeMandatory(list: unknown): string[] {
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const s of list) {
    if (typeof s !== 'string') continue
    const clean = s.trim()
    const key = clean.toLowerCase()
    if (clean && !seen.has(key)) {
      seen.add(key)
      out.push(clean)
      if (out.length >= 50) break
    }
  }
  return out
}

export type ResolvedCalibration = {
  template: string
  mandatorySkills: string[]
  scoringWeights: ScoringWeights | null
}

export function resolveCalibration(job: {
  scoringWeights?: unknown
  mandatorySkills?: string[] | null
  calibrationTemplate?: string | null
}): ResolvedCalibration {
  const rawTemplate = typeof job.calibrationTemplate === 'string' ? job.calibrationTemplate : 'default'
  const template = rawTemplate in CALIBRATION_TEMPLATES ? rawTemplate : 'default'
  return {
    template,
    mandatorySkills: normalizeMandatory(job.mandatorySkills ?? []),
    scoringWeights: isValidWeights(job.scoringWeights) ? (job.scoringWeights as ScoringWeights) : null,
  }
}
