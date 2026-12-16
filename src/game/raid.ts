import { armorReduction } from './expeditions'
import type { Resource, Survivor } from './types'
import { AMMO_DEFS, AMMO_IDS, FIREARMS, firearmAmmo, isFirearm, type AmmoId, type FirearmId } from './firearms'
import { RAID_COMPANION_AMMO, RAID_COMPANION_HEALTH, RAID_WHEELBOT_HEALTH, meleeWeapon, surfaceLocation, weaponName, type ManualExpeditionSession, type MeleeWeapon, type RaidLoot, type RaidOutcome, type RaidResult, type RaidWeapon, type SurfaceLocation } from './extraction'
import {
  COMPANION_VISION_RADIUS, createRaidFog, DRONE_VISION_RADIUS, EXTRACTION_REVEAL_RADIUS, isPointVisible,
  PLAYER_VISION_CONE_RADIUS, PLAYER_VISION_RADIUS, revealExploredCircle, updateRaidFog,
  WHEELBOT_VISION_CONE_RADIUS, WHEELBOT_VISION_RADIUS,
  type RaidFogState, type RaidVisionSource,
} from './raidFog'
import {
  createRaidMapLayout, EXTRACTION_POINT, RAID_WORLD_SIZE, raidZoneAt,
  type RaidDoorway, type RaidFloorZone,
} from './raidMaps'
import { createRaidNavField, flowAngleFrom, updateNavFlowField, type RaidNavField } from './raidNav'

export { EXTRACTION_POINT, RAID_WORLD_SIZE, raidZoneAt, type RaidDoorway, type RaidFloorZone }
export const EXTRACTION_RADIUS = 1.65
export const RAID_SHOT_HEIGHT = .9
export const RAID_MUZZLE_OFFSET = .42
export const RAIDER_SHOT_RANGE = 10.5
export const MAX_SIMULTANEOUS_RAIDER_AIMS = 2

export type RaidContainerKind = 'supply' | 'medical' | 'military' | 'safe'
export type RaidEnemyAiState = 'patrol' | 'alert' | 'chase' | 'telegraph' | 'attack' | 'recover'
export type RaidTelegraphKind = 'lunge' | 'slam' | 'frost' | 'aim' | 'strike'
export const BOSS_NAME = '霜脊兽王'
export const BOSS_BOUNTY = { low: 200, medium: 280, high: 360 } as const
export interface RaidImpactZone { x: number; z: number; radius: number }

export interface RaidRect { x: number; z: number; w: number; d: number; h: number; kind: string; color?: string; blocksSight?: boolean }
type RaidPoint = { x: number; z: number }
export interface RaidActor {
  id: number
  x: number
  z: number
  angle: number
  hp: number
  maxHp: number
  cooldown: number
  vx?: number
  vz?: number
}
interface RaidTeamMember extends RaidActor {
  hurtCooldown: number
}
export interface RaidDrone {
  id: number
  x: number
  z: number
  angle: number
  vx: number
  vz: number
  cooldown: number
  scanPhase: number
}
export interface RaidWheelbot extends RaidTeamMember {
  turretAngle: number
  recoil: number
}
export interface RaidEnemy extends RaidActor {
  kind: 'wolf' | 'raider' | 'bear'
  speed: number
  damage: number
  sightRange: number
  hearingRange: number
  wander: number
  wanderAngle: number
  loadout?: { weapon: FirearmId; axe: true; ammo: number }
  elite?: boolean
  boss?: 'guard' | 'rage'
  frostZones?: RaidImpactZone[]
  aiState?: RaidEnemyAiState
  stateTimer?: number
  telegraphDuration?: number
  telegraphKind?: RaidTelegraphKind
  telegraphAngle?: number
  telegraphTargetId?: number
  telegraphX?: number
  telegraphZ?: number
  alertLevel?: 'none' | 'suspicious' | 'spotted'
  alertTimer?: number
  pursuitTimer?: number
  strafeDir?: number
  hitFlash?: number
  looted?: boolean
}
export interface RaidContainer { id: number; x: number; z: number; opened: boolean; rare: boolean; kind?: RaidContainerKind; bossCache?: boolean }
export type RaidSearchTarget =
  | { kind: 'container'; id: number; key: number; x: number; z: number; duration: number; container: RaidContainer }
  | { kind: 'corpse'; id: number; key: number; x: number; z: number; duration: number; enemy: RaidEnemy }
export interface RaidBarrel { id: number; x: number; z: number; hp: number; maxHp: number; exploded: boolean; fuse: number }
export interface RaidProjectile {
  id: number
  x: number
  z: number
  angle: number
  speed: number
  damage: number
  rangeLeft: number
}
export interface RaidTracer { id: number; x: number; z: number; angle: number; life: number; color: string }
export interface RaidNotice { text: string; ttl: number }
export interface RaidLootItem {
  id: string
  label: string
  amount: number
  rarity: 'common' | 'uncommon' | 'rare'
  icon: string
  color: string
  usable?: boolean
}
export interface RaidPelletTrace {
  endX: number
  endZ: number
  hitKind: 'enemy' | 'obstacle' | 'barrel' | 'air'
}
type RaidHitSource = 'player' | 'companion' | 'drone' | 'wheelbot' | 'enemy' | 'explosion'
export type RaidEvent =
  | { type: 'shot'; actorId: number; x: number; z: number; angle: number; friendly: boolean; weapon: FirearmId; pellets: RaidPelletTrace[] }
  | { type: 'supportShot'; kind: 'drone' | 'wheelbot'; x: number; z: number; angle: number; endX: number; endZ: number; hitKind: RaidPelletTrace['hitKind'] }
  | { type: 'bulletImpact'; x: number; z: number; angle: number; kind: 'obstacle' | 'barrel' }
  | { type: 'melee'; weapon: MeleeWeapon; actorId: number; x: number; z: number; angle: number; hitCount: number; crit: boolean }
  | { type: 'hit'; x: number; z: number; damage: number; crit: boolean; target: 'enemy' | 'player' | 'companion' | 'wheelbot'; source: RaidHitSource; enemyId?: number; enemyKind?: RaidEnemy['kind']; killed?: boolean; dirX: number; dirZ: number }
  | { type: 'dodge'; x: number; z: number; angle: number }
  | { type: 'perfectDodge' | 'counter'; x: number; z: number }
  | { type: 'explosion'; x: number; z: number; radius: number }
  | { type: 'loot'; x: number; z: number; containerId: number; rare: boolean; kind: RaidContainerKind | 'corpse'; items: RaidLootItem[] }
  | { type: 'heal'; x: number; z: number; amount: number; target?: 'companion' }
  | { type: 'alert'; enemyId: number; x: number; z: number; level: 'suspicious' | 'spotted' }
  | { type: 'telegraph'; enemyId: number; enemyKind: RaidEnemy['kind']; kind: RaidTelegraphKind; x: number; z: number; angle: number }
  | { type: 'slam'; enemyId: number; x: number; z: number; radius: number }
  | { type: 'frost'; enemyId: number; zones: RaidImpactZone[] }
  | { type: 'boss'; phase: 'arrival' | 'rage' | 'down'; x: number; z: number }
  | { type: 'alarm'; x: number; z: number; reason: 'safe' | 'hunter' }
  | { type: 'weaponSwitch'; weapon: RaidWeapon }
  | { type: 'reload'; weapon: FirearmId; duration: number }
  | { type: 'reloadComplete'; weapon: FirearmId }
  | { type: 'extract'; x: number; z: number }
  | { type: 'barrelHit'; x: number; z: number; ignited: boolean }

interface RaidAimAssistInput {
  mode: 'mouse' | 'touch'
  canTarget?: (enemy: RaidEnemy) => boolean
}

interface RaidAim {
  enemyId: number
  angle: number
}

export interface RaidInput {
  moveX: number
  moveZ: number
  aimAngle?: number
  aimAssist?: RaidAimAssistInput
  fire: boolean
  attack: boolean
  search: boolean
  extract: boolean
  heal: boolean
  revive?: boolean
  dodge?: boolean
  sprint?: boolean
  switchWeapon?: boolean
  reload?: boolean
}

export interface RaidState {
  location: SurfaceLocation
  session: ManualExpeditionSession
  status: 'playing' | RaidOutcome
  elapsed: number
  player: RaidTeamMember
  companion: (RaidTeamMember & { name: string; ammo: number }) | null
  drone: RaidDrone | null
  wheelbot: RaidWheelbot | null
  enemies: RaidEnemy[]
  obstacles: RaidRect[]
  zones: RaidFloorZone[]
  doorways: RaidDoorway[]
  reinforcements: readonly [number, number][]
  containers: RaidContainer[]
  barrels: RaidBarrel[]
  projectiles: RaidProjectile[]
  tracers: RaidTracer[]
  events: RaidEvent[]
  loot: RaidLoot
  ammo: number
  carriedAmmo: number
  lootedAmmo: number
  magAmmo: number
  magSize: number
  reloadTimer: number
  reloadDuration: number
  firstAid: number
  carriedFirstAid: number
  defibrillatorReady: boolean
  activeWeapon: RaidWeapon
  assistedAim: RaidAim | null
  kills: number
  searched: number
  corpsesLooted: number
  searchId: number | null
  searchProgress: number
  searchDuration: number
  extractionProgress: number
  reviveProgress: number
  stamina: number
  staminaExhausted: boolean
  dodgeTimer: number
  dodgeCooldown: number
  dodgeAngle: number
  dodgeInvuln: number
  dodgeOrigin: RaidPoint | null
  counterTimer: number
  sprinting: boolean
  spread: number
  combo: number
  comboTimer: number
  lungeTimer: number
  lungeAngle: number
  noiseX: number
  noiseZ: number
  noiseRadius: number
  noiseTimer: number
  reinforcementsSpawned: number
  nextId: number
  notice: RaidNotice
  currentZoneName: string
  fog: RaidFogState
  nav: RaidNavField
  rng: () => number
}

const PLAYER_RADIUS = .34
const PLAYER_WALK_SPEED = 4.15
const PLAYER_SPRINT_SPEED = 5.65
export const DODGE_DURATION = .32
const DODGE_INVULN = .25
const DODGE_SPEED = 9.4
export const DODGE_COST = 30
export const DODGE_COOLDOWN = .8
const PERFECT_WINDOW = .16
export const COUNTER_DURATION = 1.8
export const COUNTER_MULTIPLIER = 1.6
export const SEARCH_DURATION = 1.05
export const CORPSE_SEARCH_DURATION = .85
export const EXTRACT_DURATION = 1.2
export const REVIVE_DURATION = 1.8
const RAID_EDGE_INSET = .45
const COVER_MIN_HEIGHT = .75
const RAIDER_SHOT_SPEED: Record<FirearmId, number> = {
  pistol: 16.5,
  shotgun: 15.5,
  rifle: 22,
}
const RAIDER_TELEGRAPH_DURATION: Record<FirearmId, { base: number; elite: number }> = {
  pistol: { base: .6, elite: .5 },
  shotgun: { base: .66, elite: .56 },
  rifle: { base: .72, elite: .62 },
}
const RAIDER_RECOVERY_DURATION: Record<FirearmId, { base: number; elite: number }> = {
  pistol: { base: .82, elite: .68 },
  shotgun: { base: 1.02, elite: .85 },
  rifle: { base: 1.15, elite: .96 },
}
export const RAIDER_AMMO = 14
const COMPANION_COMBAT_RADIUS = 6.8
const COMPANION_AXE_DAMAGE = 24
const COMPANION_AXE_COOLDOWN = 1.1
const DRONE_SCOUT_LEAD = 3.2
const DRONE_SPEED = 6.2
const DRONE_FIRE_RANGE = 9.8
const DRONE_DAMAGE = 11
const DRONE_COOLDOWN = 1.35
const WHEELBOT_RADIUS = .42
const WHEELBOT_SPEED = 4.9
const WHEELBOT_FIRE_RANGE = 8.5
export const WHEELBOT_DAMAGE = 12
const WHEELBOT_COOLDOWN = 1.05
const RAIDER_FIREARMS: Record<SurfaceLocation['danger'], readonly FirearmId[]> = {
  low: ['pistol'],
  medium: ['pistol', 'shotgun', 'shotgun'],
  high: ['shotgun', 'rifle', 'pistol', 'rifle'],
}
export const MELEE_ATTACKS = {
  unarmed: { range: 1.1, damage: 14, cooldown: .35 },
  axe: { range: 2.05, damage: 42, cooldown: .45 },
} as const
const ENEMY_VISION_HALF_ANGLE = Math.PI / 3
const WALK_NOISE_RADIUS = 1.8
const SPRINT_NOISE_RADIUS = 5.5
const PURSUIT_DURATION = 5
const ALLIED_ALERT_RADIUS = 7
const ENEMY_SPAWN_SPACING = 6
const ENEMY_MOVE_SPACING = 1.6

const distance = (a: RaidPoint, b: RaidPoint) => Math.hypot(a.x - b.x, a.z - b.z)
const angleDiff = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
const angleDistance = (a: number, b: number) => Math.abs(angleDiff(a, b))
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const blocksCover = (obs: RaidRect) => obs.blocksSight ?? (obs.h >= COVER_MIN_HEIGHT)

function seeded(seed: number) {
  return () => {
    seed |= 0
    seed = seed + 0x6D2B79F5 | 0
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed)
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value
    return ((value ^ value >>> 14) >>> 0) / 4294967296
  }
}

export function blocked(state: Pick<RaidState, 'obstacles'>, x: number, z: number, radius = PLAYER_RADIUS) {
  const min = RAID_EDGE_INSET + radius, max = RAID_WORLD_SIZE - min
  if (x < min || z < min || x > max || z > max) return true
  return state.obstacles.some(obstacle => Math.abs(x - obstacle.x) < obstacle.w / 2 + radius && Math.abs(z - obstacle.z) < obstacle.d / 2 + radius)
}

/** Smooth circle-vs-AABB resolution so actors glide around crate/wall corners cleanly. */
function resolveActorPosition(state: Pick<RaidState, 'obstacles' | 'barrels' | 'containers'>, x: number, z: number, radius = PLAYER_RADIUS) {
  const min = RAID_EDGE_INSET + radius, max = RAID_WORLD_SIZE - min
  let px = clamp(x, min, max)
  let pz = clamp(z, min, max)
  for (let pass = 0; pass < 2; pass++) {
    for (const obs of state.obstacles) {
      const halfW = obs.w / 2, halfD = obs.d / 2
      const closestX = clamp(px, obs.x - halfW, obs.x + halfW)
      const closestZ = clamp(pz, obs.z - halfD, obs.z + halfD)
      const dx = px - closestX, dz = pz - closestZ
      const distSq = dx * dx + dz * dz
      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq)
          const push = radius - dist
          px += (dx / dist) * push
          pz += (dz / dist) * push
        } else {
          const penX = halfW + radius - Math.abs(px - obs.x)
          const penZ = halfD + radius - Math.abs(pz - obs.z)
          if (penX < penZ) px += px >= obs.x ? penX : -penX
          else pz += pz >= obs.z ? penZ : -penZ
        }
      }
    }
    for (const barrel of state.barrels) {
      if (barrel.exploded) continue
      const minDist = radius + .36
      const dx = px - barrel.x, dz = pz - barrel.z
      const distSq = dx * dx + dz * dz
      if (distSq < minDist * minDist && distSq > 1e-8) {
        const dist = Math.sqrt(distSq)
        const push = minDist - dist
        px += (dx / dist) * push
        pz += (dz / dist) * push
      }
    }
    for (const container of state.containers) {
      const minDist = radius + .42
      const dx = px - container.x, dz = pz - container.z
      const distSq = dx * dx + dz * dz
      if (distSq < minDist * minDist && distSq > 1e-8) {
        const dist = Math.sqrt(distSq)
        const push = minDist - dist
        px += (dx / dist) * push
        pz += (dz / dist) * push
      }
    }
    px = clamp(px, min, max)
    pz = clamp(pz, min, max)
  }
  return { x: px, z: pz }
}

