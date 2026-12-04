import type { RaidRect } from './raid'

export const NAV_CELL_SIZE = 1.5
const NAV_CLEARANCE = .44
const EDGE_INSET = .45

export interface RaidNavField {
  cols: number
  worldSize: number
  cellSize: number
  blocked: Uint8Array
  dist: Int16Array
  goalCol: number
  goalRow: number
  obstaclesRef: readonly RaidRect[]
  obstaclesLen: number
  queue: Int32Array
}

function pointBlocked(obstacles: readonly RaidRect[], worldSize: number, x: number, z: number, radius: number) {
  const min = EDGE_INSET + radius, max = worldSize - min
  if (x < min || z < min || x > max || z > max) return true
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i]!
    if (Math.abs(x - obs.x) < obs.w * .5 + radius && Math.abs(z - obs.z) < obs.d * .5 + radius) return true
  }
  return false
}

export function createRaidNavField(worldSize: number, obstacles: readonly RaidRect[]): RaidNavField {
  const cols = Math.max(4, Math.round(worldSize / NAV_CELL_SIZE))
  const cellSize = worldSize / cols
  const count = cols * cols
  const blocked = new Uint8Array(count)
  for (let row = 0; row < cols; row++) {
    const wz = (row + .5) * cellSize
    const offset = row * cols
    for (let col = 0; col < cols; col++) {
      const wx = (col + .5) * cellSize
      blocked[offset + col] = pointBlocked(obstacles, worldSize, wx, wz, NAV_CLEARANCE) ? 1 : 0
    }
  }
  const dist = new Int16Array(count)
  dist.fill(-1)
  return {
    cols,
    worldSize,
    cellSize,
    blocked,
    dist,
    goalCol: -1,
    goalRow: -1,
    obstaclesRef: obstacles,
    obstaclesLen: obstacles.length,
    queue: new Int32Array(count),
  }
}

export function syncNavObstacles(nav: RaidNavField, obstacles: readonly RaidRect[]) {
  if (nav.obstaclesRef === obstacles && nav.obstaclesLen === obstacles.length) return
  nav.obstaclesRef = obstacles
  nav.obstaclesLen = obstacles.length
  const { cols, cellSize, worldSize, blocked } = nav
  for (let row = 0; row < cols; row++) {
    const wz = (row + .5) * cellSize
    const offset = row * cols
    for (let col = 0; col < cols; col++) {
      const wx = (col + .5) * cellSize
      blocked[offset + col] = pointBlocked(obstacles, worldSize, wx, wz, NAV_CLEARANCE) ? 1 : 0
    }
  }
  nav.goalCol = -1
  nav.goalRow = -1
}

function clampCell(nav: RaidNavField, coord: number) {
  return Math.max(0, Math.min(nav.cols - 1, Math.floor(coord / nav.cellSize)))
}

function nearestWalkableCell(nav: RaidNavField, col: number, row: number) {
  const { cols, blocked } = nav
  const startIdx = row * cols + col
  if (blocked[startIdx] === 0) return startIdx
  for (let r = 1; r <= 3; r++) {
    for (let dz = -r; dz <= r; dz++) {
      const nr = row + dz
      if (nr < 0 || nr >= cols) continue
      for (let dx = -r; dx <= r; dx++) {
        const nc = col + dx
        if (nc < 0 || nc >= cols) continue
        const idx = nr * cols + nc
        if (blocked[idx] === 0) return idx
      }
    }
  }
  return -1
}

const CARDINAL_DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
] as const

const ALL_DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const

/** Compute BFS distance field from (goalX, goalZ) across all walkable cells (only runs when goal cell changes). */
export function updateNavFlowField(nav: RaidNavField, obstacles: readonly RaidRect[], goalX: number, goalZ: number) {
  syncNavObstacles(nav, obstacles)
  const gCol = clampCell(nav, goalX)
  const gRow = clampCell(nav, goalZ)
  if (gCol === nav.goalCol && gRow === nav.goalRow) return
  nav.goalCol = gCol
  nav.goalRow = gRow

  const { cols, blocked, dist, queue } = nav
  dist.fill(-1)
  const root = nearestWalkableCell(nav, gCol, gRow)
  if (root < 0) return

  let head = 0, tail = 0
  dist[root] = 0
  queue[tail++] = root

  while (head < tail) {
    const idx = queue[head++]!
    const d = dist[idx]!
    const row = Math.floor(idx / cols)
    const col = idx - row * cols
    for (let i = 0; i < CARDINAL_DIRS.length; i++) {
      const nc = col + CARDINAL_DIRS[i]![0]
      const nr = row + CARDINAL_DIRS[i]![1]
      if (nc < 0 || nc >= cols || nr < 0 || nr >= cols) continue
      const nIdx = nr * cols + nc
      if (blocked[nIdx] === 1 || dist[nIdx] !== -1) continue
      dist[nIdx] = d + 1
      queue[tail++] = nIdx
    }
  }
}

/** Return world-space angle steering along the shortest walkable path toward the current flow-field goal. */
export function flowAngleFrom(nav: RaidNavField, x: number, z: number): number | undefined {
  const col = clampCell(nav, x)
  const row = clampCell(nav, z)
  const start = nearestWalkableCell(nav, col, row)
  if (start < 0) return undefined
  const { cols, cellSize, blocked, dist } = nav
  const startDist = dist[start]!
  if (startDist <= 0) return undefined

  const sRow = Math.floor(start / cols)
  const sCol = start - sRow * cols
  let bestCol = sCol
  let bestRow = sRow
  let bestScore = startDist * 100

  for (let i = 0; i < ALL_DIRS.length; i++) {
    const dc = ALL_DIRS[i]![0]
    const dr = ALL_DIRS[i]![1]
    const nc = sCol + dc
    const nr = sRow + dr
    if (nc < 0 || nc >= cols || nr < 0 || nr >= cols) continue
    const nIdx = nr * cols + nc
    const nd = dist[nIdx]!
    if (nd < 0) continue
    // Prevent diagonal corner clipping across blocked wall corners.
    if (dc !== 0 && dr !== 0) {
      if (blocked[sRow * cols + nc] === 1 || blocked[nr * cols + sCol] === 1) continue
    }
    const score = nd * 100 + (dc !== 0 && dr !== 0 ? 15 : 0)
    if (score < bestScore) {
      bestScore = score
      bestCol = nc
      bestRow = nr
    }
  }
  if (bestCol === sCol && bestRow === sRow) return undefined
  const tx = (bestCol + .5) * cellSize
  const tz = (bestRow + .5) * cellSize
  return Math.atan2(tz - z, tx - x)
}

/** Check whether world point (x, z) is reachable by walking from the current flow-field goal. */
export function isReachableInFlow(nav: RaidNavField, x: number, z: number) {
  const col = clampCell(nav, x)
  const row = clampCell(nav, z)
  const idx = nearestWalkableCell(nav, col, row)
  return idx >= 0 && nav.dist[idx]! >= 0
}
