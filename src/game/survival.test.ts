import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { buyResource, createGame, endDay, previewDay } from './engine'

function warmShelter(people = 1) {
  const s = createGame()
  Object.assign(s, { started: true, day: 9, insulation: 3 })
  s.resources = { food: 0, water: 0, fuel: 40, materials: 0, medicine: 3 }
  s.survivors = Array.from({ length: people - 1 }, (_, i) => ({ id: `resident-${i}`, name: `居民 ${i}`, profession: 'scout' as const, joined: 9 }))
  return s
}

describe('recoverable supply shortages', () => {
  it.each([1, 5, 6, 20])('leaves %i people time to resupply after a day without food or water', people => {
    const s = warmShelter(people)
    expect(endDay(s).ok).toBe(true)
    expect(s.health).toBe(82)
    expect(s.gameOver).toBeNull()
    expect(s.day).toBe(10)
    expect(s.resources.food).toBe(0)
    expect(s.resources.water).toBe(0)
  })

  it.each([
    [0, 15, 'normal', 6], [10, 0, 'normal', 12],
    [5, 7, 'normal', 10], [9, 15, 'normal', 1],
    [0, 0, 'reduced', 11], [5, 10, 'reduced', 0],
  ] as const)('settles food %i, water %i with %s rations as %i shortage damage', (food, water, ration, damage) => {
    const s = warmShelter(5)
    s.ration = ration
    s.resources.food = food; s.resources.water = water
    expect(endDay(s).ok).toBe(true)
    expect(s.health).toBe(100 - damage)
  })

  it('allows recovery by buying supplies before the next settlement', () => {
    const s = warmShelter(6)
    endDay(s)
    expect(s.health).toBe(82)
    expect(buyResource(s, 'food').ok).toBe(true)
    expect(buyResource(s, 'water').ok).toBe(true)
    s.heating = 'boost'
    expect(endDay(s).ok).toBe(true)
    expect(s.health).toBe(84)
    expect(s.gameOver).toBeNull()
  })

  it('still allows a persistent shortage to become fatal at low health', () => {
    const s = warmShelter(6)
    s.health = 18
    expect(previewDay(s).gameOver).toBeTruthy()
    endDay(s)
    expect(s.health).toBe(0)
    expect(s.gameOver).toBeTruthy()
    expect(s.day).toBe(9)
  })
})

describe('daily survival preview', () => {
  it.each(['preparation', 'shortage', 'production', 'fatal-health'] as const)('matches settlement without changing the %s state', scenario => {
    const state = warmShelter(5)
    if (scenario === 'preparation') state.day = 7
    if (scenario === 'fatal-health') state.health = 1
    if (scenario === 'production') {
      state.buildings.push(
        { uid: 'gen-1', kind: 'generator', x: 1, z: 1, rotated: false },
        { uid: 'gen-2', kind: 'generator', x: 6, z: 4, rotated: false },
        { uid: 'water', kind: 'purifier', x: 2, z: 5, rotated: false },
        { uid: 'food', kind: 'growbed', x: 4, z: 5, rotated: false },
      )
    }
    const original = structuredClone(state)
    const s = reactive(state)
    const forecast = previewDay(s)
    expect(s).toEqual(original)
    expect(previewDay(s)).toEqual(forecast)
    if (scenario === 'production') {
      expect(forecast.missingFood).toBe(5)
      expect(forecast.missingWater).toBe(7)
    }
    expect(endDay(s).ok).toBe(true)
    expect(s).toMatchObject({ resources: forecast.resources, health: forecast.health, gameOver: forecast.gameOver })
    expect(s.lastReport).toEqual(forecast.report)
    expect(s.credits).toBe(original.credits + forecast.report.income)
  })
})
