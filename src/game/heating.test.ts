import { describe, expect, it } from 'vitest'
import { buyResource, createGame, electricHeat, endDay, expandShelter, floorHeatingCost, indoorTemp, installFloorHeating, placeBuilding, previewDay, toggleAppliance } from './engine'
import { parseSave } from './persistence'
import { heatingFuelNeed, heatingStatus, powerStatus } from './power'

function shelter(fuel: number) {
  const s = createGame()
  Object.assign(s, { started: true, day: 9, insulation: 3 })
  s.resources.fuel = fuel
  return s
}

describe('partial heating during fuel shortages', () => {
  it.each([[0, -14, 0], [1, -7, .25], [2, 0, .5], [3, 7, .75], [4, 14, 1], [5, 14, 1]])('uses %i fuel for %i°C at %f coverage', (fuel, temperature, ratio) => {
    const s = shelter(fuel)
    expect(heatingStatus(s)).toEqual({ required: 4, fuel: Math.min(fuel, 4), ratio })
    expect(indoorTemp(s)).toBe(temperature)
    const forecast = previewDay(s)
    expect(forecast.report.temperature).toBe(temperature)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.temperature).toBe(temperature)
    expect(s.lastReport?.fuel).toBe(Math.min(fuel, 4))
    expect(s.resources.fuel).toBe(Math.max(0, fuel - 4))
    expect(s.health).toBe(forecast.health)
  })

  it('loses only one health when one of four heating fuel units is missing, then permits resupply', () => {
    const s = shelter(3)
    expect(previewDay(s).report.health).toBe(-1)
    expect(endDay(s).ok).toBe(true)
    expect(s.health).toBe(99)
    expect(s.gameOver).toBeNull()
    expect(s.lastReport?.production).toContain('供暖不足：燃料 3/4，保留约 75% 热量')
    expect(buyResource(s, 'fuel').ok).toBe(true)
    // Boost heat offsets the following day's blizzard.
    s.heating = 'boost'
    expect(endDay(s).ok).toBe(true)
    expect(s.health).toBe(100)
  })

  it('accounts for all rooms and engineer savings before prorating heat', () => {
    const s = shelter(3)
    s.rooms.push({ x: 0, z: -1 })
    s.survivors = Array.from({ length: 2 }, (_, i) => ({ id: `engineer-${i}`, name: `工程师${i}`, profession: 'engineer' as const, joined: 9 }))
    expect(heatingStatus(s)).toEqual({ required: 6, fuel: 3, ratio: .5 })
    expect(indoorTemp(s)).toBe(0)
    endDay(s)
    expect(s.lastReport?.fuel).toBe(3)
    expect(s.resources.fuel).toBe(0)
  })

  it.each(['eco', 'normal', 'boost'] as const)('supplies proportional heat in %s mode and caps fully fueled temperature', mode => {
    const s = shelter(1)
    s.heating = mode
    const temperatures: number[] = []
    for (let fuel = 0; fuel <= heatingStatus(s).required; fuel++) {
      s.resources.fuel = fuel
      temperatures.push(indoorTemp(s))
    }
    expect(temperatures.every((value, i) => i === 0 || value >= temperatures[i - 1]!)).toBe(true)
    expect(temperatures.at(-1)).toBe(indoorTemp(s, true))
    expect(indoorTemp(s, false)).toBe(-14)
    expect(temperatures.every(value => value <= 26)).toBe(true)
  })

  it.each(['preparation', 'off', 'no-stove'] as const)('does not charge partial heating fuel during %s', condition => {
    const s = shelter(3)
    if (condition === 'preparation') s.day = 7
    if (condition === 'off') s.heating = 'off'
    if (condition === 'no-stove') s.buildings = s.buildings.filter(b => b.kind !== 'stove')
    expect(heatingStatus(s)).toEqual({ required: 0, fuel: 0, ratio: 0 })
    expect(indoorTemp(s)).toBe(condition === 'preparation' ? 22 : -14)
    endDay(s)
    expect(s.resources.fuel).toBe(3)
    expect(s.lastReport?.fuel).toBe(0)
  })

  it('keeps partial heating fuel reserved and starts generation only with enough remaining fuel', () => {
    const s = shelter(3)
    s.buildings.push({ uid: 'gen', kind: 'generator', x: 1, z: 1, rotated: false })
    const scarce = powerStatus(s)
    expect(scarce.heating).toEqual({ required: 4, fuel: 3, ratio: .75 })
    expect(scarce.used).toBe(0)
    expect(scarce.fuel).toBe(0)
    expect(previewDay(s).report.fuel).toBe(3)
    s.resources.fuel = 6
    expect(powerStatus(s).used).toBe(0)
    expect(previewDay(s).report.fuel).toBe(4)
    s.resources.fuel = 7
    expect(powerStatus(s).used).toBe(150)
    expect(powerStatus(s).fuel).toBe(3)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.fuel).toBe(7)
    expect(s.resources.fuel).toBe(0)
  })
})