function moveActor(state: RaidState, actor: RaidActor, dx: number, dz: number, radius = PLAYER_RADIUS) {
  const resolved = resolveActorPosition(state, actor.x + dx, actor.z + dz, radius)
  actor.x = resolved.x
  actor.z = resolved.z
}

function moveWithKnockback(state: RaidState, actor: RaidActor, dt: number, radius = PLAYER_RADIUS) {
  const vx = actor.vx ?? 0, vz = actor.vz ?? 0
  if (Math.abs(vx) <= .02 && Math.abs(vz) <= .02) return
  moveActor(state, actor, vx * dt, vz * dt, radius)
  const drag = Math.exp(-dt * 10)
  actor.vx = vx * drag
  actor.vz = vz * drag
}

function moveEnemy(state: RaidState, enemy: RaidEnemy, angle: number, speed: number, dt: number, radius: number) {
  let vx = Math.cos(angle) * speed
  let vz = Math.sin(angle) * speed
  for (const other of state.enemies) {
    if (other === enemy || other.hp <= 0) continue
    const dx = enemy.x - other.x, dz = enemy.z - other.z
    const gap = Math.hypot(dx, dz)
    if (gap >= ENEMY_MOVE_SPACING) continue
    const push = (ENEMY_MOVE_SPACING - gap) * 2.5
    if (gap < .001) {
      vz += enemy.id > other.id ? push : -push
    } else {
      vx += dx / gap * push
      vz += dz / gap * push
    }
  }
  moveActor(state, enemy, vx * dt, vz * dt, radius)
}

function rayAABB(ox: number, oz: number, dx: number, dz: number, rect: RaidRect, maxDist: number) {
  const minX = rect.x - rect.w / 2, maxX = rect.x + rect.w / 2
  const minZ = rect.z - rect.d / 2, maxZ = rect.z + rect.d / 2
  let tmin = 0, tmax = maxDist
  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return -1
  } else {
    let t1 = (minX - ox) / dx, t2 = (maxX - ox) / dx
    if (t1 > t2) [t1, t2] = [t2, t1]
    tmin = Math.max(tmin, t1)
    tmax = Math.min(tmax, t2)
    if (tmin > tmax) return -1
  }
  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return -1
  } else {
    let t1 = (minZ - oz) / dz, t2 = (maxZ - oz) / dz
    if (t1 > t2) [t1, t2] = [t2, t1]
    tmin = Math.max(tmin, t1)
    tmax = Math.min(tmax, t2)
    if (tmin > tmax) return -1
  }
  return tmin >= 0 && tmin <= maxDist ? tmin : -1
}

function rayCircle(ox: number, oz: number, dx: number, dz: number, cx: number, cz: number, r: number, maxDist: number) {
  const fx = ox - cx, fz = oz - cz
  const b = 2 * (fx * dx + fz * dz)
  const c = fx * fx + fz * fz - r * r
  if (c <= 0) return 0
  const disc = b * b - 4 * c
  if (disc < 0) return -1
  const t = (-b - Math.sqrt(disc)) / 2
  return t >= 0 && t <= maxDist ? t : -1
}

export function hasLineOfSight(state: Pick<RaidState, 'obstacles'>, ax: number, az: number, bx: number, bz: number) {
  const dist = Math.hypot(bx - ax, bz - az)
  if (dist < .05) return true
  const dx = (bx - ax) / dist, dz = (bz - az) / dist
  for (const obs of state.obstacles) {
    if (!blocksCover(obs)) continue
    const t = rayAABB(ax, az, dx, dz, obs, dist)
    if (t >= 0 && t < dist - .1) return false
  }
  return true
}

export function shotPathDistance(state: Pick<RaidState, 'obstacles'>, ox: number, oz: number, angle: number, range: number) {
  const dx = Math.cos(angle), dz = Math.sin(angle)
  const min = RAID_EDGE_INSET, max = RAID_WORLD_SIZE - min
  let bestT = range
  if (Math.abs(dx) > 1e-8) bestT = Math.min(bestT, ((dx > 0 ? max : min) - ox) / dx)
  if (Math.abs(dz) > 1e-8) bestT = Math.min(bestT, ((dz > 0 ? max : min) - oz) / dz)
  bestT = Math.max(0, bestT)
  for (const obs of state.obstacles) {
    if (!blocksCover(obs)) continue
    const t = rayAABB(ox, oz, dx, dz, obs, bestT)
    if (t >= 0) bestT = t
  }
  return bestT
}

function raycastBarrel(state: RaidState, ox: number, oz: number, dx: number, dz: number, maxDist: number) {
  let closest: { barrel: RaidBarrel; distance: number } | undefined
  for (const barrel of state.barrels) {
    if (barrel.exploded) continue
    const t = rayCircle(ox, oz, dx, dz, barrel.x, barrel.z, .44, closest?.distance ?? maxDist)
    if (t >= 0) closest = { barrel, distance: t }
  }
  return closest
}

function raycastShot(state: RaidState, ox: number, oz: number, angle: number, maxRange: number) {
  const dx = Math.cos(angle), dz = Math.sin(angle)
  const wallT = shotPathDistance(state, ox, oz, angle, maxRange)
  const barrelHit = raycastBarrel(state, ox, oz, dx, dz, wallT)
  let bestT = barrelHit?.distance ?? wallT
  let hitKind: RaidPelletTrace['hitKind'] = barrelHit ? 'barrel' : wallT < maxRange ? 'obstacle' : 'air'
  let hitEnemy: RaidEnemy | null = null
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue
    const r = enemy.boss ? .86 : enemy.kind === 'bear' ? .64 : .48
    const t = rayCircle(ox, oz, dx, dz, enemy.x, enemy.z, r, bestT)
    if (t >= 0 && (t < bestT || hitKind === 'air')) { bestT = t; hitKind = 'enemy'; hitEnemy = enemy }
  }
  return { endX: ox + dx * bestT, endZ: oz + dz * bestT, hitKind, hitEnemy, hitBarrel: hitKind === 'barrel' ? barrelHit?.barrel : undefined }
}

function resolveAimAssist(state: RaidState, weapon: FirearmId, input: RaidAimAssistInput): RaidAim | null {
  const { x, z, angle } = state.player
  const range = FIREARMS[weapon].range
  const touch = input.mode === 'touch'
  const manualShot = raycastShot(state, x, z, angle, range)
  if (manualShot.hitBarrel) return null
  const direct = manualShot.hitEnemy
  if (direct && distance(state.player, direct) <= range && isPointVisible(state.fog, direct.x, direct.z) && (input.canTarget?.(direct) ?? true)) {
    const center = Math.atan2(direct.z - z, direct.x - x)
    const snap = touch && raycastShot(state, x, z, center, range).hitEnemy === direct
    return { enemyId: direct.id, angle: snap ? center : angle }
  }

  const cone = touch ? Math.PI * .22 : Math.PI / 28
  let best: RaidAim | null = null
  let bestScore = Infinity
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0 || !isPointVisible(state.fog, enemy.x, enemy.z)) continue
    const gap = distance(state.player, enemy)
    if (gap > range) continue
    const bearing = Math.atan2(enemy.z - z, enemy.x - x)
    const turn = angleDistance(angle, bearing)
    if (turn > cone || (!touch && Math.sin(turn) * gap > .75)) continue

    const retention = state.assistedAim?.enemyId === enemy.id ? .02 : 0
    const score = turn + (gap / range) * (touch ? .12 : .025) - retention
    if (score >= bestScore || input.canTarget?.(enemy) === false) continue
    if (raycastShot(state, x, z, bearing, range).hitEnemy !== enemy) continue
    bestScore = score
    best = { enemyId: enemy.id, angle: bearing }
  }
  return best
}

function safePoint(state: Pick<RaidState, 'obstacles'>, x: number, z: number, minimumExitDistance: number, clear: (point: RaidPoint) => boolean) {
  const fits = (point: RaidPoint) => distance(point, EXTRACTION_POINT) > minimumExitDistance && !blocked(state, point.x, point.z, .6) && clear(point)
  if (fits({ x, z })) return { x, z }
  for (let offset = 1; offset < 9; offset++) {
    const candidates = [
      { x: x + offset, z }, { x: x - offset, z }, { x, z: z + offset }, { x, z: z - offset },
      { x: x + offset * .7, z: z + offset * .7 }, { x: x - offset * .7, z: z - offset * .7 },
      { x: x + offset * .7, z: z - offset * .7 }, { x: x - offset * .7, z: z + offset * .7 },
    ]
    const point = candidates.find(fits)
    if (point) return point
  }
}

function enemySpawnPoint(state: Pick<RaidState, 'obstacles' | 'enemies' | 'containers' | 'barrels'>, x: number, z: number, minimumExitDistance: number, player?: RaidPoint) {
  return safePoint(state, x, z, minimumExitDistance, point =>
    (!player || distance(point, player) >= 10) &&
    state.enemies.every(enemy => enemy.hp <= 0 || distance(point, enemy) >= ENEMY_SPAWN_SPACING) &&
    state.containers.every(container => distance(point, container) >= 1.5) &&
    state.barrels.every(barrel => barrel.exploded || distance(point, barrel) >= 1.5),
  )
}

function buildEnemy(state: Pick<RaidState, 'location' | 'enemies' | 'rng'>, id: number, point: RaidPoint, kind: RaidEnemy['kind'], elite: boolean, alerted = false): RaidEnemy {
  const { rng } = state
  const base = kind === 'wolf'
    ? { hp: 52, speed: 2.95, damage: 16, sightRange: 8.2, hearingRange: 6.8 }
    : kind === 'bear'
      ? { hp: 155, speed: 1.74, damage: 30, sightRange: 7.8, hearingRange: 7.6 }
      : { hp: 84, speed: 2.15, damage: 14, sightRange: 9.0, hearingRange: 6.4 }
  const hp = elite ? Math.round(base.hp * 1.38) : base.hp
  const speed = elite ? base.speed * 1.12 : base.speed
  const damage = elite ? Math.round(base.damage * 1.25) : base.damage
  let loadout: RaidEnemy['loadout']
  if (kind === 'raider') {
    const weapons = RAIDER_FIREARMS[state.location.danger]
    const count = state.enemies.filter(enemy => enemy.kind === 'raider').length
    const weapon = weapons[count % weapons.length]!
    loadout = { weapon, axe: true, ammo: RAIDER_AMMO }
  }
  return {
    id, ...point, angle: rng() * Math.PI * 2, hp, maxHp: hp, speed, damage, loadout,
    sightRange: base.sightRange + (elite ? .8 : 0), hearingRange: base.hearingRange + (elite ? .8 : 0),
    cooldown: .25 + rng() * .45, wander: rng() * 1.8, wanderAngle: rng() * Math.PI * 2, kind, elite,
    vx: 0, vz: 0, aiState: alerted ? 'chase' : 'patrol', stateTimer: 0, telegraphDuration: 0,
    alertLevel: alerted ? 'spotted' : 'none', alertTimer: alerted ? 1.4 : 0,
    pursuitTimer: alerted ? 10 : 0,
    strafeDir: rng() > .5 ? 1 : -1, hitFlash: 0, looted: false,
  }
}

export function raiderWeapon(enemy: RaidEnemy): RaidWeapon {
  const loadout = enemy.loadout
  if (!loadout) return 'unarmed'
  return loadout.ammo > 0 ? loadout.weapon : meleeWeapon(loadout)
}

export function raiderShotRange(weapon: FirearmId) {
  return Math.min(FIREARMS[weapon].range, weapon === 'shotgun' ? 7.2 : weapon === 'rifle' ? 13.5 : RAIDER_SHOT_RANGE)
}

