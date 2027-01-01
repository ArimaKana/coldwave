import { afterEach, describe, expect, it, vi } from 'vitest'
import { afterPaint, buildInSlices, finishBuild } from './loading'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

function mockFrames() {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 16))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
}

describe('scene loading scheduler', () => {
  it('produces the same ordered result while allowing paints between expensive steps', async () => {
    mockFrames()
    let clock = 0
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    const seen: number[] = []
    function* build() {
      for (let i = 0; i < 3; i++) { seen.push(i); clock += 16; yield }
      return 42
    }
    const pending = buildInSlices(build())
    expect(seen).toEqual([0])
    await vi.runAllTimersAsync()
    expect(await pending).toBe(42)
    expect(seen).toEqual([0, 1, 2])
    expect(finishBuild(build())).toBe(42)
  })

  it('stops a partial build on unmount and closes its generator without leaking timers', async () => {
    mockFrames()
    const controller = new AbortController(), finalized = vi.fn(), laterStep = vi.fn()
    let clock = 0
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    function* build() {
      try { clock += 16; yield; laterStep() } finally { finalized() }
    }
    const pending = buildInSlices(build(), controller.signal)
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort()
    await rejected
    expect(finalized).toHaveBeenCalledOnce()
    expect(laterStep).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('finishes a yield even when a hidden tab supplies no animation frames', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    const pending = afterPaint()
    await vi.advanceTimersByTimeAsync(100)
    await pending
    expect(vi.getTimerCount()).toBe(0)
  })

  it('honors cancellation on WebViews without throwIfAborted or reason', async () => {
    const signal = { aborted: true } as AbortSignal
    function* build() { yield }
    await expect(buildInSlices(build(), signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(() => afterPaint(signal)).toThrow(expect.objectContaining({ name: 'AbortError' }))
  })
})
