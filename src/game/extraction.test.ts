import { describe, expect, it } from 'vitest'
import { buyEquipment, createGame, storageCapacity, storageUsed } from './engine'
import { autoExplore, beginManualExpedition, downRaidCompanion, EXTRACTION_DURATION, FAILED_EXTRACTION_HEALTH_LOSS, MAX_CARRIED_MAGAZINES, recordRaidCompanionDeath, restartPowerPlant, settleManualExpedition, SURFACE_LOCATIONS, TIMEOUT_HEALTH_LOSS, type ManualExpeditionSession, type RaidResult } from './extraction'
import { atExtraction, blocked, CORPSE_SEARCH_DURATION, createRaid, EXTRACTION_POINT, hasLineOfSight, MAX_SIMULTANEOUS_RAIDER_AIMS, nearbyContainer, nearbyCorpse, nearbySearchTarget, RAIDER_AMMO, RAIDER_SHOT_RANGE, RAID_WORLD_SIZE, raiderDamage, raiderShotRange, raiderWeapon, raidResult, REVIVE_DURATION, screenVectorToWorld, stepRaid, type RaidEnemy, type RaidInput } from './raid'
import { AMMO_DEFS, AMMO_IDS, FIREARMS, isFirearm, type FirearmId } from './firearms'
import { parseSave, serializeSave } from './persistence'
import type { Profession } from './types'

function playing() {
  const state = createGame()
  Object.assign(state, { day: 8, started: true, seed: 7, health: 100 })
  Object.assign(state.equipment, { shotgun: 1, shotgunAmmo: 4, pistolAmmo: 4, rifleAmmo: 4, firstAid: 4 })
  return state
}
function session(state = playing(), weapon: FirearmId = 'shotgun', axe = false, magazines = 2): ManualExpeditionSession {
  const result = beginManualExpedition(state, 'supermarket', { weapon, axe, magazines, firstAid: 2, companionId: null })
  expect(result.ok).toBe(true)
  return result.session!
}
function result(outcome: RaidResult['outcome'], overrides: Partial<RaidResult> = {}): RaidResult {
  return { outcome, health: 100, ammo: 12, firstAid: 2, loot: { resources: {}, equipment: {}, credits: 0 }, kills: 0, searched: 0, elapsed: 30, ...overrides }
}
const idle: RaidInput = { moveX: 0, moveZ: 0, fire: false, attack: false, search: false, extract: false, heal: false }
const partner = { id: 'partner', name: '林雪', profession: 'scout' as const, joined: 7 }
function enemy(overrides: Partial<RaidEnemy> = {}): RaidEnemy {
  return {
    id: 99, x: 3.3, z: EXTRACTION_POINT.z, angle: 0, hp: 42, maxHp: 42, cooldown: 0, kind: 'wolf', speed: 0, damage: 8,
    sightRange: 0, hearingRange: 0, wander: 10, wanderAngle: 0, aiState: 'patrol', alertLevel: 'none', ...overrides,
  }
}

describe('seven surface expeditions and settlement', () => {
  it('provides exactly the seven requested maps with separate world regions', () => {
    expect(SURFACE_LOCATIONS.map(location => location.name)).toEqual(['发电厂', '超市', '居民楼', '医院', '公园', '消防站', '学校'])
    expect(new Set(SURFACE_LOCATIONS.map(location => location.id)).size).toBe(7)
    expect(new Set(SURFACE_LOCATIONS.map(location => `${location.world.x},${location.world.z}`)).size).toBe(7)
    expect(EXTRACTION_DURATION).toBe(120)
  })

  it('keeps surface exploration locked before the cold wave without mutating the save', () => {
    const state = playing()
    state.day = 7
    const before = structuredClone(state)
    expect(autoExplore(state, 'hospital').ok).toBe(false)
    expect(beginManualExpedition(state, 'hospital', { weapon: 'melee', magazines: 0, firstAid: 0, companionId: null }).ok).toBe(false)
    expect(state).toEqual(before)
  })

  it.each(SURFACE_LOCATIONS)('settles automatic exploration immediately in $name', location => {
    const state = playing()
    const result = autoExplore(state, location.id)
    expect(result.ok).toBe(true)
    expect(result.report?.location.name).toBe(location.name)
    expect(result.report?.day).toBe(8)
    expect(state.actions).toBe(4)
    expect(result.report?.credits).toBe(location.credits)
    expect(state.credits).toBe(2400 + location.credits)
    const totalFound = Object.values(result.report!.resources).reduce((sum, amount) => sum + (amount ?? 0), 0)
    expect(totalFound).toBe(location.supplies)
    expect(state.logs[0]?.text).toContain(`自动探索（${location.name}）`)
  })

  it('scales automatic exploration supplies and credits upward with area danger', () => {
    const byId = Object.fromEntries(SURFACE_LOCATIONS.map(location => [location.id, location]))
    expect(byId.residential).toMatchObject({ supplies: 15, credits: 95 })
    expect(byId.park).toMatchObject({ supplies: 14, credits: 125 })
    expect(byId.school).toMatchObject({ supplies: 18, credits: 145 })
    expect(byId.supermarket).toMatchObject({ supplies: 20, credits: 140 })
    expect(byId.fireStation).toMatchObject({ supplies: 19, credits: 170 })
    expect(byId.hospital).toMatchObject({ supplies: 19, credits: 205 })
    expect(byId.powerPlant).toMatchObject({ supplies: 26, credits: 240 })
  })

  it('removes the selected equipment and matching magazines from storage on departure and enforces the 6-mag cap', () => {
    const state = playing()
    state.equipment.shotgunAmmo = 7
    expect(MAX_CARRIED_MAGAZINES).toBe(6)
    for (const ammoId of AMMO_IDS) {
      expect(AMMO_DEFS[ammoId].description).toContain(`最多携带 ${MAX_CARRIED_MAGAZINES} 夹`)
    }
    const before = structuredClone(state)
    const overCap = beginManualExpedition(state, 'powerPlant', { weapon: 'shotgun', magazines: 7, firstAid: 0, companionId: null })
    expect(overCap.ok).toBe(false)
    expect(overCap.message).toContain(`最多 ${MAX_CARRIED_MAGAZINES} 夹`)
    expect(beginManualExpedition(state, 'powerPlant', { weapon: 'melee', magazines: 1, firstAid: 0, companionId: null }).ok).toBe(false)
    expect(state).toEqual(before)

    const loadout = { weapon: 'shotgun' as const, magazines: 6, firstAid: 2, companionId: null }
    const departure = beginManualExpedition(state, 'powerPlant', loadout)
    expect(departure.ok).toBe(true)
    expect(departure.session?.loadout).toEqual(loadout)
    expect(createRaid(departure.session!).ammo).toBe(6 * FIREARMS.shotgun.magSize)
    expect(state.equipment).toEqual({
      shotgun: 0, pistol: 0, rifle: 0, axe: 0, drone: 0, wheelbot: 0, bodyArmor: 0, defibrillator: 0,
      shotgunAmmo: 1, pistolAmmo: 4, rifleAmmo: 4, firstAid: 2,
    })
    expect(state.actions).toBe(4)
  })

  it('returns unused full magazines and stores looted typed magazines only after a successful extraction', () => {
    const state = playing()
    const ticket = session(state, 'shotgun', false, 2) // 2 shotgun mags = 12 rounds
    const food = state.resources.food, credits = state.credits
    const settlement = settleManualExpedition(state, ticket, result('extracted', {
      health: 72, ammo: 9, firstAid: 1, // 9 rounds left -> 1 unused full mag returned
      loot: { resources: { food: 4 }, equipment: { shotgunAmmo: 1, pistolAmmo: 2, firstAid: 1 }, credits: 90 },
      kills: 4, searched: 3,
    }))
    expect(settlement.healthLost).toBe(28)
    expect(state.health).toBe(72)
    expect(state.equipment).toEqual({
      shotgun: 1, pistol: 0, rifle: 0, axe: 0, drone: 0, wheelbot: 0, bodyArmor: 0, defibrillator: 0,
      shotgunAmmo: 4, pistolAmmo: 6, rifleAmmo: 4, firstAid: 4,
    })
    expect(state.resources.food).toBe(food + 4)
    expect(state.credits).toBe(credits + 90)
    expect(settlement.stored).toEqual({ resources: { food: 4 }, equipment: { shotgunAmmo: 1, pistolAmmo: 2, firstAid: 1 }, credits: 90 })
  })

  it.each(['pistol', 'rifle'] as const)('only risks the selected %s and its matching magazines on a manual expedition', weapon => {
    const state = playing()
    const ammoId = FIREARMS[weapon].ammo
    const magSize = FIREARMS[weapon].magSize
    const loadout = { weapon, magazines: 2, firstAid: 0, companionId: null }
    const before = structuredClone(state)
    expect(beginManualExpedition(state, 'park', loadout).ok).toBe(false)
    expect(state).toEqual(before)

    state.equipment.pistol = state.equipment.rifle = 1
    const stock = { ...state.equipment }
    const first = beginManualExpedition(state, 'park', loadout)
    expect(state.equipment).toEqual({ ...stock, [weapon]: 0, [ammoId]: stock[ammoId] - 2 })
    settleManualExpedition(state, first.session!, result('extracted', { ammo: magSize + 1, firstAid: 0 }))
    expect(state.equipment).toEqual({ ...stock, [ammoId]: stock[ammoId] - 1 })

    const second = beginManualExpedition(state, 'park', loadout)
    settleManualExpedition(state, second.session!, result('abandoned', { firstAid: 0 }))
    expect(state.equipment).toEqual({ ...stock, [weapon]: 0, [ammoId]: stock[ammoId] - 3 })
  })

  it.each(['extracted', 'timeout', 'defeated', 'abandoned'] as const)('requires a purchased axe and settles it on %s', outcome => {
    const state = playing()
    const loadout = { weapon: 'melee' as const, axe: true, magazines: 0, firstAid: 0, companionId: null }
    const before = structuredClone(state)
    expect(beginManualExpedition(state, 'park', loadout).ok).toBe(false)
    expect(state).toEqual(before)
    expect(buyEquipment(state, 'axe').ok).toBe(true)
    const ticket = beginManualExpedition(state, 'park', loadout).session!
    expect(createRaid(ticket).activeWeapon).toBe('axe')
    expect(state.equipment.axe).toBe(0)
    expect(state.logs[0]?.text).toContain('消防斧')
    settleManualExpedition(state, ticket, result(outcome))
    expect(state.equipment.axe).toBe(outcome === 'extracted' ? 1 : 0)
    expect(state.equipment.shotgun).toBe(1)
  })

  it('loses every carried item including the gun and all loot on the two-minute timeout', () => {
    const state = playing()
    const ticket = session(state)
    const resources = structuredClone(state.resources)
    const afterDeparture = structuredClone(state.equipment)
    const settlement = settleManualExpedition(state, ticket, result('timeout', {
      loot: { resources: { food: 8, fuel: 3 }, equipment: { shotgunAmmo: 2 }, credits: 200 }, elapsed: EXTRACTION_DURATION,
    }))
    expect(settlement.healthLost).toBe(TIMEOUT_HEALTH_LOSS)
    expect(state.health).toBe(100 - TIMEOUT_HEALTH_LOSS)
    expect(state.equipment).toEqual(afterDeparture)
    expect(state.equipment.shotgun).toBe(0)
    expect(state.resources).toEqual(resources)
    expect(settlement.stored.credits).toBe(0)
    expect(settlement.message).toContain('2 分钟')
  })

  it('evacuates to base without game over, confiscating all carried gear and deducting 50 health on defeat, timeout, or abandonment', () => {
    expect(FAILED_EXTRACTION_HEALTH_LOSS).toBe(50)
    expect(TIMEOUT_HEALTH_LOSS).toBe(50)

    const defeated = playing()
    const defeatedSettlement = settleManualExpedition(defeated, session(defeated), result('defeated', {
      health: 0, loot: { resources: { food: 6 }, equipment: { shotgunAmmo: 1 }, credits: 120 },
    }))
    expect(defeated.health).toBe(50)
    expect(defeatedSettlement.healthLost).toBe(50)
    expect(defeated.gameOver).toBeNull()
    expect(defeated.equipment).toEqual({
      shotgun: 0, pistol: 0, rifle: 0, axe: 0, drone: 0, wheelbot: 0, bodyArmor: 0, defibrillator: 0,
      shotgunAmmo: 2, pistolAmmo: 4, rifleAmmo: 4, firstAid: 2,
    })
    expect(defeatedSettlement.stored.credits).toBe(0)
    expect(defeatedSettlement.message).not.toContain('未能入库')

    const lowHp = playing()
    lowHp.health = 30
    const lowHpSettlement = settleManualExpedition(lowHp, session(lowHp), result('defeated', { health: 0 }))
    expect(lowHp.health).toBe(1)
    expect(lowHpSettlement.healthLost).toBe(29)
    expect(lowHp.gameOver).toBeNull()

    const lowHpTimeout = playing()
    lowHpTimeout.health = 40
    const lowHpTimeoutSettlement = settleManualExpedition(lowHpTimeout, session(lowHpTimeout), result('timeout'))
    expect(lowHpTimeout.health).toBe(1)
    expect(lowHpTimeoutSettlement.healthLost).toBe(39)
    expect(lowHpTimeout.gameOver).toBeNull()

    const abandoned = playing()
    const abandonSettlement = settleManualExpedition(abandoned, session(abandoned), result('abandoned'))
    expect(abandoned.health).toBe(50)
    expect(abandonSettlement.healthLost).toBe(50)
    expect(abandoned.gameOver).toBeNull()
    expect(abandoned.equipment).toEqual({
      shotgun: 0, pistol: 0, rifle: 0, axe: 0, drone: 0, wheelbot: 0, bodyArmor: 0, defibrillator: 0,
      shotgunAmmo: 2, pistolAmmo: 4, rifleAmmo: 4, firstAid: 2,
    })
  })
})