export function createRaid(session: ManualExpeditionSession, companion?: Survivor): RaidState {
  const location = surfaceLocation(session.locationId)
  const rng = seeded((session.seed ^ session.day * 7919 ^ session.locationId.length * 104729) >>> 0)
  const map = createRaidMapLayout(location.id)
  const obstacles = map.obstacles
  const containers: RaidContainer[] = []
  for (const [index, spot] of map.containers.entries()) {
    const point = safePoint({ obstacles }, spot.x, spot.z, 3.2, candidate => containers.every(container => distance(candidate, container) >= 2))
    if (!point) continue
    const rare = !!spot.rare || spot.kind === 'safe'
    containers.push({ id: index + 1, ...point, opened: false, rare, kind: spot.kind })
  }
  const cache = containers.filter(c => c.kind === 'safe')
    .sort((a, b) => distance(b, EXTRACTION_POINT) - distance(a, EXTRACTION_POINT))[0]
  if (cache) cache.bossCache = true
  const barrels: RaidBarrel[] = []
  for (const [index, [x, z]] of map.barrels.entries()) {
    const point = safePoint({ obstacles }, x, z, 5.2, candidate =>
      containers.every(container => distance(candidate, container) >= 1.5) && barrels.every(barrel => distance(candidate, barrel) >= 1.5),
    )
    if (!point) continue
    barrels.push({ id: index + 1, ...point, hp: 20, maxHp: 20, exploded: false, fuse: 0 })
  }
  const { enemyCount, eliteCount, minimumExitDistance } = {
    low: { enemyCount: 4, eliteCount: 1, minimumExitDistance: 10 },
    medium: { enemyCount: 6, eliteCount: 1, minimumExitDistance: 13.5 },
    high: { enemyCount: 8, eliteCount: 2, minimumExitDistance: 13.5 },
  }[location.danger]
  const enemies: RaidEnemy[] = []
  const layout = { location, obstacles, zones: map.zones, doorways: map.doorways, reinforcements: map.reinforcements, containers, barrels, enemies, rng }
  for (const [index, [x, z]] of map.spawns.slice(0, enemyCount).entries()) {
    const point = enemySpawnPoint(layout, x, z, minimumExitDistance)
    if (!point) continue
    const roll = rng()
    const kind: RaidEnemy['kind'] = location.id === 'park' || location.id === 'residential'
      ? roll < .56 ? 'wolf' : roll < .82 ? 'bear' : 'raider'
      : roll < .52 ? 'raider' : roll < .78 ? 'wolf' : 'bear'
    const elite = index >= enemyCount - eliteCount
    enemies.push(buildEnemy(layout, index + 1, point, kind, elite))
  }
  const fog = createRaidFog(RAID_WORLD_SIZE)
  revealExploredCircle(fog, EXTRACTION_POINT.x, EXTRACTION_POINT.z, EXTRACTION_REVEAL_RADIUS)
  const nav = createRaidNavField(RAID_WORLD_SIZE, obstacles)
  updateNavFlowField(nav, obstacles, EXTRACTION_POINT.x, EXTRACTION_POINT.z)
  const startZone = raidZoneAt(map.zones, EXTRACTION_POINT.x, EXTRACTION_POINT.z)?.name ?? location.name
  const companionSpawn = companion
    ? resolveActorPosition(layout, EXTRACTION_POINT.x - .7, EXTRACTION_POINT.z + .7, PLAYER_RADIUS)
    : null
  const wheelbotSpawn = session.loadout.wheelbot
    ? resolveActorPosition(layout, EXTRACTION_POINT.x + .85, EXTRACTION_POINT.z - .85, WHEELBOT_RADIUS)
    : null
  const carriedGun = isFirearm(session.loadout.weapon) ? FIREARMS[session.loadout.weapon] : null
  const magSize = carriedGun?.magSize ?? 0
  const totalAmmo = carriedGun ? session.loadout.magazines * magSize : 0
  const magAmmo = totalAmmo > 0 ? Math.min(magSize, totalAmmo) : 0
  const state: RaidState = {
    session, status: 'playing', elapsed: 0,
    player: { id: 0, ...EXTRACTION_POINT, angle: 0, hp: session.initialHealth, maxHp: session.initialHealth, cooldown: 0, hurtCooldown: 0, vx: 0, vz: 0 },
    companion: companion && companionSpawn ? {
      id: -1, x: companionSpawn.x, z: companionSpawn.z, angle: 0,
      hp: RAID_COMPANION_HEALTH, maxHp: RAID_COMPANION_HEALTH, cooldown: 0, hurtCooldown: 0, name: companion.name,
      ammo: RAID_COMPANION_AMMO,
    } : null,
    drone: session.loadout.drone ? {
      id: -2,
      x: clamp(EXTRACTION_POINT.x + 1.6, 1.2, RAID_WORLD_SIZE - 1.2),
      z: clamp(EXTRACTION_POINT.z - .6, 1.2, RAID_WORLD_SIZE - 1.2),
      angle: 0, vx: 0, vz: 0, cooldown: .35, scanPhase: 0,
    } : null,
    wheelbot: wheelbotSpawn ? {
      id: -3, x: wheelbotSpawn.x, z: wheelbotSpawn.z, angle: 0, turretAngle: 0,
      hp: RAID_WHEELBOT_HEALTH, maxHp: RAID_WHEELBOT_HEALTH, cooldown: .25, hurtCooldown: 0, vx: 0, vz: 0, recoil: 0,
    } : null,
    ...layout, projectiles: [], tracers: [], events: [],
    loot: { resources: {}, equipment: {}, credits: 0 },
    ammo: totalAmmo, carriedAmmo: totalAmmo, lootedAmmo: 0, magAmmo, magSize, reloadTimer: 0, reloadDuration: 0,
    firstAid: session.loadout.firstAid, carriedFirstAid: session.loadout.firstAid,
    defibrillatorReady: !!session.loadout.defibrillator,
    activeWeapon: totalAmmo > 0 && isFirearm(session.loadout.weapon) ? session.loadout.weapon : meleeWeapon(session.loadout),
    assistedAim: null,
    kills: 0, searched: 0, corpsesLooted: 0,
    searchId: null, searchProgress: 0, searchDuration: SEARCH_DURATION, extractionProgress: 0, reviveProgress: 0,
    stamina: 100, staminaExhausted: false,
    dodgeTimer: 0, dodgeCooldown: 0, dodgeAngle: 0, dodgeInvuln: 0, dodgeOrigin: null, counterTimer: 0,
    sprinting: false, spread: 0, combo: 0, comboTimer: 0,
    lungeTimer: 0, lungeAngle: 0,
    noiseX: 0, noiseZ: 0, noiseRadius: 0, noiseTimer: 0,
    reinforcementsSpawned: 0,
    nextId: 100,
    currentZoneName: startZone,
    fog,
    nav,
    notice: { text: '搜集物资后回绿圈撤离 · 金色菱形是可选的兽王宝箱', ttl: 4 },
  }
  refreshRaidFog(state, true)
  return state
}

export function raidVisionSources(state: RaidState): RaidVisionSource[] {
  const sources: RaidVisionSource[] = [
    {
      x: state.player.x,
      z: state.player.z,
      radius: PLAYER_VISION_RADIUS,
      coneRadius: PLAYER_VISION_CONE_RADIUS,
      angle: state.player.angle,
    },
  ]
  if (state.companion && state.companion.hp > 0) {
    sources.push({
      x: state.companion.x,
      z: state.companion.z,
      radius: COMPANION_VISION_RADIUS,
    })
  }
  if (state.drone) {
    sources.push({
      x: state.drone.x,
      z: state.drone.z,
      radius: DRONE_VISION_RADIUS,
      ignoreCover: true,
    })
  }
  if (state.wheelbot && state.wheelbot.hp > 0) {
    sources.push({
      x: state.wheelbot.x,
      z: state.wheelbot.z,
      radius: WHEELBOT_VISION_RADIUS,
      coneRadius: WHEELBOT_VISION_CONE_RADIUS,
      angle: state.wheelbot.turretAngle,
    })
  }
  return sources
}

interface FogSignature {
  obstaclesRef: readonly RaidRect[]
  obstaclesLen: number
  sources: RaidVisionSource[]
}
const fogSignatures = new WeakMap<RaidFogState, FogSignature>()

function sameVisionSources(prev: readonly RaidVisionSource[], next: readonly RaidVisionSource[]) {
  if (prev.length !== next.length) return false
  for (let i = 0; i < prev.length; i++) {
    const a = prev[i]!, b = next[i]!
    if (
      Math.abs(a.x - b.x) > 1e-3 ||
      Math.abs(a.z - b.z) > 1e-3 ||
      a.radius !== b.radius ||
      a.coneRadius !== b.coneRadius ||
      a.ignoreCover !== b.ignoreCover ||
      (a.angle !== b.angle && (a.angle === undefined || b.angle === undefined || Math.abs(angleDiff(a.angle, b.angle)) > 2e-3))
    ) {
      return false
    }
  }
  return true
}

export function refreshRaidFog(state: RaidState, force = false) {
  const sources = raidVisionSources(state)
  const prev = fogSignatures.get(state.fog)
  if (!force && prev && prev.obstaclesRef === state.obstacles && prev.obstaclesLen === state.obstacles.length && sameVisionSources(prev.sources, sources)) {
    return
  }
  updateRaidFog(state.fog, state.obstacles, sources)
  fogSignatures.set(state.fog, { obstaclesRef: state.obstacles, obstaclesLen: state.obstacles.length, sources })
}

export function nearbyContainer(state: RaidState) {
  let best: RaidContainer | undefined
  let bestDist = 1.6
  for (let i = 0; i < state.containers.length; i++) {
    const container = state.containers[i]!
    if (container.opened) continue
    const d = distance(state.player, container)
    if (d <= bestDist) {
      bestDist = d
      best = container
    }
  }
  return best
}
export function nearbyCorpse(state: RaidState) {
  let best: RaidEnemy | undefined
  let bestDist = Infinity
  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i]!
    if (enemy.hp > 0 || enemy.looted) continue
    const maxDist = enemy.kind === 'bear' ? 1.85 : 1.65
    const d = distance(state.player, enemy)
    if (d <= maxDist && d < bestDist) {
      bestDist = d
      best = enemy
    }
  }
  return best
}
export function nearbySearchTarget(state: RaidState): RaidSearchTarget | undefined {
  const container = nearbyContainer(state)
  const corpse = nearbyCorpse(state)
  if (!container && !corpse) return undefined
  if (container && (!corpse || distance(state.player, container) <= distance(state.player, corpse))) {
    return { kind: 'container', id: container.id, key: container.id, x: container.x, z: container.z, duration: SEARCH_DURATION, container }
  }
  return { kind: 'corpse', id: corpse!.id, key: -corpse!.id, x: corpse!.x, z: corpse!.z, duration: CORPSE_SEARCH_DURATION, enemy: corpse! }
}
export const atExtraction = (state: RaidState) => distance(state.player, EXTRACTION_POINT) <= EXTRACTION_RADIUS
export function nearestEnemy(state: RaidState, range = Infinity) {
  let best: RaidEnemy | undefined
  let bestDist = range
  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i]!
    if (enemy.hp <= 0) continue
    const d = distance(state.player, enemy)
    if (d <= bestDist) {
      bestDist = d
      best = enemy
    }
  }
  return best
}

function notice(state: RaidState, text: string, ttl = 2.6) { state.notice = { text, ttl } }
function addResourceLoot(state: RaidState, resource: Resource, amount: number) {
  state.loot.resources[resource] = (state.loot.resources[resource] ?? 0) + amount
}
function syncLootedAmmoMagazines(state: RaidState) {
  const carriedWeapon = state.session.loadout.weapon
  if (!isFirearm(carriedWeapon) || state.magSize <= 0) return
  const ammoId = firearmAmmo(carriedWeapon)
  const fullMags = Math.floor(Math.max(0, state.lootedAmmo) / state.magSize)
  if (fullMags > 0) state.loot.equipment[ammoId] = fullMags
  else delete state.loot.equipment[ammoId]
}
function syncAmmoAccounting(state: RaidState) {
  const total = Math.max(0, Math.floor(state.ammo))
  state.ammo = total
  const current = state.carriedAmmo + state.lootedAmmo
  if (current === total) return
  if (total < current) {
    const excess = current - total
    const takeLooted = Math.min(state.lootedAmmo, excess)
    state.lootedAmmo -= takeLooted
    state.carriedAmmo = Math.max(0, state.carriedAmmo - (excess - takeLooted))
  } else {
    const add = total - current
    const maxCarried = state.magSize > 0 ? state.session.loadout.magazines * state.magSize : 0
    const addCarried = Math.min(Math.max(0, maxCarried - state.carriedAmmo), add)
    state.carriedAmmo += addCarried
    state.lootedAmmo += add - addCarried
  }
  syncLootedAmmoMagazines(state)
}
function syncFirstAidAccounting(state: RaidState) {
  const total = Math.max(0, Math.floor(state.firstAid))
  state.firstAid = total
  const looted = Math.max(0, Math.floor(state.loot.equipment.firstAid ?? 0))
  const current = state.carriedFirstAid + looted
  if (current === total) return
  if (total < current) {
    const excess = current - total
    const takeLooted = Math.min(looted, excess)
    const nextLooted = looted - takeLooted
    if (nextLooted > 0) state.loot.equipment.firstAid = nextLooted
    else delete state.loot.equipment.firstAid
    state.carriedFirstAid = Math.max(0, state.carriedFirstAid - (excess - takeLooted))
  } else {
    const add = total - current
    const maxCarried = state.session.loadout.firstAid
    const addCarried = Math.min(Math.max(0, maxCarried - state.carriedFirstAid), add)
    state.carriedFirstAid += addCarried
    const addLooted = add - addCarried
    if (addLooted > 0) state.loot.equipment.firstAid = looted + addLooted
  }
}
function grantAmmoLoot(state: RaidState, ammoId: AmmoId, mags: number): { usable: boolean; rearmed: boolean } {
  const carriedWeapon = state.session.loadout.weapon
  if (!isFirearm(carriedWeapon) || firearmAmmo(carriedWeapon) !== ammoId || state.magSize <= 0) {
    state.loot.equipment[ammoId] = (state.loot.equipment[ammoId] ?? 0) + mags
    return { usable: false, rearmed: false }
  }
  syncAmmoAccounting(state)
  const wasDry = state.ammo <= 0
  const addedRounds = mags * state.magSize
  state.ammo += addedRounds
  state.lootedAmmo += addedRounds
  syncLootedAmmoMagazines(state)
  let rearmed = false
  if (wasDry && state.ammo > 0) {
    state.magAmmo = Math.min(state.magSize, state.ammo)
    state.reloadTimer = 0
    state.reloadDuration = 0
    if (state.activeWeapon !== carriedWeapon) {
      state.activeWeapon = carriedWeapon
      state.events.push({ type: 'weaponSwitch', weapon: carriedWeapon })
      rearmed = true
    }
  }
  return { usable: true, rearmed }
}
function grantFirstAidLoot(state: RaidState, amount: number) {
  syncFirstAidAccounting(state)
  state.loot.equipment.firstAid = (state.loot.equipment.firstAid ?? 0) + amount
  state.firstAid += amount
}
function consumeAmmoRound(state: RaidState) {
  syncAmmoAccounting(state)
  if (state.ammo <= 0) return
  state.ammo--
  const magSize = state.magSize
  if (magSize > 0) {
    // Finish any opened partial magazine before breaking a sealed one so
    // floor(carried / magSize) + floor(looted / magSize) === floor(total / magSize).
    if (state.lootedAmmo % magSize !== 0) {
      state.lootedAmmo--
    } else if (state.carriedAmmo % magSize !== 0) {
      state.carriedAmmo--
    } else if (state.lootedAmmo > 0) {
      state.lootedAmmo--
    } else if (state.carriedAmmo > 0) {
      state.carriedAmmo--
    }
    syncLootedAmmoMagazines(state)
  } else {
    state.carriedAmmo = Math.max(0, state.carriedAmmo - 1)
  }
}
function consumeFirstAid(state: RaidState) {
  syncFirstAidAccounting(state)
  if (state.firstAid <= 0) return false
  state.firstAid--
  const looted = state.loot.equipment.firstAid ?? 0
  if (looted > 0) {
    if (looted > 1) state.loot.equipment.firstAid = looted - 1
    else delete state.loot.equipment.firstAid
  } else {
    state.carriedFirstAid = Math.max(0, state.carriedFirstAid - 1)
  }
  return true
}
function usableLootSuffix(state: RaidState, ammoUsable: boolean, rearmed: boolean, aidUsable: boolean) {
  const carriedWeapon = state.session.loadout.weapon
  const gunName = isFirearm(carriedWeapon) ? FIREARMS[carriedWeapon].name : ''
  if (rearmed && aidUsable) return ` · 已装填${gunName}，急救包可立即使用`
  if (rearmed) return ` · 已装填${gunName}，可立即开火`
  if (ammoUsable && aidUsable) return ' · 弹药与急救包可立即使用'
  if (ammoUsable) return ' · 弹药已补入备弹'
  if (aidUsable) return ' · 急救包可立即使用'
  return ''
}
function emitNoise(state: RaidState, x: number, z: number, radius: number) {
  state.noiseX = x; state.noiseZ = z; state.noiseRadius = radius; state.noiseTimer = 2.2
}

