import { BUILDINGS } from './catalog'
import { floorOf, roomAt, roomKey } from './layout'
import { furnitureRotation } from './rotation'
import { MAX_HEATING_SAVING_RATIO, professionBonus } from './professions'
import type { Building, GameState } from './types'

export const POWER_PLANT_VISITS_REQUIRED = 5
export const GENERATOR_WATTS = 600
export const GENERATOR_FUEL = 3
const definition = (b: Building) => BUILDINGS.find(def => def.id === b.kind)!

export function heatingFuelNeed(s: GameState): number {
  if (s.floorHeating || s.day <= 7 || s.heating === 'off' || !s.buildings.some(b => b.kind === 'stove')) return 0
  const base = ({ eco: 2, normal: 4, boost: 6 } as const)[s.heating] * s.rooms.length
  const saving = Math.min(professionBonus(s, 'engineer'), Math.floor(base * MAX_HEATING_SAVING_RATIO))
  return Math.max(1, base - saving)
}

export function heatingStatus(s: GameState, availableFuel = s.resources.fuel) {
  const required = heatingFuelNeed(s)
  const fuel = Math.min(required, Math.max(0, availableFuel))
  return { required, fuel, ratio: required ? fuel / required : 0 }
}

function center(b: Building) {
  const def = definition(b)
  const swapped = furnitureRotation(b) % 2 === 1
  return { x: b.x + (swapped ? def.depth : def.width) / 2, z: b.z + (swapped ? def.width : def.depth) / 2 }
}
function distance(a: Building, b: Building) {
  const p = center(a), q = center(b), df = (floorOf(a) - floorOf(b)) * 8
  return (p.x - q.x) ** 2 + (p.z - q.z) ** 2 + df ** 2
}

export type PowerReason = 'city' | 'powerPlant' | 'powered' | 'off' | 'capacity' | 'fuel' | 'no-generator' | 'thermostat'
export interface AppliancePower { uid: string; watts: number; powered: boolean; sources: string[]; reason: PowerReason }

/** Allocate whole appliances, nearest first. A failed allocation reserves neither
 * watts nor fuel, so a smaller appliance can still use the remaining capacity.
 * Sources can jointly supply a load; only generators actually used burn fuel. */
export function powerStatus(s: GameState, availableFuel = s.resources.fuel) {
  const gridSource = s.day <= 7 ? 'city' as const : s.powerPlantOnline ? 'powerPlant' as const : null
  const heating = heatingStatus(s, availableFuel)
  const generators = s.buildings.filter(b => b.kind === 'generator').map(building => ({
    building, uid: building.uid, enabled: building.enabled !== false, used: 0, fuel: 0,
  }))
  const sources = generators.filter(g => g.enabled)
  const loads = s.buildings.filter(b => definition(b).watts)
  const appliances: Record<string, AppliancePower> = Object.create(null)
  let budget = Math.max(0, availableFuel - heating.fuel)
  const distances = new Map((gridSource ? [] : loads).map(load => [load.uid, new Map(sources.map(source => [source.uid, distance(load, source.building)]))]))
  const pending = [...loads]
  while (pending.length) {
    // Once a source is exhausted (or cannot afford startup fuel), it must not
    // give its nearby loads priority over appliances near the remaining sources.
    if (!gridSource) {
      const available = sources.filter(g => g.used < GENERATOR_WATTS && (g.used > 0 || budget >= GENERATOR_FUEL))
      const nearest = (b: Building) => available.reduce((closest, g) => Math.min(closest, distances.get(b.uid)!.get(g.uid)!), Infinity)
      pending.sort((a, b) => nearest(a) - nearest(b) || a.uid.localeCompare(b.uid))
    }
    const building = pending.shift()!
    const watts = definition(building).watts!
    const load: AppliancePower = { uid: building.uid, watts, powered: false, sources: [], reason: 'capacity' }
    appliances[building.uid] = load
    if (building.enabled === false) { load.reason = 'off'; continue }
    if (s.floorHeating && definition(building).heat) { load.reason = 'thermostat'; continue }
    if (gridSource) { load.powered = true; load.reason = gridSource; continue }
    if (!sources.length) { load.reason = 'no-generator'; continue }
    const nearby = [...sources].sort((a, b) => distances.get(building.uid)!.get(a.uid)! - distances.get(building.uid)!.get(b.uid)! || a.uid.localeCompare(b.uid))
    const plan: { source: typeof sources[number]; watts: number; fuel: number }[] = []
    let remaining = watts, fuel = 0
    for (const source of nearby) {
      const required = source.used ? 0 : GENERATOR_FUEL
      if (budget < fuel + required) continue
      const allocated = Math.min(remaining, GENERATOR_WATTS - source.used)
      if (!allocated) continue
      plan.push({ source, watts: allocated, fuel: required })
      remaining -= allocated; fuel += required
      if (!remaining) break
    }
    if (remaining) {
      load.reason = sources.some(g => !g.used) && budget < GENERATOR_FUEL ? 'fuel' : 'capacity'
      continue
    }
    for (const allocation of plan) {
      allocation.source.used += allocation.watts
      allocation.source.fuel += allocation.fuel
    }
    budget -= fuel
    load.powered = true; load.reason = 'powered'; load.sources = plan.map(p => p.source.uid)
  }
  const lit = new Set(loads.filter(b => definition(b).light && appliances[b.uid]?.powered).map(b => roomKey(roomAt(b))))
  const darkRooms = s.rooms.filter(room => !lit.has(roomKey(room)))
  const running = generators.filter(g => g.used > 0).length
  const fuelReady = Math.min(sources.length - running, Math.floor(budget / GENERATOR_FUEL))
  return {
    city: gridSource === 'city', gridSource, heating, appliances,
    generators: generators.map(g => ({ uid: g.uid, enabled: g.enabled, used: g.used, fuel: g.fuel,
      status: !g.enabled ? 'off' : gridSource ?? (g.used ? 'running' : budget >= GENERATOR_FUEL ? 'standby' : 'fuel') })),
    capacity: gridSource ? null : (running + fuelReady) * GENERATOR_WATTS,
    installed: sources.length * GENERATOR_WATTS,
    demand: Object.values(appliances).filter(a => a.reason !== 'off' && a.reason !== 'thermostat').reduce((sum, a) => sum + a.watts, 0),
    used: Object.values(appliances).filter(a => a.powered).reduce((sum, a) => sum + a.watts, 0),
    fuel: generators.reduce((sum, g) => sum + g.fuel, 0),
    darkRooms,
  }
}

export const POWER_REASON: Record<PowerReason, string> = {
  thermostat: '地暖恒温，电器待机', city: '市政供电', powerPlant: '发电厂供电', powered: '已供电', off: '已关闭', capacity: '功率不足', fuel: '发电燃料不足', 'no-generator': '需要发电机',
}
