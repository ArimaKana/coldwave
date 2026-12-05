import { BUILDINGS, emptyEquipment, EQUIPMENT_DEFS, GRID_DEPTH, GRID_WIDTH, MAX_BASEMENT_FLOORS, starterFurniture, WORLD_ROOM_CAPACITY } from './catalog'
import { canPlace, capacity, createGame, dailyActions, houseBounds, occupied } from './engine'
import { expansionPlots, floorOf, hasRoom, inWorld, neighbor, roomAt, roomKey, roomWallKey, roomsOnFloor, sameRoom, sharedWallSides, withFloor } from './layout'
import type { Building, Direction, GameProgress, GameState, Position, Room } from './types'
import { generateAppearance, PLAYER_SKIN, validAppearance } from './appearance'
import { POWER_PLANT_VISITS_REQUIRED } from './power'
import { furnitureRotation } from './rotation'
import { normalizeSurvivorNames } from './survivorNames'
import { readRoomFinishes } from './roomFinishes'
import { isValidFurnitureMaterial } from './furnitureMaterials'
import { AMMO_IDS, FIREARMS, stockedFirearm } from './firearms'
import { isPetSpecies, MAX_PETS, petsInShelter, SURFACE_LOCATION_IDS } from './pets'

export const SAVE_KEY = 'coldwave-save-v1'
export const CHEAT_SAVE_KEY = 'coldwave-cheat-save-v1'
export const saveKey = (cheatMode: boolean) => cheatMode ? CHEAT_SAVE_KEY : SAVE_KEY
// Older saves can contain up to seven excavated floors.
const MAX_SAVED_BASEMENT_FLOORS = Math.max(MAX_BASEMENT_FLOORS, 7)
const finite = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
const withoutLegacyStats = (text: string) => text
  .replace(/(?:人性|情绪|希望)\s*[+＋−－-]?\s*\d+(?:\.\d+)?(?:\s*[，,]\s*)?/g, '')
  .replace(/\s*[，,]\s*(?=[。]|$)/g, '')
  .replace(/\s*·(?:\s*·)+\s*/g, ' · ')
  .replace(/([。：]|^)\s*·\s*/g, '$1')
  .replace(/\s*·\s*(?=[。]|$)/g, '')
  .trim()

// Inside a checkpoint, omit identical lists and reference unchanged entries by
// their index in the live save. Long journals and shelters must fit Toy's quota.
const checkpointLists = ['buildings', 'rooms', 'removedWalls', 'survivors', 'pets', 'logs'] as const

export function serializeSave(state: GameState): string {
  const checkpoint = state.previousDay
  if (!checkpoint) return JSON.stringify(state)
  const lists = Object.fromEntries(checkpointLists.map(key => {
    const current = state[key] ?? []
    const indexByValue = new Map(current.map((item, index) => [JSON.stringify(item), index]))
    const entries = (checkpoint[key] ?? []).map(item => indexByValue.get(JSON.stringify(item)) ?? item)
    const identical = entries.length === current.length && entries.every((item, index) => item === index)
    return [key, identical ? undefined : entries]
  }))
  return JSON.stringify({ ...state, previousDay: { ...checkpoint, ...lists } })
}

function readCheckpoint(state: GameState, previous: Record<string, unknown>): GameProgress | null {
  if (previous.day !== state.day - 1 || 'previousDay' in previous) return null
  try {
    const lists = Object.fromEntries(checkpointLists.map(key => {
      const current = state[key]
      const entries = previous[key]
      if (entries === undefined) return [key, current]
      return [key, Array.isArray(entries) ? entries.map(item => typeof item === 'number' ? current[item] : item) : entries]
    }))
    // Detach the shared entries before validating or playing either day.
    const checkpoint = validateState(JSON.parse(JSON.stringify({ ...previous, ...lists, previousDay: null })))
    if (!checkpoint?.started || checkpoint.gameOver !== null || checkpoint.health <= 0 || checkpoint.cheatMode !== state.cheatMode) return null
    const { previousDay: _older, ...progress } = checkpoint
    return progress
  } catch { return null }
}

