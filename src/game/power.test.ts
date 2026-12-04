import { describe, expect, it } from 'vitest'
import { BUILDINGS } from './catalog'
import { comfortStatus, createGame, endDay, fuelNeed, indoorTemp, recyclingValue, toggleAppliance } from './engine'
import { parseSave } from './persistence'
import { GENERATOR_FUEL, GENERATOR_WATTS, heatingFuelNeed, powerStatus } from './power'
import type { Building, BuildingKind } from './types'

const item = (uid: string, kind: BuildingKind, x: number, z: number): Building => ({ uid, kind, x, z, rotated: false })
function circuit(buildings: Building[]) {
  const s = createGame(); s.started = true; s.day = 9; s.heating = 'off'; s.resources.fuel = 30; s.buildings = buildings
  return s
}
const powered = (s: ReturnType<typeof createGame>) => Object.values(powerStatus(s).appliances).filter(load => load.powered).map(load => load.uid).sort()

describe('municipal and limited steam power', () => {
  it('supplies the preparation week without fuel, then cuts municipal power on day eight', () => {
    const s = createGame(); s.day = 7; s.resources.fuel = 0
    const city = powerStatus(s)
    expect(city.city).toBe(true); expect(city.used).toBe(city.demand)
    expect(city.fuel).toBe(0); expect(city.darkRooms).toHaveLength(0)
    s.day = 8
    const winter = powerStatus(s)
    expect(winter.city).toBe(false); expect(winter.used).toBe(0)
    expect(winter.darkRooms).toHaveLength(1)
    expect(Object.values(winter.appliances).every(load => load.reason === 'no-generator')).toBe(true)
  })

  it('powers nearby appliances first and changes allocation when the generator moves', () => {
    const s = circuit([item('gen', 'generator', 0, 0), item('a', 'aquarium', 2, 1), item('b', 'aquarium', 2, 3), item('lamp', 'floorlamp', 6, 6)])
    expect(powered(s)).toEqual(['a', 'b'])
    expect(powerStatus(s).used).toBe(GENERATOR_WATTS)
    s.buildings[0]!.x = 6; s.buildings[0]!.z = 6
    expect(powered(s)).toEqual(['b', 'lamp'])
    const before = powerStatus(s)
    s.buildings.reverse()
    expect(powerStatus(s).appliances).toEqual(before.appliances)
  })

  it('combines generators without exceeding their individual capacities', () => {
    const s = circuit([item('g1', 'generator', 0, 0), item('g2', 'generator', 7, 7), item('a', 'growbed', 1, 1), item('b', 'growbed', 1, 4), item('c', 'growbed', 4, 4), item('lamp', 'floorlamp', 5, 5)])
    const power = powerStatus(s)
    expect(power.used).toBe(1140)
    expect(power.fuel).toBe(2 * GENERATOR_FUEL)
    expect(power.generators.every(g => g.used <= GENERATOR_WATTS)).toBe(true)
    expect(Object.values(power.appliances).some(a => a.sources.length === 2)).toBe(true)
    s.buildings.push(item('extra', 'aquarium', 6, 1))
    expect(powerStatus(s).used).toBeLessThanOrEqual(1200)
    expect(powerStatus(s).used).toBeLessThan(powerStatus(s).demand)
    expect(powerStatus(s).used).toBeGreaterThan(0)
  })

  it('does not reserve partial power or fuel for a load that cannot start', () => {
    const s = circuit([item('g1', 'generator', 0, 0), item('g2', 'generator', 7, 7), item('radio', 'radio', 1, 0), item('a', 'aquarium', 2, 0), item('b', 'aquarium', 3, 2), item('lamp', 'walllamp', 0, 6)])
    s.resources.fuel = 3
    expect(powered(s)).toEqual(['a', 'lamp', 'radio'])
    const power = powerStatus(s)
    expect(power.used).toBe(365); expect(power.fuel).toBe(3)
    expect(power.appliances.b!.powered).toBe(false)
    expect(power.generators.filter(g => g.used)).toHaveLength(1)
  })

  it('rechecks proximity when a generator is full or cannot afford to start', () => {
    const s = circuit([item('g1', 'generator', 0, 0), item('g2', 'generator', 20, 0),
      item('a', 'aquarium', 0, 1), item('b', 'aquarium', 0, 2), item('remote', 'aquarium', 1, 3),
      item('near2a', 'aquarium', 20, 4), item('near2b', 'aquarium', 20, 5)])
    expect(powered(s)).toEqual(['a', 'b', 'near2a', 'near2b'])
    const limited = circuit([item('g1', 'generator', 0, 0), item('g2', 'generator', 20, 0),
      item('first', 'radio', 0, 0), item('remote', 'aquarium', 20, 1),
      item('near', 'aquarium', 0, 2), item('lamp', 'floorlamp', 0, 4)])
    limited.resources.fuel = 3
    expect(powered(limited)).toEqual(['first', 'lamp', 'near'])
  })

  it('reserves heating fuel before starting generators and does not burn idle fuel', () => {
    const s = createGame(); s.day = 9
    s.buildings.push(item('gen', 'generator', 1, 1))
    s.resources.fuel = 6
    expect(heatingFuelNeed(s)).toBe(4)
    expect(powerStatus(s).fuel).toBe(0); expect(powerStatus(s).used).toBe(0)
    expect(indoorTemp(s)).toBe(-13)
    s.resources.fuel = 7
    expect(powerStatus(s).fuel).toBe(3); expect(powerStatus(s).used).toBe(150)
    expect(fuelNeed(s)).toBe(7)
    s.buildings.forEach(b => { if (BUILDINGS.find(def => def.id === b.kind)?.watts) b.enabled = false })
    expect(powerStatus(s).fuel).toBe(0)
    expect(powerStatus(s).generators[0]?.status).toBe('standby')
    s.buildings = s.buildings.filter(b => b.kind !== 'stove')
    expect(indoorTemp(s)).toBe(-41)
  })

  it('makes switches free and immediate while still respecting pending events', () => {
    const s = createGame(); s.started = true; s.actions = 0
    const lamp = s.buildings.find(b => b.kind === 'floorlamp')!
    expect(toggleAppliance(s, lamp.uid).ok).toBe(true)
    expect(powerStatus(s).appliances[lamp.uid]!.reason).toBe('off')
    expect(s.actions).toBe(0)
    expect(toggleAppliance(s, lamp.uid).ok).toBe(true)
    expect(powerStatus(s).appliances[lamp.uid]!.powered).toBe(true)
    expect(toggleAppliance(s, 'initial-bunk').ok).toBe(false)
    s.event = { id: 'test', title: '', eyebrow: '', body: '', choices: [] }
    const before = structuredClone(s)
    expect(toggleAppliance(s, lamp.uid).ok).toBe(false)
    expect(s).toEqual(before)
  })
})

