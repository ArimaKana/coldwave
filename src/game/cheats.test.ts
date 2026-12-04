import { afterEach, describe, expect, it, vi } from 'vitest'
import { BUILDINGS, WORLD_ROOM_CAPACITY } from './catalog'
import { availableActions, availableCredits, availableResource, hasActions, isCheatEntry, spendActions } from './cheats'
import { addResource, buyResource, canPlace, createGame, endDay, expandShelter, heal, placeBuilding, recycleBuilding, resolveEvent, rest, scavenge, storageCapacity, storageUsed, upgradeInsulation } from './engine'
import { autoExplore, beginManualExpedition } from './extraction'
import { expansionPlots } from './layout'
import { CHEAT_SAVE_KEY, loadGame, parseSave, SAVE_KEY, saveGame } from './persistence'
import { furnitureUnlockNote, isFurnitureUnlocked, nextFurnitureMilestone, survivedWinterDays } from './progression'

function emptyBudget() {
  const s = createGame(true)
  s.credits = s.resources.materials = s.actions = 0
  return s
}

function mockStorage() {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  })
  return data
}

afterEach(() => vi.unstubAllGlobals())

describe('cheat entry and free construction', () => {
  it('requires the explicit entry parameter', () => {
    expect(isCheatEntry('?cheat=1')).toBe(true)
    expect(isCheatEntry('?renderer=webgl&cheat=1')).toBe(true)
    for (const search of ['', '?cheat', '?cheat=0', '?cheat=false', '?other=1']) expect(isCheatEntry(search)).toBe(false)
  })

  it('immediately starts on day one with every furniture type available', () => {
    const s = createGame(true)
    expect(s.started).toBe(true)
    expect(s.day).toBe(1)
    expect(survivedWinterDays(s)).toBe(0)
    expect(BUILDINGS.every(b => isFurnitureUnlocked(s, b.id))).toBe(true)
    expect(furnitureUnlockNote(s, 'spa')).toContain('已解锁')
    expect(nextFurnitureMilestone(s)).toBeUndefined()
    expect(availableCredits(s)).toBe(Infinity)
    expect(availableResource(s, 'materials')).toBe(Infinity)
    expect(availableResource(s, 'food')).toBe(s.resources.food)
  })

  it('builds, saves and recycles every furniture type with no money, materials or actions', () => {
    for (const def of BUILDINGS) {
      const s = emptyBudget()
      expect(expandShelter(s, 'north').ok).toBe(true)
      const position = Array.from({ length: 64 }, (_, i) => ({ x: i % 8, z: -8 + Math.floor(i / 8) }))
        .find(p => canPlace(s, def.id, p, false).ok)
      expect(position, def.id).toBeDefined()
      expect(placeBuilding(s, def.id, position!, false).ok, def.id).toBe(true)
      const building = s.buildings.at(-1)!
      expect(building.paid).toEqual({ credits: 0, materials: 0 })
      expect(s.credits).toBe(0)
      expect(s.resources.materials).toBe(0)
      expect(s.actions).toBe(0)
      expect(s.totalSpent).toBe(0)
      const loaded = parseSave(JSON.stringify(s))!
      expect(loaded, def.id).toEqual(s)
      expect(recycleBuilding(loaded, building.uid).ok, def.id).toBe(true)
      expect(loaded.credits).toBe(0)
      expect(loaded.resources.materials).toBe(0)
    }
  })

  it('upgrades insulation and fills the board without consuming actions', () => {
    const s = emptyBudget()
    for (let i = 0; i < 3; i++) expect(upgradeInsulation(s).ok).toBe(true)
    expect(upgradeInsulation(s).ok).toBe(false)
    while (s.rooms.length < WORLD_ROOM_CAPACITY) {
      const option = expansionPlots(s)[0]!
      expect(expandShelter(s, option.direction, option.from).ok).toBe(true)
    }
    expect(expandShelter(s, 'north').ok).toBe(false)
    expect(s).toMatchObject({ day: 1, actions: 0, credits: 0, resources: { materials: 0 }, totalSpent: 0, insulation: 3 })
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })

  it('preserves placement and event rules while making actions unlimited', () => {
    const s = emptyBudget()
    s.health = 80
    const before = structuredClone(s)
    expect(placeBuilding(s, 'spa', { x: 0, z: 0 }, false).ok).toBe(false)
    expect(placeBuilding(s, 'television', { x: 1, z: -7 }, false).ok).toBe(false)
    expect(s).toEqual(before)
    expect(availableActions(s)).toBe(Infinity)
    expect(hasActions(s)).toBe(true)
    expect(rest(s).ok).toBe(true)
    expect(s.actions).toBe(0)
    expect(s.health).toBeGreaterThan(before.health)
    endDay(s)
    expect(s.event).not.toBeNull()
    expect(expandShelter(s, 'north').ok).toBe(false)
  })

  it('never spends actions on searching, resting, healing or departure', () => {
    const s = createGame(true)
    Object.assign(s, { day: 8, health: 50 })
    s.actions = 0
    s.resources.medicine = 3
    Object.assign(s.equipment, { shotgun: 1, shotgunAmmo: 2, firstAid: 1 })
    expect(rest(s).ok).toBe(true)
    expect(heal(s).ok).toBe(true)
    expect(scavenge(s).ok).toBe(true)
    expect(autoExplore(s, 'park').ok).toBe(true)
    expect(beginManualExpedition(s, 'supermarket', { weapon: 'melee', magazines: 0, firstAid: 0, companionId: null }).ok).toBe(true)
    expect(s.actions).toBe(0)
    expect(availableActions(s)).toBe(Infinity)
  })

  it('keeps normal games on a finite daily action budget', () => {
    const s = createGame()
    s.actions = 2
    expect(availableActions(s)).toBe(2)
    expect(hasActions(s, 3)).toBe(false)
    spendActions(s)
    expect(s.actions).toBe(1)
    s.actions = 0
    expect(hasActions(s)).toBe(false)
    expect(rest(s).ok).toBe(false)
  })

  it('buys supplies for free while unlimited materials never fill the warehouse', () => {
    const s = emptyBudget()
    s.resources.materials = 1e9
    expect(storageUsed(s)).toBe(s.resources.food + s.resources.water + s.resources.fuel + s.resources.medicine)
    const food = s.resources.food
    expect(buyResource(s, 'food', 3).ok).toBe(true)
    expect(s.resources.food).toBeGreaterThan(food)
    expect(s.credits).toBe(0)
    expect(s.totalSpent).toBe(0)
    const used = storageUsed(s)
    expect(buyResource(s, 'materials', 10).ok).toBe(true)
    addResource(s, 'materials', 100)
    expect(storageUsed(s)).toBe(used)
    expect(s.resources.materials).toBe(1e9)
    s.resources.food += storageCapacity(s) - storageUsed(s)
    expect(buyResource(s, 'food').ok).toBe(false)
    const lamp = s.buildings.find(b => b.kind === 'walllamp')!
    expect(recycleBuilding(s, lamp.uid).ok).toBe(true)
    expect(storageUsed(s)).toBe(storageCapacity(s))
    expect(s.resources.materials).toBe(1e9)
  })

  it('pays material costs in events without making saved resources negative', () => {
    const s = emptyBudget()
    s.day = 3
    expect(endDay(s).ok).toBe(true)
    expect(s.event?.id).toBe('blackout')
    expect(resolveEvent(s, 0).ok).toBe(true)
    expect(s.resources.materials).toBe(0)
    expect(parseSave(JSON.stringify(s))).toEqual({ ...s, lastReport: null })
  })
})