describe('whole-shelter floor heating', () => {
  it('unlocks after 40 completed winter days and charges exactly once', () => {
    const s = shelter(0)
    s.day = 47
    const cost = floorHeatingCost(s)
    s.resources.materials = cost.materials
    const before = structuredClone(s)
    expect(installFloorHeating(s).ok).toBe(false)
    expect(s).toEqual(before)
    s.day = 48
    s.resources.materials--
    expect(installFloorHeating(s).ok).toBe(false)
    s.resources.materials++
    expect(installFloorHeating(s).ok).toBe(true)
    expect(s).toMatchObject({ floorHeating: true, actions: before.actions - cost.actions, credits: before.credits - cost.credits, resources: { materials: 0 }, buildings: before.buildings })
    const installed = structuredClone(s)
    expect(installFloorHeating(s).ok).toBe(false)
    expect(s).toEqual(installed)
    expect(parseSave(JSON.stringify(s))).toEqual(s)
    const { floorHeating: _installed, ...legacy } = s
    expect(parseSave(JSON.stringify(legacy))?.floorHeating).toBe(false)
  })

  it('keeps existing and future rooms at 22°C through settlement with or without other heaters', () => {
    const s = shelter(0)
    s.day = 48
    s.resources.materials = 70
    expect(installFloorHeating(s).ok).toBe(true)
    expect(expandShelter(s, 'north').ok).toBe(true)
    s.buildings.push({ uid: 'heater', kind: 'heater', x: 2, z: -6, rotated: false })
    expect(powerStatus(s).appliances.heater?.reason).toBe('thermostat')
    const demand = powerStatus(s).demand
    expect(indoorTemp(s)).toBe(22)
    s.buildings = s.buildings.filter(b => b.kind !== 'stove' && b.kind !== 'heater')
    s.day = 300
    s.heating = 'off'
    expect(powerStatus(s).demand).toBe(demand)
    expect(previewDay(s).report).toMatchObject({ fuel: 0, temperature: 22 })
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.temperature).toBe(22)
    expect(s.previousDay?.floorHeating).toBe(true)
  })
})

describe('electric heating appliances (heater & aircon)', () => {
  it('heats using electricity without consuming heating fuel, and stops when unpowered or switched off', () => {
    const s = shelter(6)
    s.buildings = s.buildings.filter(b => b.kind !== 'stove' && b.kind !== 'radio' && b.kind !== 'floorlamp' && b.kind !== 'walllamp')
    s.buildings.push({ uid: 'heater-1', kind: 'heater', x: 1, z: 1, rotated: false })
    s.buildings.push({ uid: 'aircon-1', kind: 'aircon', x: 2, z: 1, rotated: false })

    // No heating fuel is ever demanded without a stove.
    expect(heatingFuelNeed(s)).toBe(0)
    // Without a generator in winter, neither electric heater runs.
    expect(electricHeat(s)).toBe(0)
    expect(indoorTemp(s)).toBe(-14)

    // One 600W generator powers the closer aircon (420W -> +18°C), leaving 180W (not enough for 240W heater).
    s.buildings.push({ uid: 'gen-1', kind: 'generator', x: 3, z: 1, rotated: false })
    expect(powerStatus(s).appliances['aircon-1']?.powered).toBe(true)
    expect(powerStatus(s).appliances['heater-1']?.powered).toBe(false)
    expect(electricHeat(s)).toBe(18)
    expect(indoorTemp(s)).toBe(4)

    // Turning off the aircon frees capacity for the 240W electric heater (+10°C).
    expect(toggleAppliance(s, 'aircon-1').ok).toBe(true)
    expect(powerStatus(s).appliances['heater-1']?.powered).toBe(true)
    expect(electricHeat(s)).toBe(10)
    expect(indoorTemp(s)).toBe(-4)

    // Adding a second generator powers both (+28°C total), settling with generator fuel only.
    expect(toggleAppliance(s, 'aircon-1').ok).toBe(true)
    s.buildings.push({ uid: 'gen-2', kind: 'generator', x: 1, z: 2, rotated: false })
    expect(electricHeat(s)).toBe(28)
    expect(indoorTemp(s)).toBe(14)
    expect(heatingFuelNeed(s)).toBe(0)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.temperature).toBe(14)
    expect(s.lastReport?.fuel).toBe(6)
    expect(s.lastReport?.production).toContain('电力制热 +28°C')
  })

  it('allows placing and persisting electric heater and standing air conditioner', () => {
    const s = createGame()
    s.started = true
    expect(placeBuilding(s, 'heater', { x: 2, z: 2 }, 0).ok).toBe(true)
    expect(placeBuilding(s, 'aircon', { x: 3, z: 2 }, 0).ok).toBe(true)
    const restored = parseSave(JSON.stringify(s))
    expect(restored?.buildings.some(b => b.kind === 'heater')).toBe(true)
    expect(restored?.buildings.some(b => b.kind === 'aircon')).toBe(true)
  })
})