function spotEnemy(state: RaidState, enemy: RaidEnemy, emitAlert = false) {
  if (enemy.hp <= 0) return
  enemy.pursuitTimer = Math.max(enemy.pursuitTimer ?? 0, PURSUIT_DURATION)
  if (enemy.alertLevel === 'spotted') return
  enemy.alertLevel = 'spotted'
  enemy.alertTimer = 1.4
  enemy.aiState = 'chase'
  if (emitAlert) state.events.push({ type: 'alert', enemyId: enemy.id, x: enemy.x, z: enemy.z, level: 'spotted' })
}

const ALL_RESOURCES: readonly Resource[] = ['food', 'water', 'fuel', 'materials', 'medicine']
const RESOURCE_META: Record<Resource, { label: string; icon: string; color: string }> = {
  food: { label: '食材', icon: 'food', color: '#e6b873' },
  water: { label: '饮水', icon: 'water', color: '#78c7e4' },
  fuel: { label: '燃料', icon: 'fuel', color: '#eb8d65' },
  materials: { label: '建材', icon: 'materials', color: '#a8c2cf' },
  medicine: { label: '药品', icon: 'medicine', color: '#7ce0b2' },
}
const DANGER_SUPPLY_SCALE: Record<SurfaceLocation['danger'], number> = { low: 1, medium: 1.15, high: 1.3 }
const DANGER_CREDIT_SCALE: Record<SurfaceLocation['danger'], number> = { low: 1, medium: 1.2, high: 1.4 }

type LootTier = 'lean' | 'standard' | 'rich' | 'jackpot'
type CreditBracket = 'none' | 'low' | 'mid' | 'high' | 'windfall'

const randInt = (rng: () => number, min: number, max: number) => min + Math.floor(rng() * (max - min + 1))
const pickOne = <T>(rng: () => number, items: readonly T[]) => items[Math.floor(rng() * items.length)]!
const scaleResourceAmount = (amount: number, scale: number, resource: Resource) =>
  Math.max(1, Math.round(amount * scale * (resource === 'medicine' ? .65 : 1)))

function rollLootTier(rng: () => number, isSafe: boolean): LootTier {
  const roll = rng()
  if (isSafe) return roll < .16 ? 'lean' : roll < .64 ? 'standard' : roll < .88 ? 'rich' : 'jackpot'
  return roll < .24 ? 'lean' : roll < .74 ? 'standard' : roll < .92 ? 'rich' : 'jackpot'
}

function rollCreditBracket(rng: () => number, isSafe: boolean): CreditBracket {
  const roll = rng()
  if (isSafe) return roll < .2 ? 'low' : roll < .68 ? 'mid' : roll < .9 ? 'high' : 'windfall'
  return roll < .12 ? 'none' : roll < .38 ? 'low' : roll < .78 ? 'mid' : roll < .94 ? 'high' : 'windfall'
}

function pickPrimaryResource(rng: () => number, location: SurfaceLocation, kind: RaidContainerKind): Resource {
  if (kind === 'medical') {
    const roll = rng()
    return roll < .5 ? 'medicine' : roll < .75 ? 'water' : pickOne(rng, ALL_RESOURCES)
  }
  if (kind === 'military') {
    const roll = rng()
    return roll < .4 ? 'fuel' : roll < .75 ? 'materials' : pickOne(rng, ALL_RESOURCES)
  }
  return rng() < .7 ? pickOne(rng, location.resources) : pickOne(rng, ALL_RESOURCES)
}

function pickExtraResource(rng: () => number, location: SurfaceLocation, exclude: Set<Resource>): Resource {
  const preferred = rng() < .55 ? location.resources : ALL_RESOURCES
  const candidates = preferred.filter(resource => !exclude.has(resource))
  const pool = candidates.length > 0 ? candidates : ALL_RESOURCES.filter(resource => !exclude.has(resource))
  return pickOne(rng, pool.length > 0 ? pool : ALL_RESOURCES)
}

// The flow field already points at the player. Prefer a visible entrance
// with room to react, then the shortest walk around a corner.
function awakenBoss(state: RaidState) {
  if (state.enemies.some(enemy => enemy.boss)) return
  const { nav, player } = state
  let best: RaidPoint | undefined
  let score = Infinity
  for (let i = 0; i < nav.dist.length; i++) {
    const steps = nav.dist[i]!
    if (steps < 0) continue
    const x = (i % nav.cols + .5) * nav.cellSize
    const z = (Math.floor(i / nav.cols) + .5) * nav.cellSize
    const point = { x, z }
    const gap = distance(player, point)
    if (gap < 5 || gap > score + 7 || blocked(state, x, z, .7)) continue
    if (state.containers.some(c => distance(c, point) < 1.5) ||
        state.barrels.some(b => !b.exploded && distance(b, point) < 1.5) ||
        state.enemies.some(e => e.hp > 0 && distance(e, point) < 1.7)) continue
    const cost = Math.abs(gap - 6.5) + steps * .45 + (hasLineOfSight(state, x, z, player.x, player.z) ? 0 : 6)
    if (cost < score) { score = cost; best = point }
  }
  // A small isolated nav island can still have a clear line of sight.
  if (!best) best = safePoint(state, player.x - 6, player.z, 5, p =>
    distance(p, player) >= 4 && hasLineOfSight(state, p.x, p.z, player.x, player.z))
  if (!best) return
  const hp = { low: 300, medium: 380, high: 460 }[state.location.danger]
  const boss = buildEnemy(state, state.nextId++, best, 'bear', true, true)
  boss.boss = 'guard'
  boss.hp = boss.maxHp = hp
  boss.angle = Math.atan2(player.z - boss.z, player.x - boss.x)
  boss.sightRange = 11
  boss.speed = 2.35
  boss.damage = 26
  boss.aiState = 'recover'
  boss.stateTimer = 1.25
  boss.pursuitTimer = 15
  state.enemies.push(boss)
  // This encounter replaces a reinforcement wave, including the timed wave.
  state.reinforcementsSpawned++
  state.events.push({ type: 'boss', phase: 'arrival', ...best })
  notice(state, `${BOSS_NAME}苏醒 · 悬赏 ${BOSS_BOUNTY[state.location.danger]} 回响`, 2.4)
}

function spawnHunterWave(state: RaidState, reason: 'safe' | 'hunter') {
  if (state.enemies.some(e => e.boss && e.hp > 0)) return
  const maxWaves = state.location.danger === 'low' ? 1 : 2
  if (state.reinforcementsSpawned >= maxWaves || state.enemies.length === 0) return
  const entrances = state.reinforcements.map(([x, z]) => ({ x, z }))
    .sort((a, b) => distance(b, state.player) - distance(a, state.player))
  const kinds = state.location.id === 'park' ? ['wolf', 'bear'] as const : ['wolf', 'raider'] as const
  let spawned = 0
  for (const entrance of entrances) {
    const point = enemySpawnPoint(state, entrance.x, entrance.z, 10, state.player)
    if (!point) continue
    const kind = kinds[spawned]!
    const elite = spawned === 1 && state.location.danger !== 'low'
    state.enemies.push(buildEnemy(state, state.nextId++, point, kind, elite, kind !== 'bear'))
    if (++spawned === kinds.length) break
  }
  if (!spawned) return
  state.reinforcementsSpawned++
  state.events.push({ type: 'alarm', x: state.player.x, z: state.player.z, reason })
  notice(state, reason === 'safe' ? '警报！保险箱声响惊动了巡逻猎杀小队！' : '警戒升级！敌方猎杀增援正在逼近！', 3.6)
}

function pickLootAmmo(rng: () => number, danger: SurfaceLocation['danger'], carriedWeapon: RaidState['session']['loadout']['weapon']): AmmoId {
  if (isFirearm(carriedWeapon) && rng() < .42) return firearmAmmo(carriedWeapon)
  const roll = rng()
  if (danger === 'low') return roll < .5 ? 'pistolAmmo' : roll < .85 ? 'shotgunAmmo' : 'rifleAmmo'
  if (danger === 'medium') return roll < .35 ? 'pistolAmmo' : roll < .75 ? 'shotgunAmmo' : 'rifleAmmo'
  return roll < .25 ? 'pistolAmmo' : roll < .6 ? 'shotgunAmmo' : 'rifleAmmo'
}

function lootContainer(state: RaidState, container: RaidContainer) {
  container.opened = true
  state.searched++
  const { location, rng } = state
  const kind: RaidContainerKind = container.kind ?? (container.rare ? 'safe' : 'supply')
  const isSafe = container.rare || kind === 'safe'
  const supplyScale = DANGER_SUPPLY_SCALE[location.danger]
  const creditScale = DANGER_CREDIT_SCALE[location.danger] * (location.id === 'park' ? 1.15 : 1)
  const tier = rollLootTier(rng, isSafe)
  const creditBracket = rollCreditBracket(rng, isSafe)
  const items: RaidLootItem[] = []
  const pickedResources = new Set<Resource>()

  const pushResource = (resource: Resource, rawAmount: number, bonusSlot = false) => {
    const amount = scaleResourceAmount(rawAmount, supplyScale, resource)
    addResourceLoot(state, resource, amount)
    pickedResources.add(resource)
    const meta = RESOURCE_META[resource]
    const rarity: RaidLootItem['rarity'] = tier === 'jackpot' || isSafe || (tier === 'rich' && (resource === 'medicine' || amount >= 5))
      ? 'rare'
      : tier === 'rich' || bonusSlot || resource === 'medicine' || kind !== 'supply' || amount >= 4
        ? 'uncommon'
        : 'common'
    items.push({ id: `res-${state.nextId++}`, label: meta.label, amount, rarity, icon: meta.icon, color: meta.color })
  }

  // Primary supply roll with wide lean-to-jackpot spread.
  const primaryResource = pickPrimaryResource(rng, location, kind)
  const primaryRange: readonly [number, number] = isSafe
    ? ({ lean: [2, 3], standard: [3, 6], rich: [5, 8], jackpot: [8, 12] } as const)[tier]
    : ({ lean: [1, 2], standard: [2, 4], rich: [4, 6], jackpot: [6, 9] } as const)[tier]
  pushResource(primaryResource, randInt(rng, primaryRange[0], primaryRange[1]))

  // Independent secondary (and rare third) resource rolls for varied chest contents.
  const secondChance = isSafe
    ? ({ lean: .5, standard: .85, rich: 1, jackpot: 1 } as const)[tier]
    : ({ lean: .1, standard: .35, rich: .8, jackpot: 1 } as const)[tier]
  if (rng() < secondChance) {
    const secondRange: readonly [number, number] = isSafe
      ? ({ lean: [1, 2], standard: [2, 4], rich: [3, 5], jackpot: [4, 7] } as const)[tier]
      : ({ lean: [1, 1], standard: [1, 3], rich: [2, 4], jackpot: [3, 5] } as const)[tier]
    pushResource(pickExtraResource(rng, location, pickedResources), randInt(rng, secondRange[0], secondRange[1]), true)
  }

  const thirdChance = isSafe
    ? (tier === 'jackpot' ? .9 : tier === 'rich' ? .4 : 0)
    : (tier === 'jackpot' ? .5 : 0)
  if (thirdChance > 0 && rng() < thirdChance) {
    const thirdMax = isSafe && tier === 'jackpot' ? 4 : 3
    pushResource(pickExtraResource(rng, location, pickedResources), randInt(rng, isSafe && tier === 'jackpot' ? 2 : 1, thirdMax), true)
  }

  // Decoupled credits bracket so a chest can surprise with either windfall cash or pure supplies.
  if (creditBracket !== 'none') {
    const creditRange: readonly [number, number] = isSafe
      ? ({ none: [0, 0], low: [18, 36], mid: [42, 78], high: [85, 135], windfall: [145, 220] } as const)[creditBracket]
      : ({ none: [0, 0], low: [6, 15], mid: [18, 36], high: [42, 70], windfall: [80, 125] } as const)[creditBracket]
    const credits = Math.max(1, Math.round(randInt(rng, creditRange[0], creditRange[1]) * creditScale))
    state.loot.credits += credits
    const creditRarity: RaidLootItem['rarity'] = creditBracket === 'windfall' || credits >= 75 ? 'rare' : creditBracket === 'high' || credits >= 35 ? 'uncommon' : 'common'
    items.push({ id: `crd-${state.nextId++}`, label: '回响', amount: credits, rarity: creditRarity, icon: 'credits', color: '#f3d182' })
  }

  // Independent ammo magazine and first-aid rolls allow chests to drop neither, either, or both.
  let ammoUsable = false
  let ammoRearmed = false
  let aidUsable = false
  const tierGearMul = ({ lean: .5, standard: 1, rich: 1.35, jackpot: 1.65 } as const)[tier]
  const baseAmmoChance = kind === 'military' ? .72 : isSafe ? .56 : location.id === 'fireStation' || location.id === 'powerPlant' ? .42 : .28
  const ammoChance = tier === 'jackpot' && (kind === 'military' || isSafe) ? 1 : Math.min(.95, baseAmmoChance * tierGearMul)
  if (rng() < ammoChance) {
    const militaryOrSafe = kind === 'military' || isSafe
    const doubleMagChance = tier === 'jackpot'
      ? (militaryOrSafe ? 1 : .45)
      : tier === 'rich' && militaryOrSafe ? .35 : 0
    const mags = doubleMagChance > 0 && rng() < doubleMagChance ? 2 : 1
    const ammoId = pickLootAmmo(rng, location.danger, state.session.loadout.weapon)
    const ammoMeta = AMMO_DEFS[ammoId]
    const granted = grantAmmoLoot(state, ammoId, mags)
    ammoUsable = ammoUsable || granted.usable
    ammoRearmed = ammoRearmed || granted.rearmed
    items.push({ id: `ammo-${state.nextId++}`, label: ammoMeta.name, amount: mags, rarity: mags >= 2 ? 'rare' : 'uncommon', icon: ammoId, color: ammoMeta.color, ...(granted.usable ? { usable: true } : {}) })
  }

  const baseAidChance = kind === 'medical' ? .68 : isSafe ? .42 : location.id === 'hospital' || location.id === 'supermarket' ? .36 : .2
  const aidChance = tier === 'jackpot' && (kind === 'medical' || isSafe) ? 1 : Math.min(.95, baseAidChance * tierGearMul)
  if (rng() < aidChance) {
    const doubleAidChance = tier === 'jackpot'
      ? (kind === 'medical' || isSafe ? 1 : .5)
      : tier === 'rich' && (kind === 'medical' || isSafe) ? .28 : 0
    const aid = doubleAidChance > 0 && rng() < doubleAidChance ? 2 : 1
    grantFirstAidLoot(state, aid)
    aidUsable = true
    items.push({ id: `aid-${state.nextId++}`, label: '急救包', amount: aid, rarity: 'rare', icon: 'firstAid', color: '#83e5b3', usable: true })
  }

  const rareBurst = isSafe || tier === 'jackpot' || creditBracket === 'windfall'
  state.events.push({ type: 'loot', x: container.x, z: container.z, containerId: container.id, rare: rareBurst, kind, items })
  const summary = items.map(item => item.label === '回响' ? `${item.amount} 回响` : `${item.label} ×${item.amount}`).join('，')
  notice(state, `${tier === 'jackpot' || creditBracket === 'windfall' ? '惊喜收获！' : '搜到'}${summary}${usableLootSuffix(state, ammoUsable, ammoRearmed, aidUsable)}`)

  if (container.bossCache) {
    awakenBoss(state)
  } else if (kind === 'safe' && state.enemies.length > 0) {
    emitNoise(state, container.x, container.z, 16.5)
    spawnHunterWave(state, 'safe')
  } else if (state.searched >= 3 && state.reinforcementsSpawned === 0 && state.enemies.length > 0) {
    spawnHunterWave(state, 'hunter')
  }
}

