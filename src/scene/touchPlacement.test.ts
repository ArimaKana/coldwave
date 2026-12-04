import { describe, expect, it } from 'vitest'
import { TouchPlacement } from './touchPlacement'

function tap(p: TouchPlacement, x = 2.5, z = 3.5, hit = false) {
  p.start(1, 90, 100, { x, z }, true, hit)
  p.end(1, 91, 100, { x, z }, true)
}

describe('touch furniture placement', () => {
  it('previews on the first tap and retargets on another tap', () => {
    const p = new TouchPlacement()
    tap(p)
    expect(p.phase).toBe('review')
    expect(p.tile).toEqual({ x: 2, z: 3 })
    tap(p, -1.2, 5.9)
    expect(p.tile).toEqual({ x: -2, z: 5 })
    p.start(1, 90, 100, { x: 30, z: 30 }, false, false)
    p.end(1, 90, 100, { x: 30, z: 30 }, false)
    expect(p.tile).toEqual({ x: -2, z: 5 })
  })

  it('gives a drag on the floor to the camera even if it ends where it started', () => {
    const p = new TouchPlacement()
    tap(p)
    p.start(1, 40, 90, { x: 6, z: 6 }, true, false)
    expect(p.move(1, 42, 90, { x: 6, z: 6 })).toBe(true)
    expect(p.move(1, 60, 90, { x: 7, z: 6 })).toBe(false)
    p.end(1, 40, 90, { x: 6, z: 6 }, true)
    expect(p.tile).toEqual({ x: 2, z: 3 })
  })

  it.each([true, false])('keeps the grab offset for a model hit or an explicitly armed move (hit %s)', hit => {
    const p = new TouchPlacement()
    tap(p)
    if (!hit) p.arm()
    p.start(7, 100, 100, { x: 4.2, z: 6.3 }, true, hit)
    expect(p.move(7, 120, 90, { x: 5.3, z: 4.2 })).toBe(true)
    expect(p.phase).toBe('dragging')
    expect(p.tile).toEqual({ x: 3, z: 1 })
    p.end(7, 120, 90, { x: 5.3, z: 4.2 }, true)
    expect(p.phase).toBe('review')
    p.clear()
    expect(p.tile).toBeNull()
    expect(p.phase).toBe('none')
  })

  it('allows a pinch starting on a preview and ignores both releases', () => {
    const p = new TouchPlacement()
    tap(p)
    p.start(1, 100, 100, p.tile, true, true)
    p.start(2, 120, 100, { x: 5, z: 5 }, true, false)
    expect(p.move(1, 80, 100, { x: 1, z: 3 })).toBe(false)
    p.end(2, 150, 100, { x: 7, z: 4 }, true)
    p.end(1, 80, 100, { x: 1, z: 3 }, true)
    expect(p.tile).toEqual({ x: 2, z: 3 })
  })

  it('does not give an active furniture drag to a second finger', () => {
    const p = new TouchPlacement()
    tap(p)
    p.start(1, 100, 100, p.tile, true, true)
    p.move(1, 130, 100, { x: 3, z: 4 })
    p.start(2, 120, 100, { x: 5, z: 5 }, true, false)
    p.end(1, 130, 100, { x: 3, z: 4 }, true)
    expect(p.phase).toBe('dragging')
    expect(p.move(2, 150, 100, { x: 7, z: 4 })).toBe(true)
    p.end(2, 150, 100, { x: 7, z: 4 }, true)
    expect(p.tile).toEqual({ x: 3, z: 4 })
    expect(p.phase).toBe('review')
  })

  it('clears an interrupted contact before a new selection can act on its release', () => {
    const p = new TouchPlacement()
    p.start(1, 100, 100, { x: 2.5, z: 3.5 }, true, false)
    p.interrupt()
    p.end(1, 100, 100, { x: 2.5, z: 3.5 }, true)
    expect(p.tile).toBeNull()
    tap(p)
    p.arm()
    tap(p, 5.5, 1.5)
    expect(p.phase).toBe('review')
    expect(p.tile).toEqual({ x: 5, z: 1 })
  })
})
