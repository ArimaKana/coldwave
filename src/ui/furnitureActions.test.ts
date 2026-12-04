import { describe, expect, it } from 'vitest'
import { positionFurnitureActions } from './furnitureActions'

describe('furniture quick-action positioning', () => {
  const viewport = { left: 8, top: 100, right: 382, bottom: 730 }
  const size = { width: 240, height: 130 }

  it('sits just above furniture when space is available', () => {
    expect(positionFurnitureActions({ left: 140, top: 400, right: 200, bottom: 460 }, size, viewport)).toMatchObject({ left: 50, top: 260 })
  })

  it('flips below furniture near the top HUD', () => {
    expect(positionFurnitureActions({ left: 140, top: 110, right: 200, bottom: 180 }, size, viewport)).toMatchObject({ left: 50, top: 190 })
  })

  it('avoids fixed action buttons when another side is clear', () => {
    const anchor = { left: 140, top: 400, right: 200, bottom: 460 }
    const button = { left: 120, top: 300, right: 220, bottom: 350 }
    expect(positionFurnitureActions(anchor, size, viewport, [button])).toMatchObject({ left: 50, top: 470 })
  })

  it('keeps all controls within the viewport at each screen edge', () => {
    for (const anchor of [
      { left: -20, top: 360, right: 30, bottom: 400 },
      { left: 360, top: 360, right: 420, bottom: 400 },
      { left: 140, top: 700, right: 200, bottom: 760 },
    ]) {
      const result = positionFurnitureActions(anchor, size, viewport)!
      expect(result.left).toBeGreaterThanOrEqual(viewport.left)
      expect(result.top).toBeGreaterThanOrEqual(viewport.top)
      expect(result.left + size.width).toBeLessThanOrEqual(viewport.right)
      expect(result.top + size.height).toBeLessThanOrEqual(viewport.bottom)
    }
  })

  it('hides when the selected furniture leaves the usable view', () => {
    expect(positionFurnitureActions({ left: -200, top: 200, right: -10, bottom: 400 }, size, viewport)).toBeNull()
    expect(positionFurnitureActions({ left: 140, top: 10, right: 200, bottom: 90 }, size, viewport)).toBeNull()
  })
})