function enemyDisplayName(enemy: Pick<RaidEnemy, 'kind' | 'elite' | 'boss'>) {
  if (enemy.boss) return BOSS_NAME
  const baseName = enemy.kind === 'bear' ? '极寒暴熊' : enemy.kind === 'wolf' ? '寒霜恶狼' : '敌对幸存者'
  return enemy.elite ? `精英${baseName}` : baseName
}

function lootCorpse(state: RaidState, enemy: RaidEnemy) {
  if (enemy.hp > 0 || enemy.looted) return
  enemy.looted = true
  state.corpsesLooted++
  const { location, rng } = state
  const dangerScale = DANGER_SUPPLY_SCALE[location.danger]
  const creditScale = DANGER_CREDIT_SCALE[location.danger]
  const items: RaidLootItem[] = []
  const pickedResources = new Set<Resource>()

  const pushResource = (resource: Resource, rawAmount: number, bonus = false) => {
    const amount = scaleResourceAmount(rawAmount, dangerScale, resource)
    addResourceLoot(state, resource, amount)
    pickedResources.add(resource)
    const meta = RESOURCE_META[resource]
    const rarity: RaidLootItem['rarity'] = enemy.elite || (enemy.kind === 'bear' && !bonus) ? 'rare' : bonus || resource === 'medicine' ? 'uncommon' : 'common'
    items.push({ id: `corpse-res-${state.nextId++}`, label: meta.label, amount, rarity, icon: meta.icon, color: meta.color })
  }

  const baseBounty = enemy.kind === 'bear'
    ? randInt(rng, 36, 54)
    : enemy.kind === 'raider'
      ? randInt(rng, 22, 36)
      : randInt(rng, 14, 24)
  const bounty = enemy.boss ? BOSS_BOUNTY[location.danger] : Math.max(1, Math.round(baseBounty * creditScale * (enemy.elite ? 1.6 : 1)))
  state.loot.credits += bounty
  items.push({
    id: `corpse-crd-${state.nextId++}`, label: '回响', amount: bounty,
    rarity: enemy.elite || enemy.kind === 'bear' ? 'rare' : 'common', icon: 'credits', color: '#f3d182',
  })

  let ammoUsable = false
  let ammoRearmed = false
  let aidUsable = false
  const pushAmmoLoot = (ammoId: AmmoId, mags: number, rareDrop = false) => {
    const ammoMeta = AMMO_DEFS[ammoId]
    const granted = grantAmmoLoot(state, ammoId, mags)
    ammoUsable = ammoUsable || granted.usable
    ammoRearmed = ammoRearmed || granted.rearmed
    items.push({ id: `corpse-ammo-${state.nextId++}`, label: ammoMeta.name, amount: mags, rarity: rareDrop || mags >= 2 ? 'rare' : 'uncommon', icon: ammoId, color: ammoMeta.color, ...(granted.usable ? { usable: true } : {}) })
  }
  const pushFirstAidLoot = (amount: number) => {
    grantFirstAidLoot(state, amount)
    aidUsable = true
    items.push({ id: `corpse-aid-${state.nextId++}`, label: '急救包', amount, rarity: 'rare', icon: 'firstAid', color: '#83e5b3', usable: true })
  }

  if (enemy.boss) {
    pushResource('materials', 6)
    pushResource('medicine', 3)
    pushFirstAidLoot(1)
  } else if (enemy.kind === 'wolf') {
    pushResource('food', enemy.elite ? randInt(rng, 2, 4) : randInt(rng, 1, 2))
    if (enemy.elite || rng() < .35) {
      pushResource(pickExtraResource(rng, location, pickedResources), randInt(rng, 1, 2), true)
    }
    if (enemy.elite && rng() < .3) pushFirstAidLoot(1)
  } else if (enemy.kind === 'bear') {
    pushResource('food', enemy.elite ? randInt(rng, 3, 5) : randInt(rng, 2, 4))
    pushResource(pickExtraResource(rng, location, pickedResources), enemy.elite ? randInt(rng, 2, 4) : randInt(rng, 1, 3), true)
    if (rng() < (enemy.elite ? .5 : .22)) pushFirstAidLoot(1)
    if (rng() < (enemy.elite ? .45 : .2)) {
      pushAmmoLoot(pickLootAmmo(rng, location.danger, state.session.loadout.weapon), 1)
    }
  } else {
    const primary = pickOne(rng, location.resources)
    pushResource(primary, enemy.elite ? randInt(rng, 2, 4) : randInt(rng, 1, 3))
    if (enemy.elite || rng() < .45) {
      pushResource(pickExtraResource(rng, location, pickedResources), randInt(rng, 1, 2), true)
    }
    if (rng() < (enemy.elite ? 1 : .68)) {
      const ammoId: AmmoId = enemy.loadout ? firearmAmmo(enemy.loadout.weapon) : pickOne(rng, AMMO_IDS)
      const mags = enemy.elite && rng() < .35 ? 2 : 1
      pushAmmoLoot(ammoId, mags, !!enemy.elite)
    }
    if (rng() < (enemy.elite ? .55 : .24)) pushFirstAidLoot(1)
  }

  const rare = !!enemy.elite || enemy.kind === 'bear'
  state.events.push({ type: 'loot', x: enemy.x, z: enemy.z, containerId: -enemy.id, rare, kind: 'corpse', items })
  const summary = items.map(item => item.label === '回响' ? `${item.amount} 回响` : `${item.label} ×${item.amount}`).join('，')
  notice(state, enemy.boss ? `悬赏已入包 · 撤离带回 ${bounty} 回响` :
    `搜刮${enemyDisplayName(enemy)}：获得${summary}${usableLootSuffix(state, ammoUsable, ammoRearmed, aidUsable)}`)
}

function hurtEnemy(state: RaidState, enemy: RaidEnemy, damage: number, dirX = 0, dirZ = 0, knockback = 0, crit = false, source: RaidHitSource = 'player') {
  if (enemy.hp <= 0) return false
  if (source === 'player' && state.counterTimer > 0) {
    state.counterTimer = 0
    damage = Math.round(damage * COUNTER_MULTIPLIER)
    crit = true
    state.events.push({ type: 'counter', x: enemy.x, z: enemy.z })
  }
  enemy.hp = Math.max(0, enemy.hp - damage)
  enemy.hitFlash = 1
  spotEnemy(state, enemy)
  if (knockback > 0 && !enemy.boss) {
    const mass = enemy.kind === 'bear' ? .32 : enemy.kind === 'raider' ? .72 : .95
    enemy.vx = (enemy.vx ?? 0) + dirX * knockback * mass * (enemy.elite ? .7 : 1)
    enemy.vz = (enemy.vz ?? 0) + dirZ * knockback * mass * (enemy.elite ? .7 : 1)
  }
  const killed = enemy.hp <= 0
  state.events.push({
    type: 'hit', x: enemy.x, z: enemy.z, damage, crit, target: 'enemy', source,
    enemyId: enemy.id, enemyKind: enemy.kind, killed, dirX, dirZ,
  })
  if (!killed) {
    if (enemy.boss === 'guard' && enemy.hp <= enemy.maxHp / 2) {
      enemy.boss = 'rage'
      enemy.speed = 2.9
      state.events.push({ type: 'boss', phase: 'rage', x: enemy.x, z: enemy.z })
      notice(state, '横排冰刺 · 向前或向后闪避', 2.5)
    }
    return false
  }
  if (enemy.boss) state.events.push({ type: 'boss', phase: 'down', x: enemy.x, z: enemy.z })
  enemy.looted = false
  state.kills++
  state.combo++
  state.comboTimer = 4.4
  notice(state, `${enemyDisplayName(enemy)}已击倒${state.combo >= 2 ? ` · ${state.combo} 连击` : ''} · 可靠近搜刮`)
  return true
}

function raidTeam(state: RaidState) {
  const members: RaidTeamMember[] = [state.player]
  if (state.companion) members.push(state.companion)
  if (state.wheelbot) members.push(state.wheelbot)
  return members
}

// A roll only earns one counter. A miss, an ally's hit and a barrel never trigger it.
function perfectDodge(state: RaidState) {
  if (!state.dodgeOrigin || state.dodgeInvuln <= 0 || state.player.hurtCooldown > 0) return
  state.dodgeOrigin = null
  state.counterTimer = COUNTER_DURATION
  state.stamina = Math.min(100, state.stamina + DODGE_COST / 2)
  state.spread = 0
  state.events.push({ type: 'perfectDodge', x: state.player.x, z: state.player.z })
}

function hurtRaidMember(state: RaidState, member: RaidTeamMember, damage: number, dirX: number, dirZ: number, sourceLabel: string, knockback: number, source: RaidHitSource = 'enemy') {
  const player = member === state.player
  const wheelbot = member === state.wheelbot
  if (member.hp <= 0 || member.hurtCooldown > 0) return false
  if (player && state.dodgeInvuln > 0) {
    if (source === 'enemy') perfectDodge(state)
    return false
  }
  if (player && state.session.loadout.bodyArmor) damage -= armorReduction(damage)
  member.hp = Math.max(0, member.hp - damage)
  member.hurtCooldown = .3
  const kbScale = wheelbot ? .45 : 1
  member.vx = (member.vx ?? 0) + dirX * knockback * kbScale
  member.vz = (member.vz ?? 0) + dirZ * knockback * kbScale
  const killed = member.hp === 0
  const target = player ? 'player' : wheelbot ? 'wheelbot' : 'companion'
  state.events.push({ type: 'hit', x: member.x, z: member.z, damage, crit: false, target, source, dirX, dirZ, killed })
  if (player) notice(state, `${sourceLabel}造成 ${damage} 点伤害`)
  else if (killed && wheelbot) notice(state, '轮足机器人护甲耗尽已报废，需重新购买', 3.6)
  else if (killed && state.companion) notice(state, `${state.companion.name}${state.defibrillatorReady ? '倒地，靠近后长按除颤仪救起' : '阵亡'}`, 4)
  return true
}

function detonateBarrel(state: RaidState, barrel: RaidBarrel) {
  if (barrel.exploded) return
  barrel.exploded = true
  barrel.hp = 0
  const radius = 3.75
  state.events.push({ type: 'explosion', x: barrel.x, z: barrel.z, radius })
  emitNoise(state, barrel.x, barrel.z, 16)
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue
    const d = distance(barrel, enemy)
    if (d <= radius) {
      const falloff = 1 - (d / radius) * .45
      const dmg = Math.round(98 * falloff)
      const dx = d > .01 ? (enemy.x - barrel.x) / d : 1
      const dz = d > .01 ? (enemy.z - barrel.z) / d : 0
      hurtEnemy(state, enemy, dmg, dx, dz, 7.6, true, 'explosion')
    }
  }
  for (const member of raidTeam(state)) {
    const d = distance(barrel, member)
    if (d > radius * .84) continue
    const dx = d > .01 ? (member.x - barrel.x) / d : 1
    const dz = d > .01 ? (member.z - barrel.z) / d : 0
    hurtRaidMember(state, member, Math.round(28 * (1 - d / radius * .48)), dx, dz, '油桶爆炸', 5.8, 'explosion')
  }
  for (const other of state.barrels) {
    if (!other.exploded && distance(barrel, other) <= radius) other.fuse = Math.max(other.fuse, .18)
  }
}

function hitBarrel(state: RaidState, barrel: RaidBarrel, damage: number) {
  if (barrel.exploded) return
  barrel.hp = Math.max(0, barrel.hp - damage)
  state.events.push({ type: 'barrelHit', x: barrel.x, z: barrel.z, ignited: barrel.hp <= 0 })
  if (barrel.hp <= 0) detonateBarrel(state, barrel)
}

function melee(state: RaidState, weapon: MeleeWeapon) {
  const axe = weapon === 'axe'
  const { range, damage, cooldown } = MELEE_ATTACKS[weapon]
  const enemy = nearestEnemy(state, range)
  state.player.cooldown = cooldown
  let hitCount = 0
  const crit = false
  if (enemy) {
    state.player.angle = Math.atan2(enemy.z - state.player.z, enemy.x - state.player.x)
    const dirX = Math.cos(state.player.angle), dirZ = Math.sin(state.player.angle)
    hurtEnemy(state, enemy, damage, dirX, dirZ, axe ? 4.4 : 1.4)
    hitCount++
    if (axe) {
      for (const other of state.enemies) {
        if (other === enemy || other.hp <= 0) continue
        const d = distance(state.player, other)
        if (d <= range && angleDistance(Math.atan2(other.z - state.player.z, other.x - state.player.x), state.player.angle) < 1.05) {
          const odx = (other.x - state.player.x) / Math.max(.01, d)
          const odz = (other.z - state.player.z) / Math.max(.01, d)
          hurtEnemy(state, other, 28, odx, odz, 3.6, false)
          hitCount++
        }
      }
    }
    state.lungeTimer = axe ? .11 : .05
    state.lungeAngle = state.player.angle
  } else {
    for (const barrel of state.barrels) {
      if (barrel.exploded) continue
      const d = distance(state.player, barrel)
      if (d <= (axe ? 2 : range) && angleDistance(Math.atan2(barrel.z - state.player.z, barrel.x - state.player.x), state.player.angle) < 1.0) {
        hitBarrel(state, barrel, axe ? 25 : 5)
        hitCount++
        if (!axe) break
      }
    }
    if (!hitCount) notice(state, '近战范围内没有敌人', 1.2)
  }
  state.events.push({ type: 'melee', weapon, actorId: state.player.id, x: state.player.x, z: state.player.z, angle: state.player.angle, hitCount, crit })
  if (axe) state.tracers.push({ id: state.elapsed + state.rng(), x: state.player.x, z: state.player.z, angle: state.player.angle, life: .13, color: '#dceaf2' })
}

function startReload(state: RaidState, weapon: FirearmId) {
  if (state.reloadTimer > 0 || state.magSize <= 0) return false
  state.magAmmo = Math.min(state.magAmmo, state.ammo)
  if (state.magAmmo >= state.magSize || state.ammo <= state.magAmmo) return false
  const duration = FIREARMS[weapon].reloadTime
  state.reloadTimer = duration
  state.reloadDuration = duration
  state.events.push({ type: 'reload', weapon, duration })
  return true
}

