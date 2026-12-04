import type { RaidRect } from './raid'

export const FOG_GRID_SIZE = 80
export const PLAYER_VISION_RADIUS = 7.0
export const PLAYER_VISION_CONE_RADIUS = 12.5
export const COMPANION_VISION_RADIUS = 6.5
export const DRONE_VISION_RADIUS = 11.5
export const WHEELBOT_VISION_RADIUS = 7.8
export const WHEELBOT_VISION_CONE_RADIUS = 10.2
export const EXTRACTION_REVEAL_RADIUS = 3.2

const COVER_MIN_HEIGHT = .75
const CLOSE_AWARENESS_RADIUS = 1.25
const CLOSE_AWARENESS_SQ = CLOSE_AWARENESS_RADIUS * CLOSE_AWARENESS_RADIUS
const WALL_FACE_MARGIN = .55
const DEFAULT_CONE_INNER = .68
const DEFAULT_CONE_OUTER = 1.68

export interface RaidVisionSource {
  x: number
  z: number
  radius: number
  coneRadius?: number
  angle?: number
  coneInnerHalfAngle?: number
  coneOuterHalfAngle?: number
  ignoreCover?: boolean
}

export interface RaidFogState {
  size: number
  worldSize: number
  visible: Uint8Array
  explored: Uint8Array
  exploredCount: number
  version: number
}

interface FogBlocker {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  minDistSq: number
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function rayHitsBlocker(
  ox: number, oz: number,
  dx: number, dz: number,
  invDx: number, invDz: number,
  b: FogBlocker,
  maxDist: number,
) {
  // Fast directional half-space rejection before slab intersection
  if (dx > 0) {
    if (b.maxX < ox) return false
  } else if (dx < 0) {
    if (b.minX > ox) return false
  } else if (ox < b.minX || ox > b.maxX) {
    return false
  }
  if (dz > 0) {
    if (b.maxZ < oz) return false
  } else if (dz < 0) {
    if (b.minZ > oz) return false
  } else if (oz < b.minZ || oz > b.maxZ) {
    return false
  }

  let tmin = 0, tmax = maxDist
  if (dx !== 0) {
    let t1 = (b.minX - ox) * invDx
    let t2 = (b.maxX - ox) * invDx
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp }
    if (t1 > tmin) tmin = t1
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return false
  }
  if (dz !== 0) {
    let t1 = (b.minZ - oz) * invDz
    let t2 = (b.maxZ - oz) * invDz
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp }
    if (t1 > tmin) tmin = t1
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return false
  }
  return tmin >= 0 && tmin <= maxDist
}

export function createRaidFog(worldSize: number, size = FOG_GRID_SIZE): RaidFogState {
  const count = size * size
  return {
    size,
    worldSize,
    visible: new Uint8Array(count),
    explored: new Uint8Array(count),
    exploredCount: 0,
    version: 0,
  }
}

export function fogCellIndex(fog: RaidFogState, x: number, z: number) {
  const scale = fog.size / fog.worldSize
  const col = Math.max(0, Math.min(fog.size - 1, Math.floor(x * scale)))
  const row = Math.max(0, Math.min(fog.size - 1, Math.floor(z * scale)))
  return row * fog.size + col
}

export function isPointVisible(fog: RaidFogState, x: number, z: number) {
  return fog.visible[fogCellIndex(fog, x, z)] === 1
}

export function isPointExplored(fog: RaidFogState, x: number, z: number) {
  return fog.explored[fogCellIndex(fog, x, z)] === 1
}

export function exploredRatio(fog: RaidFogState) {
  return fog.exploredCount / (fog.size * fog.size)
}

export function revealExploredCircle(fog: RaidFogState, cx: number, cz: number, radius: number) {
  const { size, worldSize, explored } = fog
  const cell = worldSize / size
  const minCol = Math.max(0, Math.floor((cx - radius) / cell))
  const maxCol = Math.min(size - 1, Math.floor((cx + radius) / cell))
  const minRow = Math.max(0, Math.floor((cz - radius) / cell))
  const maxRow = Math.min(size - 1, Math.floor((cz + radius) / cell))
  const radiusSq = radius * radius
  for (let row = minRow; row <= maxRow; row++) {
    const wz = (row + .5) * cell
    const dz = wz - cz
    const dzSq = dz * dz
    const rowOffset = row * size
    for (let col = minCol; col <= maxCol; col++) {
      const wx = (col + .5) * cell
      const dx = wx - cx
      if (dx * dx + dzSq > radiusSq) continue
      const idx = rowOffset + col
      if (explored[idx] === 0) {
        explored[idx] = 1
        fog.exploredCount++
      }
    }
  }
}

const blockerPool: FogBlocker[] = []

