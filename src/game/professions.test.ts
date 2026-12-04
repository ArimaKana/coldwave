import { describe, expect, it } from 'vitest'
import { createGame, endDay, fuelNeed, indoorTemp, scavenge, storageCapacity, storageUsed } from './engine'
import { parseSave } from './persistence'
import { heatingFuelNeed, powerStatus } from './power'
import type { Building, BuildingKind, GameState, Profession, Survivor } from './types'

const item = (uid: string, kind: BuildingKind, x: number, z: number): Building => ({ uid, kind, x, z, rotated: false })
const residents = (profession: Profession, count: number): Survivor[] => Array.from({ length: count }, (_, i) => ({
  id: `${profession}-${i}`, name: `居民 ${i}`, profession, joined: 9,
}))

function shelter(profession: Profession, count: number) {
  const s = createGame()
  Object.assign(s, { started: true, day: 9, insulation: 3, health: 40 })
  s.resources = { food: 30, water: 40, fuel: 30, materials: 0, medicine: 3 }
  s.survivors = residents(profession, count)
  return s
}

function addGrowing(s: GameState, beds = 1) {
  for (let i = 0; i < beds; i++) {
    s.buildings.push(item(`gen-${i}`, 'generator', 1 + i * 3, 1), item(`grow-${i}`, 'growbed', 2 + i * 3, 5))
  }
}

describe('stacking engineer savings', () => {
  it.each([
    [0, 'normal', 1, 4], [1, 'normal', 1, 3], [2, 'normal', 1, 2], [5, 'normal', 1, 2],
    [2, 'normal', 2, 6], [8, 'normal', 2, 4], [5, 'eco', 1, 1],
    [2, 'boost', 1, 4], [10, 'boost', 2, 6],
  ] as const)('%i engineers with %s heating in %i rooms consume %i fuel', (count, heating, rooms, expected) => {
    const s = shelter('engineer', count)
    s.heating = heating
    s.rooms = Array.from({ length: rooms }, (_, x) => ({ x, z: 0 }))
    expect(heatingFuelNeed(s)).toBe(expected)
  })

  it.each(['preparation', 'off', 'no-stove'] as const)('does not charge heating fuel during %s', condition => {
    const s = shelter('engineer', 8)
    if (condition === 'preparation') s.day = 7
    if (condition === 'off') s.heating = 'off'
    if (condition === 'no-stove') s.buildings = s.buildings.filter(b => b.kind !== 'stove')
    expect(heatingFuelNeed(s)).toBe(0)
  })

  it('uses the same savings for heating, power allocation and daily settlement', () => {
    const s = shelter('engineer', 2)
    s.buildings.push(item('gen', 'generator', 1, 1))
    s.resources.fuel = 5
    expect(heatingFuelNeed(s)).toBe(2)
    expect(indoorTemp(s)).toBe(14)
    expect(powerStatus(s).used).toBe(150)
    expect(powerStatus(s).fuel).toBe(3)
    expect(fuelNeed(s)).toBe(5)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.fuel).toBe(5)
    expect(s.resources.fuel).toBe(0)
    expect(s.lastReport?.temperature).toBe(14)
  })
})

describe('stacking doctor recovery', () => {
  it.each([[0, 2], [1, 6], [2, 10], [3, 14], [6, 14]])('%i doctors restore %i health including base recovery', (count, expected) => {
    const s = shelter('doctor', count)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.health).toBe(expected)
    expect(s.health).toBe(40 + expected)
    expect(s.resources.medicine).toBe(3)
  })

  it.each(['food', 'water', 'warmth'] as const)('still requires enough %s before healing', missing => {
    const s = shelter('doctor', 4)
    if (missing === 'warmth') s.insulation = 2
    else s.resources[missing] = 0
    const withoutDoctors = structuredClone(s)
    withoutDoctors.survivors = residents('scout', 4)
    expect(endDay(s).ok).toBe(true)
    expect(endDay(withoutDoctors).ok).toBe(true)
    expect(s.health).toBe(withoutDoctors.health)
    expect(s.lastReport!.health).toBeLessThan(0)
  })

  it('keeps the health maximum when several doctors heal together', () => {
    const s = shelter('doctor', 4)
    s.health = 98
    expect(endDay(s).ok).toBe(true)
    expect(s.health).toBe(100)
    expect(s.lastReport?.health).toBe(2)
  })
})