function shoot(state: RaidState, weapon: FirearmId) {
  const gun = FIREARMS[weapon]
  state.player.cooldown = gun.cooldown
  consumeAmmoRound(state)
  state.magAmmo = Math.min(state.ammo, Math.max(0, state.magAmmo - 1))
  const angle = state.assistedAim?.angle ?? state.player.angle
  const spreadScale = 1 + state.spread * .35
  const enemyDamage = new Map<RaidEnemy, { dmg: number; hits: number; dx: number; dz: number }>()
  const barrelDamage = new Map<RaidBarrel, number>()
  const pellets: RaidPelletTrace[] = []
  for (const { offset, damage } of gun.pellets) {
    const pelletAngle = angle + offset * spreadScale
    const res = raycastShot(state, state.player.x, state.player.z, pelletAngle, gun.range)
    pellets.push({ endX: res.endX, endZ: res.endZ, hitKind: res.hitKind })
    if (res.hitEnemy) {
      const entry = enemyDamage.get(res.hitEnemy) ?? { dmg: 0, hits: 0, dx: 0, dz: 0 }
      entry.dmg += damage
      entry.hits++
      entry.dx += Math.cos(pelletAngle)
      entry.dz += Math.sin(pelletAngle)
      enemyDamage.set(res.hitEnemy, entry)
    } else if (res.hitBarrel) {
      barrelDamage.set(res.hitBarrel, (barrelDamage.get(res.hitBarrel) ?? 0) + damage)
    }
  }
  for (const [enemy, info] of enemyDamage) {
    const len = Math.hypot(info.dx, info.dz) || 1
    hurtEnemy(state, enemy, info.dmg, info.dx / len, info.dz / len, (3.2 + info.hits * .7) * gun.recoil, info.hits >= 4)
  }
  for (const [barrel, dmg] of barrelDamage) hitBarrel(state, barrel, dmg)

  state.spread = Math.min(1, state.spread + .55 * gun.recoil)
  state.player.vx = (state.player.vx ?? 0) - Math.cos(angle) * 1.1 * gun.recoil
  state.player.vz = (state.player.vz ?? 0) - Math.sin(angle) * 1.1 * gun.recoil
  emitNoise(state, state.player.x, state.player.z, 13.5)
  state.events.push({ type: 'shot', actorId: state.player.id, x: state.player.x, z: state.player.z, angle, friendly: true, weapon, pellets })
  state.tracers.push({ id: state.elapsed + state.rng(), x: state.player.x, z: state.player.z, angle, life: .12, color: weapon === 'rifle' ? '#a8dbff' : weapon === 'pistol' ? '#a8f0dd' : '#ffd48a' })
  if (state.ammo === 0) {
    state.activeWeapon = meleeWeapon(state.session.loadout)
    state.assistedAim = null
    state.reloadTimer = 0
    state.reloadDuration = 0
    notice(state, `弹药耗尽，已切换至${weaponName(state.activeWeapon)}。`)
  } else if (state.magAmmo === 0) {
    startReload(state, weapon)
    notice(state, `弹夹打空，正在更换${AMMO_DEFS[gun.ammo].name}…`, 1.4)
  }
}

export function raiderDamage(enemy: Pick<RaidEnemy, 'elite'>, damage: number) {
  return Math.round(damage * (enemy.elite ? .56 : .46))
}

function shootRaider(state: RaidState, enemy: RaidEnemy, weapon: FirearmId) {
  if (!enemy.loadout || enemy.loadout.ammo <= 0) return
  enemy.loadout.ammo--
  const angle = enemy.telegraphAngle ?? enemy.angle
  const range = raiderShotRange(weapon)
  const speed = RAIDER_SHOT_SPEED[weapon]
  for (const { offset, damage } of FIREARMS[weapon].pellets) {
    const pelletAngle = angle + offset
    const dx = Math.cos(pelletAngle), dz = Math.sin(pelletAngle)
    const wallT = shotPathDistance(state, enemy.x, enemy.z, pelletAngle, RAID_MUZZLE_OFFSET)
    const barrelHit = raycastBarrel(state, enemy.x, enemy.z, dx, dz, wallT)
    const muzzle = barrelHit?.distance ?? wallT
    state.projectiles.push({
      id: state.nextId++, x: enemy.x + dx * muzzle, z: enemy.z + dz * muzzle,
      angle: pelletAngle, speed, damage: raiderDamage(enemy, damage), rangeLeft: range - muzzle,
    })
  }
  state.events.push({
    type: 'shot', actorId: enemy.id, x: enemy.x, z: enemy.z, angle, friendly: false, weapon, pellets: [],
  })
}

function strikeRaider(state: RaidState, enemy: RaidEnemy, weapon: MeleeWeapon, target: RaidTeamMember, toTarget: number, inReach: boolean) {
  const angle = enemy.telegraphAngle ?? enemy.angle
  const hit = inReach && angleDistance(angle, toTarget) <= .85 && hurtRaidMember(
    state, target, raiderDamage(enemy, MELEE_ATTACKS[weapon].damage), Math.cos(angle), Math.sin(angle),
    weapon === 'axe' ? '敌方斧击' : '敌方拳击', weapon === 'axe' ? 3.2 : 1.8,
  )
  state.events.push({ type: 'melee', weapon, actorId: enemy.id, x: enemy.x, z: enemy.z, angle, hitCount: Number(hit), crit: false })
}

function updateProjectiles(state: RaidState, dt: number) {
  const team = raidTeam(state)
  // Aggregate multi-pellet hits (e.g. close-range shotgun blasts) landing in the same tick
  // so hurtCooldown does not swallow 4 of the 5 buckshot pellets.
  const memberHits = new Map<RaidTeamMember, { damage: number; dx: number; dz: number; count: number }>()
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i]!
    const travel = Math.min(p.rangeLeft, p.speed * dt)
    const dx = Math.cos(p.angle), dz = Math.sin(p.angle)
    const wallT = shotPathDistance(state, p.x, p.z, p.angle, travel)
    const barrelHit = raycastBarrel(state, p.x, p.z, dx, dz, wallT)
    const stop = barrelHit?.distance ?? wallT
    const impact = barrelHit ? 'barrel' : wallT < travel ? 'obstacle' : null
    let target: RaidTeamMember | undefined
    let hitDistance = stop
    for (const member of team) {
      if (member.hp <= 0 || (member === state.player && state.dodgeInvuln > 0)) continue
      const t = rayCircle(p.x, p.z, dx, dz, member.x, member.z, PLAYER_RADIUS + .11, hitDistance)
      if (t >= 0 && (t < hitDistance || (!target && !impact))) {
        target = member
        hitDistance = t
      }
    }
    // Check the swept shot only up to its first real impact. A round passing
    // through a dodging player still travels towards the rest of the squad.
    const origin = state.dodgeOrigin
    if (origin && (
      rayCircle(p.x, p.z, dx, dz, origin.x, origin.z, PLAYER_RADIUS + .11, hitDistance) >= 0 ||
      rayCircle(p.x, p.z, dx, dz, state.player.x, state.player.z, PLAYER_RADIUS + .11, hitDistance) >= 0
    )) perfectDodge(state)
    if (target) {
      const entry = memberHits.get(target) ?? { damage: 0, dx: 0, dz: 0, count: 0 }
      entry.damage += p.damage
      entry.dx += dx
      entry.dz += dz
      entry.count++
      memberHits.set(target, entry)
      state.projectiles.splice(i, 1)
      continue
    }
    p.x += dx * stop
    p.z += dz * stop
    p.rangeLeft -= stop
    if (impact) state.events.push({ type: 'bulletImpact', x: p.x, z: p.z, angle: p.angle, kind: impact })
    if (barrelHit) hitBarrel(state, barrelHit.barrel, p.damage)
    if (impact || p.rangeLeft <= 0) state.projectiles.splice(i, 1)
  }
  for (const [member, info] of memberHits) {
    const len = Math.hypot(info.dx, info.dz) || 1
    hurtRaidMember(state, member, info.damage, info.dx / len, info.dz / len, '敌方射击', 2.4 + Math.min(2, (info.count - 1) * .5))
  }
}

function enemyCanSee(state: RaidState, enemy: RaidEnemy, target: RaidTeamMember) {
  const range = distance(enemy, target)
  return target.hp > 0 && range <= enemy.sightRange
    && (range < .05 || angleDistance(enemy.angle, Math.atan2(target.z - enemy.z, target.x - enemy.x)) <= ENEMY_VISION_HALF_ANGLE)
    && hasLineOfSight(state, enemy.x, enemy.z, target.x, target.z)
}

function updateEnemyPerception(state: RaidState, dt: number, footstepRadius: number) {
  const witnesses: RaidEnemy[] = []
  const team = raidTeam(state)
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue
    enemy.pursuitTimer = Math.max(0, (enemy.pursuitTimer ?? 0) - dt)
    const range = distance(enemy, state.player)
    const hearsSteps = footstepRadius > 0 && range <= Math.min(enemy.hearingRange, footstepRadius)
    const hearsNoise = state.noiseTimer > 0
      && Math.hypot(enemy.x - state.noiseX, enemy.z - state.noiseZ) <= Math.min(enemy.hearingRange, state.noiseRadius)
    if (hearsSteps || team.some(member => enemyCanSee(state, enemy, member))) {
      if (enemy.alertLevel !== 'spotted' && enemy.kind !== 'bear') witnesses.push(enemy)
      spotEnemy(state, enemy, true)
    } else if (hearsNoise) {
      spotEnemy(state, enemy, true)
    }
  }
  for (const witness of witnesses) {
    for (const ally of state.enemies) {
      if (ally.kind === witness.kind && distance(ally, witness) <= ALLIED_ALERT_RADIUS) spotEnemy(state, ally, true)
    }
  }
}

function enemyTarget(state: RaidState, enemy: RaidEnemy) {
  const team = raidTeam(state)
  if (team.length === 1) return state.player
  if (enemy.aiState === 'telegraph' || enemy.aiState === 'attack') {
    return team.find(member => member.id === enemy.telegraphTargetId) ?? state.player
  }
  let best = state.player
  let bestRange = state.player.hp > 0 && hasLineOfSight(state, enemy.x, enemy.z, state.player.x, state.player.z)
    ? distance(enemy, state.player)
    : Infinity
  for (const member of team) {
    if (member === state.player || member.hp <= 0) continue
    const gap = distance(enemy, member)
    if (gap <= enemy.sightRange && gap < bestRange && hasLineOfSight(state, enemy.x, enemy.z, member.x, member.z)) {
      best = member
      bestRange = gap
    }
  }
  return best
}

export function slamRadius(enemy: RaidEnemy) {
  return enemy.boss ? 3.65 : enemy.elite ? 3.25 : 3
}

function frostPattern(target: RaidPoint, angle: number, enraged: boolean): RaidImpactZone[] {
  const { x, z } = target
  const zones = [{ x, z, radius: 2.15 }]
  if (enraged) {
    for (const offset of [-3.25, 3.25]) {
      zones.push({ x: x - Math.sin(angle) * offset, z: z + Math.cos(angle) * offset, radius: 1.85 })
    }
  }
  return zones
}

function landBearAttack(state: RaidState, enemy: RaidEnemy, team: RaidTeamMember[]) {
  const frost = enemy.telegraphKind === 'frost' ? enemy.frostZones : undefined
  const zones = frost ?? [{ x: enemy.x, z: enemy.z, radius: slamRadius(enemy) }]
  if (frost) state.events.push({ type: 'frost', enemyId: enemy.id, zones })
  else state.events.push({ type: 'slam', enemyId: enemy.id, ...zones[0]! })
  const hits = (point: RaidPoint) => zones.some(zone => distance(zone, point) <= zone.radius) &&
    hasLineOfSight(state, enemy.x, enemy.z, point.x, point.z)
  if (state.dodgeOrigin && hits(state.dodgeOrigin)) perfectDodge(state)
  const label = frost ? '兽王冰刺' : enemy.boss ? '兽王震地' : enemy.elite ? '精英暴熊震击' : '巨熊重击'
  // Overlapping ice circles only cause one hit per squad member.
  for (const member of team) {
    if (!hits(member)) continue
    const d = Math.max(.01, distance(enemy, member))
    hurtRaidMember(state, member, enemy.damage, (member.x - enemy.x) / d, (member.z - enemy.z) / d, label, 7.4)
  }
  enemy.stateTimer = .22
  enemy.cooldown = enemy.boss ? (enemy.boss === 'rage' ? 1.48 : 2.1) : enemy.elite ? .84 : 1
}

