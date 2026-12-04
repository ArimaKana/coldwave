import { describe, expect, it } from 'vitest'
import { createGame } from './engine'
import { beginManualExpedition } from './extraction'
import { createRaid, EXTRACTION_POINT, RAID_WORLD_SIZE, stepRaid, type RaidEnemy, type RaidInput } from './raid'
import { createRaidFog, exploredRatio, isPointExplored, isPointVisible, updateRaidFog } from './raidFog'

function playing() {
  const state = createGame()
  Object.assign(state, { day: 8, started: true, seed: 7, health: 100 })
  Object.assign(state.equipment, { shotgun: 1, rifle: 1, shotgunAmmo: 3, rifleAmmo: 3, firstAid: 2 })
  return state
}

const idle: RaidInput = { moveX: 0, moveZ: 0, fire: false, attack: false, search: false, extract: false, heal: false }
function enemy(overrides: Partial<RaidEnemy> = {}): RaidEnemy {
  return {
    id: 99, x: 10, z: EXTRACTION_POINT.z, angle: 0, hp: 42, maxHp: 42, cooldown: 0, kind: 'wolf', speed: 0, damage: 8,
    sightRange: 0, hearingRange: 0, wander: 10, wanderAngle: 0, aiState: 'patrol', alertLevel: 'none', ...overrides,
  }
}

