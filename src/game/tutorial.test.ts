import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadTutorialProgress, saveTutorialProgress, TUTORIAL_KEY, TUTORIAL_STEPS } from './tutorial'

describe('first-play guidance', () => {
  let storage: Map<string, string>
  beforeEach(() => {
    storage = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('offers the guide to new players without interrupting existing saves', () => {
    expect(loadTutorialProgress(false)).toBe(0)
    expect(loadTutorialProgress(true)).toBeNull()
  })

  it('resumes an unfinished guide after the game has started', () => {
    saveTutorialProgress(3)
    expect(loadTutorialProgress(true)).toBe(3)
  })

  it('keeps a completed or skipped guide dismissed on reload and restart', () => {
    saveTutorialProgress(null)
    expect(loadTutorialProgress(true)).toBeNull()
    expect(loadTutorialProgress(false)).toBeNull()
  })

  it('can replay a dismissed guide and resume that replay', () => {
    saveTutorialProgress(null)
    saveTutorialProgress(0)
    expect(loadTutorialProgress(true)).toBe(0)
    saveTutorialProgress(TUTORIAL_STEPS.length - 1)
    expect(loadTutorialProgress(true)).toBe(TUTORIAL_STEPS.length - 1)
  })

  it.each(['', '-1', '1.5', String(TUTORIAL_STEPS.length), 'NaN', '{}'])('handles invalid progress %j without blocking play', raw => {
    storage.set(TUTORIAL_KEY, raw)
    expect(loadTutorialProgress(false)).toBe(0)
    expect(loadTutorialProgress(true)).toBeNull()
  })

  it('still allows onboarding and playing when storage is unavailable', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('Storage is unavailable') },
      setItem: () => { throw new Error('Storage is unavailable') },
    })
    expect(loadTutorialProgress(false)).toBe(0)
    expect(loadTutorialProgress(true)).toBeNull()
    expect(() => saveTutorialProgress(null)).not.toThrow()
  })

  it('remembers the manual raid guide across reloads independently of the shelter tutorial', async () => {
    vi.resetModules()
    const guide = await import('./tutorial')
    saveTutorialProgress(null)
    expect(guide.hasReadRaidGuide()).toBe(false)

    guide.markRaidGuideRead()
    saveTutorialProgress(0)
    vi.resetModules()
    const reloaded = await import('./tutorial')
    expect(reloaded.hasReadRaidGuide()).toBe(true)
    expect(reloaded.loadTutorialProgress(false)).toBe(0)
  })

  it('shows the raid guide only once per session when storage is unavailable', async () => {
    vi.resetModules()
    vi.stubGlobal('localStorage', undefined)
    const guide = await import('./tutorial')
    expect(guide.hasReadRaidGuide()).toBe(false)
    guide.markRaidGuideRead()
    expect(guide.hasReadRaidGuide()).toBe(true)
  })
})
