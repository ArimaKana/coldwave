import { describe, expect, it } from 'vitest'
import { buyEquipment, createGame, storageUsed } from './engine'
import { beginManualExpedition, RAID_WHEELBOT_HEALTH, settleManualExpedition, type RaidResult } from './extraction'
import { createRaid, EXTRACTION_POINT, raidResult, stepRaid, WHEELBOT_DAMAGE, type RaidEnemy, type RaidInput } from './raid'
import { isPointVisible } from './raidFog'
import { parseSave, serializeSave } from './persistence'

function playing(day = 8) {
  const state = createGame()
  Object.assign(state, { day, started: true, seed: 11, health: 100, credits: 5000 })
  return state
}

function raidOutcome(outcome: RaidResult['outcome'], overrides: Partial<RaidResult> = {}): RaidResult {
  return { outcome, health: 100, ammo: 0, firstAid: 0, loot: { resources: {}, equipment: {}, credits: 0 }, kills: 0, searched: 0, elapsed: 25, ...overrides }
}

const idle: RaidInput = { moveX: 0, moveZ: 0, fire: false, attack: false, search: false, extract: false, heal: false }

function enemy(overrides: Partial<RaidEnemy> = {}): RaidEnemy {
  return {
    id: 77, x: 8, z: EXTRACTION_POINT.z, angle: Math.PI, hp: 100, maxHp: 100, cooldown: 10, kind: 'wolf', speed: 0, damage: 10,
    sightRange: 0, hearingRange: 0, wander: 10, wanderAngle: 0, aiState: 'patrol', alertLevel: 'none', ...overrides,
  }
}

