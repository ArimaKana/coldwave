import { expect, it } from 'vitest'
import { Group, Instances, TextureSource } from './model'
import { createRaidStreaks } from './raidStreaks'

function fixture() {
  const root = new Group()
  const map = new TextureSource(new Uint8Array([255, 255, 255, 255]), 1, 1)
  const trails = createRaidStreaks(root, map)
  const mesh = root.children[0] as Instances
  return { root, trails, mesh }
}

it('submits the empty trail mesh only during warmup', () => {
  const { trails, mesh } = fixture()
  trails.update(0, false, true)
  expect(mesh.visible).toBe(true)
  expect(mesh.count).toBe(0)
  trails.update(.016, false)
  expect(mesh.visible).toBe(false)
  expect(mesh.count).toBe(0)
  trails.dispose()
})

it('shows the first frame even on a slow tick, then releases the faded bolt', () => {
  const { root, trails, mesh } = fixture()
  trails.lightning(1, 4)
  trails.update(.25, false)
  const peak = mesh.count
  expect(peak).toBeGreaterThan(1)
  expect(mesh.matrices.every(Number.isFinite)).toBe(true)
  trails.update(.1, false)
  expect(mesh.count).toBeLessThan(peak)
  expect(mesh.count).toBeGreaterThan(0)
  trails.update(.016, false)
  expect(mesh.count).toBe(0)
  expect(mesh.visible).toBe(false)
  trails.dispose()
  expect(root.children).toHaveLength(0)
})

it('keeps a single bounded instance buffer for simultaneous bursts and dims it for reduced motion', () => {
  const { root, trails, mesh } = fixture()
  const matrices = mesh.matrices
  const capacity = matrices.length / 16
  trails.spray(3, 2, 5, capacity * 3, 8, 'ice')
  trails.update(0, false)
  expect(root.children).toHaveLength(1)
  expect(mesh.matrices).toBe(matrices)
  expect(mesh.count).toBe(capacity)
  const max = Math.max(...mesh.colors!)
  trails.update(0, true)
  expect(Math.max(...mesh.colors!)).toBeLessThan(max)
  trails.dispose()
})

it('samples the same physical spark path at different frame rates', () => {
  function sample(frames: number) {
    const { mesh, trails } = fixture()
    trails.line(0, 1, 2, 3, 4, 5, 'gold', .3, .8, true)
    for (let i = 0; i < frames; i++) trails.update(.25 / frames, false)
    trails.update(0, false)
    const position = mesh.matrices.slice(12, 15)
    trails.dispose()
    return position
  }
  const slow = sample(5)
  expect(slow[0]).toBeGreaterThan(0)
  expect(slow).toEqual(sample(15))
})

it('sweeps the bright core over a wake bounded by the muzzle and point of contact', () => {
  const { trails, mesh } = fixture()
  const start = [3, 1.2, 6], end = [-4, .9, 4]
  trails.trace(3, 1.2, 6, -4, .9, 4, 'frost', .9, .22)
  const heads: number[] = []
  for (let frame = 0; frame < 12; frame++) {
    trails.update(.02, false)
    if (frame === 0) expect(mesh.count).toBe(3)
    for (let j = 0; j < mesh.count; j++) {
      const o = j * 16
      for (let axis = 0; axis < 3; axis++) {
        const half = mesh.matrices[o + axis] / 2
        const center = mesh.matrices[o + 12 + axis]
        const distance = end[axis] - start[axis]
        const head = (center + half - start[axis]) / distance
        const tail = (center - half - start[axis]) / distance
        expect(tail).toBeGreaterThanOrEqual(-.00001)
        expect(head).toBeLessThanOrEqual(1.00001)
        expect(tail).toBeLessThan(head)
        if (j === 0) expect(head).toBeCloseTo(1)
        if (j === 2 && axis === 0) heads.push(head)
      }
    }
  }
  expect(heads[0]).toBeLessThan(heads[1])
  expect(heads.at(-1)).toBeCloseTo(1)
  expect(mesh.count).toBe(0)
  trails.dispose()
})

it('skips point-blank degenerate traces and reuses the pool for fixed lines', () => {
  const { trails, mesh } = fixture()
  trails.trace(0, 1, 0, 0, 1, 0, 'gold', .6, .18)
  trails.update(0, false)
  expect(mesh.visible).toBe(false)
  const capacity = mesh.matrices.length / 16
  for (let i = 0; i < capacity; i++) trails.trace(1, 1, 1, 3, 1, 2, 'ember', .45, .18)
  trails.update(.25, false)
  expect(mesh.count).toBe(capacity)
  trails.line(0, 1, 0, 4, 0, 0, 'ice', .3, .3)
  trails.update(.1, false)
  expect(mesh.count).toBe(1)
  trails.update(.1, false)
  expect(mesh.matrices[12]).toBeCloseTo(2)
  trails.dispose()
})
