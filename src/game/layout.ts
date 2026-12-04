import { GRID_DEPTH, GRID_WIDTH, WORLD_COLUMNS, WORLD_MAX_X, WORLD_MAX_Z, WORLD_MIN_X, WORLD_MIN_Z, WORLD_ROOM_CAPACITY } from './catalog'
import type { Direction, GameState, Position, Room } from './types'

export const OFFSETS: Record<Direction, { x: number; z: number }> = { north: { x: 0, z: -1 }, east: { x: 1, z: 0 }, south: { x: 0, z: 1 }, west: { x: -1, z: 0 } }
export const floorOf = (item?: { floor?: number }) => item?.floor ?? 1
export function withFloor<T extends object>(item: T & { floor?: number }, floor: number): Omit<T, 'floor'> & { floor?: number } {
  if (floor <= 1) {
    const { floor: _omitted, ...rest } = item
    return rest
  }
  return { ...item, floor }
}
export const sameRoom = (a: Room, b: Room) => a.x === b.x && a.z === b.z && floorOf(a) === floorOf(b)
export const roomKey = (room: Room) => {
  const floor = floorOf(room)
  return floor === 1 ? `${room.x},${room.z}` : `${floor}:${room.x},${room.z}`
}
export const roomsOnFloor = (s: Pick<GameState, 'rooms'>, floor = 1) => s.rooms.filter(r => floorOf(r) === floor)
export const buildingsOnFloor = (s: Pick<GameState, 'buildings'>, floor = 1) => s.buildings.filter(b => floorOf(b) === floor)
export const inWorld = (room: Room) => Number.isInteger(room.x) && Number.isInteger(room.z) && room.x >= WORLD_MIN_X && room.x <= WORLD_MAX_X && room.z >= WORLD_MIN_Z && room.z <= WORLD_MAX_Z
export const worldRooms = (): Room[] => Array.from({ length: WORLD_ROOM_CAPACITY }, (_, i) => ({ x: WORLD_MIN_X + i % WORLD_COLUMNS, z: WORLD_MIN_Z + Math.floor(i / WORLD_COLUMNS) }))
export const roomAt = (p: Position): Room => withFloor({ x: Math.floor(p.x / GRID_WIDTH), z: Math.floor(p.z / GRID_DEPTH) }, floorOf(p))
export const hasRoom = (s: Pick<GameState, 'rooms'>, room: Room) => s.rooms.some(r => sameRoom(r, room))
export const neighbor = (room: Room, direction: Direction): Room => withFloor({ x: room.x + OFFSETS[direction].x, z: room.z + OFFSETS[direction].z }, floorOf(room))
export const expansionPreview = (s: GameState, direction: Direction, from = s.rooms[0]!) => ({ ...s, expansion: s.expansion + 1, rooms: [...s.rooms, neighbor(from, direction)] })
export const houseBounds = (s: GameState, floor?: number) => {
  const rooms = floor === undefined ? s.rooms : roomsOnFloor(s, floor)
  return {
    minX: Math.min(...rooms.map(r => r.x)) * GRID_WIDTH,
    maxX: (Math.max(...rooms.map(r => r.x)) + 1) * GRID_WIDTH,
    minZ: Math.min(...rooms.map(r => r.z)) * GRID_DEPTH,
    maxZ: (Math.max(...rooms.map(r => r.z)) + 1) * GRID_DEPTH,
  }
}
export const houseWidth = (s: GameState, floor?: number) => houseBounds(s, floor).maxX - houseBounds(s, floor).minX
export const houseDepth = (s: GameState, floor?: number) => houseBounds(s, floor).maxZ - houseBounds(s, floor).minZ
export const houseArea = (s: GameState) => s.rooms.length * GRID_WIDTH * GRID_DEPTH
export const entrance = (s: GameState, floor = 1) => {
  let room = withFloor({ x: 0, z: 0 }, floor)
  while (hasRoom(s, neighbor(room, 'south'))) room = neighbor(room, 'south')
  return withFloor({ x: 3, z: room.z * GRID_DEPTH + GRID_DEPTH - 1 }, floor)
}
function doorwaySide(p: Position): Direction | undefined {
  const room = roomAt(p)
  const x = p.x - room.x * GRID_WIDTH, z = p.z - room.z * GRID_DEPTH
  if (z === 3 || z === 4) {
    if (x === 0) return 'west'
    if (x === GRID_WIDTH - 1) return 'east'
  }
  if (x === 3 || x === 4) {
    if (z === 0) return 'north'
    if (z === GRID_DEPTH - 1) return 'south'
  }
}
export const isDoorTile = (p: Position) => doorwaySide(p) !== undefined

export function isOpenDoorTile(s: Pick<GameState, 'rooms'>, p: Position) {
  const side = doorwaySide(p)
  return side !== undefined && hasRoom(s, neighbor(roomAt(p), side))
}

// Both tiles on the existing-room side of each wall the excavation will open.
export function expansionDoorTiles(s: GameState, target: Room): Position[] {
  const floor = floorOf(target)
  return roomPorts(target).flatMap(port => {
    const side = doorwaySide(port)!
    if (!hasRoom(s, neighbor(target, side))) return []
    const step = OFFSETS[side]
    const first = withFloor({ x: port.x + step.x, z: port.z + step.z }, floor)
    const second = withFloor(step.x ? { x: first.x, z: first.z + 1 } : { x: first.x + 1, z: first.z }, floor)
    return [first, second]
  })
}
export function canCrossWall(a: Position, b: Position) {
  if (floorOf(a) !== floorOf(b)) return false
  if (sameRoom(roomAt(a), roomAt(b))) return true
  return isDoorTile(a) && isDoorTile(b)
}
export function roomPorts(r: Room): Position[] {
  const floor = floorOf(r)
  return [
    { x: r.x * 8 + 3, z: r.z * 8 },
    { x: r.x * 8 + 3, z: r.z * 8 + 7 },
    { x: r.x * 8, z: r.z * 8 + 3 },
    { x: r.x * 8 + 7, z: r.z * 8 + 3 },
  ].map(p => withFloor(p, floor))
}
export function expansionPlots(s: GameState, floor?: number) {
  const rooms = floor === undefined ? s.rooms : roomsOnFloor(s, floor)
  const seen = new Set(rooms.map(roomKey))
  return rooms.flatMap(from => (Object.keys(OFFSETS) as Direction[]).flatMap(direction => {
    const room = neighbor(from, direction), key = roomKey(room)
    if (!inWorld(room) || seen.has(key)) return []
    seen.add(key)
    return [{ room, from, direction }]
  }))
}

export function plotVisibility(s: GameState, floor = 1) {
  const rooms = roomsOnFloor(s, floor)
  const revealed = new Map<string, 'built' | 'clearing'>()
  for (const room of rooms) revealed.set(roomKey(room), 'built')
  const clearings: Room[] = []
  for (const room of rooms) {
    for (let z = room.z - 1; z <= room.z + 1; z++) for (let x = room.x - 1; x <= room.x + 1; x++) {
      const adjacent = withFloor({ x, z }, floor), key = roomKey(adjacent)
      if (!inWorld(adjacent) || revealed.has(key)) continue
      revealed.set(key, 'clearing')
      clearings.push(adjacent)
    }
  }
  return { clearings, frontier: expansionPlots(s, floor), at: (x: number, z: number) => revealed.get(roomKey(withFloor({ x, z }, floor))) ?? 'hidden' }
}