describe('drone and wheeled-legged robot equipment', () => {
  it.each([
    ['drone', 1, 680],
    ['drone', 8, 1020],
    ['wheelbot', 1, 860],
    ['wheelbot', 8, 1290],
  ] as const)('buys a single %s with seasonal pricing on day %i and persists it cleanly', (id, day, price) => {
    const state = playing(day)
    const creditsBefore = state.credits
    const usedBefore = storageUsed(state)

    expect(buyEquipment(state, id).ok).toBe(true)
    expect(state.equipment[id]).toBe(1)
    expect(state.credits).toBe(creditsBefore - price)
    expect(storageUsed(state)).toBe(usedBefore + 1)
    expect(buyEquipment(state, id).ok).toBe(false)

    const restored = parseSave(serializeSave(state))!
    expect(restored.equipment[id]).toBe(1)
  })

  it.each(['extracted', 'timeout', 'defeated', 'abandoned'] as const)('requires ownership, deducts on departure, and settles drone & wheelbot on %s', outcome => {
    const state = playing(8)
    const loadout = { weapon: 'melee' as const, drone: true, wheelbot: true, magazines: 0, firstAid: 0, companionId: null }
    expect(beginManualExpedition(state, 'supermarket', loadout).ok).toBe(false)

    expect(buyEquipment(state, 'drone').ok).toBe(true)
    expect(beginManualExpedition(state, 'supermarket', loadout).ok).toBe(false)

    expect(buyEquipment(state, 'wheelbot').ok).toBe(true)
    const departure = beginManualExpedition(state, 'supermarket', loadout)
    expect(departure.ok).toBe(true)
    expect(state.equipment.drone).toBe(0)
    expect(state.equipment.wheelbot).toBe(0)
    expect(state.logs[0]?.text).toContain('侦察无人机')
    expect(state.logs[0]?.text).toContain('轮足机器人')

    settleManualExpedition(state, departure.session!, raidOutcome(outcome))
    expect(state.equipment.drone).toBe(outcome === 'extracted' ? 1 : 0)
    expect(state.equipment.wheelbot).toBe(outcome === 'extracted' ? 1 : 0)
  })

  it('deploys the recon drone to pierce tall cover fog of war and provide aerial pulse fire support', () => {
    const state = playing(8)
    state.equipment.drone = 1
    const ticket = beginManualExpedition(state, 'supermarket', { weapon: 'melee', drone: true, magazines: 0, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)
    expect(raid.drone).not.toBeNull()
    expect(raid.wheelbot).toBeNull()

    // Put a tall wall directly in front of the player; player ground sight is blocked behind it,
    // while the aerial drone reveals right over the wall!
    raid.obstacles = [{ x: 5.5, z: EXTRACTION_POINT.z, w: 1, d: 8, h: 3, kind: 'wall' }]
    raid.barrels = []
    const behindWall = enemy({ x: 9.5, z: EXTRACTION_POINT.z, hp: 50, maxHp: 50 })
    raid.enemies = [behindWall]

    // Step forward a moment so the drone scouts ahead and fires
    for (let i = 0; i < 12; i++) stepRaid(raid, idle, .05)

    expect(isPointVisible(raid.fog, behindWall.x, behindWall.z)).toBe(true)
    expect(behindWall.hp).toBeLessThan(50)

    // Verify drone emits a supportShot event when cooldown is ready
    raid.drone!.cooldown = 0
    stepRaid(raid, idle, .05)
    expect(raid.events.some(event => event.type === 'supportShot' && event.kind === 'drone')).toBe(true)
    expect(raid.events.some(event => event.type === 'hit' && event.target === 'enemy' && event.source === 'drone')).toBe(true)
  })

  it('deploys the wheeled-legged robot for ground vision, heavy autocannon fire support, and armor disable behavior', () => {
    const state = playing(8)
    state.equipment.wheelbot = 1
    const ticket = beginManualExpedition(state, 'park', { weapon: 'melee', wheelbot: true, magazines: 0, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)
    expect(raid.wheelbot).toMatchObject({ hp: RAID_WHEELBOT_HEALTH, maxHp: RAID_WHEELBOT_HEALTH })
    expect(raid.drone).toBeNull()

    raid.obstacles = []
    raid.barrels = []
    raid.containers = []
    const target = enemy({ x: 8.5, z: EXTRACTION_POINT.z, hp: 120, maxHp: 120 })
    raid.enemies = [target]

    // Wheelbot expands ground vision and opens fire with its twin autocannon
    raid.wheelbot!.cooldown = 0
    stepRaid(raid, idle, .05)
    expect(raid.events.some(event => event.type === 'supportShot' && event.kind === 'wheelbot')).toBe(true)
    expect(raid.events.some(event => event.type === 'hit' && event.target === 'enemy' && event.source === 'wheelbot' && event.damage === WHEELBOT_DAMAGE)).toBe(true)
    expect(target.hp).toBe(120 - WHEELBOT_DAMAGE)
    expect(RAID_WHEELBOT_HEALTH).toBe(50)
    expect(WHEELBOT_DAMAGE).toBe(12)

    // Wheelbot reveals distant fog around its position
    raid.wheelbot!.x = 24
    raid.wheelbot!.z = 24
    stepRaid(raid, idle, .05)
    expect(isPointVisible(raid.fog, 24, 24)).toBe(true)

    // Enemy projectile can hit and disable the wheelbot, stopping its vision and fire
    raid.wheelbot!.hurtCooldown = 0
    raid.wheelbot!.hp = 10
    raid.projectiles = [{ id: 500, x: 25.5, z: 24, angle: Math.PI, speed: 12, damage: 20, rangeLeft: 6 }]
    stepRaid(raid, idle, .2)
    expect(raid.wheelbot!.hp).toBe(0)
    expect(raid.events.some(event => event.type === 'hit' && event.target === 'wheelbot' && event.killed === true)).toBe(true)
    expect(isPointVisible(raid.fog, 24, 24)).toBe(false)

    // Disabled wheelbot no longer fires
    raid.wheelbot!.cooldown = 0
    target.x = 26; target.z = 24
    const hpAfterDisable = target.hp
    stepRaid(raid, idle, .05)
    expect(target.hp).toBe(hpAfterDisable)

    // Scrapped wheelbot is reported in raidResult and is NOT returned even after successful extraction
    raid.status = 'extracted'
    const result = raidResult(raid)
    expect(result.wheelbotDestroyed).toBe(true)

    const settlement = settleManualExpedition(state, ticket, result)
    expect(settlement.wheelbotDestroyed).toBe(true)
    expect(settlement.message).toContain('轮足机器人已报废')
    expect(state.equipment.wheelbot).toBe(0)
    // Player must repurchase a new wheelbot
    expect(buyEquipment(state, 'wheelbot').ok).toBe(true)
    expect(state.equipment.wheelbot).toBe(1)
  })

  it('keeps the drone on extraction while scrapping a destroyed wheelbot so it must be repurchased', () => {
    const state = playing(8)
    expect(buyEquipment(state, 'drone').ok).toBe(true)
    expect(buyEquipment(state, 'wheelbot').ok).toBe(true)
    const loadout = { weapon: 'melee' as const, drone: true, wheelbot: true, magazines: 0, firstAid: 0, companionId: null }
    const departure = beginManualExpedition(state, 'supermarket', loadout)
    expect(departure.ok).toBe(true)

    const settlement = settleManualExpedition(state, departure.session!, raidOutcome('extracted', { wheelbotDestroyed: true }))
    expect(settlement.wheelbotDestroyed).toBe(true)
    expect(state.equipment.drone).toBe(1)
    expect(state.equipment.wheelbot).toBe(0)
    expect(state.logs[0]?.type).toBe('warning')
    expect(state.logs[0]?.text).toContain('轮足机器人已报废')

    // Cannot bring wheelbot again until repurchased
    expect(beginManualExpedition(state, 'supermarket', loadout).ok).toBe(false)
    expect(buyEquipment(state, 'wheelbot').ok).toBe(true)
    expect(state.equipment.wheelbot).toBe(1)
  })
})
