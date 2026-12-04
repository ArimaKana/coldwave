import { describe, expect, it } from 'vitest'
import { Bounds, Group, Instances, Matrix, Quaternion, Vector3 } from './model'
import { createGame } from '../game/engine'
import { plotVisibility } from '../game/layout'
import { GRAPHICS_PRESETS } from '../game/settings'
import { finishBuild } from './loading'
import { disposeGroup } from './models'
import { buildMeadow } from './vegetation'

describe('grass batches', () => {
  it('preserves high-quality density, finite transforms and conservative culling bounds', () => {
    const root = new Group()
    finishBuild(buildMeadow(root, plotVisibility(createGame()), 3.2, GRAPHICS_PRESETS.high.grassDensity))
    const grass = root.children.filter((child): child is Instances => child instanceof Instances && child.geometry.attributes.position!.count === 8)
    expect(grass).toHaveLength(8)
    expect(grass.reduce((count, batch) => count + batch.count, 0)).toBe(8 * 8 * 8 * 128)
    const matrix = new Matrix(), position = new Vector3(), rotation = new Quaternion(), scale = new Vector3()
    for (const batch of grass) for (const index of [0, Math.floor(batch.count / 2), batch.count - 1]) {
      batch.getMatrixAt(index, matrix)
      expect(matrix.elements.every(Number.isFinite)).toBe(true)
      matrix.decompose(position, rotation, scale)
      expect(scale.x).toBeGreaterThanOrEqual(.55 - 1e-6)
      expect(scale.x).toBeLessThanOrEqual(1.2 + 1e-6)
      expect(scale.x).toBeCloseTo(scale.y)
      expect(scale.z).toBeCloseTo(scale.y)
      expect(position.y).toBeCloseTo(-.38)
      const bounds = new Bounds().setFromArray(batch.geometry.attributes.position!.array).transform(matrix)
      expect(batch.boundingBox!.containsBox(bounds)).toBe(true)
      for (const corner of [bounds.min, bounds.max]) expect(Vector3.distance(corner, batch.boundingSphere!.center) <= batch.boundingSphere!.radius + 1e-6).toBe(true)
    }
    disposeGroup(root)
  })

  it('still removes grass completely in low quality and clears an expanded plot', () => {
    const low = new Group(), expanded = new Group(), state = createGame()
    finishBuild(buildMeadow(low, plotVisibility(state), 3.2, GRAPHICS_PRESETS.low.grassDensity))
    expect(low.children).toHaveLength(4) // Flower stems, leaves, petals and hearts only.
    state.rooms.push({ x: 1, z: 0 })
    const visibility = plotVisibility(state)
    finishBuild(buildMeadow(expanded, visibility, 3.2, GRAPHICS_PRESETS.high.grassDensity))
    const grass = expanded.children.filter((child): child is Instances => child instanceof Instances && child.geometry.attributes.position!.count === 8)
    expect(grass).toHaveLength(10)
    const centres = grass.map(batch => batch.boundingBox!.getCenter(new Vector3()))
    for (const room of visibility.clearings) expect(centres.some(p => p.x === room.x * 8 && p.z === room.z * 8)).toBe(true)
    disposeGroup(low); disposeGroup(expanded)
  })
})
