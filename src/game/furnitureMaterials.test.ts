import { describe, expect, it } from 'vitest'
import { changeFurnitureMaterial, createGame } from './engine'
import { DEFAULT_FURNITURE_MATERIAL, furnitureMaterialsFor } from './furnitureMaterials'
import { parseSave } from './persistence'
import type { Building } from './types'

describe('furniture material switching', () => {
  it('switches supported furniture materials for free without spending actions or resources', () => {
    const s = createGame()
    s.started = true
    s.credits = 0
    s.resources.materials = 0
    s.actions = 0
    const sofa = s.buildings.find(b => b.kind === 'sofa')!
    const options = furnitureMaterialsFor('sofa')
    expect(options.length).toBeGreaterThanOrEqual(3)

    const emerald = changeFurnitureMaterial(s, sofa.uid, 'emerald')
    expect(emerald.ok).toBe(true)
    expect(sofa.material).toBe('emerald')
    expect(s.credits).toBe(0)
    expect(s.resources.materials).toBe(0)
    expect(s.actions).toBe(0)

    // Persists through save serialization and rejects unknown material ids.
    const restored = parseSave(JSON.stringify(s))
    expect(restored?.buildings.find(b => b.uid === sofa.uid)?.material).toBe('emerald')

    const tampered = structuredClone(s)
    tampered.buildings.find(b => b.uid === sofa.uid)!.material = 'nonexistent'
    expect(parseSave(JSON.stringify(tampered))).toBeNull()

    // Switching back to default clears the optional field cleanly.
    expect(changeFurnitureMaterial(s, sofa.uid, DEFAULT_FURNITURE_MATERIAL).ok).toBe(true)
    expect(sofa.material).toBeUndefined()
  })

  it('rejects unsupported furniture kinds and invalid material ids', () => {
    const s = createGame()
    s.started = true
    const stove = s.buildings.find(b => b.kind === 'stove')!
    expect(furnitureMaterialsFor('stove')).toHaveLength(0)
    expect(changeFurnitureMaterial(s, stove.uid, 'emerald').ok).toBe(false)
    const sofa = s.buildings.find(b => b.kind === 'sofa')!
    expect(changeFurnitureMaterial(s, sofa.uid, 'unknown').ok).toBe(false)
    expect(sofa.material).toBeUndefined()
  })

  it.each([
    ['gamingdesk', 'cyber'],
    ['figurecabinet', 'ivory'],
    ['clawmachine', 'mint'],
    ['barcounter', 'emerald'],
    ['catcondo', 'sage'],
    ['plantstand', 'oak'],
    ['neonlamp', 'teal'],
  ] as const)('supports free material switching and save round-trips on %s', (kind, variant) => {
    const s = createGame(true)
    const options = furnitureMaterialsFor(kind)
    expect(options.some(opt => opt.id === variant)).toBe(true)
    const placed: Building = { uid: `test-${kind}`, kind, x: 0, z: 0, rotated: false }
    s.buildings = [placed]
    s.player = { x: 4, z: 4 }
    expect(changeFurnitureMaterial(s, placed.uid, variant).ok).toBe(true)
    expect(placed.material).toBe(variant)
    const restored = parseSave(JSON.stringify(s))
    expect(restored?.buildings[0]?.material).toBe(variant)
  })
})
