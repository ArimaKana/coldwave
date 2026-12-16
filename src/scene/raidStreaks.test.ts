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
