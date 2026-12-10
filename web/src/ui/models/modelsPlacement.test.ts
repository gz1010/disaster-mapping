// Where the weather-model block shows (PLAN-7 §5.5): Command (map workspace, Command preset) for a live fire, Forensic
// for any built fire, never in Public.
import { describe, expect, it } from 'vitest'
import { showModelsSection } from './modelsPlacement'

const base = { ready: true, mode: 'live' }

describe('showModelsSection', () => {
  it('shows in Command for a live fire only', () => {
    expect(showModelsSection('command', { ...base, workspace: 'map', preset: 'command' })).toBe(true)
    expect(showModelsSection('command', { ...base, workspace: 'map', preset: 'command', mode: 'historical' })).toBe(false)
    expect(showModelsSection('command', { ...base, workspace: 'map', preset: 'command', ready: false })).toBe(false)
  })
  it('never shows in Public', () => {
    expect(showModelsSection('command', { ...base, workspace: 'map', preset: 'public' })).toBe(false)
    expect(showModelsSection('forensic', { ...base, workspace: 'map', preset: 'public' })).toBe(false)
  })
  it('shows in Forensic for live and past fires', () => {
    expect(showModelsSection('forensic', { ...base, workspace: 'forensic', preset: 'public' })).toBe(true)
    expect(showModelsSection('forensic', { ...base, workspace: 'forensic', preset: 'command', mode: 'historical' })).toBe(true)
    expect(showModelsSection('command', { ...base, workspace: 'forensic', preset: 'command' })).toBe(false)
  })
})