describe('raid fog of war', () => {
  it('starts with the extraction area revealed and distant corners shrouded', () => {
    const state = playing()
    const ticket = beginManualExpedition(state, 'supermarket', { weapon: 'shotgun', magazines: 1, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)

    expect(isPointVisible(raid.fog, EXTRACTION_POINT.x, EXTRACTION_POINT.z)).toBe(true)
    expect(isPointExplored(raid.fog, EXTRACTION_POINT.x, EXTRACTION_POINT.z)).toBe(true)
    expect(isPointVisible(raid.fog, RAID_WORLD_SIZE - 2, RAID_WORLD_SIZE - 2)).toBe(false)
    expect(isPointExplored(raid.fog, RAID_WORLD_SIZE - 2, RAID_WORLD_SIZE - 2)).toBe(false)
    expect(exploredRatio(raid.fog)).toBeGreaterThan(0.05)
    expect(exploredRatio(raid.fog)).toBeLessThan(0.5)
  })

  it('extends vision further along the forward facing cone than behind the player', () => {
    const fog = createRaidFog(RAID_WORLD_SIZE)
    updateRaidFog(fog, [], [{ x: 18, z: 18, radius: 6.5, coneRadius: 11.5, angle: 0 }])

    expect(isPointVisible(fog, 27.5, 18)).toBe(true)
    expect(isPointVisible(fog, 12.5, 18)).toBe(true)
    expect(isPointVisible(fog, 9.5, 18)).toBe(false)
    expect(isPointVisible(fog, 31, 18)).toBe(false)
  })

  it('blocks ground vision behind tall cover while keeping low props and aerial vision clear', () => {
    const fog = createRaidFog(RAID_WORLD_SIZE)
    const wall = { x: 15, z: 18, w: 1, d: 5, h: 2.2, kind: 'wall' }
    const bench = { x: 15, z: 18, w: 1, d: 5, h: .65, kind: 'bench' }

    updateRaidFog(fog, [wall], [{ x: 12, z: 18, radius: 6.5, coneRadius: 11.5, angle: 0 }])
    expect(isPointVisible(fog, 14.25, 18)).toBe(true)
    expect(isPointVisible(fog, 17.5, 18)).toBe(false)
    expect(isPointExplored(fog, 17.5, 18)).toBe(false)

    // Aerial source ignores ground cover
    updateRaidFog(fog, [wall], [{ x: 12, z: 18, radius: 8, ignoreCover: true }])
    expect(isPointVisible(fog, 17.5, 18)).toBe(true)
    expect(isPointExplored(fog, 17.5, 18)).toBe(true)

    // Low obstacle does not block ground sight
    const lowFog = createRaidFog(RAID_WORLD_SIZE)
    updateRaidFog(lowFog, [bench], [{ x: 12, z: 18, radius: 6.5, coneRadius: 11.5, angle: 0 }])
    expect(isPointVisible(lowFog, 17.5, 18)).toBe(true)
  })

  it('remembers explored areas as dimmed memory after moving away while updating live visibility', () => {
    const state = playing()
    const ticket = beginManualExpedition(state, 'park', { weapon: 'shotgun', magazines: 1, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)
    raid.obstacles = []
    raid.enemies = []

    expect(isPointVisible(raid.fog, EXTRACTION_POINT.x, EXTRACTION_POINT.z)).toBe(true)
    const beforeRatio = exploredRatio(raid.fog)

    raid.player.x = 24
    raid.player.z = 24
    stepRaid(raid, idle, .05)

    expect(isPointVisible(raid.fog, EXTRACTION_POINT.x, EXTRACTION_POINT.z)).toBe(false)
    expect(isPointExplored(raid.fog, EXTRACTION_POINT.x, EXTRACTION_POINT.z)).toBe(true)
    expect(isPointVisible(raid.fog, 24, 24)).toBe(true)
    expect(exploredRatio(raid.fog)).toBeGreaterThan(beforeRatio)
  })

  it('prevents aim assist from locking onto enemies concealed in fog of war', () => {
    const state = playing()
    const ticket = beginManualExpedition(state, 'park', { weapon: 'rifle', magazines: 2, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)
    raid.obstacles = []
    raid.barrels = []

    const distant = enemy({ x: 16, z: EXTRACTION_POINT.z, hp: 100, maxHp: 100 })
    raid.enemies = [distant]
    stepRaid(raid, { ...idle, aimAngle: 0, aimAssist: { mode: 'mouse' } }, .05)
    expect(isPointVisible(raid.fog, distant.x, distant.z)).toBe(false)
    expect(raid.assistedAim).toBeNull()

    // Moving closer brings the enemy into the forward sight cone and enables aim assist
    distant.x = 11
    stepRaid(raid, { ...idle, aimAngle: 0, aimAssist: { mode: 'mouse' } }, .05)
    expect(isPointVisible(raid.fog, distant.x, distant.z)).toBe(true)
    expect(raid.assistedAim?.enemyId).toBe(distant.id)
  })

  it('shares vision around a live companion and stops sharing if the companion falls', () => {
    const state = playing()
    const partner = { id: 'p1', name: '林雪', profession: 'scout' as const, joined: 8 }
    state.survivors = [partner]
    const ticket = beginManualExpedition(state, 'park', { weapon: 'shotgun', magazines: 1, firstAid: 0, companionId: partner.id }).session!
    const raid = createRaid(ticket, partner)
    raid.obstacles = []
    raid.enemies = []

    raid.companion!.x = 26
    raid.companion!.z = 26
    stepRaid(raid, idle, .05)
    expect(isPointVisible(raid.fog, 26, 26)).toBe(true)

    raid.companion!.hp = 0
    stepRaid(raid, idle, .05)
    expect(isPointVisible(raid.fog, 26, 26)).toBe(false)
    expect(isPointExplored(raid.fog, 26, 26)).toBe(true)
  })

  it('skips redundant fog recomputations when vision sources and obstacles are unchanged', () => {
    const state = playing()
    const ticket = beginManualExpedition(state, 'supermarket', { weapon: 'shotgun', magazines: 1, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)
    raid.enemies = []

    const initialVersion = raid.fog.version
    stepRaid(raid, idle, .016)
    expect(raid.fog.version).toBe(initialVersion)

    stepRaid(raid, { ...idle, moveX: 1 }, .05)
    expect(raid.fog.version).toBe(initialVersion + 1)

    const movedVersion = raid.fog.version
    raid.obstacles = []
    stepRaid(raid, idle, .016)
    expect(raid.fog.version).toBe(movedVersion + 1)
  })
})
