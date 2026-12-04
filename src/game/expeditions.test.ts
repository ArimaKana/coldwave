import { describe, expect, it } from 'vitest'
import { buyEquipment, buyResource, createGame, heal, scavenge, storageCapacity, storageUsed } from './engine'
import { expeditionEncounter } from './expeditions'
import { parseSave } from './persistence'
import type { ExpeditionItem, GameState } from './types'

function playing(seed = 8, day = 8) {
  const s = createGame()
  Object.assign(s, { started: true, seed, day })
  return s
}
const equipped = () => ({ shotgun: 1, pistol: 0, rifle: 0, axe: 0, drone: 0, wheelbot: 0, bodyArmor: 0, defibrillator: 0, shotgunAmmo: 1, pistolAmmo: 0, rifleAmmo: 0, firstAid: 3 })

describe('expedition encounters and protection', () => {
  it.each([
    [0, 'wolf'], [0.079, 'wolf'], [0.08, 'survivor'], [0.149, 'survivor'],
    [0.15, 'bear'], [0.179, 'bear'], [0.18, 'trap'], [0.239, 'trap'],
    [0.24, 'weather'], [0.299, 'weather'], [0.3, undefined], [0.999, undefined],
  ])('selects the expected encounter for roll %s', (roll, id) => {
    expect(expeditionEncounter(8, roll as number)?.id).toBe(id)
    expect(expeditionEncounter(7, roll as number)).toBeNull()
  })

  it.each([
    [8, 'wolf', 'low', 10, 5, 3],
    [9, 'survivor', 'medium', 18, 9, 5],
    [43, 'bear', 'high', 28, 14, 7],
  ] as const)('resolves %s with independent and stacked protection', (seed, id, danger, bareDamage, halfDamage, combinedDamage) => {
    const configurations = [
      [{ shotgun: 0, shotgunAmmo: 0, pistolAmmo: 0, firstAid: 0 }, bareDamage, 0, 0],
      [{ shotgun: 1, shotgunAmmo: 0, pistolAmmo: 0, firstAid: 0 }, bareDamage, 0, 0],
      [{ shotgun: 1, shotgunAmmo: 0, pistolAmmo: 2, firstAid: 0 }, bareDamage, 0, 0],
      [{ shotgun: 0, shotgunAmmo: 2, pistolAmmo: 0, firstAid: 0 }, bareDamage, 0, 0],
      [{ shotgun: 1, shotgunAmmo: 2, pistolAmmo: 0, firstAid: 0 }, halfDamage, 1, 0],
      [{ shotgun: 0, shotgunAmmo: 2, pistolAmmo: 0, firstAid: 3 }, halfDamage, 0, 1],
      [equipped(), combinedDamage, 1, 1],
    ] as const
    for (const [equipment, damage, ammoUsed, firstAidUsed] of configurations) {
      const s = playing(seed)
      Object.assign(s.equipment, equipment)
      const result = scavenge(s)
      expect(result.ok).toBe(true)
      expect(result.report).toMatchObject({ encounter: { id, danger, damage: bareDamage }, healthLost: damage, ammoUsed, firstAidUsed, credits: 45, found: 5 })
      expect(s.health).toBe(100 - damage)
      expect(s.equipment).toEqual({
        ...equipped(),
        shotgun: equipment.shotgun,
        shotgunAmmo: equipment.shotgunAmmo - ammoUsed,
        pistolAmmo: equipment.pistolAmmo,
        firstAid: equipment.firstAid - firstAidUsed,
      })
      expect(s.actions).toBe(4)
      expect(s.logs[0]?.text).toBe(result.message)
      expect(s.logs[0]?.type).toBe('warning')
    }
  })

  it('wears body armor automatically against attacks and keeps it after returning', () => {
    const s = playing(43)
    s.equipment.bodyArmor = 1
    expect(scavenge(s).report).toMatchObject({ healthLost: 20, armorReduction: 8 })
    expect(s.equipment.bodyArmor).toBe(1)
    s.seed = 11
    expect(scavenge(s).report).toMatchObject({ healthLost: 24, armorReduction: 0 })
  })

  it.each([[10, 'trap', 16], [11, 'weather', 24]] as const)('never mitigates or spends equipment for %s', (seed, id, damage) => {
    const s = playing(seed)
    s.equipment = equipped()
    const result = scavenge(s)
    expect(result.report).toMatchObject({ encounter: { id, mitigable: false }, healthLost: damage, weaponReduction: 0, aidReduction: 0, ammoUsed: 0, firstAidUsed: 0 })
    expect(s.health).toBe(100 - damage)
    expect(s.equipment).toEqual(equipped())
    expect(result.message).toContain('装备无法减伤')
  })

  it.each([[8, 7, 8, 70], [1, 8, 5, 45]])('returns safely without spending equipment (seed %s, day %s)', (seed, day, found, credits) => {
    const s = playing(seed, day)
    s.equipment = equipped()
    const result = scavenge(s)
    expect(result.report).toMatchObject({ encounter: null, healthLost: 0, found, credits })
    expect(s.health).toBe(100)
    expect(s.equipment).toEqual(equipped())
    expect(s.logs[0]?.type).toBe('good')
  })

  it('uses the last magazine and kit once, preserving the gun for later searches', () => {
    const s = playing()
    Object.assign(s.equipment, { shotgun: 1, shotgunAmmo: 1, firstAid: 1 })
    expect(scavenge(s).report?.healthLost).toBe(3)
    s.seed = 8
    expect(scavenge(s).report?.healthLost).toBe(10)
    expect(s.equipment).toEqual({ ...equipped(), shotgunAmmo: 0, firstAid: 0 })
  })

  it.each([8, 9, 43, 10, 11])('ends a fatal search with the correct cause (seed %s)', seed => {
    const s = playing(seed)
    s.health = 2
    s.equipment = equipped()
    const result = scavenge(s)
    expect(s.health).toBe(0)
    expect(result.report?.healthLost).toBe(2)
    expect(s.gameOver).toContain(result.report!.encounter!.name)
    expect(parseSave(JSON.stringify(s))?.gameOver).toBe(s.gameOver)
    const snapshot = structuredClone(s)
    expect(scavenge(s).ok).toBe(false)
    expect(s).toEqual(snapshot)
  })

  it('uses only space actually available after equipment is consumed', () => {
    const s = playing()
    Object.assign(s.equipment, { shotgun: 1, shotgunAmmo: 1, firstAid: 1 })
    s.resources = { food: storageCapacity(s) - 3, water: 0, fuel: 0, materials: 0, medicine: 0 }
    expect(storageUsed(s)).toBe(storageCapacity(s))
    expect(scavenge(s).report).toMatchObject({ found: 2, leftBehind: 3, ammoUsed: 1, ammoItem: 'shotgunAmmo', firstAidUsed: 1 })
    expect(storageUsed(s)).toBe(storageCapacity(s))
    s.seed = 10
    expect(scavenge(s).report).toMatchObject({ found: 0, leftBehind: 5, healthLost: 16 })
    expect(storageUsed(s)).toBe(storageCapacity(s))
  })

  it('restores a seeded search and equipment without changing its outcome', () => {
    const original = playing(43)
    original.equipment = { ...equipped(), shotgunAmmo: 2 }
    const restored = parseSave(JSON.stringify(original))!
    expect(restored).not.toBeNull()
    expect(scavenge(restored)).toEqual(scavenge(original))
    expect(parseSave(JSON.stringify(restored))?.equipment).toEqual({ ...equipped(), shotgunAmmo: 1, firstAid: 2 })
  })

  it.each(['not-started', 'event', 'game-over', 'no-actions'])('does not mutate a blocked search: %s', condition => {
    const s = playing()
    s.equipment = equipped()
    if (condition === 'not-started') s.started = false
    if (condition === 'event') s.event = { id: 'pending', eyebrow: '', title: '', body: '', choices: [] }
    if (condition === 'game-over') s.gameOver = '旅程结束'
    if (condition === 'no-actions') s.actions = 0
    const before = structuredClone(s)
    expect(scavenge(s)).toMatchObject({ ok: false })
    expect(s).toEqual(before)
  })

  it('keeps medicine separate from automatic expedition first aid', () => {
    const s = playing()
    s.equipment.firstAid = 1
    scavenge(s)
    expect(s.resources.medicine).toBe(3)
    expect(s.equipment.firstAid).toBe(0)
    expect(heal(s).ok).toBe(true)
    expect(s.resources.medicine).toBe(2)
    expect(s.health).toBe(100)
  })
})

