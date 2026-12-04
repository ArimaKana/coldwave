import { describe, expect, it } from 'vitest'
import { BUILDINGS } from './catalog'
import { canPlace, capacity, comfortStatus, createGame, endDay, expandShelter, moveBuilding, placeBuilding, recycleBuilding, toggleAppliance } from './engine'
import { parseSave } from './persistence'
import { powerStatus } from './power'
import { FINAL_UNLOCK_DAY, FURNITURE_MILESTONES, furnitureUnlockNote, isFurnitureUnlocked, nextFurnitureMilestone, survivedWinterDays } from './progression'
import type { Building, BuildingKind } from './types'

function playing(day = 1) { const s = createGame(); s.started = true; s.day = day; return s }
function furnishedAnnex(day: number) {
  const s = playing(day)
  expect(expandShelter(s, 'north').ok).toBe(true)
  s.resources.materials = 80; s.credits = 10000
  return s
}

describe('furniture survival rewards', () => {
  it('excludes preparation and the unfinished first winter day', () => {
    for (const day of [1, 7, 8]) {
      const s = playing(day)
      expect(survivedWinterDays(s)).toBe(0)
      expect(nextFurnitureMilestone(s)?.day).toBe(3)
      expect(isFurnitureUnlocked(s, 'chess')).toBe(false)
      for (const kind of ['stove', 'bunk', 'generator', 'walllamp', 'sofa', 'radio'] as const) expect(isFurnitureUnlocked(s, kind)).toBe(true)
    }
    expect(survivedWinterDays(playing(9))).toBe(1)
  })

  it.each([['television', 7], ['doublebed', 10], ['spa', 30]] as const)('unlocks %s only after surviving %i full winter days', (kind, days) => {
    const before = playing(days + 7), after = playing(days + 8)
    expect(isFurnitureUnlocked(before, kind)).toBe(false)
    expect(furnitureUnlockNote(before, kind)).toContain('还需 1 天')
    expect(isFurnitureUnlocked(after, kind)).toBe(true)
    expect(furnitureUnlockNote(after, kind)).toContain('已解锁')
  })

  it('refuses locked purchases atomically and still charges money, materials and an action after unlocking', () => {
    const s = furnishedAnnex(14), position = { x: 1, z: -7 }
    expect(canPlace(s, 'television', position, false).ok).toBe(true)
    const before = structuredClone(s)
    expect(placeBuilding(s, 'television', position, false)).toMatchObject({ ok: false, message: expect.stringContaining('还需 1 天') })
    expect(s).toEqual(before)
    s.day = 15; s.credits = 0
    expect(placeBuilding(s, 'television', position, false).message).toContain('回响不足')
    s.credits = 10000
    expect(placeBuilding(s, 'television', position, false).ok).toBe(true)
    expect(s.credits).toBe(10000 - 680)
    expect(s.resources.materials).toBe(80 - 14)
    expect(s.actions).toBe(before.actions - 1)
    expect(s.buildings.at(-1)).toMatchObject({ kind: 'television', paid: { credits: 680, materials: 14 } })
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })

  it('announces every earned milestone once in the result, journal and daily report', () => {
    const s = playing(8); s.insulation = 3; s.heating = 'boost'
    s.buildings.push({ uid: 'extra-stove', kind: 'stove', x: 1, z: 1, rotated: false })
    for (let completed = 1; completed <= 41; completed++) {
      s.event = null; s.health = 100
      Object.assign(s.resources, { food: 40, water: 40, fuel: 60 })
      const result = endDay(s), milestone = FURNITURE_MILESTONES.find(m => m.day === completed)
      expect(s.gameOver).toBeNull()
      expect(survivedWinterDays(s)).toBe(completed)
      if (milestone) {
        for (const item of milestone.items) {
          expect(result.message).toContain(item.name)
          expect(isFurnitureUnlocked(s, item.id)).toBe(true)
        }
        expect(s.lastReport?.production).toContain(result.message)
        expect(s.logs.filter(l => l.text === result.message)).toHaveLength(1)
      } else expect(result.message).not.toContain('解锁')
    }
    expect(s.logs.filter(l => l.text.includes('，解锁'))).toHaveLength(FURNITURE_MILESTONES.length)
    expect(nextFurnitureMilestone(s)).toBeUndefined()
    expect(FINAL_UNLOCK_DAY).toBe(40)
    expect(BUILDINGS.every(b => isFurnitureUnlocked(s, b.id))).toBe(true)
  })

  it('does not award the TV when the last required day ends in death', () => {
    const s = playing(14)
    s.health = 1; s.heating = 'off'; s.resources.food = 0; s.resources.water = 0
    endDay(s)
    expect(s.gameOver).toBeTruthy()
    expect(s.day).toBe(14)
    expect(survivedWinterDays(s)).toBe(6)
    expect(isFurnitureUnlocked(s, 'television')).toBe(false)
    expect(s.lastReport?.production.some(p => p.includes('解锁'))).toBe(false)
  })

  it('preserves already-owned legacy luxury furniture before its new unlock date', () => {
    const old = furnishedAnnex(1)
    const bed: Building = { uid: 'legacy-bed', kind: 'doublebed', x: 1, z: -7, rotated: false, paid: { credits: 850, materials: 16 } }
    expect(canPlace(old, bed.kind, bed, false).ok).toBe(true)
    old.buildings.push(bed)
    const s = parseSave(JSON.stringify(old))!
    expect(s).toEqual(old)
    expect(isFurnitureUnlocked(s, 'doublebed')).toBe(false)
    expect(capacity(s)).toBe(4)
    const quality = comfortStatus(s).score
    s.actions = 0
    expect(moveBuilding(s, bed.uid, { x: 5, z: -7 }, true).ok).toBe(true)
    expect(comfortStatus(s).score).toBe(quality)
    const { credits, resources: { materials } } = s
    expect(recycleBuilding(s, bed.uid).ok).toBe(true)
    expect(s.credits).toBe(credits + 425)
    expect(s.resources.materials).toBe(materials + 8)
    expect(s.actions).toBe(0)
    const lateSave = playing(38)
    const loaded = parseSave(JSON.stringify(lateSave))!
    expect(BUILDINGS.every(b => isFurnitureUnlocked(loaded, b.id))).toBe(true)
  })

  it('lets the entire new collection be placed, rotated, saved and recycled', () => {
    for (const def of BUILDINGS.filter(b => b.unlockAfterDays)) {
      const s = furnishedAnnex(38)
      // The ceiling lamp can share a floor footprint; all other unlocked items
      // must also preserve the annex's door routes when bought and rotated.
      expect(placeBuilding(s, def.id, { x: 1, z: -7 }, false).ok, def.id).toBe(true)
      const building = s.buildings.at(-1)!, paid = building.paid!
      const afterPurchase = { credits: s.credits, materials: s.resources.materials, actions: s.actions }
      expect(moveBuilding(s, building.uid, { x: 5, z: -7 }, true).ok, def.id).toBe(true)
      const loaded = parseSave(JSON.stringify(s))!
      expect(loaded, def.id).toEqual(s)
      expect(recycleBuilding(loaded, building.uid).ok, def.id).toBe(true)
      expect(loaded.credits).toBe(afterPurchase.credits + paid.credits / 2)
      expect(loaded.resources.materials).toBe(afterPurchase.materials + paid.materials / 2)
      expect(loaded.actions).toBe(afterPurchase.actions)
    }
  })

  it('adds powered entertainment without devaluing existing home comfort', () => {
    const s = playing()
    expect(comfortStatus(s).score).toBe(25)
    s.day = 38; s.heating = 'off'; s.resources.fuel = 30
    const item = (uid: string, kind: BuildingKind, x: number, z: number): Building => ({ uid, kind, x, z, rotated: false })
    s.buildings = [item('gen', 'generator', 0, 0), item('tv', 'television', 2, 0), item('lamp', 'walllamp', 0, 2), item('spa', 'spa', 4, 4), item('guitar', 'guitar', 6, 1)]
    const limited = powerStatus(s)
    expect(limited.appliances.tv!.powered).toBe(true)
    expect(limited.appliances.lamp!.powered).toBe(true)
    expect(limited.appliances.spa!.powered).toBe(false)
    expect(limited.fuel).toBe(3)
    const comfortOn = comfortStatus(s).score
    expect(toggleAppliance(s, 'tv').ok).toBe(true)
    expect(comfortStatus(s).score).toBeLessThan(comfortOn)
    expect(toggleAppliance(s, 'tv').ok).toBe(true)
    s.buildings.push(item('gen2', 'generator', 6, 6))
    expect(powerStatus(s).appliances.spa!.powered).toBe(true)
    expect(powerStatus(s).fuel).toBe(6)
    expect(comfortStatus(s).score).toBeGreaterThan(comfortOn)
  })
})
