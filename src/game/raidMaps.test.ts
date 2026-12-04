import { describe, expect, it } from 'vitest'
import { createGame } from './engine'
import { beginManualExpedition, SURFACE_LOCATIONS } from './extraction'
import { blocked, createRaid, EXTRACTION_POINT, hasLineOfSight, RAID_WORLD_SIZE, stepRaid, type RaidEnemy, type RaidInput } from './raid'
import { createRaidMapLayout, raidZoneAt } from './raidMaps'
import { createRaidNavField, flowAngleFrom, isReachableInFlow, updateNavFlowField } from './raidNav'
import { exploredRatio } from './raidFog'

function playing() {
  const state = createGame()
  Object.assign(state, { day: 8, started: true, seed: 13, health: 100 })
  Object.assign(state.equipment, { shotgun: 1, shotgunAmmo: 3, firstAid: 2 })
  return state
}

const idle: RaidInput = { moveX: 0, moveZ: 0, fire: false, attack: false, search: false, extract: false, heal: false }

describe('Duckov-style explorable raid maps & flow-field navigation', () => {
  it.each(SURFACE_LOCATIONS)('builds a multi-zone, non-square, fully reachable explorable layout for $name', location => {
    const map = createRaidMapLayout(location.id)
    const state = playing()
    state.equipment.wheelbot = 1
    const companion = state.survivors[0]
    const ticket = beginManualExpedition(state, location.id, { weapon: 'shotgun', magazines: 2, firstAid: 1, companionId: companion?.id ?? null, wheelbot: true }).session!
    const raid = createRaid(ticket, companion)

    // Non-square sculpted outer bounds + distinct named rooms/zones + doorway passages
    expect(map.worldSize).toBe(RAID_WORLD_SIZE)
    expect(map.zones.length).toBeGreaterThanOrEqual(5)
    expect(map.doorways.length).toBeGreaterThanOrEqual(4)
    expect(map.obstacles.some(obs => obs.kind === 'ruin' || obs.kind === 'cliff' || obs.kind === 'building')).toBe(true)
    expect(raid.currentZoneName).toBe(raidZoneAt(map.zones, EXTRACTION_POINT.x, EXTRACTION_POINT.z)?.name)

    // Initial fog reveals the entry staging area while keeping the vast majority shrouded for exploration
    const initialExplored = exploredRatio(raid.fog)
    expect(initialExplored).toBeGreaterThan(0.05)
    expect(initialExplored).toBeLessThan(0.35)

    // Flood-fill BFS from EXTRACTION_POINT verifies every container, barrel, enemy spawn, and eastern edge is reachable
    const nav = createRaidNavField(RAID_WORLD_SIZE, raid.obstacles)
    updateNavFlowField(nav, raid.obstacles, EXTRACTION_POINT.x, EXTRACTION_POINT.z)

    expect(blocked(raid, EXTRACTION_POINT.x, EXTRACTION_POINT.z)).toBe(false)
    if (raid.companion) {
      expect(blocked(raid, raid.companion.x, raid.companion.z)).toBe(false)
      expect(isReachableInFlow(nav, raid.companion.x, raid.companion.z)).toBe(true)
    }
    if (raid.wheelbot) {
      expect(blocked(raid, raid.wheelbot.x, raid.wheelbot.z)).toBe(false)
      expect(isReachableInFlow(nav, raid.wheelbot.x, raid.wheelbot.z)).toBe(true)
    }
    expect(blocked(raid, RAID_WORLD_SIZE - 2, RAID_WORLD_SIZE / 2)).toBe(false)
    expect(isReachableInFlow(nav, RAID_WORLD_SIZE - 2, RAID_WORLD_SIZE / 2)).toBe(true)

    expect(raid.containers).toHaveLength(9)
    expect(raid.barrels).toHaveLength(4)
    for (const c of raid.containers) {
      expect(isReachableInFlow(nav, c.x, c.z)).toBe(true)
    }
    for (const b of raid.barrels) {
      expect(isReachableInFlow(nav, b.x, b.z)).toBe(true)
    }
    for (const enemy of raid.enemies) {
      expect(isReachableInFlow(nav, enemy.x, enemy.z)).toBe(true)
    }
    for (const [rx, rz] of map.reinforcements) {
      expect(isReachableInFlow(nav, rx, rz)).toBe(true)
    }
  })

  it('gives each of the seven locations its own distinct container layout and zone names', () => {
    const containerFingerprints = new Set<string>()
    const zoneNameSets = new Set<string>()
    for (const location of SURFACE_LOCATIONS) {
      const map = createRaidMapLayout(location.id)
      containerFingerprints.add(map.containers.map(c => `${c.x},${c.z}`).join('|'))
      zoneNameSets.add(map.zones.map(z => z.name).join('|'))
    }
    expect(containerFingerprints.size).toBe(7)
    expect(zoneNameSets.size).toBe(7)
  })

  it('lets chain-link fences block movement without blocking line of sight', () => {
    const state = playing()
    const ticket = beginManualExpedition(state, 'school', { weapon: 'shotgun', magazines: 1, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)
    const fence = raid.obstacles.find(obs => obs.kind === 'fence')!
    expect(fence).toBeDefined()
    expect(fence.blocksSight).toBe(false)
    expect(blocked(raid, fence.x, fence.z)).toBe(true)
    expect(hasLineOfSight({ obstacles: [fence] }, fence.x - 2, fence.z, fence.x + 2, fence.z)).toBe(true)
  })

  it('routes enemies around dividing room walls through doorways using the flow field', () => {
    const state = playing()
    const ticket = beginManualExpedition(state, 'hospital', { weapon: 'shotgun', magazines: 1, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)
    // Put a long vertical room wall with a doorway at z = 14 between player (x=10, z=24) and alerted wolf (x=18, z=24)
    raid.obstacles = [
      { x: 14, z: 6, w: .85, d: 12, h: 2.1, kind: 'wall' },
      { x: 14, z: 30, w: .85, d: 28, h: 2.1, kind: 'wall' },
    ]
    raid.containers = []
    raid.barrels = []
    raid.player.x = 10
    raid.player.z = 24
    const wolf: RaidEnemy = {
      id: 50, x: 18, z: 24, angle: Math.PI, hp: 52, maxHp: 52, cooldown: 10, kind: 'wolf',
      speed: 3.0, damage: 16, sightRange: 8, hearingRange: 8, wander: 10, wanderAngle: 0,
      aiState: 'chase', alertLevel: 'spotted', pursuitTimer: 15,
    }
    raid.enemies = [wolf]

    updateNavFlowField(raid.nav, raid.obstacles, raid.player.x, raid.player.z)
    const steer = flowAngleFrom(raid.nav, wolf.x, wolf.z)
    expect(steer).toBeDefined()
    // Should steer northward (-Z, sin < 0) toward the doorway at z = 14 instead of ramming straight west into the wall
    expect(Math.sin(steer!)).toBeLessThan(-0.3)

    // Over several steps the wolf should move toward the doorway and around the wall!
    for (let i = 0; i < 60; i++) stepRaid(raid, idle, .05)
    expect(wolf.z).toBeLessThan(20)
  })

  it('updates currentZoneName as the player moves between rooms and courtyards', () => {
    const state = playing()
    const ticket = beginManualExpedition(state, 'powerPlant', { weapon: 'shotgun', magazines: 1, firstAid: 0, companionId: null }).session!
    const raid = createRaid(ticket)
    raid.enemies = []
    expect(raid.currentZoneName).toBe('厂区西门检查站')

    raid.player.x = 24
    raid.player.z = 24
    stepRaid(raid, idle, .05)
    expect(raid.currentZoneName).toBe('主涡轮机大厅')

    raid.player.x = 40
    raid.player.z = 24
    stepRaid(raid, idle, .05)
    expect(raid.currentZoneName).toBe('高压主控室')
  })
})