function updateEnemies(state: RaidState, dt: number, footstepRadius: number) {
  updateEnemyPerception(state, dt, footstepRadius)
  const team = raidTeam(state)
  let activeRaiderAims = state.enemies.filter(enemy => enemy.hp > 0 && enemy.aiState === 'telegraph' && enemy.telegraphKind === 'aim').length
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue
    enemy.cooldown = Math.max(0, enemy.cooldown - dt)
    enemy.wander -= dt
    enemy.hitFlash = Math.max(0, (enemy.hitFlash ?? 0) - dt * 5.5)
    enemy.alertTimer = Math.max(0, (enemy.alertTimer ?? 0) - dt)
    const radius = enemy.kind === 'bear' ? .5 : .32
    moveWithKnockback(state, enemy, dt, radius)
    if (enemy.alertLevel === 'spotted' && (enemy.pursuitTimer ?? 0) <= 0) {
      enemy.alertLevel = 'none'
      enemy.aiState = 'patrol'
    }

    const ai = enemy.aiState ?? 'patrol'
    if (enemy.alertLevel === 'spotted') {
      const target = enemyTarget(state, enemy)
      const range = distance(enemy, target)
      const los = hasLineOfSight(state, enemy.x, enemy.z, target.x, target.z)
      const toTarget = Math.atan2(target.z - enemy.z, target.x - enemy.x)
      const weapon = enemy.kind === 'raider' ? raiderWeapon(enemy) : undefined
      const ranged = weapon !== undefined && isFirearm(weapon)
      const attackRange = weapon ? (ranged ? raiderShotRange(weapon) : MELEE_ATTACKS[weapon].range) : 0
      const inRange = target.hp > 0 && range <= attackRange && los
      if (ai === 'telegraph') {
        if (enemy.telegraphKind === 'aim' && !inRange) {
          enemy.aiState = 'recover'
          enemy.stateTimer = .45
          enemy.cooldown = .45
          continue
        }
        enemy.stateTimer = (enemy.stateTimer ?? 0) - dt
        const frac = enemy.telegraphDuration ? (enemy.stateTimer ?? 0) / enemy.telegraphDuration : 0
        if ((enemy.telegraphKind === 'aim' || enemy.telegraphKind === 'strike') && frac > .3) {
          enemy.angle += angleDiff(enemy.angle, toTarget) * Math.min(1, dt * 12)
          enemy.telegraphAngle = enemy.angle
        } else if (enemy.telegraphKind === 'lunge' && frac > .28) {
          enemy.angle += angleDiff(enemy.angle, toTarget) * Math.min(1, dt * 12)
          enemy.telegraphAngle = enemy.angle
        }
        if ((enemy.stateTimer ?? 0) <= 0) {
          enemy.aiState = 'attack'
          if (enemy.kind === 'wolf') {
            enemy.stateTimer = .24
            enemy.angle = enemy.telegraphAngle ?? toTarget
          } else if (enemy.kind === 'bear') {
            landBearAttack(state, enemy, team)
          } else if (weapon) {
            if (ranged) shootRaider(state, enemy, weapon)
            else strikeRaider(state, enemy, weapon, target, toTarget, inRange)
            const recSpec = ranged ? RAIDER_RECOVERY_DURATION[weapon] : null
            const recover = recSpec ? (enemy.elite ? recSpec.elite : recSpec.base) : .68
            enemy.aiState = 'recover'
            enemy.stateTimer = recover
            enemy.cooldown = recover
            enemy.strafeDir = -(enemy.strafeDir ?? 1)
          }
        }
        continue
      }
      if (ai === 'attack') {
        enemy.stateTimer = (enemy.stateTimer ?? 0) - dt
        if (enemy.kind === 'wolf') {
          const a = enemy.telegraphAngle ?? enemy.angle
          const dashSpd = enemy.elite ? 11.4 : 10.2
          moveActor(state, enemy, Math.cos(a) * dashSpd * dt, Math.sin(a) * dashSpd * dt, radius)
          const inBiteRange = (point: RaidPoint) => distance(enemy, point) <= 1.12 && hasLineOfSight(state, enemy.x, enemy.z, point.x, point.z)
          const victim = team.find(member => member.hp > 0 && inBiteRange(member))
          if (state.dodgeOrigin && inBiteRange(state.dodgeOrigin)) perfectDodge(state)
          if (victim) {
            hurtRaidMember(state, victim, enemy.damage, Math.cos(a), Math.sin(a), enemy.elite ? '霜鬃狼王' : '寒霜恶狼', 4.0)
            enemy.stateTimer = 0
          }
          if ((enemy.stateTimer ?? 0) <= 0) {
            enemy.aiState = 'recover'
            enemy.stateTimer = .28
            enemy.cooldown = enemy.elite ? .42 : .55
          }
        } else {
          if ((enemy.stateTimer ?? 0) <= 0) {
            enemy.aiState = 'recover'
            enemy.stateTimer = enemy.boss ? .68 : .38
          }
        }
        continue
      }
      if (ai === 'recover') {
        enemy.stateTimer = (enemy.stateTimer ?? 0) - dt
        enemy.angle += angleDiff(enemy.angle, toTarget) * Math.min(1, dt * 8)
        if ((enemy.stateTimer ?? 0) <= 0) enemy.aiState = 'chase'
        continue
      }

      // Use flow-field routing around room walls & through doorways when line-of-sight is blocked.
      const chaseHeading = !los && target === state.player ? (flowAngleFrom(state.nav, enemy.x, enemy.z) ?? toTarget) : toTarget
      enemy.angle += angleDiff(enemy.angle, los ? toTarget : chaseHeading) * Math.min(1, dt * 12)
      if (weapon) {
        if (inRange && enemy.cooldown <= 0 && (!ranged || activeRaiderAims < MAX_SIMULTANEOUS_RAIDER_AIMS)) {
          if (ranged) activeRaiderAims++
          const kind = ranged ? 'aim' : 'strike'
          enemy.aiState = 'telegraph'
          enemy.telegraphKind = kind
          const teleSpec = ranged ? RAIDER_TELEGRAPH_DURATION[weapon] : null
          enemy.telegraphDuration = teleSpec ? (enemy.elite ? teleSpec.elite : teleSpec.base) : weapon === 'axe' ? .52 : .42
          enemy.stateTimer = enemy.telegraphDuration
          enemy.telegraphAngle = toTarget
          enemy.telegraphTargetId = target.id
          state.events.push({ type: 'telegraph', enemyId: enemy.id, enemyKind: enemy.kind, kind, x: enemy.x, z: enemy.z, angle: toTarget })
        } else {
          const strafe = ranged && inRange
          const moveAngle = strafe ? toTarget + (enemy.strafeDir ?? 1) * Math.PI / 2 : chaseHeading
          const speedMul = strafe ? .62 : 1
          moveEnemy(state, enemy, moveAngle, enemy.speed * speedMul, dt, radius)
        }
      } else if (enemy.kind === 'wolf') {
        if (range <= 4.1 && los && enemy.cooldown <= 0) {
          enemy.aiState = 'telegraph'
          enemy.telegraphKind = 'lunge'
          enemy.telegraphDuration = enemy.elite ? .26 : .31
          enemy.stateTimer = enemy.telegraphDuration
          enemy.telegraphAngle = toTarget
          enemy.telegraphTargetId = target.id
          state.events.push({ type: 'telegraph', enemyId: enemy.id, enemyKind: enemy.kind, kind: 'lunge', x: enemy.x, z: enemy.z, angle: toTarget })
        } else {
          // Flanking angle when approaching in open ground; clean doorway steering behind walls.
          const flankOffset = los && range > 4.2 ? (enemy.strafeDir ?? 1) * .32 : 0
          const chaseAngle = chaseHeading + flankOffset
          moveEnemy(state, enemy, chaseAngle, enemy.speed, dt, radius)
        }
      } else {
        // Bear charges faster at mid-range and slams up close!
        if (range <= (enemy.boss ? 8.5 : 2.85) && los && enemy.cooldown <= 0) {
          const frost = enemy.boss && range > 3.15
          enemy.aiState = 'telegraph'
          enemy.telegraphKind = frost ? 'frost' : 'slam'
          enemy.telegraphDuration = frost ? 1.05 : enemy.boss ? .8 : enemy.elite ? .46 : .52
          enemy.stateTimer = enemy.telegraphDuration
          // Snapshot both aim and pattern. Crossing half health cannot expand a live warning.
          enemy.frostZones = frost ? frostPattern(target, toTarget, enemy.boss === 'rage') : undefined
          enemy.telegraphX = frost ? target.x : enemy.x
          enemy.telegraphZ = frost ? target.z : enemy.z
          enemy.telegraphAngle = toTarget
          enemy.telegraphTargetId = target.id
          state.events.push({ type: 'telegraph', enemyId: enemy.id, enemyKind: enemy.kind, kind: enemy.telegraphKind, x: enemy.telegraphX, z: enemy.telegraphZ, angle: toTarget })
        } else if (enemy.boss && los && range < 1.8) {
          // Leave enough space for the player to read the boss's next wind-up.
          continue
        } else {
          const chargeBoost = range > 3.2 && range < 7.6 && los ? 1.48 : 1
          moveEnemy(state, enemy, chaseHeading, enemy.speed * chargeBoost, dt, radius)
        }
      }
    } else {
      enemy.aiState = 'patrol'
      if (enemy.wander <= 0) { enemy.wander = 1.4 + state.rng() * 2.2; enemy.wanderAngle += (state.rng() - .5) * 2.4 }
      const beforeX = enemy.x, beforeZ = enemy.z
      enemy.angle += angleDiff(enemy.angle, enemy.wanderAngle) * Math.min(1, dt * 4.5)
      const stepSpeed = enemy.speed * .26
      moveEnemy(state, enemy, enemy.wanderAngle, stepSpeed, dt, radius)
      if (stepSpeed * dt > .01 && Math.hypot(enemy.x - beforeX, enemy.z - beforeZ) < stepSpeed * dt * .28) {
        enemy.wanderAngle += Math.PI * (.65 + state.rng() * .7)
        enemy.wander = .8 + state.rng() * 1.4
      }
    }
  }
}

function nearestCompanionEnemy(state: RaidState, companion: RaidActor, requirePlayerProximity: boolean) {
  let target: RaidEnemy | undefined
  let closest = COMPANION_COMBAT_RADIUS
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0 || (requirePlayerProximity && distance(state.player, enemy) > COMPANION_COMBAT_RADIUS)) continue
    const gap = distance(companion, enemy)
    if (gap >= closest || !hasLineOfSight(state, companion.x, companion.z, enemy.x, enemy.z)) continue
    target = enemy
    closest = gap
  }
  return target
}

function updateCompanion(state: RaidState, dt: number) {
  const companion = state.companion
  if (!companion || companion.hp <= 0) return
  moveWithKnockback(state, companion, dt)
  companion.cooldown = Math.max(0, companion.cooldown - dt)
  const axeTarget = companion.ammo <= 0 && state.extractionProgress === 0 ? nearestCompanionEnemy(state, companion, true) : undefined
  const destination = axeTarget ?? {
    x: state.player.x - Math.cos(state.player.angle) * 1.25 - Math.sin(state.player.angle) * .45,
    z: state.player.z - Math.sin(state.player.angle) * 1.25 + Math.cos(state.player.angle) * .45,
  }
  const gap = distance(companion, destination)
  const stoppingDistance = axeTarget ? MELEE_ATTACKS.axe.range - .2 : .95
  if (gap > stoppingDistance) {
    const directAngle = Math.atan2(destination.z - companion.z, destination.x - companion.x)
    const moveAngle = !axeTarget && !hasLineOfSight(state, companion.x, companion.z, state.player.x, state.player.z)
      ? (flowAngleFrom(state.nav, companion.x, companion.z) ?? directAngle)
      : directAngle
    companion.angle += angleDiff(companion.angle, moveAngle) * Math.min(1, dt * 9)
    const step = Math.min(4.6, gap * 2.4) * dt
    const travel = axeTarget ? Math.min(step, gap - stoppingDistance) : step
    moveActor(state, companion, Math.cos(moveAngle) * travel, Math.sin(moveAngle) * travel)
  }
  if (companion.cooldown > 0) return
  if (axeTarget) {
    if (distance(companion, axeTarget) > MELEE_ATTACKS.axe.range
        || !hasLineOfSight(state, companion.x, companion.z, axeTarget.x, axeTarget.z)) return
    companion.angle = Math.atan2(axeTarget.z - companion.z, axeTarget.x - companion.x)
    companion.cooldown = COMPANION_AXE_COOLDOWN
    hurtEnemy(state, axeTarget, COMPANION_AXE_DAMAGE, Math.cos(companion.angle), Math.sin(companion.angle), 2.6, false, 'companion')
    state.events.push({
      type: 'melee', weapon: 'axe', actorId: companion.id, x: companion.x, z: companion.z,
      angle: companion.angle, hitCount: 1, crit: false,
    })
    return
  }

  if (companion.ammo <= 0) return
  const target = nearestCompanionEnemy(state, companion, false)
  if (!target) return

  companion.angle = Math.atan2(target.z - companion.z, target.x - companion.x)
  companion.cooldown = 1.35
  companion.ammo--
  const dx = Math.cos(companion.angle), dz = Math.sin(companion.angle)
  hurtEnemy(state, target, 17, dx, dz, 1.8, false, 'companion')
  state.events.push({
    type: 'shot', actorId: companion.id, x: companion.x, z: companion.z, angle: companion.angle,
    friendly: true, weapon: 'rifle', pellets: [{ endX: target.x, endZ: target.z, hitKind: 'enemy' }],
  })
  state.tracers.push({ id: state.elapsed + state.rng(), x: companion.x, z: companion.z, angle: companion.angle, life: .12, color: '#8ed8c2' })
}

function updateDrone(state: RaidState, dt: number) {
  const drone = state.drone
  if (!drone) return
  drone.scanPhase += dt * 1.45
  drone.cooldown = Math.max(0, drone.cooldown - dt)

  const heading = state.player.angle
  const lead = state.extractionProgress > 0 ? 1.1 : DRONE_SCOUT_LEAD
  const orbitX = Math.cos(drone.scanPhase) * .85
  const orbitZ = Math.sin(drone.scanPhase * 1.3) * .75
  const desiredX = clamp(state.player.x + Math.cos(heading) * lead + orbitX, 1.2, RAID_WORLD_SIZE - 1.2)
  const desiredZ = clamp(state.player.z + Math.sin(heading) * lead + orbitZ, 1.2, RAID_WORLD_SIZE - 1.2)
  const dx = desiredX - drone.x
  const dz = desiredZ - drone.z
  const dist = Math.hypot(dx, dz)
  const desiredSpeed = Math.min(DRONE_SPEED, dist * 2.8)
  const targetVx = dist > .05 ? dx / dist * desiredSpeed : 0
  const targetVz = dist > .05 ? dz / dist * desiredSpeed : 0
  const blend = 1 - Math.exp(-dt * 6.5)
  drone.vx += (targetVx - drone.vx) * blend
  drone.vz += (targetVz - drone.vz) * blend
  drone.x = clamp(drone.x + drone.vx * dt, 1.1, RAID_WORLD_SIZE - 1.1)
  drone.z = clamp(drone.z + drone.vz * dt, 1.1, RAID_WORLD_SIZE - 1.1)

  let target: RaidEnemy | undefined
  let closest = DRONE_FIRE_RANGE
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0 || !isPointVisible(state.fog, enemy.x, enemy.z)) continue
    const gap = distance(drone, enemy)
    if (gap <= closest) {
      closest = gap
      target = enemy
    }
  }

  const desiredAngle = target
    ? Math.atan2(target.z - drone.z, target.x - drone.x)
    : Math.hypot(drone.vx, drone.vz) > .4 ? Math.atan2(drone.vz, drone.vx) : heading
  drone.angle += angleDiff(drone.angle, desiredAngle) * Math.min(1, dt * 10)

  if (!target || drone.cooldown > 0) return
  const aim = Math.atan2(target.z - drone.z, target.x - drone.x)
  drone.angle = aim
  drone.cooldown = DRONE_COOLDOWN
  hurtEnemy(state, target, DRONE_DAMAGE, Math.cos(aim), Math.sin(aim), 1.1, false, 'drone')
  state.events.push({
    type: 'supportShot', kind: 'drone', x: drone.x, z: drone.z, angle: aim,
    endX: target.x, endZ: target.z, hitKind: 'enemy',
  })
  state.tracers.push({ id: state.elapsed + state.rng(), x: drone.x, z: drone.z, angle: aim, life: .12, color: '#6eeeff' })
}