export function updateRaidFog(fog: RaidFogState, obstacles: readonly RaidRect[], sources: readonly RaidVisionSource[]) {
  const { size, worldSize, visible, explored } = fog
  visible.fill(0)
  const cell = worldSize / size

  for (let s = 0; s < sources.length; s++) {
    const source = sources[s]!
    const sx = source.x
    const sz = source.z
    const radius = source.radius
    const radiusSq = radius * radius
    const coneRadius = source.coneRadius
    const maxReach = coneRadius !== undefined && coneRadius > radius ? coneRadius : radius
    if (maxReach <= 0) continue
    const maxReachSq = maxReach * maxReach

    const minCol = Math.max(0, Math.floor((sx - maxReach) / cell))
    const maxCol = Math.min(size - 1, Math.floor((sx + maxReach) / cell))
    const minRow = Math.max(0, Math.floor((sz - maxReach) / cell))
    const maxRow = Math.min(size - 1, Math.floor((sz + maxReach) / cell))

    const hasCone = coneRadius !== undefined && coneRadius > radius && source.angle !== undefined
    const innerHalf = source.coneInnerHalfAngle ?? DEFAULT_CONE_INNER
    const outerHalf = source.coneOuterHalfAngle ?? DEFAULT_CONE_OUTER
    const cosAngle = hasCone ? Math.cos(source.angle!) : 1
    const sinAngle = hasCone ? Math.sin(source.angle!) : 0
    const cosInner = hasCone ? Math.cos(innerHalf) : 1
    const cosOuter = hasCone ? Math.cos(outerHalf) : -1
    const coneDelta = hasCone ? coneRadius! - radius : 0

    let blockerCount = 0
    if (!source.ignoreCover) {
      const boxMinX = sx - maxReach, boxMaxX = sx + maxReach
      const boxMinZ = sz - maxReach, boxMaxZ = sz + maxReach
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i]!
        if (obs.blocksSight === false || (obs.blocksSight === undefined && obs.h < COVER_MIN_HEIGHT)) continue
        const halfW = obs.w * .5, halfD = obs.d * .5
        const minX = obs.x - halfW, maxX = obs.x + halfW
        if (maxX < boxMinX || minX > boxMaxX) continue
        const minZ = obs.z - halfD, maxZ = obs.z + halfD
        if (maxZ < boxMinZ || minZ > boxMaxZ) continue
        const nearX = sx < minX ? minX : sx > maxX ? maxX : sx
        const nearZ = sz < minZ ? minZ : sz > maxZ ? maxZ : sz
        const minDistSq = (nearX - sx) * (nearX - sx) + (nearZ - sz) * (nearZ - sz)
        let rec = blockerPool[blockerCount]
        if (!rec) {
          rec = { minX, maxX, minZ, maxZ, minDistSq }
          blockerPool.push(rec)
        } else {
          rec.minX = minX; rec.maxX = maxX; rec.minZ = minZ; rec.maxZ = maxZ; rec.minDistSq = minDistSq
        }
        blockerCount++
      }
      // Insertion sort by closest blocker distance so near walls occlude early and terminate checks quickly.
      for (let i = 1; i < blockerCount; i++) {
        const cur = blockerPool[i]!
        let j = i - 1
        while (j >= 0 && blockerPool[j]!.minDistSq > cur.minDistSq) {
          blockerPool[j + 1] = blockerPool[j]!
          j--
        }
        blockerPool[j + 1] = cur
      }
    }

    // Fast path: circular cover-ignoring vision (e.g. aerial recon drone) needs zero sqrt or raycasts.
    if (!hasCone && blockerCount === 0) {
      for (let row = minRow; row <= maxRow; row++) {
        const dz = (row + .5) * cell - sz
        const dzSq = dz * dz
        const rowOffset = row * size
        for (let col = minCol; col <= maxCol; col++) {
          const idx = rowOffset + col
          if (visible[idx] === 1) continue
          const dx = (col + .5) * cell - sx
          if (dx * dx + dzSq > maxReachSq) continue
          visible[idx] = 1
          if (explored[idx] === 0) {
            explored[idx] = 1
            fog.exploredCount++
          }
        }
      }
      continue
    }

    for (let row = minRow; row <= maxRow; row++) {
      const dz = (row + .5) * cell - sz
      const dzSq = dz * dz
      const rowOffset = row * size
      for (let col = minCol; col <= maxCol; col++) {
        const idx = rowOffset + col
        if (visible[idx] === 1) continue
        const dx = (col + .5) * cell - sx
        const distSq = dx * dx + dzSq
        if (distSq > maxReachSq) continue

        let dist = -1
        if (hasCone && distSq > radiusSq) {
          dist = Math.sqrt(distSq)
          const cosDiff = (dx * cosAngle + dz * sinAngle) / dist
          if (cosDiff <= cosOuter) continue
          if (cosDiff < cosInner) {
            const diff = Math.acos(cosDiff < -1 ? -1 : cosDiff > 1 ? 1 : cosDiff)
            const allowed = radius + coneDelta * (1 - smoothstep(innerHalf, outerHalf, diff))
            if (dist > allowed) continue
          }
        }

        if (blockerCount > 0 && distSq > CLOSE_AWARENESS_SQ) {
          if (dist < 0) dist = Math.sqrt(distSq)
          const maxRay = dist - WALL_FACE_MARGIN
          if (maxRay > 0) {
            const invDist = 1 / dist
            const dirX = dx * invDist
            const dirZ = dz * invDist
            const invDx = Math.abs(dirX) < 1e-8 ? 0 : 1 / dirX
            const invDz = Math.abs(dirZ) < 1e-8 ? 0 : 1 / dirZ
            const maxRaySq = maxRay * maxRay
            let occluded = false
            for (let i = 0; i < blockerCount; i++) {
              const b = blockerPool[i]!
              if (b.minDistSq > maxRaySq) break
              if (rayHitsBlocker(sx, sz, invDx === 0 ? 0 : dirX, invDz === 0 ? 0 : dirZ, invDx, invDz, b, maxRay)) {
                occluded = true
                break
              }
            }
            if (occluded) continue
          }
        }

        visible[idx] = 1
        if (explored[idx] === 0) {
          explored[idx] = 1
          fog.exploredCount++
        }
      }
    }
  }

  fog.version++
}