describe('cheat save isolation', () => {
  it('keeps normal and cheat progress separate across refresh and restart', () => {
    const data = mockStorage()
    const normal = createGame()
    normal.started = true; normal.day = 5
    expect(saveGame(normal)).toBe(true)
    const normalSave = data.get(SAVE_KEY)
    const cheat = loadGame(true).state
    expect(cheat).toMatchObject({ cheatMode: true, started: true, day: 1 })
    expect(expandShelter(cheat, 'north').ok).toBe(true)
    expect(saveGame(cheat)).toBe(true)
    expect(data.get(SAVE_KEY)).toBe(normalSave)
    expect(loadGame(true)).toEqual({ state: cheat, recovered: false, restored: true })
    expect(loadGame()).toEqual({ state: normal, recovered: false, restored: true })
    const restarted = createGame(cheat.cheatMode)
    expect(saveGame(restarted)).toBe(true)
    expect(loadGame(true).state).toEqual(restarted)
    expect(data.get(SAVE_KEY)).toBe(normalSave)
    const persisted = JSON.parse(data.get(CHEAT_SAVE_KEY)!)
    expect(Number.isFinite(persisted.credits)).toBe(true)
    expect(Object.values(persisted.resources).every(n => typeof n === 'number' && Number.isFinite(n))).toBe(true)
  })

  it('loads legacy saves normally and rejects malformed or mismatched mode flags', () => {
    const data = mockStorage()
    const legacy = JSON.parse(JSON.stringify(createGame()))
    delete legacy.cheatMode
    data.set(SAVE_KEY, JSON.stringify(legacy))
    expect(loadGame().state).toMatchObject({ cheatMode: false, started: false, credits: 2400 })
    expect(isFurnitureUnlocked(loadGame().state, 'spa')).toBe(false)
    expect(parseSave(JSON.stringify({ ...legacy, cheatMode: 'true' }))).toBeNull()
    data.set(CHEAT_SAVE_KEY, JSON.stringify(legacy))
    expect(loadGame(true)).toMatchObject({ recovered: true, state: { cheatMode: true, started: true } })
    data.set(SAVE_KEY, JSON.stringify(createGame(true)))
    expect(loadGame()).toMatchObject({ recovered: true, state: { cheatMode: false, started: false } })
  })

  it('still enables the entry when storage is unavailable or corrupt', () => {
    const data = mockStorage()
    data.set(CHEAT_SAVE_KEY, '{broken')
    expect(loadGame(true)).toMatchObject({ recovered: true, state: { cheatMode: true, started: true } })
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('disabled') }, setItem: () => { throw new Error('disabled') } })
    expect(loadGame(true)).toMatchObject({ recovered: false, state: { cheatMode: true, started: true } })
    expect(saveGame(createGame(true))).toBe(false)
  })
})