describe('power plant occupation', () => {
  const loadout = { weapon: 'melee' as const, magazines: 0, firstAid: 0, companionId: null }

  it('combines successful visits, allows a free restart and keeps both exploration modes open', () => {
    const s = playing()
    for (let i = 0; i < 4; i++) {
      s.seed = 1500 // A safe trip, so health cannot end this progression scenario.
      expect(autoExplore(s, 'powerPlant').ok).toBe(true)
    }
    expect(autoExplore(s, 'school').ok).toBe(true)
    expect(s.powerPlantVisits).toBe(4)
    expect(restartPowerPlant(s).ok).toBe(false)
    s.actions = 1
    const ticket = beginManualExpedition(s, 'powerPlant', loadout).session!
    const complete = result('extracted')
    settleManualExpedition(s, ticket, complete)
    const after = structuredClone(s)
    settleManualExpedition(s, ticket, complete)
    expect(s).toEqual(after)
    expect(s.actions).toBe(0)
    const restored = parseSave(serializeSave(s))!
    expect(restored.powerPlantVisits).toBe(5)
    expect(restartPowerPlant(restored).ok).toBe(true)
    expect(restartPowerPlant(restored).ok).toBe(false)
    expect(parseSave(serializeSave(restored))?.powerPlantOnline).toBe(true)
    restored.actions = 2
    expect(autoExplore(restored, 'powerPlant').ok).toBe(true)
    expect(beginManualExpedition(restored, 'powerPlant', loadout).ok).toBe(true)
  })

  it.each(['abandoned', 'defeated', 'timeout'] as const)('excludes %s and credits only completed visits in a legacy journal', outcome => {
    const s = playing()
    s.seed = 1000
    autoExplore(s, 'powerPlant')
    settleManualExpedition(s, beginManualExpedition(s, 'powerPlant', loadout).session!, result(outcome))
    settleManualExpedition(s, beginManualExpedition(s, 'powerPlant', loadout).session!, result('extracted'))
    expect(s.powerPlantVisits).toBe(2)
    const { powerPlantVisits: _visits, powerPlantOnline: _online, ...legacy } = s
    expect(parseSave(JSON.stringify(legacy))).toMatchObject({ powerPlantVisits: 2, powerPlantOnline: false })
  })
})

describe('raid companion survival and settlement', () => {
  const loadout = { weapon: 'melee', magazines: 0, firstAid: 0, companionId: partner.id } as const

  it.each(['extracted', 'defeated', 'timeout', 'abandoned'] as const)('keeps a fallen companion out of the saved roster after %s', outcome => {
    const game = playing()
    game.survivors = [partner]
    const ticket = beginManualExpedition(game, 'supermarket', loadout).session!

    const settlement = settleManualExpedition(game, ticket, result(outcome, { companionDefeated: true }))
    expect(settlement.fallenCompanion).toBe(partner.name)
    expect(game.survivors).toEqual([])
    const restored = parseSave(serializeSave(game))!
    expect(restored.survivors).toEqual([])
    expect(beginManualExpedition(restored, 'supermarket', loadout).ok).toBe(false)
  })

  it('wears armor, revives a nearby companion once and settles the equipment and roster', () => {
    const game = playing()
    game.survivors = [partner]
    Object.assign(game.equipment, { bodyArmor: 1, defibrillator: 1 })
    const { previousDay: _older, ...checkpoint } = structuredClone(game)
    game.previousDay = { ...checkpoint, day: 7 }
    const ticket = beginManualExpedition(game, 'park', { ...loadout, bodyArmor: true, defibrillator: true }).session!
    expect(game.equipment).toMatchObject({ bodyArmor: 0, defibrillator: 0 })
    const raid = createRaid(ticket, partner)
    raid.enemies = []
    raid.obstacles = []
    raid.barrels = []
    raid.containers = []
    const buddy = raid.companion!
    Object.assign(buddy, { hp: 0, x: raid.player.x + 5, z: raid.player.z })
    const restore = downRaidCompanion(game, ticket, true)!
    expect(parseSave(serializeSave(game))!.survivors).toHaveLength(0)
    raid.projectiles = [{ id: 30, x: raid.player.x + 1, z: raid.player.z, angle: Math.PI, speed: 12, rangeLeft: 8, damage: 20 }]
    stepRaid(raid, { ...idle, revive: true }, .2)
    expect(raid.player.hp).toBe(86)
    expect(raid.defibrillatorReady).toBe(true)
    buddy.x = raid.player.x + 1
    // A brief tap charges reviveProgress without reviving immediately
    stepRaid(raid, { ...idle, revive: true }, .05)
    expect(buddy.hp).toBe(0)
    expect(raid.defibrillatorReady).toBe(true)
    expect(raid.reviveProgress).toBeCloseTo(.05)
    // Releasing early resets the hold progress
    stepRaid(raid, idle, .05)
    expect(raid.reviveProgress).toBe(0)
    // Holding continuously for REVIVE_DURATION completes the revival
    const steps = Math.round(REVIVE_DURATION / .1)
    for (let i = 0; i < steps - 1; i++) {
      stepRaid(raid, { ...idle, revive: true }, .1)
      expect(buddy.hp).toBe(0)
      expect(raid.defibrillatorReady).toBe(true)
    }
    stepRaid(raid, { ...idle, revive: true }, .1)
    expect(buddy.hp).toBe(30)
    expect(raid.defibrillatorReady).toBe(false)
    expect(raid.reviveProgress).toBe(0)
    expect(raid.events.some(event => event.type === 'heal' && event.target === 'companion')).toBe(true)
    restore()
    expect(parseSave(serializeSave(game))!.previousDay!.survivors[0]?.id).toBe(partner.id)
    raid.status = 'extracted'
    expect(settleManualExpedition(game, ticket, raidResult(raid)).fallenCompanion).toBeUndefined()
    expect(game.survivors).toEqual([partner])
    expect(game.equipment).toMatchObject({ bodyArmor: 1, defibrillator: 0 })
  })

  it('interrupts defibrillator hold on dodge, attack, or moving out of range and blocks sprinting while charging', () => {
    const game = playing()
    game.survivors = [partner]
    Object.assign(game.equipment, { defibrillator: 1 })
    const ticket = beginManualExpedition(game, 'park', { ...loadout, defibrillator: true }).session!
    const raid = createRaid(ticket, partner)
    raid.enemies = []
    raid.obstacles = []
    raid.barrels = []
    raid.containers = []
    const buddy = raid.companion!
    Object.assign(buddy, { hp: 0, x: raid.player.x + 1, z: raid.player.z })

    // Sprinting is suppressed while holding revive near the downed companion
    stepRaid(raid, { ...idle, moveX: .1, sprint: true, revive: true }, .4)
    expect(raid.sprinting).toBe(false)
    expect(raid.reviveProgress).toBeCloseTo(.4)

    // Attacking interrupts the revive hold
    stepRaid(raid, { ...idle, attack: true, revive: true }, .1)
    expect(raid.reviveProgress).toBe(0)

    // Dodging interrupts the revive hold and prevents progress during the roll
    stepRaid(raid, { ...idle, revive: true }, .5)
    expect(raid.reviveProgress).toBeCloseTo(.5)
    stepRaid(raid, { ...idle, dodge: true, revive: true }, .05)
    expect(raid.reviveProgress).toBe(0)
    stepRaid(raid, { ...idle, revive: true }, .1)
    expect(raid.reviveProgress).toBe(0)

    // Wait out dodge, charge again, then move out of range to cancel
    for (let i = 0; i < 6; i++) stepRaid(raid, idle, .1)
    buddy.x = raid.player.x + 1
    buddy.z = raid.player.z
    stepRaid(raid, { ...idle, revive: true }, .6)
    expect(raid.reviveProgress).toBeCloseTo(.6)
    buddy.x = raid.player.x + 3.5
    stepRaid(raid, { ...idle, revive: true }, .1)
    expect(raid.reviveProgress).toBe(0)
    expect(buddy.hp).toBe(0)
    expect(raid.defibrillatorReady).toBe(true)
  })

  it('returns unused rescue gear only on successful extraction', () => {
    const game = playing()
    game.survivors = [partner]
    Object.assign(game.equipment, { bodyArmor: 1, defibrillator: 1 })
    for (const outcome of ['extracted', 'abandoned'] as const) {
      const ticket = beginManualExpedition(game, 'park', { ...loadout, bodyArmor: true, defibrillator: true }).session!
      settleManualExpedition(game, ticket, result(outcome))
      const returned = outcome === 'extracted' ? 1 : 0
      expect(game.equipment).toMatchObject({ bodyArmor: returned, defibrillator: returned })
    }
  })

  it('records the death before the raid ends and removes the companion from the rewind checkpoint', () => {
    const game = playing()
    game.survivors = [partner]
    const { previousDay: _older, ...checkpoint } = structuredClone(game)
    game.previousDay = { ...checkpoint, day: 7 }
    const ticket = beginManualExpedition(game, 'supermarket', loadout).session!

    expect(recordRaidCompanionDeath(game, ticket)).toEqual(partner)
    expect(recordRaidCompanionDeath(game, ticket)).toBeUndefined()
    const restored = parseSave(serializeSave(game))!
    expect(restored.survivors).toEqual([])
    expect(restored.previousDay).toMatchObject({ day: 7, survivors: [] })
    expect(settleManualExpedition(game, ticket, result('extracted', { companionDefeated: true })).fallenCompanion).toBe(partner.name)
  })
})

