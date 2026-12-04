import { describe, expect, it } from 'vitest'
import { createGame, scavenge, storageCapacity, storageUsed } from './engine'
import { DEFAULT_EXPEDITION_LOCATION, EXPEDITION_LOCATIONS, expeditionEncounter, expeditionPlan, type ExpeditionLocationId } from './expeditions'
import { parseSave } from './persistence'

function playing(seed = 5, day = 8) {
  const s = createGame()
  Object.assign(s, { started: true, seed, day })
  return s
}
const location = (id: ExpeditionLocationId) => EXPEDITION_LOCATIONS.find(place => place.id === id)!

describe('choosing a scavenging destination', () => {
  it.each([
    ['neighborhood', 5, 45, 0.3], ['factory', 10, 90, 0.5], ['camp', 18, 160, 0.7],
  ] as const)('matches the preview and base rewards for %s', (id, supplies, credits, chance) => {
    const s = playing()
    const before = structuredClone(s)
    const plan = expeditionPlan(s, location(id))
    expect(plan).toMatchObject({ available: true, supplies, credits, encounterChance: chance, bonus: 0 })
    expect(s).toEqual(before)
    const result = scavenge(s, id)
    expect(result.ok).toBe(true)
    expect(result.report).toMatchObject({ location: { id }, found: supplies, credits, encounter: null })
    expect(s.actions).toBe(before.actions - 1)
    expect(storageUsed(s) - storageUsed(before)).toBe(supplies)
    expect(s.credits - before.credits).toBe(credits)
    expect(s.logs[0]?.text).toContain(location(id).name)
    expect(location(id).resources).toContain(result.report?.resource)
  })

  it('makes encounters and serious injuries more frequent as area danger rises', () => {
    const counts = EXPEDITION_LOCATIONS.map(place => {
      let encounters = 0, serious = 0, totalDamage = 0
      for (let i = 0; i < 3000; i++) {
        const encounter = expeditionEncounter(8, (i + 0.5) / 3000, place)
        if (!encounter) continue
        encounters++
        totalDamage += encounter.damage
        if (encounter.danger === 'high') serious++
      }
      return { encounters, serious, totalDamage }
    })
    expect(counts.map(count => count.encounters)).toEqual([900, 1500, 2100])
    expect(counts.map(count => count.serious)).toEqual([270, 350, 1260])
    expect(counts[1]!.totalDamage).toBeGreaterThan(counts[0]!.totalDamage)
    expect(counts[2]!.totalDamage).toBeGreaterThan(counts[1]!.totalDamage)
  })

  it.each(['neighborhood', 'factory', 'camp'] as const)('keeps every scout bonus on %s', id => {
    const s = playing()
    s.survivors = Array.from({ length: 4 }, (_, index) => ({ id: `scout-${index}`, name: `搜寻者${index}`, profession: 'scout', joined: 1 }))
    const plan = expeditionPlan(s, location(id))
    expect(plan.bonus).toBe(12)
    expect(plan.supplies).toBe(location(id).supplies + 12)
    expect(scavenge(s, id).report?.found).toBe(plan.supplies)
  })

  it('keeps neighborhood searches safe with the original preparation rewards', () => {
    for (const day of [1, 7]) {
      const s = playing(8, day)
      Object.assign(s.equipment, { shotgun: 1, shotgunAmmo: 2, firstAid: 3 })
      expect(expeditionPlan(s, DEFAULT_EXPEDITION_LOCATION)).toMatchObject({ available: true, supplies: 8, credits: 70, encounterChance: 0 })
      expect(scavenge(s, 'neighborhood').report).toMatchObject({ found: 8, credits: 70, encounter: null, healthLost: 0 })
      expect(s.equipment).toEqual({ shotgun: 1, pistol: 0, rifle: 0, axe: 0, drone: 0, wheelbot: 0, bodyArmor: 0, defibrillator: 0, shotgunAmmo: 2, pistolAmmo: 0, rifleAmmo: 0, firstAid: 3 })
    }
  })

  it.each(['factory', 'camp'] as const)('only opens %s when the coldwave begins', id => {
    const s = playing(5, 7)
    const before = structuredClone(s)
    expect(expeditionPlan(s, location(id)).available).toBe(false)
    expect(scavenge(s, id)).toMatchObject({ ok: false })
    expect(s).toEqual(before)
    s.day = 8
    expect(expeditionPlan(s, location(id)).available).toBe(true)
    expect(scavenge(s, id).ok).toBe(true)
  })

  it.each(['unknown', '', null])('rejects an invalid location without spending anything: %s', id => {
    const s = playing()
    const before = structuredClone(s)
    expect(scavenge(s, id as ExpeditionLocationId).ok).toBe(false)
    expect(s).toEqual(before)
  })

  it.each(['not-started', 'event', 'game-over', 'no-actions'])('still guards destination searches: %s', condition => {
    const s = playing()
    if (condition === 'not-started') s.started = false
    if (condition === 'event') s.event = { id: 'pending', eyebrow: '', title: '', body: '', choices: [] }
    if (condition === 'game-over') s.gameOver = '旅程结束'
    if (condition === 'no-actions') s.actions = 0
    const before = structuredClone(s)
    for (const place of EXPEDITION_LOCATIONS) {
      expect(scavenge(s, place.id).ok).toBe(false)
      expect(s).toEqual(before)
    }
  })

  it('defaults older callers to the same neighborhood outcome', () => {
    const original = playing(43)
    const explicit = structuredClone(original)
    expect(scavenge(original)).toEqual(scavenge(explicit, 'neighborhood'))
    expect(original).toEqual(explicit)
  })

  it('finds only fuel or materials in the factory', () => {
    const resources = new Set()
    for (const seed of [1, 1000, 2000, 3000, 4000]) {
      resources.add(scavenge(playing(seed), 'factory').report?.resource)
    }
    expect(resources).toEqual(new Set(['fuel', 'materials']))
  })
})

