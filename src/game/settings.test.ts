import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { claimPhoneQualityPrompt, loadGraphicsQuality, saveGraphicsQuality, shouldCheckPhoneQuality } from './settings'

describe('one-time phone quality prompt', () => {
  beforeEach(() => {
    const items = new Map<string, string>()
    vi.stubGlobal('indexedDB', undefined)
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
    })
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('records the impression before either choice and remembers it after changing quality', async () => {
    expect(shouldCheckPhoneQuality(loadGraphicsQuality())).toBe(true)
    expect(await claimPhoneQualityPrompt()).toBe(true)
    expect(loadGraphicsQuality()).toBe('high')
    expect(shouldCheckPhoneQuality(loadGraphicsQuality())).toBe(false)
    saveGraphicsQuality('low')
    saveGraphicsQuality('high')
    expect(await claimPhoneQualityPrompt()).toBe(false)
  })

  it('skips a saved low preset, including a change made while device detection was running', async () => {
    saveGraphicsQuality('low')
    expect(shouldCheckPhoneQuality(loadGraphicsQuality())).toBe(false)
    expect(await claimPhoneQualityPrompt()).toBe(false)
    saveGraphicsQuality('high')
    expect(shouldCheckPhoneQuality(loadGraphicsQuality())).toBe(true)
  })

  it('skips the prompt when the device cannot persist its impression', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('Storage disabled') } })
    expect(await claimPhoneQualityPrompt()).toBe(false)
    vi.stubGlobal('localStorage', undefined)
    expect(await claimPhoneQualityPrompt()).toBe(false)
  })

  it('falls back to local storage if opening the browser database stalls', async () => {
    vi.useFakeTimers()
    const open = { result: { close: vi.fn() }, onsuccess: () => {} }
    vi.stubGlobal('indexedDB', { open: () => open })
    const first = claimPhoneQualityPrompt()
    await vi.advanceTimersByTimeAsync(1500)
    expect(await first).toBe(true)
    open.onsuccess()
    expect(open.result.close).toHaveBeenCalledOnce()
    expect(await claimPhoneQualityPrompt()).toBe(false)
  })
})
