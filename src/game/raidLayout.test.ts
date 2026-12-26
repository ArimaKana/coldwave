import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  loadRaidControlLayout, normalizeRaidControlCenter, placeRaidControl, saveRaidControlLayout, sanitizeRaidControlLayout,
} from './raidLayout'

function stubStorage(initial: Record<string, string> = {}) {
  const items = new Map<string, string>(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value) },
    removeItem: (key: string) => { items.delete(key) },
  })
  return items
}

describe('raid control layout', () => {
  beforeEach(() => { stubStorage() })
  afterEach(() => { vi.unstubAllGlobals() })

  it('keeps only known controls with finite centers and clamps them into the panel', () => {
    expect(sanitizeRaidControlLayout(undefined)).toEqual({})
    expect(sanitizeRaidControlLayout([])).toEqual({})
    expect(sanitizeRaidControlLayout({
      attack: { x: 1.5, y: -0.25 },
      joystick: { x: 0.123456, y: 0.5 },
      dodge: { x: Number.NaN, y: 0.5 },
      aid: { x: '0.5', y: 0.5 },
      search: null,
      unknown: { x: 0.5, y: 0.5 },
    })).toEqual({
      attack: { x: 1, y: 0 },
      joystick: { x: 0.1235, y: 0.5 },
    })
  })

  it('round-trips a saved layout and clears storage when reset to defaults', () => {
    const items = stubStorage()
    const saved = saveRaidControlLayout({ attack: { x: 0.82, y: 0.74 }, search: { x: 0.6, y: 0.5 } })
    expect(saved).toEqual({ attack: { x: 0.82, y: 0.74 }, search: { x: 0.6, y: 0.5 } })
    expect(loadRaidControlLayout()).toEqual(saved)
    expect(items.size).toBe(1)

    expect(saveRaidControlLayout({})).toEqual({})
    expect(items.size).toBe(0)
    expect(loadRaidControlLayout()).toEqual({})
  })

  it('recovers from corrupt storage and ignores storage failures', () => {
    stubStorage({ 'coldwave-raid-control-layout': '{broken' })
    expect(loadRaidControlLayout()).toEqual({})
    vi.stubGlobal('localStorage', undefined)
    expect(loadRaidControlLayout()).toEqual({})
    expect(() => saveRaidControlLayout({ attack: { x: 0.5, y: 0.5 } })).not.toThrow()
  })

  it('places controls in pixels without letting them leave the panel', () => {
    const panel = { width: 800, height: 400 }
    expect(placeRaidControl({ x: 0.5, y: 0.5 }, panel, { width: 100, height: 100 })).toEqual({ x: 400, y: 200 })
    expect(placeRaidControl({ x: 0, y: 1 }, panel, { width: 100, height: 80 })).toEqual({ x: 50, y: 360 })
    expect(placeRaidControl({ x: 1, y: 0 }, panel, { width: 100, height: 80 })).toEqual({ x: 750, y: 40 })
    expect(placeRaidControl({ x: 0.2, y: 0.2 }, panel, { width: 900, height: 500 })).toEqual({ x: 400, y: 200 })
    expect(placeRaidControl({ x: 0.2, y: 0.2 }, { width: 0, height: 0 }, { width: 10, height: 10 })).toEqual({ x: 0, y: 0 })
  })

  it('normalizes dragged pixel centers back to fractions', () => {
    expect(normalizeRaidControlCenter(400, 100, { width: 800, height: 400 })).toEqual({ x: 0.5, y: 0.25 })
    expect(normalizeRaidControlCenter(-20, 500, { width: 800, height: 400 })).toEqual({ x: 0, y: 1 })
    expect(normalizeRaidControlCenter(10, 10, { width: 0, height: 400 })).toBeUndefined()
  })
})