describe('destination encounters retain protection and storage rules', () => {
  it.each([
    ['factory', 8, 'wolf', 3, 1], ['factory', 9, 'survivor', 5, 1], ['factory', 11, 'bear', 7, 1],
    ['factory', 1, 'trap', 16, 0], ['factory', 2, 'weather', 24, 0],
    ['camp', 8, 'wolf', 3, 1], ['camp', 9, 'survivor', 5, 1], ['camp', 1, 'bear', 7, 1],
    ['camp', 2, 'trap', 16, 0], ['camp', 3, 'weather', 24, 0],
  ] as const)('resolves %s seed %s consistently', (id, seed, encounter, damage, used) => {
    const s = playing(seed)
    Object.assign(s.equipment, { shotgun: 1, shotgunAmmo: 1, firstAid: 1 })
    const result = scavenge(s, id)
    expect(result.report).toMatchObject({ location: { id }, encounter: { id: encounter }, healthLost: damage, ammoUsed: used, firstAidUsed: used })
    expect(s.equipment).toEqual({ shotgun: 1, pistol: 0, rifle: 0, axe: 0, drone: 0, wheelbot: 0, bodyArmor: 0, defibrillator: 0, shotgunAmmo: 1 - used, pistolAmmo: 0, rifleAmmo: 0, firstAid: 1 - used })
    expect(s.health).toBe(100 - damage)
  })

  it('applies the storage cap after spending equipment on a high-yield route', () => {
    const s = playing(1)
    Object.assign(s.equipment, { shotgun: 1, shotgunAmmo: 1, firstAid: 1 })
    s.resources = { food: storageCapacity(s) - 3, water: 0, fuel: 0, materials: 0, medicine: 0 }
    const credits = s.credits
    expect(scavenge(s, 'camp').report).toMatchObject({ found: 2, leftBehind: 16, credits: 160 })
    expect(storageUsed(s)).toBe(storageCapacity(s))
    expect(s.credits).toBe(credits + 160)
    s.seed = 2
    expect(scavenge(s, 'camp').report).toMatchObject({ found: 0, leftBehind: 18, healthLost: 16 })
    expect(storageUsed(s)).toBe(storageCapacity(s))
  })

  it.each(['factory', 'camp'] as const)('keeps location outcomes deterministic across save reloads: %s', id => {
    const s = playing(1)
    const restored = parseSave(JSON.stringify(s))!
    expect(restored).not.toBeNull()
    const result = scavenge(s, id)
    expect(scavenge(restored, id)).toEqual(result)
    const saved = parseSave(JSON.stringify(s))!
    expect(saved.logs[0]?.text).toContain(location(id).name)
    expect(saved.resources).toEqual(s.resources)
    expect(saved.credits).toBe(s.credits)
  })

  it('records the selected route when a dangerous search is fatal', () => {
    const s = playing(3)
    s.health = 20
    const result = scavenge(s, 'camp')
    expect(result.report).toMatchObject({ location: { id: 'camp' }, encounter: { id: 'weather' }, healthLost: 20 })
    expect(s.health).toBe(0)
    expect(s.gameOver).toContain('深山营地')
    expect(s.gameOver).toContain('极端天气')
  })
})