describe('real-time raid simulation', () => {
  it('rewards one close dodge per roll and boosts only the next successful player hit', () => {
    const raid = createRaid(session())
    raid.enemies = []
    raid.obstacles = []
    raid.barrels = []
    const shot = { id: 1, x: 2, z: 24, angle: 0, speed: 15, damage: 10, rangeLeft: 5 }
    raid.projectiles.push(shot, { ...shot, id: 2 })
    stepRaid(raid, { ...idle, moveX: 1, dodge: true }, .04)
    expect(raid.events.filter(ev => ev.type === 'perfectDodge')).toHaveLength(1)
    expect(raid.stamina).toBe(85)
    expect(raid.player.hp).toBe(100)
    raid.projectiles = []
    for (let i = 0; i < 8; i++) stepRaid(raid, idle, .04)
    stepRaid(raid, { ...idle, attack: true }, .04)
    expect(raid.counterTimer).toBeGreaterThan(0)
    const target = enemy({ x: raid.player.x + .8, hp: 100, maxHp: 100, cooldown: 9 })
    raid.enemies.push(target)
    raid.player.cooldown = 0
    stepRaid(raid, { ...idle, attack: true }, .04)
    expect(raid.events.some(ev => ev.type === 'counter')).toBe(true)
    expect(target.hp).toBe(78)
    expect(raid.counterTimer).toBe(0)
    raid.player.cooldown = 0
    stepRaid(raid, { ...idle, attack: true }, .04)
    expect(target.hp).toBe(64)
  })

  it('ignores shots stopped by cover and early rolls outside the perfect timing window', () => {
    const raid = createRaid(session())
    raid.enemies = []
    raid.obstacles = [{ kind: 'wall', x: 2.9, z: 24, w: .3, d: 3, h: 2 }]
    raid.projectiles.push({ id: 1, x: 3.15, z: 24, angle: Math.PI, speed: 30, damage: 8, rangeLeft: 8 })
    stepRaid(raid, { ...idle, dodge: true, moveZ: 1 }, .04)
    expect(raid.counterTimer).toBe(0)
    for (let i = 0; i < 5; i++) stepRaid(raid, idle, .04)
    raid.projectiles.push({ id: 2, x: raid.player.x, z: raid.player.z, angle: 0, speed: 20, damage: 8, rangeLeft: 2 })
    stepRaid(raid, idle, .016)
    expect(raid.player.hp).toBe(100)
    expect(raid.counterTimer).toBe(0)
  })

  it('recognizes leaving a slam just before impact and expires an unused counter', () => {
    const raid = createRaid(session(), partner)
    raid.obstacles = []
    const bear = enemy({ x: 4.85, kind: 'bear', aiState: 'telegraph', telegraphKind: 'slam', stateTimer: .08, alertLevel: 'spotted', pursuitTimer: 2 })
    raid.enemies = [bear]
    raid.companion!.cooldown = .12
    stepRaid(raid, { ...idle, dodge: true, moveX: -1 }, .05)
    stepRaid(raid, idle, .05)
    expect(raid.counterTimer).toBeGreaterThan(0)
    expect(raid.player.hp).toBe(100)
    stepRaid(raid, idle, .05)
    expect(raid.events.some(ev => ev.type === 'hit' && ev.source === 'companion')).toBe(true)
    expect(raid.counterTimer).toBeGreaterThan(0)
    raid.enemies = []
    for (let i = 0; i < 38; i++) stepRaid(raid, idle, .05)
    expect(raid.counterTimer).toBe(0)
  })

  it('keeps gear left in storage and punches only one target within reach', () => {
    const state = playing()
    state.equipment.axe = 1
    const stock = { ...state.equipment }
    const ticket = beginManualExpedition(state, 'park', { weapon: 'melee', magazines: 0, firstAid: 0, companionId: null }).session!
    expect(state.equipment).toEqual(stock)
    expect(state.logs[0]?.text).toContain('空手')
    const raid = createRaid(ticket)
    expect(raid.activeWeapon).toBe('unarmed')
    raid.barrels = []
    raid.obstacles = []
    const near = enemy({ x: 2.75 }), next = enemy({ id: 100, x: 2.95 })
    raid.enemies = [near, next]
    stepRaid(raid, { ...idle, switchWeapon: true, attack: true }, .016)
    expect(raid.activeWeapon).toBe('unarmed')
    expect(near.hp).toBe(28)
    expect(next.hp).toBe(42)
    expect(raid.events.find(e => e.type === 'melee')).toMatchObject({ weapon: 'unarmed', hitCount: 1 })
    raid.player.cooldown = 0
    raid.enemies = [enemy({ x: 3.6 })]
    stepRaid(raid, { ...idle, fire: true }, .016)
    expect(raid.enemies[0].hp).toBe(42)
    settleManualExpedition(state, ticket, result('abandoned'))
    expect(state.equipment).toEqual(stock)
  })

  it.each(SURFACE_LOCATIONS)('builds a playable $name layout with clear loot and distant enemies', location => {
    const state = playing()
    const departure = beginManualExpedition(state, location.id, { weapon: 'melee', magazines: 0, firstAid: 0, companionId: null })
    const raid = createRaid(departure.session!)
    const [count, elites] = { low: [4, 1], medium: [6, 1], high: [8, 2] }[location.danger]
    const minimumExitDistance = location.danger === 'low' ? 10 : 13.5
    expect(raid.location.id).toBe(location.id)
    expect(raid.obstacles.length).toBeGreaterThan(5)
    expect(raid.containers).toHaveLength(9)
    expect(raid.barrels).toHaveLength(4)
    expect(blocked(raid, RAID_WORLD_SIZE - 2, RAID_WORLD_SIZE / 2)).toBe(false)
    expect(blocked(raid, RAID_WORLD_SIZE, RAID_WORLD_SIZE / 2)).toBe(true)
    expect(raid.enemies).toHaveLength(count)
    expect(raid.enemies.filter(foe => foe.elite)).toHaveLength(elites)
    for (const container of raid.containers) expect(blocked(raid, container.x, container.z, .6)).toBe(false)
    for (const [index, foe] of raid.enemies.entries()) {
      expect(blocked(raid, foe.x, foe.z, .6)).toBe(false)
      expect(Math.hypot(foe.x - EXTRACTION_POINT.x, foe.z - EXTRACTION_POINT.z)).toBeGreaterThan(minimumExitDistance)
      for (const other of raid.enemies.slice(index + 1)) expect(Math.hypot(foe.x - other.x, foe.z - other.z)).toBeGreaterThanOrEqual(6)
      for (const prop of [...raid.containers, ...raid.barrels]) expect(Math.hypot(foe.x - prop.x, foe.z - prop.z)).toBeGreaterThanOrEqual(1.5)
    }
  })

  it.each(SURFACE_LOCATIONS.filter(location => location.danger !== 'low'))('keeps the first six seconds at the $name entry quiet', location => {
    const companion = { id: 'scout', name: '林雪', profession: 'scout' as const, joined: 8 }
    const ticket = session()
    const loadout = { ...ticket.loadout, companionId: companion.id }
    for (const seed of [7, 19, 78, 87]) {
      const raid = createRaid({ ...ticket, locationId: location.id, loadout, seed }, companion)
      for (let frame = 0; frame < 120; frame++) {
        stepRaid(raid, idle, .05)
        expect(raid.events.some(event => event.type === 'alert' || event.type === 'shot')).toBe(false)
      }
      expect(raid.player.hp).toBe(ticket.initialHealth)
      expect(raid.enemies.every(foe => foe.aiState === 'patrol')).toBe(true)
    }
  })

  it('equips every hostile survivor with a fire axe and a firearm with fourteen rounds', () => {
    const ticket = session()
    const weapons = new Set()
    for (const location of SURFACE_LOCATIONS) {
      for (let seed = 1; seed <= 40; seed++) {
        const raid = createRaid({ ...ticket, locationId: location.id, seed })
        const raiders = raid.enemies.filter(foe => foe.kind === 'raider')
        for (const raider of raiders) {
          const weapon = raiderWeapon(raider)
          weapons.add(weapon)
          expect(isFirearm(weapon)).toBe(true)
          expect(raider.loadout?.axe).toBe(true)
          expect(raider.loadout?.ammo).toBe(RAIDER_AMMO)
          if (location.danger === 'low') expect(weapon).toBe('pistol')
          if (weapon === 'rifle') expect(location.danger).toBe('high')
        }
      }
    }
    expect(weapons).toEqual(new Set(Object.keys(FIREARMS)))
  })

  it('uses the departure point as the extraction point and extracts after holding the interaction', () => {
    const raid = createRaid(session())
    raid.enemies = []
    expect(raid.player).toMatchObject(EXTRACTION_POINT)
    expect(atExtraction(raid)).toBe(true)
    for (let i = 0; i < 12; i++) stepRaid(raid, { ...idle, extract: true }, .1)
    expect(raid.status).toBe('extracted')
    expect(raidResult(raid).outcome).toBe('extracted')
  })

  it('charges extra actions only at departure and extends the actual raid deadline', () => {
    const s = playing()
    s.actions = 3
    const loadout = { weapon: 'melee' as const, firstAid: 0, magazines: 0, companionId: null }
    const before = structuredClone(s)
    for (const extraActions of [-1, .5, NaN, Infinity, 3]) {
      expect(beginManualExpedition(s, 'park', { ...loadout, extraActions }).ok).toBe(false)
      expect(s).toEqual(before)
    }
    const ticket = beginManualExpedition(s, 'park', { ...loadout, extraActions: 2 }).session!
    expect(s.actions).toBe(0)
    expect(ticket.duration).toBe(240)
    const raid = createRaid(ticket)
    raid.enemies = []
    raid.player.x = EXTRACTION_POINT.x + 4
    raid.elapsed = 119.9
    stepRaid(raid, idle, .2)
    expect(raid.status).toBe('playing')
    raid.elapsed = 239.9
    stepRaid(raid, idle, .2)
    expect(raid.status).toBe('timeout')
    expect(settleManualExpedition(s, ticket, raidResult(raid)).message).toContain('4 分钟')
  })

  it('forces a lost timeout away from the point but safely extracts at the point at 2:00', () => {
    const away = createRaid(session())
    away.enemies = []
    away.player.x = 12; away.player.z = 12
    stepRaid(away, idle, EXTRACTION_DURATION)
    expect(away.status).toBe('timeout')
    expect(away.elapsed).toBe(120)
    const home = createRaid(session())
    home.enemies = []
    stepRaid(home, idle, EXTRACTION_DURATION)
    expect(home.status).toBe('extracted')
  })

  it('automatically locks an equipped axe onto the nearest enemy in range', () => {
    const state = playing()
    state.equipment.axe = 1
    const raid = createRaid(session(state, 'shotgun', true))
    const near = enemy({ hp: 42 })
    const far = enemy({ id: 100, x: 7, z: EXTRACTION_POINT.z })
    raid.enemies = [far, near]
    stepRaid(raid, { ...idle, attack: true }, .016)
    expect(raid.activeWeapon).toBe('shotgun')
    expect(raid.events.find(event => event.type === 'melee')).toMatchObject({ weapon: 'axe' })
    expect(near.hp).toBe(0)
    expect(far.hp).toBe(42)
    expect(raid.kills).toBe(1)
    expect(raid.player.angle).toBeCloseTo(Math.atan2(0, 1.3))
  })

  it('fires along the aiming direction and falls back to the packed axe when empty', () => {
    const state = playing()
    state.equipment.axe = 1
    const raid = createRaid(session(state, 'shotgun', true))
    raid.ammo = 1
    const target = enemy({ kind: 'raider', x: 7, z: EXTRACTION_POINT.z, hp: 72, maxHp: 72 })
    raid.enemies = [target]
    stepRaid(raid, { ...idle, fire: true, aimAngle: 0 }, .016)
    expect(raid.ammo).toBe(0)
    expect(raid.activeWeapon).toBe('axe')
    expect(target.hp).toBe(16)
    raid.player.cooldown = 0
    target.x = 3.3; target.hp = 42; target.maxHp = 42; target.kind = 'wolf'
    stepRaid(raid, { ...idle, fire: true, aimAngle: 0 }, .7)
    expect(raid.ammo).toBe(0)
    expect(target.hp).toBe(0)
  })

  it.each([
    ['pistol', 28, .26, false],
    ['rifle', 60, .5, true],
  ] as const)('fires the carried %s with its own damage, range, magazine size and cooldown', (weapon, damage, cooldown, reachesFar) => {
    const state = playing()
    state.equipment[weapon] = 1
    const magSize = FIREARMS[weapon].magSize
    const raid = createRaid(session(state, weapon, false, 2))
    expect(raid.magSize).toBe(magSize)
    expect(raid.magAmmo).toBe(magSize)
    expect(raid.ammo).toBe(magSize * 2)
    raid.obstacles = []
    raid.barrels = []
    const target = enemy({ x: 7, hp: 100, maxHp: 100 })
    raid.enemies = [target]
    const fire = { ...idle, aimAngle: 0, fire: true }

    stepRaid(raid, { ...idle, switchWeapon: true }, .016)
    expect(raid.activeWeapon).toBe('unarmed')
    stepRaid(raid, { ...idle, switchWeapon: true }, .016)
    expect(raid.activeWeapon).toBe(weapon)
    stepRaid(raid, fire, .016)
    expect(target.hp).toBe(100 - damage)
    expect(raid.events.find(event => event.type === 'shot')).toMatchObject({ weapon, pellets: [{ hitKind: 'enemy' }] })
    expect(raid.events.find(event => event.type === 'hit')).toMatchObject({ target: 'enemy', source: 'player' })
    expect(raid.ammo).toBe(magSize * 2 - 1)
    expect(raid.magAmmo).toBe(magSize - 1)

    const far = enemy({ x: 16, hp: 100, maxHp: 100 })
    raid.enemies = [far]
    const fps = 60
    const framesUntilReady = Math.ceil(cooldown * fps)
    for (let frame = 1; frame < framesUntilReady; frame++) stepRaid(raid, fire, 1 / fps)
    expect(raid.ammo).toBe(magSize * 2 - 1)
    stepRaid(raid, fire, 1 / fps)
    expect(raid.ammo).toBe(magSize * 2 - 2)
    expect(far.hp).toBe(reachesFar ? 100 - damage : 100)

    raid.ammo = 1
    raid.magAmmo = 1
    raid.obstacles = [{ x: 4.5, z: EXTRACTION_POINT.z, w: 1, d: 3, h: 2, kind: 'wall' }]
    stepRaid(raid, fire, cooldown)
    expect(raid.events.find(event => event.type === 'shot')).toMatchObject({ weapon, pellets: [{ hitKind: 'obstacle' }] })
    expect(raid.activeWeapon).toBe('unarmed')
    expect(raid.ammo).toBe(0)
    expect(raid.magAmmo).toBe(0)
    stepRaid(raid, { ...idle, switchWeapon: true }, .016)
    expect(raid.activeWeapon).toBe('unarmed')
  })

  it('auto-reloads when a magazine runs dry with reserve ammo and supports manual tactical reload', () => {
    const state = playing()
    state.equipment.rifle = 1
    const raid = createRaid(session(state, 'rifle', false, 2)) // 2 × 5 = 10 rounds
    raid.obstacles = []
    raid.barrels = []
    raid.enemies = []
    const fire = { ...idle, aimAngle: 0, fire: true }

    for (let i = 0; i < FIREARMS.rifle.magSize; i++) {
      raid.player.cooldown = 0
      stepRaid(raid, fire, .016)
    }
    expect(raid.magAmmo).toBe(0)
    expect(raid.ammo).toBe(FIREARMS.rifle.magSize)
    expect(raid.reloadTimer).toBeCloseTo(FIREARMS.rifle.reloadTime, 5)
    expect(raid.events.some(event => event.type === 'reload' && event.weapon === 'rifle')).toBe(true)

    // Cannot shoot while reloading
    raid.player.cooldown = 0
    stepRaid(raid, fire, .2)
    expect(raid.events.some(event => event.type === 'shot')).toBe(false)
    expect(raid.ammo).toBe(FIREARMS.rifle.magSize)

    // Finish reload and fire one shot, then test manual tactical reload
    stepRaid(raid, idle, FIREARMS.rifle.reloadTime)
    expect(raid.reloadTimer).toBe(0)
    expect(raid.magAmmo).toBe(FIREARMS.rifle.magSize)
    expect(raid.events.some(event => event.type === 'reloadComplete' && event.weapon === 'rifle')).toBe(true)

    const pistolState = playing()
    pistolState.equipment.pistol = 1
    const pistolRaid = createRaid(session(pistolState, 'pistol', false, 2)) // 2 × 10 = 20
    pistolRaid.enemies = []
    stepRaid(pistolRaid, fire, .016)
    expect(pistolRaid.magAmmo).toBe(9)
    expect(pistolRaid.ammo).toBe(19)
    stepRaid(pistolRaid, { ...idle, reload: true }, .016)
    expect(pistolRaid.reloadTimer).toBeGreaterThan(0)
    stepRaid(pistolRaid, idle, FIREARMS.pistol.reloadTime)
    expect(pistolRaid.magAmmo).toBe(10)
    expect(pistolRaid.ammo).toBe(19)
  })

  it.each([false, true])('starts with the packed melee option when carrying an empty gun (axe: %s)', axe => {
    const state = playing()
    state.equipment.rifle = 1
    state.equipment.axe = 1
    const loadout = { weapon: 'rifle' as const, axe, magazines: 0, firstAid: 0, companionId: null }
    const departure = beginManualExpedition(state, 'park', loadout)
    const raid = createRaid(departure.session!)
    expect(raid.activeWeapon).toBe(axe ? 'axe' : 'unarmed')
    raid.enemies = []
    stepRaid(raid, { ...idle, switchWeapon: true, fire: true }, .016)
    expect(raid.events.some(event => event.type === 'shot')).toBe(false)
    expect(raid.events.find(event => event.type === 'melee')).toMatchObject({ weapon: raid.activeWeapon })
    settleManualExpedition(state, departure.session!, result('extracted'))
    expect(state.equipment.rifle).toBe(1)
  })

  it('requires an uninterrupted nearby search and awards loot only once', () => {
    const raid = createRaid(session())
    raid.enemies = []
    raid.containers = [{ id: 88, x: 3, z: EXTRACTION_POINT.z, opened: false, rare: true }]
    expect(nearbyContainer(raid)?.id).toBe(88)
    for (let i = 0; i < 5; i++) stepRaid(raid, { ...idle, search: true }, .1)
    expect(raid.searched).toBe(0)
    stepRaid(raid, idle, .2)
    expect(raid.searchProgress).toBe(0)
    for (let i = 0; i < 11; i++) stepRaid(raid, { ...idle, search: true }, .1)
    expect(raid.searched).toBe(1)
    expect(raid.containers[0]?.opened).toBe(true)
    const loot = structuredClone(raid.loot)
    for (let i = 0; i < 20; i++) stepRaid(raid, { ...idle, search: true }, .1)
    expect(raid.loot).toEqual(loot)
  })

  it('uses carried first aid and lets a selected companion fight automatically', () => {
    const state = playing()
    state.survivors = [{ id: 'partner', name: '林雪', profession: 'scout' as Profession, joined: 8 }]
    const departure = beginManualExpedition(state, 'park', { weapon: 'melee', magazines: 0, firstAid: 1, companionId: 'partner' })
    const raid = createRaid(departure.session!, state.survivors[0])
    raid.player.hp = 50
    raid.enemies = [enemy({ x: 4, z: EXTRACTION_POINT.z, hp: 17 })]
    stepRaid(raid, { ...idle, heal: true }, .016)
    expect(raid.player.hp).toBe(88)
    expect(raid.firstAid).toBe(0)
    expect(raid.enemies[0]?.hp).toBe(0)
    expect(raid.events.find(event => event.type === 'hit')).toMatchObject({ target: 'enemy', source: 'companion' })
    expect(raid.companion?.name).toBe('林雪')
    expect(raid.companion).toMatchObject({ hp: 60, maxHp: 60 })
  })

  it('spends ten companion rounds then closes into axe range and strikes', () => {
    const raid = createRaid(session(), partner)
    const companion = raid.companion!
    const playerAmmo = raid.ammo
    const target = enemy({ x: 4.5, hp: 1_000, maxHp: 1_000, cooldown: 100 })
    raid.enemies = [target]
    raid.barrels = []
    raid.containers = []
    raid.obstacles = [{ x: 3, z: raid.player.z, w: .7, d: 3, h: 2, kind: 'wall' }]
    stepRaid(raid, idle, .05)
    expect(companion.ammo).toBe(10)

    raid.obstacles = []
    let shots = 0
    for (let frame = 0; frame < 320 && companion.ammo > 0; frame++) {
      stepRaid(raid, idle, .05)
      shots += raid.events.filter(event => event.type === 'shot' && event.actorId === companion.id).length
    }
    expect(shots).toBe(10)
    expect(target.hp).toBe(830)
    expect(companion.ammo).toBe(0)
    expect(raid.ammo).toBe(playerAmmo)

    const firingPosition = companion.x
    stepRaid(raid, idle, .05)
    expect(companion.x).toBeGreaterThan(firingPosition)
    expect(raid.events.some(event => event.type === 'melee')).toBe(false)
    for (let frame = 0; frame < 60 && target.hp === 830; frame++) stepRaid(raid, idle, .05)
    expect(target.hp).toBe(806)
    expect(raid.events.some(event => event.type === 'shot')).toBe(false)
    expect(raid.events.find(event => event.type === 'melee')).toMatchObject({ actorId: companion.id, weapon: 'axe', hitCount: 1 })
    expect(raid.events.find(event => event.type === 'hit')).toMatchObject({ target: 'enemy', source: 'companion', damage: 24 })
  })

  it('keeps a companion with an empty gun near the player when enemies are behind cover or too far away', () => {
    const raid = createRaid(session(), partner)
    raid.barrels = []
    raid.containers = []
    const companion = raid.companion!
    raid.player.x = 6
    Object.assign(companion, { ammo: 0, x: 5, z: raid.player.z })
    const target = enemy({ x: 9, hp: 100, maxHp: 100 })
    raid.enemies = [target]
    raid.obstacles = [{ x: 7, z: raid.player.z, w: .7, d: 3, h: 2, kind: 'wall' }]
    stepRaid(raid, idle, .05)
    expect(companion.x).toBe(5)
    expect(target.hp).toBe(100)

    raid.obstacles = []
    raid.player.x = 2
    companion.x = 8
    stepRaid(raid, idle, .05)
    expect(companion.x).toBeLessThan(8)
    expect(target.hp).toBe(100)
  })

  it('lets the nearest companion intercept hostile rounds and stops their movement and fire after death', () => {
    const raid = createRaid(session(), partner)
    raid.obstacles = []
    raid.containers = []
    raid.barrels = []
    raid.enemies = []
    const companion = raid.companion!
    Object.assign(companion, { ammo: 0, x: 5.5, z: raid.player.z })
    const bullet = { id: 30, x: 8, z: raid.player.z, angle: Math.PI, speed: 12, rangeLeft: 8 }
    raid.projectiles = [{ ...bullet, damage: 15 }]
    stepRaid(raid, idle, .46)

    expect(companion.hp).toBe(45)
    expect(raid.player.hp).toBe(100)
    expect(raid.events).toEqual([expect.objectContaining({ type: 'hit', target: 'companion', damage: 15 })])

    Object.assign(companion, { x: 5.5, z: raid.player.z })
    raid.projectiles = [{ ...bullet, damage: 50 }]
    stepRaid(raid, idle, .5)
    expect(raid.events).toEqual([expect.objectContaining({ target: 'companion', killed: true })])
    expect(raidResult(raid).companionDefeated).toBe(true)

    const position = { x: companion.x, z: companion.z }
    const target = enemy({ x: 6, z: raid.player.z + 1.5, hp: 100, maxHp: 100 })
    raid.enemies = [target]
    raid.projectiles = [{ ...bullet, damage: 9 }]
    stepRaid(raid, { ...idle, heal: true }, .6)
    expect(raid.player.hp).toBe(91)
    expect(companion).toMatchObject({ ...position, hp: 0 })
    expect(target.hp).toBe(100)
    expect(raid.events.some(event => event.type === 'shot' || event.type === 'melee')).toBe(false)
  })

  it('targets a nearby companion with the enemy fire axe', () => {
    const raid = createRaid(session(), partner)
    raid.obstacles = []
    raid.containers = []
    raid.barrels = []
    const companion = raid.companion!
    const { x, z } = raid.player
    Object.assign(companion, { x, z: z + 2, cooldown: 10 })
    const raider = enemy({ kind: 'raider', x, z: z + 3.5, angle: -Math.PI / 2, sightRange: 8, loadout: { weapon: 'pistol', axe: true, ammo: 0 } })
    raid.enemies = [raider]
    stepRaid(raid, idle, .05)
    expect(raider).toMatchObject({ telegraphKind: 'strike', telegraphTargetId: companion.id })
    stepRaid(raid, idle, .7)
    expect(companion.hp).toBeLessThan(60)
    expect(raid.player.hp).toBe(100)
  })

  it('lets a wolf hit a companion in its lunge path', () => {
    const raid = createRaid(session(), partner)
    raid.obstacles = []
    raid.containers = []
    raid.barrels = []
    const companion = raid.companion!
    const z = raid.player.z + 2
    Object.assign(companion, { x: 4.1, z, cooldown: 10 })
    raid.enemies = [enemy({
      x: 5.8, z, angle: Math.PI, damage: 12, aiState: 'attack',
      alertLevel: 'spotted', pursuitTimer: 5, stateTimer: .24,
    })]
    stepRaid(raid, idle, .1)
    expect(companion.hp).toBe(48)
    expect(raid.player.hp).toBe(100)
  })

  it('includes companions in bear shockwaves and barrel explosions', () => {
    const raid = createRaid(session(), partner)
    raid.obstacles = []
    raid.containers = []
    raid.barrels = []
    const companion = raid.companion!
    const { z } = raid.player
    Object.assign(companion, { x: 3.6, z, cooldown: 10 })
    raid.enemies = [enemy({ kind: 'bear', x: 4.3, z, angle: Math.PI, sightRange: 7, damage: 22 })]
    stepRaid(raid, idle, .05)
    stepRaid(raid, idle, .6)
    expect(companion.hp).toBe(38)
    expect(raid.player.hp).toBe(78)

    raid.enemies = []
    raid.player.x = 2
    Object.assign(companion, { x: 5.4, z })
    raid.barrels = [{ id: 1, x: 6.5, z, hp: 20, maxHp: 20, exploded: false, fuse: 0 }]
    stepRaid(raid, { ...idle, fire: true, aimAngle: 0 }, .5)
    expect(raid.events).toContainEqual(expect.objectContaining({ type: 'hit', target: 'companion', source: 'explosion' }))
  })

  it('maps screen input isotropically in all directions without horizontal slowdown', () => {
    const right = screenVectorToWorld(1, 0)
    const up = screenVectorToWorld(0, -1)
    expect(Math.hypot(right.x, right.z)).toBeCloseTo(1, 5)
    expect(Math.hypot(up.x, up.z)).toBeCloseTo(1, 5)
    expect(right.x * up.x + right.z * up.z).toBeCloseTo(0, 5)
  })

  it('supports sprinting, tactical dodge rolls with i-frames, and weapon switching', () => {
    const raid = createRaid(session())
    raid.enemies = []
    const startX = raid.player.x
    stepRaid(raid, { ...idle, moveX: 1, moveZ: 0, dodge: true }, .05)
    expect(raid.dodgeTimer).toBeGreaterThan(0)
    expect(raid.dodgeInvuln).toBeGreaterThan(0)
    expect(raid.stamina).toBeLessThan(100)
    expect(raid.player.x).toBeGreaterThan(startX)
    expect(raid.events.some(ev => ev.type === 'dodge')).toBe(true)

    // Projectile passing through player during dodge i-frames does not hurt
    raid.projectiles.push({
      id: 777, x: raid.player.x, z: raid.player.z, angle: 0, speed: 12, damage: 15, rangeLeft: 8,
    })
    const hpBefore = raid.player.hp
    stepRaid(raid, idle, .016)
    expect(raid.player.hp).toBe(hpBefore)

    // Weapon switching between shotgun and melee
    expect(raid.activeWeapon).toBe('shotgun')
    stepRaid(raid, { ...idle, switchWeapon: true }, .016)
    expect(raid.activeWeapon).toBe('unarmed')
    stepRaid(raid, { ...idle, switchWeapon: true }, .016)
    expect(raid.activeWeapon).toBe('shotgun')
  })

  it('blocks shots with tall cover and detonates explosive barrels to damage nearby enemies', () => {
    const raid = createRaid(session())
    raid.obstacles = [{ x: 4.5, z: EXTRACTION_POINT.z, w: 1, d: 3, h: 2, kind: 'wall' }]
    raid.barrels = []
    const behindWall = enemy({ kind: 'raider', x: 7, z: EXTRACTION_POINT.z, hp: 72, maxHp: 72 })
    raid.enemies = [behindWall]
    expect(hasLineOfSight(raid, raid.player.x, raid.player.z, behindWall.x, behindWall.z)).toBe(false)
    stepRaid(raid, { ...idle, fire: true, aimAngle: 0 }, .016)
    expect(behindWall.hp).toBe(72)

    // Explosive barrel detonation damages enemies in blast radius
    raid.obstacles = []
    raid.player.cooldown = 0
    raid.barrels = [{ id: 1, x: 5.5, z: EXTRACTION_POINT.z, hp: 20, maxHp: 20, exploded: false, fuse: 0 }]
    const nearBarrel = enemy({ kind: 'bear', x: 6.8, z: EXTRACTION_POINT.z, hp: 125, maxHp: 125 })
    raid.enemies = [nearBarrel]
    stepRaid(raid, { ...idle, fire: true, aimAngle: 0 }, .016)
    expect(raid.barrels[0]?.exploded).toBe(true)
    expect(nearBarrel.hp).toBeLessThan(125)
    expect(raid.events.some(ev => ev.type === 'explosion')).toBe(true)
  })

  it('only sees the player within its forward sight range and with a clear line of sight', () => {
    const raid = createRaid(session())
    const raider = enemy({ kind: 'raider', x: 11, angle: Math.PI, wanderAngle: Math.PI, sightRange: 8, hearingRange: 5 })
    raid.enemies = [raider]
    raid.obstacles = []

    stepRaid(raid, idle, .05)
    expect(raider.alertLevel).toBe('none')

    raider.x = 6
    raider.angle = raider.wanderAngle = 0
    stepRaid(raid, idle, .05)
    expect(raider.alertLevel).toBe('none')

    raider.angle = raider.wanderAngle = Math.PI
    raid.obstacles = [{ x: 4.5, z: EXTRACTION_POINT.z, w: 1, d: 3, h: 2, kind: 'wall' }]
    stepRaid(raid, idle, .05)
    expect(raider.alertLevel).toBe('none')

    raid.obstacles = []
    stepRaid(raid, idle, .05)
    expect(raider.alertLevel).toBe('spotted')
  })

  it('hears a sprint through cover within hearing range while quiet footsteps go unnoticed', () => {
    const raid = createRaid(session())
    const raider = enemy({ id: 1, kind: 'raider', x: 6, sightRange: 8, hearingRange: 5, angle: Math.PI })
    const wolf = enemy({ id: 2, kind: 'wolf', x: 6, z: EXTRACTION_POINT.z + 1, sightRange: 7, hearingRange: 3, angle: Math.PI })
    const lookout = enemy({ id: 3, kind: 'raider', x: 22, z: 22 })
    raid.enemies = [lookout, raider, wolf]
    raid.obstacles = [{ x: 4.5, z: EXTRACTION_POINT.z, w: 1, d: 4, h: 2, kind: 'wall' }]

    stepRaid(raid, { ...idle, moveZ: 1 }, .05)
    expect(raider.alertLevel).toBe('none')
    stepRaid(raid, { ...idle, moveZ: 1, sprint: true }, .05)
    expect(raider.alertLevel).toBe('spotted')
    expect(lookout.alertLevel).toBe('none')
    expect(wolf.alertLevel).toBe('none')
  })

  it.each(['raider', 'wolf'] as const)('shares a %s sighting with nearby allies without alerting a distant patrol', kind => {
    const raid = createRaid(session())
    raid.obstacles = []
    const lookout = enemy({ id: 1, kind, x: 7, angle: Math.PI, sightRange: 8 })
    const ally = enemy({ id: 2, kind, x: 12, speed: 2, cooldown: 5 })
    const outsider = enemy({ id: 3, kind: kind === 'raider' ? 'wolf' : 'raider', x: 13 })
    const bear = enemy({ id: 4, kind: 'bear', x: 13, z: EXTRACTION_POINT.z + 2 })
    const distant = enemy({ id: 5, kind, x: 18 })
    raid.enemies = [ally, outsider, bear, distant, lookout]

    stepRaid(raid, idle, .05)

    expect(lookout.alertLevel).toBe('spotted')
    expect(ally).toMatchObject({ alertLevel: 'spotted', aiState: 'chase' })
    expect(ally.x).toBeLessThan(12)
    expect(distant.alertLevel).toBe('none')
    expect(outsider.alertLevel).toBe('none')
    expect(bear.alertLevel).toBe('none')
  })

  it('alerts enemies within hearing range on an actual shot and lets them return to patrol', () => {
    const raid = createRaid(session())
    const raider = enemy({ id: 1, kind: 'raider', x: 22, z: 22 })
    const wolf = enemy({ id: 2, kind: 'wolf', x: 6, z: EXTRACTION_POINT.z - 2, hearingRange: 6 })
    const nearBear = enemy({ id: 3, kind: 'bear', x: 7, z: EXTRACTION_POINT.z + 2, hearingRange: 7 })
    const farBear = enemy({ id: 4, kind: 'bear', x: 11, hearingRange: 7 })
    raid.enemies = [raider, wolf, nearBear, farBear]
    raid.obstacles = [{ x: 4.5, z: EXTRACTION_POINT.z, w: 1, d: 4, h: 2, kind: 'wall' }]
    raid.player.cooldown = .2

    stepRaid(raid, { ...idle, fire: true }, .05)
    expect(raid.enemies.every(foe => foe.alertLevel === 'none')).toBe(true)
    raid.player.cooldown = 0
    stepRaid(raid, { ...idle, fire: true }, .05)
    expect(raid.events.find(event => event.type === 'shot')).toMatchObject({ friendly: true })
    expect(raider.alertLevel).toBe('none')
    expect(wolf.alertLevel).toBe('spotted')
    expect(nearBear.alertLevel).toBe('spotted')
    expect(farBear.alertLevel).toBe('none')

    stepRaid(raid, idle, 3)
    expect(wolf.alertLevel).toBe('spotted')
    stepRaid(raid, idle, 3)
    expect(wolf.alertLevel).toBe('none')
    expect(nearBear.alertLevel).toBe('none')
  })

  it('separates enemies that converge on the same point', () => {
    const raid = createRaid(session())
    raid.obstacles = []
    raid.containers = []
    raid.barrels = []
    const first = enemy({ id: 1, x: 7, speed: 2, alertLevel: 'spotted', pursuitTimer: 5 })
    const second = enemy({ id: 2, x: 7, speed: 2, alertLevel: 'spotted', pursuitTimer: 5 })
    raid.enemies = [first, second]

    for (let i = 0; i < 10; i++) stepRaid(raid, idle, .05)

    expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeGreaterThan(1)
  })

  it('lets a bear that sees the player engage on its own', () => {
    const raid = createRaid(session())
    raid.obstacles = []
    const bear = enemy({ id: 1, kind: 'bear', x: 7, angle: Math.PI, sightRange: 7 })
    const otherBear = enemy({ id: 2, kind: 'bear', x: 15 })
    const raider = enemy({ id: 3, kind: 'raider', x: 15, z: EXTRACTION_POINT.z - 1 })
    raid.enemies = [bear, otherBear, raider]

    stepRaid(raid, idle, .05)

    expect(bear.alertLevel).toBe('spotted')
    expect(otherBear.alertLevel).toBe('none')
    expect(raider.alertLevel).toBe('none')
  })

  it.each([false, true])('warns before a single shot and pauses to recover (elite: %s)', elite => {
    const raid = createRaid(session())
    raid.obstacles = []
    raid.barrels = []
    raid.containers = []
    raid.player.x = 12
    const raider = enemy({ kind: 'raider', x: 18, angle: Math.PI, sightRange: 10, elite, loadout: { weapon: 'pistol', axe: true, ammo: RAIDER_AMMO } })
    raid.enemies = [raider]
    stepRaid(raid, idle, .05)
    expect(raider.aiState).toBe('telegraph')
    expect(raider.telegraphKind).toBe('aim')
    stepRaid(raid, idle, elite ? .45 : .55)
    expect(raid.projectiles).toHaveLength(0)
    stepRaid(raid, idle, .1)
    expect(raid.projectiles).toHaveLength(1)
    expect(raid.projectiles[0]?.damage).toBe(raiderDamage({ elite }, FIREARMS.pistol.pellets[0].damage))
    expect(raid.events.filter(event => event.type === 'shot')).toHaveLength(1)
    expect(raider.aiState).toBe('recover')

    raid.player.x = raider.x - RAIDER_SHOT_RANGE - 1
    stepRaid(raid, idle, .85)
    expect(raid.projectiles).toHaveLength(0)
    expect(raid.player.hp).toBe(100)
    expect(raid.events.some(event => event.type === 'shot')).toBe(false)
  })

  it('limits the firing distance and caps simultaneous crossfire aims', () => {
    const raid = createRaid(session())
    raid.obstacles = []
    const pistol = { weapon: 'pistol', axe: true, ammo: RAIDER_AMMO } as const
    const distant = enemy({ id: 1, kind: 'raider', x: 2 + RAIDER_SHOT_RANGE + .5, angle: Math.PI, sightRange: 13, loadout: { ...pistol } })
    const first = enemy({ id: 2, kind: 'raider', x: 8, angle: Math.PI, sightRange: 13, loadout: { ...pistol } })
    const second = enemy({ id: 3, kind: 'raider', x: 8, z: EXTRACTION_POINT.z + 2, angle: Math.PI, sightRange: 13, loadout: { ...pistol } })
    const third = enemy({ id: 4, kind: 'raider', x: 8, z: EXTRACTION_POINT.z - 2, angle: Math.PI, sightRange: 13, loadout: { ...pistol } })
    raid.enemies = [distant, first, second, third]
    stepRaid(raid, idle, .05)
    expect(distant.alertLevel).toBe('spotted')
    expect(MAX_SIMULTANEOUS_RAIDER_AIMS).toBe(2)
    expect(raid.enemies.filter(foe => foe.aiState === 'telegraph')).toEqual([first, second])

    raid.obstacles = [{ x: 4.5, z: EXTRACTION_POINT.z, w: 1, d: 10, h: 2, kind: 'wall' }]
    stepRaid(raid, idle, .7)
    expect(first.aiState).toBe('recover')
    expect(second.aiState).toBe('recover')
    expect(raid.projectiles).toHaveLength(0)
  })

  it('combines multi-pellet enemy shotgun hits in the same blast and scales rifle range and damage', () => {
    const raid = createRaid(session())
    raid.obstacles = []
    raid.barrels = []
    raid.containers = []
    const raider = enemy({ kind: 'raider', x: 3.6, angle: Math.PI, sightRange: 10, loadout: { weapon: 'shotgun', axe: true, ammo: 4 } })
    raid.enemies = [raider]
    stepRaid(raid, idle, .05)
    expect(raider.telegraphKind).toBe('aim')
    stepRaid(raid, idle, .7)
    expect(raid.projectiles).toHaveLength(FIREARMS.shotgun.pellets.length)
    stepRaid(raid, idle, .15)
    // Close-range shotgun blast combines multiple pellets into one heavy hit instead of losing 4 pellets to hurtCooldown
    const damageTaken = 100 - raid.player.hp
    expect(damageTaken).toBeGreaterThanOrEqual(20)
    expect(raid.events.filter(event => event.type === 'hit' && event.target === 'player')).toHaveLength(1)

    expect(raiderShotRange('rifle')).toBeGreaterThan(raiderShotRange('pistol'))
    expect(raiderShotRange('pistol')).toBeGreaterThan(raiderShotRange('shotgun'))
    expect(raiderDamage({ elite: false }, FIREARMS.rifle.pellets[0].damage)).toBeGreaterThanOrEqual(25)
    expect(raiderDamage({ elite: true }, FIREARMS.rifle.pellets[0].damage)).toBeGreaterThanOrEqual(32)
  })

  it('sweeps hostile rounds against the first target and reports a wall impact without a second shot', () => {
    const raid = createRaid(session())
    raid.enemies = []
    raid.barrels = []
    const shot = { id: 99, x: 8, z: EXTRACTION_POINT.z, angle: Math.PI, speed: 12, damage: 9, rangeLeft: 8 }
    raid.projectiles = [{ ...shot }]
    raid.obstacles = [{ x: 4.5, z: EXTRACTION_POINT.z, w: 1, d: 3, h: 2, kind: 'wall' }]
    stepRaid(raid, idle, .6)
    expect(raid.events).toEqual([{ type: 'bulletImpact', x: 5, z: EXTRACTION_POINT.z, angle: Math.PI, kind: 'obstacle' }])
    expect(raid.player.hp).toBe(100)

    raid.projectiles = [{ ...shot }]
    raid.obstacles = []
    stepRaid(raid, idle, .6)
    expect(raid.events.find(event => event.type === 'hit')).toMatchObject({ target: 'player', source: 'enemy', damage: 9 })
    expect(raid.player.hp).toBe(91)
  })

  it('fires one five-pellet shotgun blast and switches to the fire axe after the final shell', () => {
    const raid = createRaid(session())
    raid.obstacles = []
    raid.barrels = []
    raid.containers = []
    const raider = enemy({ kind: 'raider', x: 10.2, angle: Math.PI, sightRange: 12, loadout: { weapon: 'shotgun', axe: true, ammo: 1 } })
    raid.enemies = [raider]
    stepRaid(raid, idle, .05)
    expect(raider.aiState).toBe('chase')
    raider.x = 6
    stepRaid(raid, idle, .05)
    expect(raider.telegraphKind).toBe('aim')
    stepRaid(raid, idle, .75)
    expect(raid.projectiles).toHaveLength(FIREARMS.shotgun.pellets.length)
    expect(raid.events.filter(event => event.type === 'shot')).toEqual([
      expect.objectContaining({ friendly: false, weapon: 'shotgun' }),
    ])
    expect(raider.loadout?.ammo).toBe(0)
    expect(raiderWeapon(raider)).toBe('axe')

    stepRaid(raid, idle, 1.5)
    raid.player.x = raider.x - 1.8
    stepRaid(raid, idle, .05)
    expect(raider.telegraphKind).toBe('strike')
    stepRaid(raid, idle, .7)
    expect(raid.events.find(event => event.type === 'melee')).toMatchObject({ actorId: raider.id, weapon: 'axe', hitCount: 1 })
    expect(raid.events.some(event => event.type === 'shot')).toBe(false)
  })

  it('lets a raider swing the same fire axe from outside fist range', () => {
    const raid = createRaid(session())
    raid.obstacles = []
    const raider = enemy({ kind: 'raider', x: 3.8, angle: Math.PI, sightRange: 8, loadout: { weapon: 'pistol', axe: true, ammo: 0 } })
    raid.enemies = [raider]
    stepRaid(raid, idle, .05)
    expect(raider.telegraphKind).toBe('strike')
    stepRaid(raid, idle, .7)
    expect(raid.events.find(event => event.type === 'melee')).toMatchObject({ actorId: raider.id, weapon: 'axe', hitCount: 1 })
    expect(raid.events.some(event => event.type === 'shot')).toBe(false)
  })

  it('faces movement direction when no aim input is active and respects aimAngle when aiming', () => {
    const raid = createRaid(session())
    raid.enemies = []
    stepRaid(raid, { ...idle, moveX: 0, moveZ: 1 }, .05)
    expect(raid.player.angle).toBeCloseTo(Math.PI / 2, 5)
    stepRaid(raid, { ...idle, moveX: -1, moveZ: 0 }, .05)
    expect(raid.player.angle).toBeCloseTo(Math.PI, 5)
    stepRaid(raid, { ...idle, moveX: -1, moveZ: 0, aimAngle: -.5 }, .05)
    expect(raid.player.angle).toBeCloseTo(-.5, 5)
  })

  it('corrects a small desktop near miss without changing the raw cursor direction', () => {
    const state = playing()
    state.equipment.pistol = 1
    const raid = createRaid(session(state, 'pistol'))
    raid.obstacles = []
    raid.barrels = []
    const target = enemy({ x: 8, z: EXTRACTION_POINT.z + .62, hp: 100, maxHp: 100 })
    raid.enemies = [target]
    const fire = { ...idle, fire: true, aimAngle: 0 }

    stepRaid(raid, fire, .016)
    expect(target.hp).toBe(100)
    raid.player.cooldown = 0
    stepRaid(raid, { ...fire, aimAssist: { mode: 'mouse' } }, .016)
    expect(raid.assistedAim).toMatchObject({ enemyId: target.id })
    expect(target.hp).toBe(100 - FIREARMS.pistol.pellets[0].damage)
    expect(raid.events.find(event => event.type === 'shot')).toMatchObject({ angle: raid.assistedAim?.angle })
    expect(raid.player.angle).toBe(0)
  })

  it('assists a wider touch direction without widening the cone as the target moves away', () => {
    const raid = createRaid(session())
    raid.obstacles = []
    raid.barrels = []
    const target = enemy({ x: 6, z: EXTRACTION_POINT.z + 2.3 })
    raid.enemies = [target]
    stepRaid(raid, { ...idle, aimAssist: { mode: 'mouse' } }, .016)
    expect(raid.assistedAim).toBeNull()

    const touch = { ...idle, aimAssist: { mode: 'touch' } } as const
    stepRaid(raid, touch, .016)
    expect(raid.assistedAim).toMatchObject({ enemyId: target.id })
    expect(raid.player.angle).toBe(0)

    target.z = EXTRACTION_POINT.z + 5
    stepRaid(raid, touch, .016)
    expect(raid.assistedAim).toBeNull()
  })

  it('requires a clear, visible target within range and honors direct aim at a barrel', () => {
    const raid = createRaid(session())
    raid.obstacles = []
    raid.barrels = []
    const target = enemy({ x: 7, z: EXTRACTION_POINT.z + 1.5 })
    raid.enemies = [target]
    const touch = { ...idle, aimAssist: { mode: 'touch' } } as const
    stepRaid(raid, touch, .016)
    expect(raid.assistedAim?.enemyId).toBe(target.id)

    stepRaid(raid, { ...idle, aimAssist: { mode: 'touch', canTarget: () => false } }, .016)
    expect(raid.assistedAim).toBeNull()
    raid.obstacles = [{ x: 4, z: EXTRACTION_POINT.z, w: 1, d: 5, h: 2, kind: 'wall' }]
    stepRaid(raid, touch, .016)
    expect(raid.assistedAim).toBeNull()

    raid.obstacles = []
    target.x = 14
    stepRaid(raid, touch, .016)
    expect(raid.assistedAim).toBeNull()

    target.x = 7
    raid.barrels = [{ id: 1, x: 5, z: EXTRACTION_POINT.z, hp: 20, maxHp: 20, exploded: false, fuse: 0 }]
    stepRaid(raid, { ...touch, fire: true }, .016)
    expect(raid.assistedAim).toBeNull()
    expect(raid.events.find(event => event.type === 'shot')).toMatchObject({ angle: 0 })
    expect(raid.barrels[0]?.exploded).toBe(true)
  })

  it.each(SURFACE_LOCATIONS)('offers one reachable optional boss in $name, even after the hunter wave', location => {
    const raid = createRaid({ ...session(), locationId: location.id })
    expect(raid.enemies.some(e => e.boss)).toBe(false)
    const caches = raid.containers.filter(c => c.bossCache)
    expect(caches).toHaveLength(1)
    expect(raid.containers.some(c => c.kind === 'safe' && !c.bossCache)).toBe(true)
    raid.elapsed = 52
    stepRaid(raid, idle, .05)
    const count = raid.enemies.length
    const cache = caches[0]!
    Object.assign(raid.player, { x: cache.x - 1.1, z: cache.z })
    for (let i = 0; i < 11; i++) stepRaid(raid, { ...idle, search: true }, .1)
    expect(cache.opened).toBe(true)
    expect(raid.events).toContainEqual(expect.objectContaining({ type: 'boss', phase: 'arrival' }))
    expect(raid.enemies).toHaveLength(count + 1)
    const boss = raid.enemies.find(e => e.boss)!
    expect(boss.aiState).toBe('recover')
    expect(blocked(raid, boss.x, boss.z, .5)).toBe(false)
    expect(Math.hypot(boss.x - raid.player.x, boss.z - raid.player.z)).toBeGreaterThanOrEqual(4)
    const cell = Math.floor(boss.z / raid.nav.cellSize) * raid.nav.cols + Math.floor(boss.x / raid.nav.cellSize)
    expect(raid.nav.dist[cell]).toBeGreaterThanOrEqual(0)
    for (let i = 0; i < 12; i++) stepRaid(raid, { ...idle, search: true }, .1)
    expect(raid.enemies.filter(e => e.boss)).toHaveLength(1)
  })

  it('replaces the timed wave when a boss cache is being opened, but lets it resume after cancellation', () => {
    for (const cancel of [true, false]) {
      const raid = createRaid(session())
      const cache = raid.containers.find(c => c.bossCache)!
      Object.assign(raid.player, { x: cache.x - 1.1, z: cache.z })
      const count = raid.enemies.length
      raid.elapsed = 51.65
      for (let i = 0; i < 6; i++) stepRaid(raid, { ...idle, search: true }, .1)
      expect(raid.reinforcementsSpawned).toBe(0)
      for (let i = 0; i < 8; i++) stepRaid(raid, { ...idle, search: !cancel }, .1)
      expect(raid.reinforcementsSpawned).toBe(1)
      expect(raid.enemies).toHaveLength(count + (cancel ? 2 : 1))
      expect(raid.enemies.some(e => e.boss)).toBe(!cancel)
    }
  })

  function bossArena() {
    const game = playing()
    game.equipment.pistol = 1
    const raid = createRaid(session(game, 'pistol'))
    raid.obstacles = []
    raid.containers = []
    raid.barrels = []
    raid.player.x = 20
    const boss = enemy({ kind: 'bear', elite: true, boss: 'guard', hp: 191, maxHp: 380, x: 26, damage: 26,
      aiState: 'chase', alertLevel: 'spotted', pursuitTimer: 15 })
    raid.enemies = [boss]
    return { raid, boss }
  }

  it('locks ice at cast time, defers the wider pattern until the next attack and hits only once in overlapping circles', () => {
    const { raid, boss } = bossArena()
    stepRaid(raid, idle, .05)
    expect(boss.telegraphKind).toBe('frost')
    expect(boss.frostZones).toHaveLength(1)
    stepRaid(raid, { ...idle, fire: true, aimAngle: 0 }, .1)
    expect(boss.boss).toBe('rage')
    expect(raid.events).toContainEqual(expect.objectContaining({ type: 'boss', phase: 'rage' }))
    raid.player.z += 3.25
    boss.stateTimer = .02
    stepRaid(raid, idle, .05)
    expect(boss.frostZones).toHaveLength(1)
    expect(raid.player.hp).toBe(100)
    raid.player.z = EXTRACTION_POINT.z
    Object.assign(boss, { cooldown: 0, aiState: 'chase' })
    stepRaid(raid, idle, .1)
    expect(boss.frostZones).toHaveLength(3)
    raid.player.z += 1.65
    boss.stateTimer = .02
    stepRaid(raid, idle, .05)
    expect(raid.player.hp).toBe(74)
    expect(raid.events.filter(e => e.type === 'hit')).toHaveLength(1)
  })

  it('lets the player dodge an eruption, take cover, or bait a close-range slam', () => {
    const { raid, boss } = bossArena()
    stepRaid(raid, idle, .05)
    boss.stateTimer = .01
    stepRaid(raid, { ...idle, dodge: true }, .05)
    expect(raid.counterTimer).toBeGreaterThan(0)
    expect(raid.player.hp).toBe(100)
    raid.dodgeTimer = raid.dodgeInvuln = 0
    Object.assign(boss, { aiState: 'telegraph', stateTimer: .02 })
    raid.obstacles = [{ x: 23, z: boss.z, w: 1, d: 5, h: 2, kind: 'wall' }]
    stepRaid(raid, idle, .05)
    expect(raid.player.hp).toBe(100)
    raid.obstacles = []
    Object.assign(boss, { aiState: 'chase', x: 22, cooldown: 0 })
    stepRaid(raid, idle, .05)
    expect(boss.telegraphKind).toBe('slam')
    boss.stateTimer = .02
    stepRaid(raid, idle, .05)
    expect(raid.player.hp).toBe(74)
    expect(raid.events).toContainEqual(expect.objectContaining({ type: 'slam', radius: 3.65 }))
  })

  it.each(['extracted', 'abandoned'] as const)('grants the bounty only once on search and banks it only on extraction (%s)', outcome => {
    const game = playing()
    const ticket = session(game)
    const raid = createRaid(ticket)
    const boss = enemy({ boss: 'rage', kind: 'bear', elite: true, hp: 1, maxHp: 380, x: raid.player.x + .95 })
    raid.enemies = [boss]
    stepRaid(raid, { ...idle, attack: true }, .05)
    expect(raid.events).toContainEqual(expect.objectContaining({ type: 'boss', phase: 'down' }))
    expect(raid.loot.credits).toBe(0)
    for (let i = 0; i < 22; i++) stepRaid(raid, { ...idle, search: true }, .1)
    expect(raid.loot.credits).toBe(280)
    expect(raid.loot.resources.medicine).toBeGreaterThan(0)
    expect(raid.corpsesLooted).toBe(1)
    const before = game.credits
    if (outcome === 'extracted') {
      for (let i = 0; i < 13; i++) stepRaid(raid, { ...idle, extract: true }, .1)
    }
    const result = raidResult(raid)
    expect(result.outcome).toBe(outcome)
    settleManualExpedition(game, ticket, result)
    expect(game.credits - before).toBe(outcome === 'extracted' ? 280 : 0)
  })

  it('spawns elites and calls hunter reinforcements on golden safe alarms', () => {
    const raid = createRaid(session())
    expect(raid.enemies).toHaveLength(6)
    expect(raid.enemies.some(e => e.elite)).toBe(true)

    // Opening a golden safe with live enemies triggers an alarm & hunter reinforcement wave
    const beforeCount = raid.enemies.length
    raid.containers = [{ id: 91, x: raid.player.x + .8, z: raid.player.z, opened: false, rare: true, kind: 'safe' }]
    for (let i = 0; i < 12; i++) stepRaid(raid, { ...idle, search: true }, .1)
    expect(raid.containers[0]?.opened).toBe(true)
    const hunters = raid.enemies.slice(beforeCount)
    expect(hunters).toHaveLength(2)
    for (const hunter of hunters) expect(Math.hypot(hunter.x - raid.player.x, hunter.z - raid.player.z)).toBeGreaterThanOrEqual(10)
    const raider = hunters.find(hunter => hunter.kind === 'raider')!
    expect(raider.loadout).toMatchObject({ axe: true, ammo: RAIDER_AMMO })
    expect(isFirearm(raiderWeapon(raider))).toBe(true)
    expect(raid.reinforcementsSpawned).toBeGreaterThanOrEqual(1)
  })

  it('produces raised yields and wide loot variance inside manual raid chests without false safe alarms', () => {
    const openSingle = (locationId: 'residential' | 'powerPlant', seed: number, kind: 'supply' | 'safe') => {
      const ticket = { ...session(), locationId, seed }
      const raid = createRaid(ticket)
      raid.enemies = []
      raid.containers = [{ id: 1, x: raid.player.x + .8, z: raid.player.z, opened: false, rare: kind === 'safe', kind }]
      let lootEvent: Extract<(typeof raid.events)[number], { type: 'loot' }> | undefined
      for (let i = 0; i < 12; i++) {
        stepRaid(raid, { ...idle, search: true }, .1)
        const found = raid.events.find(event => event.type === 'loot')
        if (found) lootEvent = found
      }
      const resources = Object.values(raid.loot.resources).reduce((sum, amount) => sum + (amount ?? 0), 0)
      return { raid, lootEvent: lootEvent!, resources, credits: raid.loot.credits }
    }

    let lowResSum = 0, lowCreditSum = 0, highResSum = 0, highCreditSum = 0, safeResSum = 0, safeCreditSum = 0
    let minRes = Infinity, maxRes = 0, minCredits = Infinity, maxCredits = 0
    let pureSupplyBoxes = 0, rareSupplyBursts = 0, dualGearBoxes = 0, doubleAidBoxes = 0
    const seenResources = new Set<string>()
    const seenAmmoTypes = new Set<string>()

    for (let seed = 1; seed <= 240; seed++) {
      const low = openSingle('residential', seed, 'supply')
      lowResSum += low.resources
      lowCreditSum += low.credits
      minRes = Math.min(minRes, low.resources)
      maxRes = Math.max(maxRes, low.resources)
      minCredits = Math.min(minCredits, low.credits)
      maxCredits = Math.max(maxCredits, low.credits)
      if (low.credits === 0) pureSupplyBoxes++
      if (low.lootEvent.rare) rareSupplyBursts++
      const lowAmmoCount = AMMO_IDS.reduce((sum, id) => sum + (low.raid.loot.equipment[id] ?? 0), 0)
      for (const id of AMMO_IDS) if (low.raid.loot.equipment[id]) seenAmmoTypes.add(id)
      if (lowAmmoCount > 0 && (low.raid.loot.equipment.firstAid ?? 0) > 0) dualGearBoxes++
      if ((low.raid.loot.equipment.firstAid ?? 0) >= 2) doubleAidBoxes++
      for (const key of Object.keys(low.raid.loot.resources)) seenResources.add(key)

      const high = openSingle('powerPlant', seed, 'supply')
      highResSum += high.resources
      highCreditSum += high.credits

      const safe = openSingle('powerPlant', seed, 'safe')
      safeResSum += safe.resources
      safeCreditSum += safe.credits
      if ((safe.raid.loot.equipment.firstAid ?? 0) >= 2) doubleAidBoxes++
    }

    // Wide variety & randomness inside regular chests (including all 3 weapon-specific magazines)
    expect(seenResources).toEqual(new Set(['food', 'water', 'fuel', 'materials', 'medicine']))
    expect(seenAmmoTypes).toEqual(new Set(AMMO_IDS))
    expect(minRes).toBeLessThanOrEqual(2)
    expect(maxRes).toBeGreaterThanOrEqual(10)
    expect(minCredits).toBe(0)
    expect(maxCredits).toBeGreaterThanOrEqual(80)
    expect(pureSupplyBoxes).toBeGreaterThan(0)
    expect(rareSupplyBursts).toBeGreaterThan(0)
    expect(dualGearBoxes).toBeGreaterThan(0)
    expect(doubleAidBoxes).toBeGreaterThan(0)

    // Raised average rewards scaling by danger and container tier
    expect(lowResSum / 240).toBeGreaterThan(3.5)
    expect(lowCreditSum / 240).toBeGreaterThan(22)
    expect(highResSum / 240).toBeGreaterThan(lowResSum / 240)
    expect(highCreditSum / 240).toBeGreaterThan(lowCreditSum / 240)
    expect(safeResSum / 240).toBeGreaterThan(highResSum / 240 * 1.5)
    expect(safeCreditSum / 240).toBeGreaterThan(highCreditSum / 240 * 2)

    // Even when a regular supply crate hits a rare jackpot burst, it must not trigger the safe alarm
    const alarmCheck = createRaid({ ...session(), locationId: 'residential', seed: 1 })
    let triggered = false
    for (let seed = 1; seed <= 120 && !triggered; seed++) {
      const check = createRaid({ ...session(), locationId: 'residential', seed })
      check.containers = [{ id: 5, x: check.player.x + .8, z: check.player.z, opened: false, rare: false, kind: 'supply' }]
      for (let i = 0; i < 12; i++) {
        stepRaid(check, { ...idle, search: true }, .1)
        if (check.events.some(event => event.type === 'loot' && event.rare)) {
          triggered = true
          expect(check.reinforcementsSpawned).toBe(0)
          expect(check.events.some(event => event.type === 'alarm')).toBe(false)
        }
      }
    }
    expect(alarmCheck.enemies.length).toBeGreaterThan(0)
    expect(triggered).toBe(true)
  })

  it('turns defeated enemies into searchable corpses with danger-scaled loot, raider magazines, and one-time looting', () => {
    const low = createRaid({ ...session(), locationId: 'residential', seed: 12 })
    const high = createRaid({ ...session(), locationId: 'powerPlant', seed: 12 })
    low.obstacles = high.obstacles = []
    low.barrels = high.barrels = []
    low.containers = high.containers = []
    const lowBear = enemy({ kind: 'bear', x: 3.1, hp: 10, maxHp: 10 })
    const highBear = enemy({ kind: 'bear', x: 3.1, hp: 10, maxHp: 10, elite: true })
    low.enemies = [lowBear]
    high.enemies = [highBear]

    // Defeating an enemy does not instantly grant loot; the body becomes searchable
    stepRaid(low, { ...idle, attack: true }, .016)
    stepRaid(high, { ...idle, attack: true }, .016)
    expect(lowBear.hp).toBe(0)
    expect(lowBear.looted).toBe(false)
    expect(low.loot.credits).toBe(0)
    expect(high.loot.credits).toBe(0)
    expect(nearbyCorpse(low)?.id).toBe(lowBear.id)
    expect(nearbySearchTarget(low)).toMatchObject({ kind: 'corpse', id: lowBear.id })

    // Partial search interrupted resets progress without marking the corpse looted
    for (let i = 0; i < 4; i++) stepRaid(low, { ...idle, search: true }, .1)
    expect(lowBear.looted).toBe(false)
    expect(low.searchProgress).toBeGreaterThan(0)
    stepRaid(low, idle, .1)
    expect(low.searchProgress).toBe(0)
    expect(low.corpsesLooted).toBe(0)

    // Completing the hold loots the corpse once and yields danger/elite scaled loot + food
    const steps = Math.ceil(CORPSE_SEARCH_DURATION / .1) + 1
    for (let i = 0; i < steps; i++) {
      stepRaid(low, { ...idle, search: true }, .1)
      stepRaid(high, { ...idle, search: true }, .1)
    }
    expect(lowBear.looted).toBe(true)
    expect(highBear.looted).toBe(true)
    expect(low.corpsesLooted).toBe(1)
    expect(high.corpsesLooted).toBe(1)
    expect(raidResult(low).corpsesLooted).toBe(1)
    expect(low.searched).toBe(0)
    expect(low.loot.credits).toBeGreaterThanOrEqual(36)
    expect(high.loot.credits).toBeGreaterThan(low.loot.credits)
    expect(low.loot.resources.food).toBeGreaterThanOrEqual(2)
    expect(nearbyCorpse(low)).toBeUndefined()

    // Holding search again cannot double-loot the corpse
    const snapshot = structuredClone(low.loot)
    for (let i = 0; i < 12; i++) stepRaid(low, { ...idle, search: true }, .1)
    expect(low.loot).toEqual(snapshot)

    // Searching defeated raiders yields matching weapon magazines and supplies
    let droppedRifleMags = 0
    for (let seed = 1; seed <= 20; seed++) {
      const raid = createRaid({ ...session(), locationId: 'powerPlant', seed })
      raid.obstacles = []
      raid.barrels = []
      raid.containers = []
      raid.enemies = [enemy({ kind: 'raider', x: 3.1, hp: 10, maxHp: 10, elite: true, loadout: { weapon: 'rifle', axe: true, ammo: 10 } })]
      stepRaid(raid, { ...idle, attack: true }, .016)
      expect(raid.loot.equipment.rifleAmmo ?? 0).toBe(0)
      for (let i = 0; i < steps; i++) stepRaid(raid, { ...idle, search: true }, .1)
      droppedRifleMags += raid.loot.equipment.rifleAmmo ?? 0
    }
    expect(droppedRifleMags).toBeGreaterThanOrEqual(20)
  })

  it('picks the closer target when both a container and a defeated enemy are within search range', () => {
    const raid = createRaid(session())
    raid.obstacles = []
    raid.barrels = []
    const corpse = enemy({ id: 70, kind: 'wolf', x: EXTRACTION_POINT.x + .6, z: EXTRACTION_POINT.z, hp: 0, maxHp: 48, looted: false })
    raid.enemies = [corpse]
    raid.containers = [{ id: 80, x: EXTRACTION_POINT.x + 1.2, z: EXTRACTION_POINT.z, opened: false, rare: false, kind: 'supply' }]

    expect(nearbySearchTarget(raid)).toMatchObject({ kind: 'corpse', id: 70 })
    const steps = Math.ceil(CORPSE_SEARCH_DURATION / .1) + 1
    for (let i = 0; i < steps; i++) stepRaid(raid, { ...idle, search: true }, .1)
    expect(corpse.looted).toBe(true)
    expect(raid.corpsesLooted).toBe(1)
    expect(raid.containers[0]?.opened).toBe(false)

    // Next nearby search target smoothly switches to the container
    expect(nearbySearchTarget(raid)).toMatchObject({ kind: 'container', id: 80 })
    for (let i = 0; i < 12; i++) stepRaid(raid, { ...idle, search: true }, .1)
    expect(raid.containers[0]?.opened).toBe(true)
    expect(raid.searched).toBe(1)
  })

  it('immediately loads matching ammo looted from a container into an empty firearm and settles without duplication', () => {
    const findShotgunAmmoSeed = () => {
      for (let seed = 1; seed <= 80; seed++) {
        const game = playing()
        game.seed = seed
        const ticket = beginManualExpedition(game, 'powerPlant', { weapon: 'shotgun', magazines: 0, firstAid: 0, companionId: null }).session!
        const raid = createRaid(ticket)
        raid.enemies = []
        raid.obstacles = []
        raid.barrels = []
        raid.containers = [{ id: 1, x: raid.player.x + .8, z: raid.player.z, opened: false, rare: false, kind: 'military' }]
        let lootEvent: Extract<(typeof raid.events)[number], { type: 'loot' }> | undefined
        let switched = false
        for (let i = 0; i < 12; i++) {
          stepRaid(raid, { ...idle, search: true }, .1)
          const found = raid.events.find(event => event.type === 'loot')
          if (found) lootEvent = found
          if (raid.events.some(event => event.type === 'weaponSwitch' && event.weapon === 'shotgun')) switched = true
        }
        if ((raid.loot.equipment.shotgunAmmo ?? 0) === 1) return { game, ticket, raid, lootEvent: lootEvent!, switched }
      }
      throw new Error('Could not find seed dropping 1 shotgun magazine')
    }

    const { game, ticket, raid, lootEvent, switched } = findShotgunAmmoSeed()
    const stockAfterDeparture = game.equipment.shotgunAmmo
    expect(switched).toBe(true)
    expect(raid.activeWeapon).toBe('shotgun')
    expect(raid.ammo).toBe(FIREARMS.shotgun.magSize)
    expect(raid.magAmmo).toBe(FIREARMS.shotgun.magSize)
    expect(lootEvent.items.find(item => item.icon === 'shotgunAmmo')?.usable).toBe(true)

    // Immediately fire a round from the looted magazine
    const target = enemy({ kind: 'raider', x: 6, z: EXTRACTION_POINT.z, hp: 100, maxHp: 100 })
    raid.enemies = [target]
    stepRaid(raid, { ...idle, fire: true, aimAngle: 0 }, .016)
    expect(raid.events.some(event => event.type === 'shot' && event.weapon === 'shotgun')).toBe(true)
    expect(target.hp).toBeLessThan(100)
    expect(raid.ammo).toBe(FIREARMS.shotgun.magSize - 1)
    expect(raid.magAmmo).toBe(FIREARMS.shotgun.magSize - 1)
    expect(raid.loot.equipment.shotgunAmmo).toBeUndefined()

    // Extracting with only a partial looted magazine left must not duplicate a full magazine into storage
    raid.status = 'extracted'
    const settlement = settleManualExpedition(game, ticket, raidResult(raid))
    expect(settlement.stored.equipment.shotgunAmmo).toBeUndefined()
    expect(game.equipment.shotgunAmmo).toBe(stockAfterDeparture)
    expect(game.equipment.shotgun).toBe(1)
  })

  it('rearms a depleted rifle from a looted raider corpse while leaving non-matching ammo in the bag only', () => {
    const game = playing()
    game.equipment.rifle = 1
    game.equipment.axe = 1
    const ticket = beginManualExpedition(game, 'powerPlant', { weapon: 'rifle', axe: true, magazines: 1, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)
    raid.obstacles = []
    raid.barrels = []
    raid.containers = []
    raid.enemies = []

    // Spend all 5 carried rifle rounds so the player falls back to the axe
    for (let i = 0; i < FIREARMS.rifle.magSize; i++) {
      raid.player.cooldown = 0
      stepRaid(raid, { ...idle, fire: true, aimAngle: 0 }, .016)
    }
    expect(raid.ammo).toBe(0)
    expect(raid.activeWeapon).toBe('axe')

    // Loot a downed elite rifle raider (guaranteed rifleAmmo drop)
    const corpse = enemy({ id: 50, kind: 'raider', x: raid.player.x + .8, z: raid.player.z, hp: 0, maxHp: 100, elite: true, looted: false, loadout: { weapon: 'rifle', axe: true, ammo: 10 } })
    raid.enemies = [corpse]
    const steps = Math.ceil(CORPSE_SEARCH_DURATION / .1) + 1
    for (let i = 0; i < steps; i++) stepRaid(raid, { ...idle, search: true }, .1)
    const lootedMags = raid.loot.equipment.rifleAmmo ?? 0
    expect(lootedMags).toBeGreaterThanOrEqual(1)
    expect(raid.activeWeapon).toBe('rifle')
    expect(raid.ammo).toBe(lootedMags * FIREARMS.rifle.magSize)
    expect(raid.magAmmo).toBe(FIREARMS.rifle.magSize)

    // Immediately shoot with the looted rifle ammo
    const target = enemy({ id: 51, x: 9, z: EXTRACTION_POINT.z, hp: 100, maxHp: 100 })
    raid.enemies = [target]
    raid.player.cooldown = 0
    stepRaid(raid, { ...idle, fire: true, aimAngle: 0 }, .016)
    expect(target.hp).toBe(100 - FIREARMS.rifle.pellets[0].damage)
    expect(raid.ammo).toBe(lootedMags * FIREARMS.rifle.magSize - 1)
    expect(raid.loot.equipment.rifleAmmo ?? 0).toBe(lootedMags - 1)

    // Non-matching caliber picked up by a shotgun carrier stays in bag only and does not arm the shotgun
    const mismatchGame = playing()
    const mismatchTicket = beginManualExpedition(mismatchGame, 'powerPlant', { weapon: 'shotgun', magazines: 0, firstAid: 0, companionId: null }).session!
    const mismatchRaid = createRaid(mismatchTicket)
    mismatchRaid.obstacles = []
    mismatchRaid.barrels = []
    mismatchRaid.containers = []
    mismatchRaid.enemies = [enemy({ id: 52, kind: 'raider', x: mismatchRaid.player.x + .8, z: mismatchRaid.player.z, hp: 0, maxHp: 100, elite: true, looted: false, loadout: { weapon: 'rifle', axe: true, ammo: 10 } })]
    let mismatchLoot: Extract<(typeof mismatchRaid.events)[number], { type: 'loot' }> | undefined
    for (let i = 0; i < steps; i++) {
      stepRaid(mismatchRaid, { ...idle, search: true }, .1)
      const found = mismatchRaid.events.find(event => event.type === 'loot')
      if (found) mismatchLoot = found
    }
    expect(mismatchRaid.ammo).toBe(0)
    expect(mismatchRaid.activeWeapon).toBe('unarmed')
    expect(mismatchRaid.loot.equipment.rifleAmmo).toBeGreaterThanOrEqual(1)
    expect(mismatchLoot?.items.find(item => item.icon === 'rifleAmmo')?.usable).toBeUndefined()

    // Intentionally holding melee while still having ammo adds looted matching rounds to reserve without forcing a weapon swap
    const meleeHoldGame = playing()
    meleeHoldGame.equipment.rifle = 1
    meleeHoldGame.equipment.axe = 1
    const meleeHoldTicket = beginManualExpedition(meleeHoldGame, 'powerPlant', { weapon: 'rifle', axe: true, magazines: 1, firstAid: 0, companionId: null }).session!
    const meleeHoldRaid = createRaid(meleeHoldTicket)
    meleeHoldRaid.obstacles = []
    meleeHoldRaid.barrels = []
    meleeHoldRaid.containers = []
    stepRaid(meleeHoldRaid, { ...idle, switchWeapon: true }, .016)
    expect(meleeHoldRaid.activeWeapon).toBe('axe')
    meleeHoldRaid.enemies = [enemy({ id: 53, kind: 'raider', x: meleeHoldRaid.player.x + .8, z: meleeHoldRaid.player.z, hp: 0, maxHp: 100, elite: true, looted: false, loadout: { weapon: 'rifle', axe: true, ammo: 10 } })]
    for (let i = 0; i < steps; i++) stepRaid(meleeHoldRaid, { ...idle, search: true }, .1)
    expect(meleeHoldRaid.activeWeapon).toBe('axe')
    expect(meleeHoldRaid.ammo).toBeGreaterThanOrEqual(FIREARMS.rifle.magSize * 2)
  })

  it('preserves full magazines without split-rounding loss and protects carried supplies when warehouse is full', () => {
    // Part 1: Shoot 1 carried round, loot 1 matching mag, reload, shoot 1 more (16 rounds left = 2 full mags)
    const game = playing()
    const startMags = game.equipment.shotgunAmmo
    const ticket = beginManualExpedition(game, 'powerPlant', { weapon: 'shotgun', magazines: 2, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)
    raid.obstacles = []
    raid.barrels = []
    raid.containers = []
    raid.enemies = []

    stepRaid(raid, { ...idle, fire: true, aimAngle: 0 }, .016)
    expect(raid.ammo).toBe(11)
    expect(raid.magAmmo).toBe(5)

    // Loot 1 shotgun mag from a downed shotgun raider (ensure exactly 1 mag)
    const corpse = enemy({ id: 60, kind: 'raider', x: raid.player.x + .8, z: raid.player.z, hp: 0, maxHp: 84, elite: false, looted: false, loadout: { weapon: 'shotgun', axe: true, ammo: 6 } })
    let foundShotgunCorpse = false
    for (let seed = 1; seed <= 40; seed++) {
      const probe = createRaid({ ...ticket, seed })
      probe.obstacles = []
      probe.barrels = []
      probe.containers = []
      probe.enemies = []
      stepRaid(probe, { ...idle, fire: true, aimAngle: 0 }, .016)
      probe.enemies = [{ ...corpse, looted: false }]
      const steps = Math.ceil(CORPSE_SEARCH_DURATION / .1) + 1
      for (let i = 0; i < steps; i++) stepRaid(probe, { ...idle, search: true }, .1)
      if ((probe.loot.equipment.shotgunAmmo ?? 0) === 1) {
        foundShotgunCorpse = true
        expect(probe.ammo).toBe(17)
        expect(probe.magAmmo).toBe(5)
        // Tactical reload pulls from the looted reserve right away
        stepRaid(probe, { ...idle, reload: true }, .016)
        expect(probe.reloadTimer).toBeGreaterThan(0)
        stepRaid(probe, idle, FIREARMS.shotgun.reloadTime)
        expect(probe.magAmmo).toBe(6)
        expect(probe.ammo).toBe(17)
        // Fire 1 more round -> 16 total rounds = 2 full mags, zero rounding loss
        probe.player.cooldown = 0
        stepRaid(probe, { ...idle, fire: true, aimAngle: 0 }, .016)
        expect(probe.ammo).toBe(16)
        probe.status = 'extracted'
        const settlement = settleManualExpedition(game, ticket, raidResult(probe))
        expect(settlement.stored.equipment.shotgunAmmo).toBe(1)
        expect(game.equipment.shotgunAmmo).toBe(startMags) // 1 carried returned + 1 looted stored = 2
        break
      }
    }
    expect(foundShotgunCorpse).toBe(true)

    // Part 2: Loot before consuming -> carried supplies stay protected even if storage is completely full
    for (let seed = 1; seed <= 80; seed++) {
      const fullGame = playing()
      fullGame.seed = seed
      fullGame.resources.food += storageCapacity(fullGame) - storageUsed(fullGame)
      expect(storageUsed(fullGame)).toBe(storageCapacity(fullGame))
      const beforeShotgunAmmo = fullGame.equipment.shotgunAmmo
      const beforeAid = fullGame.equipment.firstAid
      const fullTicket = beginManualExpedition(fullGame, 'hospital', { weapon: 'shotgun', magazines: 2, firstAid: 1, companionId: null }).session!
      const fullRaid = createRaid(fullTicket)
      fullRaid.enemies = []
      fullRaid.obstacles = []
      fullRaid.barrels = []
      fullRaid.containers = [{ id: 1, x: fullRaid.player.x + .8, z: fullRaid.player.z, opened: false, rare: true, kind: 'safe' }]
      for (let i = 0; i < 12; i++) stepRaid(fullRaid, { ...idle, search: true }, .1)
      if ((fullRaid.loot.equipment.shotgunAmmo ?? 0) === 1 && (fullRaid.loot.equipment.firstAid ?? 0) === 1) {
        expect(fullRaid.ammo).toBe(18)
        expect(fullRaid.firstAid).toBe(2)
        fullRaid.player.hp = 50
        stepRaid(fullRaid, { ...idle, fire: true, aimAngle: 0, heal: true }, .016)
        expect(fullRaid.ammo).toBe(17)
        expect(fullRaid.firstAid).toBe(1)
        expect(fullRaid.player.hp).toBe(88)
        expect(fullRaid.loot.equipment.shotgunAmmo).toBeUndefined()
        expect(fullRaid.loot.equipment.firstAid).toBeUndefined()
        fullRaid.status = 'extracted'
        settleManualExpedition(fullGame, fullTicket, raidResult(fullRaid))
        expect(fullGame.equipment.shotgunAmmo).toBe(beforeShotgunAmmo)
        expect(fullGame.equipment.firstAid).toBe(beforeAid)
        return
      }
    }
    throw new Error('Could not find safe seed dropping both 1 shotgunAmmo and 1 firstAid')
  })

  it('lets looted first aid kits heal immediately for melee and firearm raids and updates bag and settlement counts', () => {
    let testedSingle = false
    let testedDouble = false
    for (let seed = 1; seed <= 120 && (!testedSingle || !testedDouble); seed++) {
      const game = playing()
      game.seed = seed
      const startAid = game.equipment.firstAid
      const ticket = beginManualExpedition(game, 'hospital', { weapon: 'melee', magazines: 0, firstAid: 0, companionId: null }).session!
      const raid = createRaid(ticket)
      raid.enemies = []
      raid.obstacles = []
      raid.barrels = []
      raid.containers = [{ id: 1, x: raid.player.x + .8, z: raid.player.z, opened: false, rare: false, kind: 'medical' }]
      let lootEvent: Extract<(typeof raid.events)[number], { type: 'loot' }> | undefined
      for (let i = 0; i < 12; i++) {
        stepRaid(raid, { ...idle, search: true }, .1)
        const found = raid.events.find(event => event.type === 'loot')
        if (found) lootEvent = found
      }
      const droppedAid = raid.loot.equipment.firstAid ?? 0
      if (droppedAid === 1 && !testedSingle) {
        testedSingle = true
        expect(raid.firstAid).toBe(1)
        expect(lootEvent?.items.find(item => item.icon === 'firstAid')?.usable).toBe(true)
        raid.player.hp = 40
        stepRaid(raid, { ...idle, heal: true }, .016)
        expect(raid.player.hp).toBe(78)
        expect(raid.firstAid).toBe(0)
        expect(raid.loot.equipment.firstAid).toBeUndefined()
        // Used medkit is neither duplicated on extraction nor counted as lost loot
        raid.status = 'extracted'
        const settlement = settleManualExpedition(game, ticket, raidResult(raid))
        expect(settlement.stored.equipment.firstAid).toBeUndefined()
        expect(game.equipment.firstAid).toBe(startAid)
      } else if (droppedAid === 2 && !testedDouble) {
        testedDouble = true
        expect(raid.firstAid).toBe(2)
        raid.player.hp = 40
        stepRaid(raid, { ...idle, heal: true }, .016)
        expect(raid.player.hp).toBe(78)
        expect(raid.firstAid).toBe(1)
        expect(raid.loot.equipment.firstAid).toBe(1)
        raid.status = 'extracted'
        const settlement = settleManualExpedition(game, ticket, raidResult(raid))
        expect(settlement.stored.equipment.firstAid).toBe(1)
        expect(game.equipment.firstAid).toBe(startAid + 1)
      }
    }
    expect(testedSingle).toBe(true)
    expect(testedDouble).toBe(true)

    // Failed extraction after using a corpse-looted first aid kit does not include the consumed kit in leftBehind
    let testedCorpseAid = false
    for (let seed = 1; seed <= 60; seed++) {
      const game = playing()
      game.seed = seed
      const ticket = beginManualExpedition(game, 'hospital', { weapon: 'melee', magazines: 0, firstAid: 0, companionId: null }).session!
      const raid = createRaid(ticket)
      raid.obstacles = []
      raid.barrels = []
      raid.containers = []
      raid.enemies = [enemy({ id: 75, kind: 'raider', x: raid.player.x + .8, z: raid.player.z, hp: 0, maxHp: 100, elite: true, looted: false, loadout: { weapon: 'pistol', axe: true, ammo: 10 } })]
      const steps = Math.ceil(CORPSE_SEARCH_DURATION / .1) + 1
      for (let i = 0; i < steps; i++) stepRaid(raid, { ...idle, search: true }, .1)
      if ((raid.loot.equipment.firstAid ?? 0) === 1) {
        testedCorpseAid = true
        expect(raid.firstAid).toBe(1)
        const bagBeforeHeal = Object.values(raid.loot.resources).reduce((s, n) => s + (n ?? 0), 0)
          + Object.values(raid.loot.equipment).reduce((s, n) => s + (n ?? 0), 0)
        raid.player.hp = 50
        stepRaid(raid, { ...idle, heal: true }, .016)
        expect(raid.player.hp).toBe(88)
        expect(raid.firstAid).toBe(0)
        expect(raid.loot.equipment.firstAid).toBeUndefined()
        raid.status = 'defeated'
        const settlement = settleManualExpedition(game, ticket, raidResult(raid))
        expect(settlement.leftBehind).toBe(bagBeforeHeal - 1)
        break
      }
    }
    expect(testedCorpseAid).toBe(true)
  })
})
