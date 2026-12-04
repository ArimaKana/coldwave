import { BUILDINGS } from './catalog'
import { findPath, footprint, occupied } from './engine'
import { floorOf, isOpenDoorTile, roomsOnFloor, withFloor } from './layout'
import { furnitureRotation } from './rotation'
import type { Building, GameState, Position } from './types'
import type { powerStatus } from './power'
import type { NavigationSearch } from './navigation'

export const canUseFurniture = (b: Building) => ['bunk', 'doublebed', 'kitchen', 'desk', 'catcondo', 'plantstand', 'radio', 'piano', 'recordplayer', 'chess', 'television', 'coffee', 'barcounter', 'figurecabinet', 'arcade', 'clawmachine', 'gamingdesk', 'billiards', 'treadmill', 'generator', 'purifier', 'growbed', 'locker', 'spa', 'catbed', 'doghouse', 'pandaperch', 'snaketerrarium', 'geckoterrarium', 'hedgehoghabitat', 'hamsterhabitat'].includes(b.kind)
export const isBed = (b: Building) => b.kind === 'bunk' || b.kind === 'doublebed'
export const sameTile = (a: Position, b: Position) => a.x === b.x && a.z === b.z && floorOf(a) === floorOf(b)
export function freeResidentTiles(s: GameState, floor = floorOf(s.player)) {
  return roomsOnFloor(s, floor).flatMap(r => Array.from({ length: 64 }, (_, i) => withFloor({ x: r.x * 8 + i % 8, z: r.z * 8 + Math.floor(i / 8) }, floor)))
    .filter(p => !occupied(s, p.x, p.z, undefined, floor) && !isOpenDoorTile(s, p))
}
export function interactionTiles(s: GameState, b: Building, isOccupied?: (x: number, z: number) => boolean) {
  const floor = floorOf(b)
  const blocked = isOccupied ?? ((x: number, z: number) => occupied(s, x, z, undefined, floor))
  const size = footprint(b), positions: Position[] = []
  // First approach the usable front, then the other edges if a wall blocks it.
  const rotation = furnitureRotation(b)
  for (let offset = 0; offset < (rotation % 2 ? size.depth : size.width); offset++) {
    if (rotation === 0) positions.push(withFloor({ x: b.x + offset, z: b.z + size.depth }, floor))
    else if (rotation === 1) positions.push(withFloor({ x: b.x + size.width, z: b.z + offset }, floor))
    else if (rotation === 2) positions.push(withFloor({ x: b.x + offset, z: b.z - 1 }, floor))
    else positions.push(withFloor({ x: b.x - 1, z: b.z + offset }, floor))
  }
  for (let x = b.x; x < b.x + size.width; x++) positions.push(withFloor({ x, z: b.z - 1 }, floor), withFloor({ x, z: b.z + size.depth }, floor))
  for (let z = b.z; z < b.z + size.depth; z++) positions.push(withFloor({ x: b.x - 1, z }, floor), withFloor({ x: b.x + size.width, z }, floor))
  const unique = new Map(positions.map(p => [`${p.x},${p.z}`, p]))
  return [...unique.values()].filter(p => !blocked(p.x, p.z) && !isOpenDoorTile(s, p))
}
export function reachableInteraction(s: GameState, b: Building, from: Position, unavailable: Position[] = [], routes?: NavigationSearch) {
  for (const tile of interactionTiles(s, b, routes?.occupied)) {
    if (unavailable.some(p => sameTile(tile, p))) continue
    const path = routes ? routes.pathTo(tile) : findPath(s, from, tile)
    if (path.length || sameTile(from, tile)) return { tile, path }
  }
  return undefined
}
export function furnitureAvailable(b: Building, power: ReturnType<typeof powerStatus>) {
  return canUseFurniture(b) && (!BUILDINGS.find(def => def.id === b.kind)?.watts || !!power.appliances[b.uid]?.powered)
}