describe('uncapped resource professions', () => {
  it.each([[0, 5], [1, 8], [2, 11], [5, 20], [12, 41]])('%i farmers produce %i food with one working growbed', (count, expected) => {
    const s = shelter('farmer', count)
    s.resources.food = 0
    addGrowing(s)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.production).toContain(`种植 +${expected} 食物`)
    expect(s.resources.food).toBe(expected - (count + 1) * 2)
  })

  it('adds the farmer team bonus once to the total across multiple growbeds', () => {
    const s = shelter('farmer', 2)
    addGrowing(s, 2)
    expect(powerStatus(s).appliances['grow-0']?.powered).toBe(true)
    expect(powerStatus(s).appliances['grow-1']?.powered).toBe(true)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.production).toContain('种植 +16 食物')
  })

  it.each(['no-growbed', 'switched-off', 'no-power', 'frozen'] as const)('does not produce farmer food when %s', condition => {
    const s = shelter('farmer', 5)
    s.resources.food = 0
    addGrowing(s)
    if (condition === 'no-growbed') s.buildings = s.buildings.filter(b => b.kind !== 'growbed')
    if (condition === 'switched-off') s.buildings.find(b => b.kind === 'growbed')!.enabled = false
    if (condition === 'no-power') s.buildings.find(b => b.kind === 'generator')!.enabled = false
    if (condition === 'frozen') s.insulation = 0
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.production.some(line => line.startsWith('种植 +'))).toBe(false)
    expect(s.lastReport?.food).toBe(0)
  })

  it.each([[0, 5], [1, 8], [2, 11], [3, 14], [8, 29]])('%i scouts add to every search for %i resources', (count, expected) => {
    const s = shelter('scout', count)
    const initialActions = s.actions
    for (let i = 0; i < 3; i++) {
      const stored = storageUsed(s), credits = s.credits
      expect(scavenge(s).ok).toBe(true)
      expect(storageUsed(s) - stored).toBe(expected)
      expect(s.credits - credits).toBe(45)
      expect(s.actions).toBe(initialActions - i - 1)
    }
  })

  it('also applies the full scout team bonus to preparation searches', () => {
    const s = shelter('scout', 4)
    s.day = 7
    const stored = storageUsed(s)
    expect(scavenge(s).ok).toBe(true)
    expect(storageUsed(s) - stored).toBe(20)
  })

  it('still respects warehouse space with a large scout team', () => {
    const s = shelter('scout', 20)
    s.resources = { food: storageCapacity(s) - 1, water: 0, fuel: 0, materials: 0, medicine: 0 }
    expect(scavenge(s).ok).toBe(true)
    expect(storageUsed(s)).toBe(storageCapacity(s))
  })
})

describe('profession teams and existing saves', () => {
  it('counts each profession independently in a mixed shelter', () => {
    const s = shelter('doctor', 2)
    s.survivors.push(...residents('engineer', 2), ...residents('farmer', 2), ...residents('scout', 2))
    addGrowing(s)
    const searching = structuredClone(s), stored = storageUsed(searching)
    expect(scavenge(searching).ok).toBe(true)
    expect(storageUsed(searching) - stored).toBe(11)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.fuel).toBe(5)
    expect(s.lastReport?.health).toBe(10)
    expect(s.lastReport?.production).toContain('种植 +11 食物')
  })

  it('applies stacked bonuses to existing residents after reloading a save', () => {
    const s = shelter('doctor', 2)
    s.rooms.push({ x: 1, z: 0 }); s.expansion = 1
    s.buildings.push(item('extra-bunk', 'bunk', 8, 0))
    const loaded = parseSave(JSON.stringify(s))!
    expect(loaded).not.toBeNull()
    expect(loaded.survivors).toMatchObject(s.survivors)
    expect(endDay(loaded).ok).toBe(true)
    expect(loaded.health).toBe(50)
  })
})