describe('powered production, room lighting and saves', () => {
  function equipped() {
    const s = createGame(); s.started = true; s.day = 9; s.insulation = 3
    s.resources = { food: 0, water: 0, fuel: 70, materials: 0, medicine: 0 }
    s.buildings.push(item('g1', 'generator', 1, 1), item('g2', 'generator', 6, 4), item('water', 'purifier', 2, 5), item('food', 'growbed', 4, 5))
    return s
  }
  it('supplies all enabled loads from the restarted plant without generator fuel', () => {
    const s = equipped()
    s.powerPlantVisits = 5
    s.powerPlantOnline = true
    s.resources.fuel = 4
    const supplied = powerStatus(s)
    expect(supplied).toMatchObject({ gridSource: 'powerPlant', capacity: null, fuel: 0, darkRooms: [] })
    expect(supplied.used).toBe(supplied.demand)
    expect(supplied.generators.every(g => g.used === 0 && g.fuel === 0)).toBe(true)
    s.buildings = s.buildings.filter(b => b.kind !== 'generator')
    expect(powerStatus(s).used).toBe(supplied.demand)
    expect(fuelNeed(s)).toBe(4)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.production).toContain('种植 +5 食物')
    expect(s.lastReport?.production).toContain('发电厂供电，无发电燃料消耗')
    expect(s.lastReport?.fuel).toBe(4)
    s.resources.fuel = 0
    expect(toggleAppliance(s, 'water').ok).toBe(true)
    expect(powerStatus(s).appliances.water?.reason).toBe('off')
    expect(powerStatus(s).appliances.food?.reason).toBe('powerPlant')
  })

  it('settles production and fuel from the actual allocation', () => {
    const s = equipped(), power = powerStatus(s)
    expect(power.used).toBe(power.demand)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.production).toContain('净水 +8 饮水')
    expect(s.lastReport?.production).toContain('种植 +5 食物')
    expect(s.lastReport?.fuel).toBe(10)
    expect(s.resources.fuel).toBe(60)
    const off = equipped()
    off.buildings.forEach(b => { if (b.kind === 'generator') b.enabled = false })
    expect(endDay(off).ok).toBe(true)
    expect(off.lastReport?.fuel).toBe(4)
    expect(off.lastReport?.food).toBe(0)
    expect(off.lastReport?.water).toBe(0)
    expect(off.lastReport?.production.some(p => p.startsWith('净水 +') || p.startsWith('种植 +'))).toBe(false)
  })

  it('tracks unlit rooms without treating a stove as an electric light', () => {
    const lit = equipped(), dark = structuredClone(lit)
    dark.buildings.forEach(b => { if (BUILDINGS.find(def => def.id === b.kind)?.light) b.enabled = false })
    expect(powerStatus(lit).darkRooms).toHaveLength(0)
    expect(powerStatus(dark).darkRooms).toHaveLength(1)
    endDay(lit); endDay(dark)
    expect(dark.lastReport!.production.some(line => line.includes('情绪'))).toBe(false)
    dark.rooms = Array.from({ length: 8 }, (_, x) => ({ x, z: 0 }))
    expect(powerStatus(dark).darkRooms).toHaveLength(8)
  })

  it('only counts powered comfort appliances toward quality', () => {
    const s = createGame()
    s.buildings.push(item('aquarium', 'aquarium', 1, 1))
    const city = comfortStatus(s).score
    s.day = 9
    expect(comfortStatus(s).score).toBeLessThan(city)
    s.buildings.push(item('gen', 'generator', 1, 2))
    expect(comfortStatus(s).score).toBe(city)
  })

  it('converts old biomass workshops in place and retains their original refund value', () => {
    const raw = JSON.parse(JSON.stringify(createGame()))
    raw.buildings.push({ uid: 'old-workshop', kind: 'workbench', x: 1, z: 1, rotated: false })
    const loaded = parseSave(JSON.stringify(raw))!
    expect(loaded).not.toBeNull()
    const generator = loaded.buildings.find(b => b.uid === 'old-workshop')!
    expect(generator).toMatchObject({ kind: 'generator', x: 1, z: 1, paid: { credits: 280, materials: 10 } })
    expect(recyclingValue(generator)).toEqual({ credits: 140, materials: 5 })
    generator.enabled = false
    expect(parseSave(JSON.stringify(loaded))).toEqual(loaded)
    const malformed = JSON.parse(JSON.stringify(loaded)); malformed.buildings[0].enabled = 'yes'
    expect(parseSave(JSON.stringify(malformed))).toBeNull()
  })
})