describe('expedition supplies and saves', () => {
  it.each([[1, 480, 120, 90, 150, 150], [8, 720, 180, 135, 225, 225]])('buys per-weapon magazines and supplies with seasonal prices on day %s', (day, gun, shotgunMag, pistolMag, rifleMag, aid) => {
    const s = playing(1, day)
    const used = storageUsed(s), credits = s.credits
    for (const id of ['shotgun', 'shotgunAmmo', 'pistolAmmo', 'rifleAmmo', 'firstAid'] as const) expect(buyEquipment(s, id).ok).toBe(true)
    expect(s.equipment).toEqual({ ...equipped(), shotgunAmmo: 1, pistolAmmo: 1, rifleAmmo: 1 })
    expect(s.credits).toBe(credits - gun - shotgunMag - pistolMag - rifleMag - aid)
    expect(s.totalSpent).toBe(gun + shotgunMag + pistolMag + rifleMag + aid)
    expect(storageUsed(s) - used).toBe(7)
    expect(s.actions).toBe(5)
    const before = structuredClone(s)
    expect(buyEquipment(s, 'shotgun').ok).toBe(false)
    expect(s).toEqual(before)
  })

  it.each(['credits', 'storage', 'gun-limit', 'quantity', 'item', 'not-started', 'event', 'game-over'])('rejects invalid purchases atomically: %s', condition => {
    const s = playing()
    let id: ExpeditionItem = 'shotgunAmmo', packs = 1
    if (condition === 'credits') s.credits = 1
    if (condition === 'storage') s.resources.food = storageCapacity(s) - storageUsed(s) + s.resources.food
    if (condition === 'gun-limit') { id = 'shotgun'; packs = 2 }
    if (condition === 'quantity') packs = 1.5
    if (condition === 'item') id = 'missing' as ExpeditionItem
    if (condition === 'not-started') s.started = false
    if (condition === 'event') s.event = { id: 'pending', eyebrow: '', title: '', body: '', choices: [] }
    if (condition === 'game-over') s.gameOver = '旅程结束'
    const before = structuredClone(s)
    expect(buyEquipment(s, id, packs).ok).toBe(false)
    expect(s).toEqual(before)
  })

  it('shares storage with supplies and allows purchases without an action', () => {
    const s = playing()
    s.actions = 0
    s.resources = { food: storageCapacity(s) - 1, water: 0, fuel: 0, materials: 0, medicine: 0 }
    expect(buyEquipment(s, 'pistolAmmo').ok).toBe(true)
    expect(storageUsed(s)).toBe(storageCapacity(s))
    expect(buyResource(s, 'food').ok).toBe(false)
    expect(buyEquipment(s, 'firstAid').ok).toBe(false)
  })

  it('makes equipment free in cheat mode while preserving capacity and consumption', () => {
    const s = createGame(true)
    s.day = 8; s.seed = 8; s.credits = 0
    for (const id of ['shotgun', 'shotgunAmmo', 'firstAid'] as const) expect(buyEquipment(s, id).ok).toBe(true)
    expect(s.credits).toBe(0)
    expect(s.totalSpent).toBe(0)
    expect(scavenge(s).report?.healthLost).toBe(3)
    expect(s.equipment).toEqual({ ...equipped(), shotgunAmmo: 0, firstAid: 2 })
    s.resources.food += storageCapacity(s) - storageUsed(s)
    expect(buyEquipment(s, 'shotgunAmmo').ok).toBe(false)
  })

  it('migrates legacy saves without granting equipment or losing progress', () => {
    const original = playing(43)
    original.day = 20; original.health = 73; original.credits = 952
    const legacy: Partial<GameState> = structuredClone(original)
    delete legacy.equipment
    expect(parseSave(JSON.stringify(legacy))).toEqual(original)

    const oldShotgunInventory = { shotgun: 1, ammo: 7, firstAid: 2 }
    const restoredShotgun = parseSave(JSON.stringify({ ...legacy, equipment: oldShotgunInventory }))
    expect(restoredShotgun).toEqual({
      ...original,
      equipment: { shotgun: 1, pistol: 0, rifle: 0, axe: 0, drone: 0, wheelbot: 0, bodyArmor: 0, defibrillator: 0, shotgunAmmo: 2, pistolAmmo: 0, rifleAmmo: 0, firstAid: 2 },
    })

    const oldPistolInventory = { shotgun: 0, pistol: 1, ammo: 11, firstAid: 1 }
    const restoredPistol = parseSave(JSON.stringify({ ...legacy, equipment: oldPistolInventory }))
    expect(restoredPistol).toEqual({
      ...original,
      equipment: { shotgun: 0, pistol: 1, rifle: 0, axe: 0, drone: 0, wheelbot: 0, bodyArmor: 0, defibrillator: 0, shotgunAmmo: 0, pistolAmmo: 2, rifleAmmo: 0, firstAid: 1 },
    })
  })

  it.each([[1, 160], [8, 240]])('buys and saves a single fire axe on day %i', (day, price) => {
    const s = playing(1, day)
    const before = storageUsed(s), credits = s.credits
    expect(s.equipment.axe).toBe(0)
    expect(buyEquipment(s, 'axe').ok).toBe(true)
    expect(buyEquipment(s, 'axe').ok).toBe(false)
    expect(s.credits).toBe(credits - price)
    expect(storageUsed(s)).toBe(before + 1)
    expect(parseSave(JSON.stringify(s))?.equipment.axe).toBe(1)
  })

  it.each([
    ['pistol', 'pistolAmmo', 240, 90],
    ['rifle', 'rifleAmmo', 720, 150],
  ] as const)('buys, saves and uses a %s with its matching %s for automatic protection', (weapon, ammoId, price, ammoPrice) => {
    const s = playing(8, 1)
    const credits = s.credits, used = storageUsed(s)
    expect(buyEquipment(s, weapon).ok).toBe(true)
    expect(buyEquipment(s, weapon).ok).toBe(false)
    expect(buyEquipment(s, ammoId, 2).ok).toBe(true)
    expect(s.credits).toBe(credits - price - ammoPrice * 2)
    expect(storageUsed(s)).toBe(used + 3)
    s.day = 8
    const restored = parseSave(JSON.stringify(s))!
    expect(scavenge(restored).report).toMatchObject({ weaponReduction: 5, ammoUsed: 1, ammoItem: ammoId })
    expect(restored.equipment).toEqual({ ...s.equipment, [weapon]: 1, [ammoId]: 1 })
    // Even if another gun without ammo is owned, it uses the armed firearm's magazine
    restored.equipment.shotgun = 1
    restored.seed = 8
    expect(scavenge(restored).report).toMatchObject({ weaponReduction: 5, ammoUsed: 1, ammoItem: ammoId })
    expect(restored.equipment[ammoId]).toBe(0)
  })

  it.each([
    { pistol: 2 }, { rifle: -1 }, { rifle: null }, { pistol: '1' },
    { axe: 2 }, { axe: null }, { drone: 2 }, { drone: null }, { wheelbot: 2 }, { wheelbot: -1 },
    { shotgunAmmo: -1 }, { pistolAmmo: 1.5 }, { rifleAmmo: '2' }, { shotgunAmmo: null },
  ])('rejects invalid equipment counts %j', counts => {
    const s = playing()
    expect(parseSave(JSON.stringify({ ...s, equipment: { ...s.equipment, ...counts } }))).toBeNull()
  })

  it.each([null, [], 1, {}, { shotgun: 2, ammo: 0, firstAid: 0 }, { shotgun: 1, ammo: -1, firstAid: 0 },
    { shotgun: 1, ammo: 1.5, firstAid: 0 }, { shotgun: 1, ammo: 1, firstAid: '3' }, { shotgun: 1, ammo: 1, firstAid: 1e10 }])('rejects malformed equipment %j', equipment => {
    expect(parseSave(JSON.stringify({ ...playing(), equipment }))).toBeNull()
  })
})