function updateWheelbot(state: RaidState, dt: number) {
  const bot = state.wheelbot
  if (!bot || bot.hp <= 0) return
  moveWithKnockback(state, bot, dt, WHEELBOT_RADIUS)
  bot.cooldown = Math.max(0, bot.cooldown - dt)
  bot.recoil = Math.max(0, bot.recoil - dt * 6)

  const heading = state.player.angle
  const forward = state.extractionProgress > 0 ? .5 : 1.45
  const side = state.extractionProgress > 0 ? .95 : 1.35
  const destination = {
    x: clamp(state.player.x + Math.cos(heading) * forward + Math.sin(heading) * side, 1, RAID_WORLD_SIZE - 1),
    z: clamp(state.player.z + Math.sin(heading) * forward - Math.cos(heading) * side, 1, RAID_WORLD_SIZE - 1),
  }
  const gap = distance(bot, destination)
  if (gap > .75) {
    const directAngle = Math.atan2(destination.z - bot.z, destination.x - bot.x)
    const moveAngle = !hasLineOfSight(state, bot.x, bot.z, state.player.x, state.player.z)
      ? (flowAngleFrom(state.nav, bot.x, bot.z) ?? directAngle)
      : directAngle
    bot.angle += angleDiff(bot.angle, moveAngle) * Math.min(1, dt * 10)
    const step = Math.min(WHEELBOT_SPEED, gap * 2.7) * dt
    moveActor(state, bot, Math.cos(moveAngle) * step, Math.sin(moveAngle) * step, WHEELBOT_RADIUS)
  }

  let target: RaidEnemy | undefined
  let closest = WHEELBOT_FIRE_RANGE
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0 || !isPointVisible(state.fog, enemy.x, enemy.z)) continue
    const dist = distance(bot, enemy)
    if (dist > closest || !hasLineOfSight(state, bot.x, bot.z, enemy.x, enemy.z)) continue
    closest = dist
    target = enemy
  }

  const desiredTurret = target ? Math.atan2(target.z - bot.z, target.x - bot.x) : heading
  bot.turretAngle += angleDiff(bot.turretAngle, desiredTurret) * Math.min(1, dt * 12)

  if (!target || bot.cooldown > 0) return
  const aim = Math.atan2(target.z - bot.z, target.x - bot.x)
  bot.turretAngle = aim
  bot.cooldown = WHEELBOT_COOLDOWN
  bot.recoil = 1
  hurtEnemy(state, target, WHEELBOT_DAMAGE, Math.cos(aim), Math.sin(aim), 1.2, false, 'wheelbot')
  emitNoise(state, bot.x, bot.z, 9.5)
  state.events.push({
    type: 'supportShot', kind: 'wheelbot', x: bot.x, z: bot.z, angle: aim,
    endX: target.x, endZ: target.z, hitKind: 'enemy',
  })
  state.tracers.push({ id: state.elapsed + state.rng(), x: bot.x, z: bot.z, angle: aim, life: .12, color: '#ffcb6b' })
}

export function canReviveCompanion(state: RaidState) {
  const companion = state.companion
  return state.status === 'playing' && state.defibrillatorReady && companion?.hp === 0
    && distance(state.player, companion) <= 2 && hasLineOfSight(state, state.player.x, state.player.z, companion.x, companion.z)
}

export function stepRaid(state: RaidState, input: RaidInput, dt: number) {
  if (state.status !== 'playing' || dt <= 0) return
  state.events.length = 0
  state.elapsed = Math.min(state.session.duration, state.elapsed + dt)
  state.notice.ttl = Math.max(0, state.notice.ttl - dt)
  // Repeated frame steps can leave a tiny positive remainder on the firing frame.
  const remainingCooldown = state.player.cooldown - dt
  state.player.cooldown = remainingCooldown > 1e-9 ? remainingCooldown : 0
  for (const member of raidTeam(state)) member.hurtCooldown = Math.max(0, member.hurtCooldown - dt)
  state.dodgeCooldown = Math.max(0, state.dodgeCooldown - dt)
  state.dodgeInvuln = Math.max(0, state.dodgeInvuln - dt)
  if (state.dodgeInvuln <= DODGE_INVULN - PERFECT_WINDOW) state.dodgeOrigin = null
  state.counterTimer = Math.max(0, state.counterTimer - dt)
  state.lungeTimer = Math.max(0, state.lungeTimer - dt)
  state.noiseTimer = Math.max(0, state.noiseTimer - dt)
  state.spread = Math.max(0, state.spread - dt * 1.9)
  if (state.comboTimer > 0) {
    state.comboTimer -= dt
    if (state.comboTimer <= 0) state.combo = 0
  }
  state.tracers.forEach(tracer => { tracer.life -= dt })
  state.tracers = state.tracers.filter(tracer => tracer.life > 0)

  // Mid-raid hunter wave escalation for real extraction pressure
  if (state.elapsed >= 52 && state.reinforcementsSpawned === 0 && state.enemies.length > 0) {
    const searching = input.search && nearbySearchTarget(state)
    if (!searching || searching.kind !== 'container' || !searching.container.bossCache) spawnHunterWave(state, 'hunter')
  }

  for (const barrel of state.barrels) {
    if (!barrel.exploded && barrel.fuse > 0) {
      barrel.fuse -= dt
      if (barrel.fuse <= 0) detonateBarrel(state, barrel)
    }
  }

  const carriedWeapon = state.session.loadout.weapon
  if (input.switchWeapon && isFirearm(carriedWeapon)) {
    const next = isFirearm(state.activeWeapon) ? meleeWeapon(state.session.loadout) : carriedWeapon
    if (!isFirearm(next) || state.ammo > 0) {
      state.activeWeapon = next
      state.reloadTimer = 0
      state.reloadDuration = 0
      state.events.push({ type: 'weaponSwitch', weapon: next })
      notice(state, `已切换至${weaponName(next)}`, 1.4)
      if (isFirearm(next) && state.magAmmo <= 0 && state.ammo > 0) {
        startReload(state, next)
      }
    } else {
      notice(state, '弹药已耗尽', 1.4)
    }
  }

  if (state.reloadTimer > 0) {
    if (!isFirearm(state.activeWeapon)) {
      state.reloadTimer = 0
      state.reloadDuration = 0
    } else {
      state.reloadTimer = Math.max(0, state.reloadTimer - dt)
      if (state.reloadTimer === 0) {
        state.magAmmo = Math.min(state.magAmmo, state.ammo)
        const reserve = Math.max(0, state.ammo - state.magAmmo)
        state.magAmmo += Math.min(state.magSize - state.magAmmo, reserve)
        state.reloadDuration = 0
        state.events.push({ type: 'reloadComplete', weapon: state.activeWeapon })
      }
    }
  }

  if (input.reload && isFirearm(state.activeWeapon) && state.dodgeTimer <= 0 && state.reloadTimer <= 0) {
    if (startReload(state, state.activeWeapon)) {
      notice(state, `正在更换${AMMO_DEFS[FIREARMS[state.activeWeapon].ammo].name}…`, 1.2)
    }
  }

  const magnitude = Math.hypot(input.moveX, input.moveZ)
  const hasMove = magnitude > .05
  const normX = hasMove ? input.moveX / magnitude : 0
  const normZ = hasMove ? input.moveZ / magnitude : 0
  const { x: startX, z: startZ } = state.player

  if (state.dodgeTimer <= dt) {
    if (input.aimAngle !== undefined && Number.isFinite(input.aimAngle)) {
      state.player.angle = input.aimAngle
    } else if (hasMove) {
      state.player.angle = Math.atan2(normZ, normX)
    }
  }

  if (input.dodge && state.dodgeTimer <= 0 && state.dodgeCooldown <= 0 && state.stamina >= DODGE_COST && !state.staminaExhausted) {
    state.dodgeTimer = DODGE_DURATION
    state.dodgeInvuln = DODGE_INVULN
    state.dodgeCooldown = DODGE_COOLDOWN
    state.dodgeOrigin = { x: startX, z: startZ }
    state.player.vx = state.player.vz = 0
    state.lungeTimer = 0
    state.dodgeAngle = hasMove ? Math.atan2(normZ, normX) : state.player.angle
    state.stamina = Math.max(0, state.stamina - DODGE_COST)
    if (state.stamina < 6) state.staminaExhausted = true
    state.searchId = null
    state.searchProgress = 0
    state.extractionProgress = 0
    state.reviveProgress = 0
    state.events.push({ type: 'dodge', x: state.player.x, z: state.player.z, angle: state.dodgeAngle })
  }

  if (state.dodgeTimer > 0) {
    const rollStep = Math.min(state.dodgeTimer, dt)
    const t = (state.dodgeTimer - rollStep * .5) / DODGE_DURATION
    state.dodgeTimer -= rollStep
    state.sprinting = false
    const curve = .48 + Math.sin(t * Math.PI) * .72
    moveActor(state, state.player, Math.cos(state.dodgeAngle) * DODGE_SPEED * curve * rollStep, Math.sin(state.dodgeAngle) * DODGE_SPEED * curve * rollStep)
  } else {
    const wantsSprint = !!input.sprint && hasMove && !state.staminaExhausted && !input.search && !input.extract && !(input.revive && canReviveCompanion(state))
    state.sprinting = wantsSprint && state.stamina > 2
    if (state.sprinting) {
      state.stamina = Math.max(0, state.stamina - 26 * dt)
      if (state.stamina <= .5) { state.stamina = 0; state.staminaExhausted = true; state.sprinting = false }
    } else {
      state.stamina = Math.min(100, state.stamina + (hasMove ? 20 : 32) * dt)
      if (state.staminaExhausted && state.stamina >= 30) state.staminaExhausted = false
    }
    const targetSpeed = (state.sprinting ? PLAYER_SPRINT_SPEED : PLAYER_WALK_SPEED) * Math.min(1, magnitude)
    const targetVx = hasMove ? normX * targetSpeed : 0
    const targetVz = hasMove ? normZ * targetSpeed : 0
    const accel = hasMove ? 18 : 22
    const blend = 1 - Math.exp(-dt * accel)
    state.player.vx = (state.player.vx ?? 0) + (targetVx - (state.player.vx ?? 0)) * blend
    state.player.vz = (state.player.vz ?? 0) + (targetVz - (state.player.vz ?? 0)) * blend
    if (state.lungeTimer > 0) {
      moveActor(state, state.player, Math.cos(state.lungeAngle) * 3.8 * dt, Math.sin(state.lungeAngle) * 3.8 * dt)
    }
    if (Math.hypot(state.player.vx, state.player.vz) > .02) {
      moveActor(state, state.player, state.player.vx * dt, state.player.vz * dt)
    }
  }

  const madeFootsteps = hasMove && Math.hypot(state.player.x - startX, state.player.z - startZ) > .1 * dt
  const footstepRadius = madeFootsteps ? (state.sprinting ? SPRINT_NOISE_RADIUS : WALK_NOISE_RADIUS) : 0

  if (input.heal && state.player.hp < state.player.maxHp && consumeFirstAid(state)) {
    const before = state.player.hp
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + 38)
    state.events.push({ type: 'heal', x: state.player.x, z: state.player.z, amount: Math.round(state.player.hp - before) })
    notice(state, '使用急救包，健康 +38')
  }

  updateNavFlowField(state.nav, state.obstacles, state.player.x, state.player.z)
  const activeZone = raidZoneAt(state.zones, state.player.x, state.player.z)
  if (activeZone) state.currentZoneName = activeZone.name
  refreshRaidFog(state)

  const usingMelee = input.attack && !input.fire
  state.assistedAim = input.aimAssist && !usingMelee && state.dodgeTimer <= 0 && isFirearm(state.activeWeapon) && state.ammo > 0
    ? resolveAimAssist(state, state.activeWeapon, input.aimAssist)
    : null

  if (state.dodgeTimer <= 0 && (input.fire || input.attack) && state.player.cooldown <= 0) {
    if (input.fire && isFirearm(state.activeWeapon) && state.ammo > 0) {
      if (state.reloadTimer > 0) {
        // Wait until the magazine reload completes
      } else if (state.magAmmo <= 0) {
        if (startReload(state, state.activeWeapon)) notice(state, '弹夹打空，正在换弹…', 1.2)
      } else {
        shoot(state, state.activeWeapon)
      }
    } else if (input.attack || !isFirearm(state.activeWeapon) || state.ammo <= 0) {
      melee(state, meleeWeapon(state.session.loadout))
    }
  }

  if (input.revive && !input.fire && !input.attack && state.dodgeTimer <= 0 && state.companion && canReviveCompanion(state)) {
    state.reviveProgress += dt
    if (state.reviveProgress + 1e-9 >= REVIVE_DURATION) {
      const companion = state.companion
      state.defibrillatorReady = false
      state.reviveProgress = 0
      companion.hp = Math.ceil(companion.maxHp / 2)
      companion.hurtCooldown = 1
      companion.vx = 0
      companion.vz = 0
      state.events.push({ type: 'heal', target: 'companion', x: companion.x, z: companion.z, amount: companion.hp })
      notice(state, `已救起${companion.name}，生命 +${companion.hp}`)
    }
  } else state.reviveProgress = 0

  const target = nearbySearchTarget(state)
  if (input.search && target && state.dodgeTimer <= 0) {
    if (state.searchId !== target.key) {
      state.searchId = target.key
      state.searchProgress = 0
      state.searchDuration = target.duration
    }
    state.searchProgress += dt
    if (state.searchProgress >= target.duration) {
      if (target.kind === 'container') lootContainer(state, target.container)
      else lootCorpse(state, target.enemy)
      state.searchId = null
      state.searchProgress = 0
      state.searchDuration = SEARCH_DURATION
    }
  } else {
    state.searchId = null
    state.searchProgress = 0
    state.searchDuration = SEARCH_DURATION
  }

  if (input.extract && atExtraction(state) && state.dodgeTimer <= 0) {
    state.extractionProgress += dt
    if (state.extractionProgress >= .25 && (state.searched > 0 || state.corpsesLooted > 0) && state.enemies.length > 0) {
      emitNoise(state, EXTRACTION_POINT.x, EXTRACTION_POINT.z, 18)
    }
    if (state.extractionProgress >= EXTRACT_DURATION) {
      state.status = 'extracted'
      state.events.push({ type: 'extract', x: state.player.x, z: state.player.z })
    }
  } else state.extractionProgress = 0

  updateProjectiles(state, dt)
  updateEnemies(state, dt, footstepRadius)
  updateCompanion(state, dt)
  updateDrone(state, dt)
  updateWheelbot(state, dt)
  refreshRaidFog(state)

  if (state.player.hp <= 0) state.status = 'defeated'
  if (state.elapsed >= state.session.duration && state.status === 'playing') {
    state.status = atExtraction(state) ? 'extracted' : 'timeout'
    if (state.status === 'extracted') state.events.push({ type: 'extract', x: state.player.x, z: state.player.z })
  }
}

export function raidResult(state: RaidState): RaidResult {
  syncAmmoAccounting(state)
  syncFirstAidAccounting(state)
  return {
    outcome: state.status === 'playing' ? 'abandoned' : state.status,
    health: state.player.hp, ammo: state.carriedAmmo, firstAid: state.carriedFirstAid,
    defibrillatorUsed: !!state.session.loadout.defibrillator && !state.defibrillatorReady,
    companionDefeated: state.companion?.hp === 0,
    wheelbotDestroyed: state.wheelbot?.hp === 0,
    loot: structuredClone(state.loot), kills: state.kills, searched: state.searched, corpsesLooted: state.corpsesLooted, elapsed: state.elapsed,
  }
}

export function abandonRaid(state: RaidState): RaidResult {
  if (state.status === 'playing') state.status = 'abandoned'
  return raidResult(state)
}

/** True isotropic 45° isometric screen-to-world ground mapping (equal horizontal & vertical speed). */
export function screenVectorToWorld(x: number, y: number) {
  return { x: (y + x) * Math.SQRT1_2, z: (y - x) * Math.SQRT1_2 }
}
