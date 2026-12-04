import { describe, expect, it } from 'vitest'
import { MAX_BASEMENT_FLOORS, WORLD_ROOM_CAPACITY } from './catalog'
import { canPlace, capacity, changeRoomFinish, createGame, digFloor, endDay, expandShelter, expansionDoorCheck, floorDigCost, houseArea, moveBuilding, occupied, placeBuilding, rotateBuilding, storageCapacity } from './engine'
import { buildingsOnFloor, expansionPlots, floorOf, hasRoom, plotVisibility, roomKey, roomsOnFloor, withFloor } from './layout'
import { parseSave, serializeSave } from './persistence'
import { powerStatus } from './power'

function playing() {
  const s = createGame()
  s.started = true
  return s
}

describe('multi-floor underground excavation', () => {
  it('spends credits, materials, and action points to dig down up to floor 3', () => {
    const s = playing()
    expect(s.floors).toBe(1)
    expect(roomsOnFloor(s, 1)).toEqual([{ x: 0, z: 0 }])

    // Starting materials (24) are below the B2 cost (30), so digging rejects atomically.
    const before = structuredClone(s)
    expect(digFloor(s).ok).toBe(false)
    expect(s).toEqual(before)

    // Missing action points also rejects atomically.
    s.resources.materials = 500
    s.credits = 20000
    s.actions = 1
    const lowActions = structuredClone(s)
    expect(digFloor(s).ok).toBe(false)
    expect(s).toEqual(lowActions)

    for (let target = 2; target <= MAX_BASEMENT_FLOORS; target++) {
      s.actions = 5
      const cost = floorDigCost(s)
      expect(cost.credits).toBeGreaterThan(0)
      expect(cost.materials).toBeGreaterThan(0)
      expect(cost.actions).toBeGreaterThan(0)
      const prevCredits = s.credits
      const prevMaterials = s.resources.materials
      const prevActions = s.actions

      const res = digFloor(s)
      expect(res.ok, res.message).toBe(true)
      expect(s.floors).toBe(target)
      expect(s.credits).toBe(prevCredits - cost.credits)
      expect(s.resources.materials).toBe(prevMaterials - cost.materials)
      expect(s.actions).toBe(prevActions - cost.actions)
      expect(hasRoom(s, { x: 0, z: 0, floor: target })).toBe(true)
      expect(roomsOnFloor(s, target)).toEqual([{ x: 0, z: 0, floor: target }])
      expect(houseArea(s)).toBe(target * 64)
    }

    expect(s.floors).toBe(3)
    s.actions = 5
    const atMax = structuredClone(s)
    const blocked = digFloor(s)
    expect(blocked.ok).toBe(false)
    expect(blocked.message).toContain('地下3层')
    expect(s).toEqual(atMax)
  })

  it('supports free digging up to floor 3 in cheat mode without exceeding the cap', () => {
    const s = createGame(true)
    expect(floorDigCost(s)).toEqual({ credits: 0, materials: 0, actions: 0 })
    for (let target = 2; target <= MAX_BASEMENT_FLOORS; target++) {
      expect(digFloor(s).ok).toBe(true)
      expect(s.floors).toBe(target)
    }
    expect(digFloor(s).ok).toBe(false)
    expect(s.floors).toBe(3)
  })

  it('keeps horizontal expansion, furniture placement, rotation, moving, and room finishes isolated per floor', () => {
    const s = playing()
    s.credits = 20000
    s.resources.materials = 500
    expect(digFloor(s).ok).toBe(true)
    expect(s.floors).toBe(2)

    // Floor 2 has its own empty 64m2 room with 4 expansion frontiers, separate from floor 1.
    expect(plotVisibility(s, 2).frontier).toHaveLength(4)
    expect(occupied(s, 0, 0, undefined, 1)).toBe(true) // floor 1 has starter stove at (0,0)
    expect(occupied(s, 0, 0, undefined, 2)).toBe(false) // floor 2 (0,0) is empty

    // Place facilities on floor 2 and verify shelter-wide capacity/storage increase.
    const baseCap = capacity(s)
    const baseStorage = storageCapacity(s)
    expect(placeBuilding(s, 'bunk', { x: 0, z: 0, floor: 2 }, 0).ok).toBe(true)
    expect(placeBuilding(s, 'locker', { x: 4, z: 0, floor: 2 }, 0).ok).toBe(true)
    expect(capacity(s)).toBe(baseCap + 2)
    expect(storageCapacity(s)).toBe(baseStorage + 100)
    expect(buildingsOnFloor(s, 2)).toHaveLength(2)

    // Rotating and moving a floor 2 item keeps it on floor 2.
    const locker = buildingsOnFloor(s, 2).find(b => b.kind === 'locker')!
    expect(rotateBuilding(s, locker.uid).ok).toBe(true)
    expect(floorOf(locker)).toBe(2)
    expect(moveBuilding(s, locker.uid, { x: 6, z: 4, floor: 2 }, 1).ok).toBe(true)
    expect(floorOf(locker)).toBe(2)

    // Expanding horizontally on floor 2 adds a room only on floor 2 and checks floor 2 doorway blockers.
    s.actions = 5
    expect(placeBuilding(s, 'stove', { x: 3, z: 0, floor: 2 }, 0).ok).toBe(true)
    const blocker = buildingsOnFloor(s, 2).find(b => b.kind === 'stove')!
    expect(expansionDoorCheck(s, { x: 0, z: -1, floor: 2 }).blocker?.uid).toBe(blocker.uid)
    expect(expandShelter(s, 'north', { x: 0, z: 0, floor: 2 }).ok).toBe(false)
    expect(moveBuilding(s, blocker.uid, { x: 5, z: 5, floor: 2 }, 0).ok).toBe(true)
    expect(expandShelter(s, 'north', { x: 0, z: 0, floor: 2 }).ok).toBe(true)
    expect(roomsOnFloor(s, 2)).toHaveLength(2)
    expect(roomsOnFloor(s, 1)).toHaveLength(1)
    expect(s.expansion).toBe(1)

    // Finishes on floor 2 use floor-scoped keys and do not overwrite floor 1 finishes.
    expect(changeRoomFinish(s, { x: 0, z: 0 }, 'oak').ok).toBe(true)
    expect(changeRoomFinish(s, { x: 0, z: 0, floor: 2 }, 'slate').ok).toBe(true)
    expect(s.roomFinishes[roomKey({ x: 0, z: 0 })]?.floor).toBe('oak')
    expect(s.roomFinishes[roomKey({ x: 0, z: 0, floor: 2 })]?.floor).toBe('slate')

    // Reject placement on an undug floor.
    expect(canPlace(s, 'stove', { x: 1, z: 1, floor: 3 }, 0).ok).toBe(false)
  })

  it('tracks lighting per room across floors and prioritizes same-floor generators before lower floors', () => {
    const s = playing()
    s.credits = 20000
    s.resources.materials = 500
    expect(digFloor(s).ok).toBe(true)

    // Floor 1 has starter lamps, floor 2 does not -> floor 2 is dark even during prep week.
    const prepPower = powerStatus(s)
    expect(prepPower.darkRooms).toEqual([{ x: 0, z: 0, floor: 2 }])

    // Adding a powered lamp on floor 2 lights floor 2.
    expect(placeBuilding(s, 'floorlamp', { x: 1, z: 1, floor: 2 }, 0).ok).toBe(true)
    expect(powerStatus(s).darkRooms).toEqual([])

    // In winter with one generator on floor 1, same-floor loads get powered before floor 2 loads at the same (x,z).
    s.day = 9
    s.heating = 'off'
    s.resources.fuel = 20
    s.buildings = [
      { uid: 'gen-f1', kind: 'generator', x: 0, z: 0, rotated: false },
      { uid: 'aq-f1', kind: 'aquarium', x: 2, z: 2, rotated: false },
      { uid: 'aq-f2a', kind: 'aquarium', x: 2, z: 2, floor: 2, rotated: false },
      { uid: 'aq-f2b', kind: 'aquarium', x: 5, z: 5, floor: 2, rotated: false },
    ]
    const winterPower = powerStatus(s)
    expect(winterPower.appliances['aq-f1']?.powered).toBe(true)
    expect(winterPower.appliances['aq-f2a']?.powered).toBe(true)
    expect(winterPower.appliances['aq-f2b']?.powered).toBe(false)
  })

  it('persists multi-floor saves and checkpoints cleanly and rejects invalid floor layouts', () => {
    const s = playing()
    s.credits = 30000
    s.resources.materials = 600
    expect(digFloor(s).ok).toBe(true)
    expect(digFloor(s).ok).toBe(true)
    expect(expandShelter(s, 'east', { x: 0, z: 0, floor: 2 }).ok).toBe(true)
    s.actions = 5
    expect(placeBuilding(s, 'floorlamp', { x: 2, z: 2, floor: 2 }, 0).ok).toBe(true)
    expect(placeBuilding(s, 'bunk', { x: 1, z: 1, floor: 3 }, 0).ok).toBe(true)
    expect(changeRoomFinish(s, { x: 0, z: 0, floor: 3 }, 'checker').ok).toBe(true)
    expect(endDay(s).ok).toBe(true)

    const saved = serializeSave(s)
    const loaded = parseSave(saved)
    expect(loaded).not.toBeNull()
    expect(loaded?.floors).toBe(3)
    expect(loaded?.rooms).toEqual(s.rooms)
    expect(loaded?.buildings).toEqual(s.buildings)
    expect(loaded?.roomFinishes).toEqual(s.roomFinishes)
    expect(loaded?.previousDay?.floors).toBe(3)

    // Reject saves deeper than the old limit even if each floor has an origin room.
    const tooDeep = JSON.parse(saved)
    tooDeep.floors = 8
    for (let floor = 4; floor <= 8; floor++) tooDeep.rooms.push({ x: 0, z: 0, floor })
    expect(parseSave(JSON.stringify(tooDeep))).toBeNull()

    const disconnected = JSON.parse(saved)
    disconnected.rooms.push({ x: 3, z: 3, floor: 2 })
    disconnected.expansion++
    expect(parseSave(JSON.stringify(disconnected))).toBeNull()

    const outOfRangeBuilding = JSON.parse(saved)
    outOfRangeBuilding.buildings.push({ uid: 'bad', kind: 'stove', x: 1, z: 1, floor: 4, rotated: false })
    expect(parseSave(JSON.stringify(outOfRangeBuilding))).toBeNull()
  })

  it.each([4, 7])('keeps existing floor %i and its checkpoint playable at the new excavation limit', floor => {
    const s = playing()
    s.day = 2
    s.resources.materials = 500
    s.floors = floor
    for (let level = 2; level <= floor; level++) s.rooms.push({ x: 0, z: 0, floor: level })
    const room = { x: 0, z: 0, floor }
    expect(placeBuilding(s, 'floorlamp', { x: 1, z: 1, floor }, 0).ok).toBe(true)
    expect(changeRoomFinish(s, room, 'checker').ok).toBe(true)
    expect(endDay(s).ok).toBe(true)

    const loaded = parseSave(serializeSave(s))!
    const layout = { floors: floor, rooms: s.rooms, buildings: s.buildings, roomFinishes: s.roomFinishes }
    expect(loaded).toMatchObject(layout)
    expect(loaded.previousDay).toMatchObject(layout)

    const before = structuredClone(loaded)
    expect(digFloor(loaded)).toMatchObject({ ok: false, message: expect.stringContaining('地下3层') })
    expect(loaded).toEqual(before)
    expect(expandShelter(loaded, 'east', room).ok).toBe(true)
  })

  it('allows filling a floor independently even when another floor already has rooms', () => {
    const s = createGame(true)
    expect(digFloor(s).ok).toBe(true)
    while (roomsOnFloor(s, 2).length < WORLD_ROOM_CAPACITY) {
      const option = expansionPlots(s, 2)[0]!
      expect(expandShelter(s, option.direction, option.from).ok).toBe(true)
    }
    expect(roomsOnFloor(s, 2)).toHaveLength(WORLD_ROOM_CAPACITY)
    expect(expansionPlots(s, 2)).toEqual([])
    expect(expandShelter(s, 'north', withFloor({ x: 0, z: 0 }, 2)).ok).toBe(false)
    // Floor 1 can still expand normally.
    expect(expandShelter(s, 'north', { x: 0, z: 0 }).ok).toBe(true)
    expect(roomsOnFloor(s, 1)).toHaveLength(2)
  })
})