export function parseSave(raw: string): GameState | null {
  try {
    // Drop prototype setters and Vue flags before applying save data to reactive state.
    const data = JSON.parse(raw, (key, value) => key === '__proto__' || key.startsWith('__v_') ? undefined : value)
    const previous = data?.previousDay
    const state = validateState({ ...data, previousDay: null })
    if (!state) return null
    if (previous && typeof previous === 'object' && !Array.isArray(previous)) state.previousDay = readCheckpoint(state, previous)
    // Resolve checkpoint references before filtering pets from older saves.
    state.pets = petsInShelter(state)
    if (state.previousDay) state.previousDay.pets = petsInShelter(state.previousDay)
    return state
  } catch { return null }
}

// Imported/local data is untrusted. Validate the live game and its checkpoint independently.
function validateState(s: GameState): GameState | null {
  try {
    if (!s || s.version !== 1 || !Number.isSafeInteger(s.day) || s.day < 1 || s.day > 1_000_000) return null
    if (s.cheatMode === undefined) s.cheatMode = false
    if (typeof s.cheatMode !== 'boolean') return null
    if (s.followRewardClaimed === undefined) s.followRewardClaimed = false
    if (typeof s.followRewardClaimed !== 'boolean') return null
    s.readAnnouncementVersions = Array.isArray(s.readAnnouncementVersions)
      ? [...new Set(s.readAnnouncementVersions.filter(version => typeof version === 'string' && version.length > 0))]
      : []
    if (s.equipment === undefined) s.equipment = emptyEquipment()
    if (!s.equipment || typeof s.equipment !== 'object' || Array.isArray(s.equipment)) return null
    if (s.equipment.pistol === undefined) s.equipment.pistol = 0
    if (s.equipment.rifle === undefined) s.equipment.rifle = 0
    if (s.equipment.axe === undefined) s.equipment.axe = 0
    if (s.equipment.drone === undefined) s.equipment.drone = 0
    if (s.equipment.wheelbot === undefined) s.equipment.wheelbot = 0
    if (s.equipment.bodyArmor === undefined) s.equipment.bodyArmor = 0
    if (s.equipment.defibrillator === undefined) s.equipment.defibrillator = 0
    const rawEquipment = s.equipment as Record<string, unknown>
    const hasTypedAmmo = AMMO_IDS.some(id => rawEquipment[id] !== undefined)
    if ('ammo' in rawEquipment) {
      const legacyAmmo = rawEquipment.ammo
      if (legacyAmmo !== undefined && (!Number.isInteger(legacyAmmo) || !finite(legacyAmmo, 0, 1e9))) return null
      if (!hasTypedAmmo && typeof legacyAmmo === 'number' && legacyAmmo > 0) {
        const gun = stockedFirearm(s.equipment) ?? 'shotgun'
        s.equipment[FIREARMS[gun].ammo] = Math.ceil(legacyAmmo / FIREARMS[gun].magSize)
      }
      delete rawEquipment.ammo
    }
    for (const id of AMMO_IDS) if (s.equipment[id] === undefined) s.equipment[id] = 0
    if (EQUIPMENT_DEFS.some(item => !Number.isInteger(s.equipment[item.id]) || !finite(s.equipment[item.id], 0, item.limit ?? 1e9))) return null
    if (s.furnitureVersion !== undefined && s.furnitureVersion !== 1) return null
    if (Array.isArray(s.buildings)) for (const building of s.buildings) {
      if ((building as { kind: string }).kind === 'workbench') {
        building.kind = 'generator'
        building.paid ??= { credits: 280, materials: 10 }
      }
    }
    const legacyState = s as GameState & { humanity?: unknown; morale?: unknown }
    delete legacyState.humanity
    delete legacyState.morale
    s.floors ??= 1
    if (!Number.isInteger(s.floors) || !finite(s.floors, 1, MAX_SAVED_BASEMENT_FLOORS)) return null
    s.expansion ??= 0
    if (!Number.isInteger(s.expansion) || !finite(s.expansion, 0, (WORLD_ROOM_CAPACITY - 1) * s.floors)) return null
    if (s.removedWalls === undefined) s.removedWalls = []
    if (!Array.isArray(s.removedWalls)) return null
    const worldVersion: unknown = s.worldVersion
    if (worldVersion !== undefined && worldVersion !== 1 && worldVersion !== 2) return null
    if (!Array.isArray(s.rooms)) {
      if (s.floors !== 1 || !Array.isArray(s.buildings)) return null
      // Migrate earlier continuous-floor prototypes while keeping every owned facility.
      const legacy = s as GameState & { extensions?: Record<Direction, number> }
      const counts = legacy.extensions ?? { north: 0, east: Math.ceil(s.expansion / 2), south: Math.floor(s.expansion / 2), west: 0 }
      s.rooms = [{ x: 0, z: 0 }]
      for (const direction of ['north','east','south','west'] as Direction[]) {
        if (!Number.isInteger(counts[direction]) || counts[direction] < 0 || counts[direction] > 12) return null
        let from = { x: 0, z: 0 }
        for (let i = 0; i < counts[direction]; i++) { from = neighbor(from, direction); s.rooms.push(from) }
      }
      s.player = { x: 5, z: 6 }
      const owned = s.buildings
      s.buildings = []
      const defaults: Record<string, { x: number; z: number }> = { 'initial-stove': { x: 0, z: 0 }, 'initial-bunk': { x: 6, z: 0 }, 'initial-locker': { x: 6, z: 6 } }
      for (const b of owned) {
        if (!BUILDINGS.some(def => def.id === b.kind)) return null
        const candidates = [defaults[b.uid] ?? { x: b.x, z: b.z }, ...s.rooms.flatMap(room => Array.from({ length: 64 }, (_, i) => ({ x: room.x * 8 + i % 8, z: room.z * 8 + Math.floor(i / 8) })))]
        const position = candidates.find(p => canPlace(s, b.kind, p, furnitureRotation(b)).ok)
        if (!position) return null
        s.buildings.push({ ...b, ...position })
      }
      delete legacy.extensions
    }
    if (s.rooms.length !== s.expansion + s.floors || s.rooms.length < s.floors || s.rooms.length > WORLD_ROOM_CAPACITY * s.floors
      || !s.rooms.every(r => Number.isInteger(r.x) && Number.isInteger(r.z) && Math.abs(r.x) < WORLD_ROOM_CAPACITY && Math.abs(r.z) < WORLD_ROOM_CAPACITY
        && (r.floor === undefined || (Number.isInteger(r.floor) && finite(r.floor, 1, s.floors))))) return null
    if (new Set(s.rooms.map(roomKey)).size !== s.rooms.length) return null
    let firstFloorQueue: Room[] = []
    for (let floor = 1; floor <= s.floors; floor++) {
      const origin = withFloor({ x: 0, z: 0 }, floor)
      const floorRooms = roomsOnFloor(s, floor)
      if (!floorRooms.length || floorRooms.length > WORLD_ROOM_CAPACITY || !hasRoom(s, origin)) return null
      const seen = new Set([roomKey(origin)]), queue = [origin]
      for (let i = 0; i < queue.length; i++) for (const d of ['north','east','south','west'] as Direction[]) {
        const r = neighbor(queue[i]!, d), key = roomKey(r)
        if (hasRoom(s, r) && !seen.has(key)) { seen.add(key); queue.push(r) }
      }
      if (seen.size !== floorRooms.length) return null
      if (floor === 1) firstFloorQueue = queue
    }
    if (worldVersion === undefined) {
      if (s.floors !== 1) return null
      // Old unbounded layouts are packed into the new board. Room-local furniture
      // coordinates and the player's location follow their original room.
      if (!s.rooms.every(inWorld)) {
        const placements: Room[] = [{ x: 0, z: 0 }]
        const moved = new Map<string, Room>([['0,0', placements[0]!]])
        for (const old of firstFloorQueue.slice(1)) {
          const candidates = expansionPlots({ ...s, rooms: placements }).map(p => p.room)
          const next = candidates.find(p => sameRoom(p, old)) ?? candidates.sort((a, b) => (Math.abs(a.x - old.x) + Math.abs(a.z - old.z)) - (Math.abs(b.x - old.x) + Math.abs(b.z - old.z)))[0]
          if (!next) return null
          placements.push(next)
          moved.set(`${old.x},${old.z}`, next)
        }
        const move = (p: Position) => {
          const old = roomAt(p), next = moved.get(`${old.x},${old.z}`)
          if (!next) throw new Error('Position outside owned rooms')
          return { x: p.x + (next.x - old.x) * GRID_WIDTH, z: p.z + (next.z - old.z) * GRID_DEPTH }
        }
        s.buildings = s.buildings.map(b => ({ ...b, ...move(b) }))
        s.player = move(s.player)
        s.rooms = s.rooms.map(r => moved.get(`${r.x},${r.z}`)!)
      }
    }
    if (!s.rooms.every(inWorld)) return null
    if (s.removedWalls.length) {
      const sharedWalls = new Set(s.rooms.flatMap(room => sharedWallSides(s, room).map(side => roomWallKey(room, side))))
      if (new Set(s.removedWalls).size !== s.removedWalls.length || s.removedWalls.some(key => !sharedWalls.has(key))) return null
    }
    // The entire 5×5 board fits at its original coordinates, including its northern edge at z = -4.
    s.worldVersion = 2
    const boundsByFloor = new Map(Array.from({ length: s.floors }, (_, i) => [i + 1, houseBounds(s, i + 1)] as const))
    s.roomFinishes = readRoomFinishes(s.roomFinishes, s.rooms)
    if (!finite(s.credits, 0, 1e12) || !finite(s.health, 0, 100)) return null
    if (s.floorHeating === undefined) s.floorHeating = false
    if (typeof s.floorHeating !== 'boolean') return null
    if (!Number.isInteger(s.insulation) || !finite(s.insulation, 0, 3)) return null
    if (!['normal', 'eco', 'boost', 'off'].includes(s.heating) || !['normal', 'reduced'].includes(s.ration)) return null
    if (typeof s.started !== 'boolean' || !finite(s.seed, 0, 0xffffffff) || !finite(s.rescued, 0, 1e9) || !finite(s.totalSpent, 0, 1e12)) return null
    if (!s.resources || Object.keys(createGame().resources).some(key => !finite(s.resources[key as keyof typeof s.resources], 0, 1e9))) return null
    // Each placement layer can occupy at most one item per tile. This only
    // rejects impossible arrays; valid layouts have no per-kind quantity cap.
    const placementSlots = s.rooms.length * GRID_WIDTH * GRID_DEPTH * new Set(BUILDINGS.map(b => b.layer)).size
    if (!Array.isArray(s.buildings) || s.buildings.length > placementSlots || !s.buildings.every(b => {
      if (b.floor !== undefined && (!Number.isInteger(b.floor) || !finite(b.floor, 1, s.floors))) return false
      const bounds = boundsByFloor.get(floorOf(b))
      return !!bounds && typeof b.uid === 'string' && BUILDINGS.some(d => d.id === b.kind) && Number.isInteger(b.x) && b.x >= bounds.minX && b.x < bounds.maxX && Number.isInteger(b.z) && b.z >= bounds.minZ && b.z < bounds.maxZ && typeof b.rotated === 'boolean'
    })) return null
    if (new Set(s.buildings.map(b => b.uid)).size !== s.buildings.length) return null
    if (s.buildings.some(b => b.rotation !== undefined && (!Number.isInteger(b.rotation) || !finite(b.rotation, 0, 3) || b.rotated !== (b.rotation % 2 === 1)))) return null
    if (s.buildings.some(b => b.enabled !== undefined && typeof b.enabled !== 'boolean')) return null
    if (s.buildings.some(b => b.material !== undefined && !isValidFurnitureMaterial(b.kind, b.material))) return null
    if (s.buildings.some(b => b.paid !== undefined && (!b.paid || !finite(b.paid.credits, 0, 1e9) || !finite(b.paid.materials, 0, 1e9)))) return null
    if (s.furnitureVersion === undefined) {
      const candidates = s.rooms.flatMap(room => Array.from({ length: 64 }, (_, i) => ({ x: room.x * 8 + i % 8, z: room.z * 8 + Math.floor(i / 8) })))
      const fixed: Building[] = starterFurniture().filter(b => b.kind !== 'walllamp' && b.kind !== 'painting')
      // The old cabin renderer also decorated the outer north/west walls of
      // annexes. Preserve those lamps and paintings rather than only the first room.
      for (const room of s.rooms) for (const side of ['north', 'west'] as const) {
        if (hasRoom(s, neighbor(room, side))) continue
        for (const kind of ['walllamp', 'painting'] as const) {
          const offset = side === 'north' ? (kind === 'walllamp' ? 1 : 6) : (kind === 'walllamp' ? 6 : 1)
          fixed.push({ kind, uid: `wall-${room.x}-${room.z}-${side}-${kind}`, rotated: false,
            x: room.x * 8 + (side === 'north' ? offset : 0), z: room.z * 8 + (side === 'west' ? offset : 0) })
        }
      }
      for (const furniture of fixed) {
        // Some older saves placed a facility where the decorative floor lamp was.
        // Relocate the complimentary furnishing instead of moving anything owned.
        const position = [furniture, ...candidates].find(p => canPlace(s, furniture.kind, p, false).ok)
        if (position) s.buildings.push({ ...furniture, uid: `migrated-${furniture.uid}-${s.buildings.length}`, x: position.x, z: position.z })
      }
      s.furnitureVersion = 1
    }
    // Validate every footprint, wall, doorway, and shared route before accepting a save.
    for (const b of s.buildings) {
      const without = { ...s, buildings: s.buildings.filter(other => other.uid !== b.uid) }
      if (!canPlace(without, b.kind, b, furnitureRotation(b)).ok) return null
    }
    if (!Array.isArray(s.survivors) || s.survivors.length > Math.max(0, capacity(s) - 1) || !s.survivors.every(p => typeof p.id === 'string' && typeof p.name === 'string' && ['engineer', 'doctor', 'farmer', 'scout'].includes(p.profession) && finite(p.joined, 1, s.day))) return null
    if (s.pets === undefined) s.pets = []
    if (!Array.isArray(s.pets) || s.pets.length > MAX_PETS || !s.pets.every(pet =>
      pet && typeof pet === 'object'
      && typeof pet.id === 'string' && pet.id.length > 0
      && isPetSpecies(pet.species)
      && typeof pet.name === 'string' && pet.name.trim().length > 0
      && Number.isInteger(pet.foundDay) && finite(pet.foundDay, 1, s.day)
      && (SURFACE_LOCATION_IDS as readonly string[]).includes(pet.foundAt)
      && Number.isInteger(pet.bond) && finite(pet.bond, 0, 100)
      && (pet.lastInteractedDay === undefined || (Number.isInteger(pet.lastInteractedDay) && finite(pet.lastInteractedDay, 1, s.day)))
      && (pet.lastFedDay === undefined || (Number.isInteger(pet.lastFedDay) && finite(pet.lastFedDay, 1, s.day)))
    )) return null
    if (new Set(s.pets.map(pet => pet.id)).size !== s.pets.length) return null
    if (!Number.isInteger(s.actions) || !finite(s.actions, 0, dailyActions(s))) return null
    if (s.playerAppearance !== undefined && !validAppearance(s.playerAppearance)) return null
    // Update the former generated default without resetting an existing outfit or progress.
    if (s.playerAppearance && [generateAppearance('player', { gender: 'male', age: 'adult' }).skin, '#f3e9ee'].includes(s.playerAppearance.skin)) s.playerAppearance.skin = PLAYER_SKIN
    if (s.survivors.some(p => p.appearance !== undefined && !validAppearance(p.appearance))) return null
    if (!s.player || !Number.isInteger(s.player.x) || !Number.isInteger(s.player.z)
      || (s.player.floor !== undefined && (!Number.isInteger(s.player.floor) || !finite(s.player.floor, 1, s.floors)))
      || occupied(s, s.player.x, s.player.z, undefined, floorOf(s.player))) return null
    if (!Array.isArray(s.logs) || s.logs.length > 100 || !s.logs.every(l => typeof l.text === 'string' && finite(l.day, 1, s.day) && finite(l.id, 0, 1e12) && ['good', 'info', 'warning'].includes(l.type))) return null
    if (s.powerPlantVisits === undefined) {
      const completed = s.logs.filter(entry => entry.text.startsWith('自动探索（发电厂）：')
        || entry.text.startsWith('发电厂探索结算：已返回出发点并完成撤离'))
      s.powerPlantVisits = Math.min(POWER_PLANT_VISITS_REQUIRED, completed.length)
    }
    if (!Number.isInteger(s.powerPlantVisits) || !finite(s.powerPlantVisits, 0, POWER_PLANT_VISITS_REQUIRED)) return null
    if (s.powerPlantOnline === undefined) s.powerPlantOnline = false
    if (typeof s.powerPlantOnline !== 'boolean' || (s.powerPlantOnline && s.powerPlantVisits < POWER_PLANT_VISITS_REQUIRED)) return null
    for (const entry of s.logs) {
      entry.text = withoutLegacyStats(entry.text)
      if (/^「[^」]+」：/.test(entry.text)) entry.type = 'info'
    }
    if (s.gameOver !== null && typeof s.gameOver !== 'string') return null
    if (s.event !== null) {
      const e = s.event
      if (!e || typeof e.id !== 'string' || typeof e.eyebrow !== 'string' || typeof e.title !== 'string' || typeof e.body !== 'string' || !Array.isArray(e.choices) || !e.choices.length || e.choices.length > 4) return null
      for (const c of e.choices) {
        if (typeof c.label !== 'string' || typeof c.description !== 'string' || !c.effect || typeof c.effect !== 'object') return null
        for (const key of ['credits', 'health'] as const) if (c.effect[key] !== undefined && !finite(c.effect[key], -1e6, 1e6)) return null
        if (c.effect.helpedSurvivor !== undefined && typeof c.effect.helpedSurvivor !== 'boolean') return null
        if (c.effect.resources && Object.entries(c.effect.resources).some(([key, v]) => !Object.hasOwn(createGame().resources, key) || !finite(v, -1e6, 1e6))) return null
        const p = c.effect.survivor
        if (p && (typeof p.id !== 'string' || typeof p.name !== 'string' || !['engineer', 'doctor', 'farmer', 'scout'].includes(p.profession))) return null
        if (p?.appearance !== undefined && !validAppearance(p.appearance)) return null
        // Older saves inferred supply-only rescues from a positive humanity change.
        const legacyEffect = c.effect as typeof c.effect & { humanity?: unknown; morale?: unknown }
        if (e.id.startsWith('knock-') && !p && legacyEffect.helpedSurvivor === undefined && typeof legacyEffect.humanity === 'number' && legacyEffect.humanity > 0) legacyEffect.helpedSurvivor = true
        delete legacyEffect.humanity
        delete legacyEffect.morale
        c.description = withoutLegacyStats(c.description) || '保留物资'
      }
    }
    normalizeSurvivorNames(s)
    // Reports are presentational, regenerate on the next day rather than trusting imports.
    s.lastReport = null
    return s
  } catch { return null }
}

