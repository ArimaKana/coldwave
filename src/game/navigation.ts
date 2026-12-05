import { BUILDINGS, GRID_DEPTH, GRID_WIDTH } from './catalog'
import { buildingsOnFloor, canCrossWall, floorOf, isOpenDoorTile, roomsOnFloor, withFloor } from './layout'
import { furnitureRotation } from './rotation'
import type { GameState, Position } from './types'

const definitions = new Map(BUILDINGS.map(def => [def.id, def]))
const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
export const tileKey = (p: Position) => {
  const floor = floorOf(p)
  return floor === 1 ? `${p.x},${p.z}` : `${floor}:${p.x},${p.z}`
}

/** A layout snapshot: routes never scan furniture or read reactive game state. */
export function createNavigation(state: Pick<GameState, 'rooms' | 'removedWalls' | 'buildings'>, floor = 1) {
  const rooms = roomsOnFloor(state, floor)
  const buildings = buildingsOnFloor(state, floor)
  // Keep room/tile order identical to freeResidentTiles so activity choices stay stable.
  const tiles = rooms.flatMap(room => Array.from({ length: GRID_WIDTH * GRID_DEPTH }, (_, i) => withFloor({
    x: room.x * GRID_WIDTH + i % GRID_WIDTH, z: room.z * GRID_DEPTH + Math.floor(i / GRID_WIDTH),
  }, floor)))
  const indices = new Map(tiles.map((tile, i) => [tileKey(tile), i]))
  const walkable = new Uint8Array(tiles.length).fill(1)
  for (const building of buildings) {
    const def = definitions.get(building.kind)!
    if (def.layer) continue
    const swapped = furnitureRotation(building) % 2 === 1
    const width = swapped ? def.depth : def.width, depth = swapped ? def.width : def.depth
    for (let z = building.z; z < building.z + depth; z++) for (let x = building.x; x < building.x + width; x++) {
      const index = indices.get(tileKey(withFloor({ x, z }, floor)))
      if (index !== undefined) walkable[index] = 0
    }
  }
  const occupied = (x: number, z: number) => {
    const index = indices.get(tileKey(withFloor({ x, z }, floor)))
    return index === undefined || walkable[index] === 0
  }
  const neighbors = new Int32Array(tiles.length * 4).fill(-1)
  tiles.forEach((tile, i) => {
    directions.forEach(([dx, dz], direction) => {
      const next = withFloor({ x: tile.x + dx, z: tile.z + dz }, floor), index = indices.get(tileKey(next))
      if (index !== undefined && walkable[index] && canCrossWall(state, tile, next)) neighbors[i * 4 + direction] = index
    })
  })
  const freeTiles: readonly Position[] = tiles.filter((tile, i) => walkable[i] && !isOpenDoorTile(state, tile))

  function search(from: Position, maxDistance = Infinity) {
    const parents = new Int32Array(tiles.length).fill(-1)
    const distances = new Int32Array(tiles.length).fill(-1)
    const queue = new Int32Array(tiles.length)
    const start = indices.get(tileKey(from))
    let head = 0, tail = 0
    if (start !== undefined) { parents[start] = start; distances[start] = 0; queue[tail++] = start }
    while (head < tail) {
      const current = queue[head++]!
      if (distances[current]! >= maxDistance) continue
      // Preserve the original BFS neighbor order, including ties between routes.
      for (let direction = 0; direction < 4; direction++) {
        const next = neighbors[current * 4 + direction]!
        if (next < 0 || parents[next] !== -1) continue
        parents[next] = current; distances[next] = distances[current]! + 1; queue[tail++] = next
      }
    }
    return {
      occupied,
      distanceTo(to: Position) {
        const index = indices.get(tileKey(to))
        return index !== undefined && walkable[index] && distances[index]! >= 0 ? distances[index]! : Infinity
      },
      pathTo(to: Position): Position[] {
        let index = indices.get(tileKey(to))
        if (index === undefined || !walkable[index] || parents[index] === -1) return []
        const path: Position[] = []
        while (parents[index] !== index) {
          path.push({ ...tiles[index]! })
          index = parents[index]!
        }
        return path.reverse()
      },
    }
  }
  return { occupied, freeTiles, search }
}

export type NavigationSearch = ReturnType<ReturnType<typeof createNavigation>['search']>
