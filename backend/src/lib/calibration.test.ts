// Recruiter calibration helpers (Master Prompt V3 §3.11/§1): pure unit tests,
// no database. Valid shape: all three components present, each in [0,1],
// sum == 1.0. Anything else falls back to historical defaults (null override).
import { describe, it, expect } from 'vitest'
import {
  DEFAULT_WEIGHTS,
  CALIBRATION_TEMPLATES,
  isValidWeights,
  normalizeMandatory,
  resolveCalibration,
} from './calibration'

describe('isValidWeights', () => {
  it('accepts the historical weights', () => {
    expect(isValidWeights({ required_skills: 0.6, experience: 0.25, education: 0.15 })).toBe(true)
  })

  it('accepts a custom valid override', () => {
    expect(isValidWeights({ required_skills: 0.5, experience: 0.3, education: 0.2 })).toBe(true)
  })

  it('rejects weights that do not sum to 1', () => {
    expect(isValidWeights({ required_skills: 0.6, experience: 0.25, education: 0.1 })).toBe(false)
  })

  it('rejects missing components', () => {
    expect(isValidWeights({ required_skills: 0.6, experience: 0.4 })).toBe(false)
  })

  it('rejects out-of-range and non-numeric values', () => {
    expect(isValidWeights({ required_skills: 1.2, experience: -0.1, education: -0.1 })).toBe(false)
    expect(isValidWeights({ required_skills: '0.6', experience: 0.25, education: 0.15 })).toBe(false)
  })

  it('rejects null, arrays and primitives', () => {
    expect(isValidWeights(null)).toBe(false)
    expect(isValidWeights([0.6, 0.25, 0.15])).toBe(false)
    expect(isValidWeights(0.6)).toBe(false)
  })
})

describe('templates resolve to the historical weights', () => {
  it('every template currently equals DEFAULT_WEIGHTS (no real-CV calibration yet)', () => {
    for (const w of Object.values(CALIBRATION_TEMPLATES)) {
      expect(w).toEqual(DEFAULT_WEIGHTS)
    }
    expect(DEFAULT_WEIGHTS).toEqual({ required_skills: 0.6, experience: 0.25, education: 0.15 })
  })
})

describe('normalizeMandatory', () => {
  it('trims, dedupes case-insensitively and drops non-strings/blanks', () => {
    expect(normalizeMandatory([' React ', 'react', '', 42, null, 'TypeScript'])).toEqual(['React', 'TypeScript'])
  })

  it('returns [] for non-arrays', () => {
    expect(normalizeMandatory(undefined)).toEqual([])
    expect(normalizeMandatory('react')).toEqual([])
  })
})

describe('resolveCalibration', () => {
  it('defaults everything for an uncalibrated job', () => {
    expect(resolveCalibration({})).toEqual({
      template: 'default',
      mandatorySkills: [],
      scoringWeights: null,
    })
  })

  it('keeps a valid override and known template', () => {
    const r = resolveCalibration({
      scoringWeights: { required_skills: 0.5, experience: 0.3, education: 0.2 },
      mandatorySkills: ['React'],
      calibrationTemplate: 'technical',
    })
    expect(r.template).toBe('technical')
    expect(r.scoringWeights).toEqual({ required_skills: 0.5, experience: 0.3, education: 0.2 })
    expect(r.mandatorySkills).toEqual(['React'])
  })

  it('drops an invalid override instead of guessing', () => {
    const r = resolveCalibration({
      scoringWeights: { required_skills: 0.9, experience: 0.9, education: 0.9 },
      calibrationTemplate: 'unknown-template',
    })
    expect(r.scoringWeights).toBeNull()
    expect(r.template).toBe('default')
  })
})