export function readLocalSave(cheatMode: boolean): string | null {
  try { return localStorage.getItem(saveKey(cheatMode)) } catch { return null }
}

export function loadGame(cheatMode = false, raw = readLocalSave(cheatMode)): { state: GameState; recovered: boolean; restored: boolean } {
  if (!raw) return { state: createGame(cheatMode), recovered: false, restored: false }
  const state = parseSave(raw)
  if (!state || state.cheatMode !== cheatMode) return { state: createGame(cheatMode), recovered: true, restored: false }
  return { state, recovered: false, restored: true }
}

export function saveGame(state: GameState): boolean {
  try { localStorage.setItem(saveKey(state.cheatMode), serializeSave(state)); return true } catch { return false }
}

// Autosave and beforeunload share this guard. Once the user deletes this save,
// the running page must not restore its stale in-memory state on the next tick.
export function createGameSaver(state: GameState): () => boolean {
  const key = saveKey(state.cheatMode)
  let stored = false
  let cleared = false
  try { stored = localStorage.getItem(key) !== null } catch { /* Storage may be unavailable. */ }
  return () => {
    if (cleared) return false
    try {
      if (stored && localStorage.getItem(key) === null) {
        cleared = true
        return false
      }
    } catch { return false }
    const saved = saveGame(state)
    if (saved) stored = true
    return saved
  }
}
