import { describe, expect, it } from 'vitest'
import { buyResource, canPlace, choiceDisabled, countBuilding, createGame, digFloor, endDay, expansionDoorCheck, expandShelter, findPath, fuelNeed, houseArea, indoorTemp, isWinter, moveBuilding, occupied, placeBuilding, removeRoomWall, resolveEvent, rest, roomWallRemovalCheck, storageCapacity, storageUsed, upgradeInsulation } from './engine'
import { canCrossWall, expansionPlots, hasRoom, inWorld, plotVisibility, roomAt, roomPorts, wallSideAt, worldRooms } from './layout'
import { createNavigation } from './navigation'
import { parseSave } from './persistence'
import { buildWinterEvent } from './winterEvents'
import type { BuildingKind, GameState } from './types'

function playing() { const s = createGame(); s.started = true; return s }
function resolveFirst(s: GameState) {
  if (s.event) {
    const index = s.event.choices.findIndex(c => !choiceDisabled(s, c))
    expect(index).toBeGreaterThanOrEqual(0)
    expect(resolveEvent(s, index).ok).toBe(true)
  }
}
function install(s: GameState, kind: BuildingKind) {
  s.actions = 3
  for (const room of s.rooms) for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) {
    const p = { x: room.x * 8 + x, z: room.z * 8 + z }
    if (canPlace(s, kind, p, false).ok) {
      const result = placeBuilding(s, kind, p, false)
      expect(result.ok, result.message).toBe(true)
      return
    }
  }
  throw new Error(`No valid plot for ${kind}`)
}

describe('economy and day progression', () => {
  it('charges exact pack prices without consuming an action', () => {
    const s = playing()
    expect(buyResource(s, 'food', 2).ok).toBe(true)
    expect(s.credits).toBe(2200)
    expect(s.resources.food).toBe(54)
    expect(s.actions).toBe(5)
    s.day = 8
    expect(buyResource(s, 'food').ok).toBe(true)
    expect(s.credits).toBe(2050)
  })
  it('rejects purchases without money or space atomically', () => {
    const s = playing()
    s.resources.food = storageCapacity(s)
    const before = structuredClone(s)
    expect(buyResource(s, 'food').ok).toBe(false)
    expect(s).toEqual(before)
    s.resources.food = 0; s.credits = 1
    expect(buyResource(s, 'food').ok).toBe(false)
    expect(s.credits).toBe(1)
  })
  it('provides seven preparation days, then permanently enters winter', () => {
    const s = playing()
    for (let day = 1; day <= 7; day++) {
      expect(s.day).toBe(day)
      expect(isWinter(s)).toBe(false)
      resolveFirst(s)
      expect(endDay(s).ok).toBe(true)
    }
    expect(s.day).toBe(8)
    expect(s.event?.id).toBe('cataclysm')
    expect(isWinter(s)).toBe(true)
    expect(s.health).toBe(100)
  })
  it('requires resolving an event before advancing or shopping', () => {
    const s = playing(); endDay(s)
    const before = structuredClone(s)
    expect(endDay(s).ok).toBe(false)
    expect(buyResource(s, 'water').ok).toBe(false)
    expect(s).toEqual(before)
    resolveFirst(s)
    expect(s.event).toBeNull()
    expect(resolveEvent(s, 0).ok).toBe(false)
  })
  it('keeps resources nonnegative and ends only after health fails', () => {
    const s = playing(); s.day = 8; s.health = 5
    s.resources.food = s.resources.water = s.resources.fuel = 0
    endDay(s)
    expect(s.gameOver).toBeTruthy()
    expect(s.day).toBe(8)
    expect(Object.values(s.resources).every(n => n >= 0)).toBe(true)
  })
})

describe('modular shelter construction', () => {
  it('reveals all eight neighbours of the starting room with four expansion markers', () => {
    const s = playing()
    expect(s.rooms).toEqual([{ x: 0, z: 0 }])
    expect(houseArea(s)).toBe(64)
    const board = worldRooms(), visibility = plotVisibility(s)
    expect(board).toHaveLength(81)
    expect([board[0], board[40], board[80]]).toEqual([{ x: -4, z: -4 }, s.rooms[0], { x: 4, z: 4 }])
    expect(visibility.frontier.map(p => p.direction)).toEqual(['north', 'east', 'south', 'west'])
    expect(visibility.clearings).toHaveLength(8)
    for (const { x, z } of board) {
      const distance = Math.max(Math.abs(x), Math.abs(z))
      expect(visibility.at(x, z)).toBe(distance === 0 ? 'built' : distance === 1 ? 'clearing' : 'hidden')
    }
    expect(roomPorts(s.rooms[0]!).every(p => findPath(s, s.player, p).length > 0)).toBe(true)
  })
  it('reveals new land only after a room is built, including a shared frontier', () => {
    const s = playing()
    s.resources.materials = 0
    expect(expandShelter(s, 'south').ok).toBe(false)
    expect(plotVisibility(s).at(1, 2)).toBe('hidden')
    s.resources.materials = 200
    expect(expandShelter(s, 'south').ok).toBe(true)
    const south = plotVisibility(s)
    expect(south.at(0, 1)).toBe('built')
    for (const [x, z] of [[-1, 2], [0, 2], [1, 2]] as const) expect(south.at(x, z)).toBe('clearing')
    expect(south.at(0, 3)).toBe('hidden')
    expect(south.clearings).toHaveLength(10)
    expect(expandShelter(s, 'east').ok).toBe(true)
    expect(plotVisibility(s).frontier.filter(p => p.room.x === 1 && p.room.z === 1)).toHaveLength(1)
  })
  it('adds an equal-size room north without moving existing objects', () => {
    const s = playing(); const before = structuredClone(s.buildings); const player = { ...s.player }
    expect(expandShelter(s, 'north').ok).toBe(true)
    expect(s.rooms).toContainEqual({ x: 0, z: -1 })
    expect(houseArea(s)).toBe(128)
    expect(s.buildings).toEqual(before)
    expect(s.player).toEqual(player)
    expect(s.credits).toBe(1980)
    expect(s.actions).toBe(4)
  })
  it('can branch from any existing room and does not fill gaps', () => {
    const s = playing(); s.resources.materials = 200
    expect(expandShelter(s, 'north').ok).toBe(true)
    expect(expandShelter(s, 'east', { x: 0, z: -1 }).ok).toBe(true)
    expect(hasRoom(s, { x: 1, z: -1 })).toBe(true)
    expect(occupied(s, 9, 2)).toBe(true)
    expect(canPlace(s, 'purifier', { x: 9, z: 2 }, false).ok).toBe(false)
  })
  it('connects rooms through doors instead of walking through walls', () => {
    const s = playing(); expandShelter(s, 'east')
    const start = { x: 6, z: 2 }, end = { x: 9, z: 2 }
    const path = [start, ...findPath(s, start, end)]
    expect(path.at(-1)).toEqual(end)
    const crossings = path.slice(1).filter((p, i) => roomAt(p).x !== roomAt(path[i]!).x)
    expect(crossings).toHaveLength(1)
    expect([3, 4]).toContain(crossings[0]!.z)
    expect(canCrossWall(s, { x: 7, z: 2 }, { x: 8, z: 2 })).toBe(false)
    expect(canCrossWall(s, { x: 7, z: 3 }, { x: 8, z: 3 })).toBe(true)
  })

  it('permanently opens a shared wall from either room and frees its doorway and boundary tiles', () => {
    const s = createGame(true)
    const main = s.rooms[0]!, east = { x: 1, z: 0 }
    expect(expandShelter(s, 'east').ok).toBe(true)
    expect(expandShelter(s, 'south').ok).toBe(true)
    const start = { x: 7, z: 2 }, end = { x: 8, z: 2 }, doorway = { x: 7, z: 3 }
    expect(canPlace(s, 'stove', doorway, 0).message).toContain('门口')
    expect(canPlace(s, 'table', doorway, 0).message).toContain('墙体')
    expect(findPath(s, start, end).length).toBeGreaterThan(1)

    expect(removeRoomWall(s, east, 'west').ok).toBe(true)
    expect(removeRoomWall(s, main, 'east').ok).toBe(false)
    expect(removeRoomWall(s, main, 'north').ok).toBe(false)
    expect(s.removedWalls).toHaveLength(1)
    expect(findPath(s, start, end)).toEqual([end])
    expect(createNavigation(s).search(start).pathTo(end)).toEqual([end])
    expect(createNavigation(s).freeTiles).toContainEqual(doorway)

    expect(placeBuilding(s, 'table', doorway, 0).ok).toBe(true)
    expect(canPlace(s, 'stove', { x: 8, z: 4 }, 0).message).toContain('已摆放')
    expect(canPlace(s, 'stove', { x: 3, z: 7 }, 0).message).toContain('门口')
  })

  it('requires every wall under a furniture footprint to be removed, including at a four-room corner', () => {
    const s = createGame(true)
    const main = s.rooms[0]!, east = { x: 1, z: 0 }, south = { x: 0, z: 1 }
    expect(expandShelter(s, 'east').ok).toBe(true)
    expect(expandShelter(s, 'south').ok).toBe(true)
    expect(expandShelter(s, 'south', east).ok).toBe(true)
    expect(removeRoomWall(s, main, 'east').ok).toBe(true)
    expect(removeRoomWall(s, main, 'south').ok).toBe(true)
    expect(removeRoomWall(s, east, 'south').ok).toBe(true)
    const corner = { x: 7, z: 7 }
    expect(canPlace(s, 'rug', corner, 0).message).toContain('墙体')
    expect(removeRoomWall(s, south, 'east').ok).toBe(true)
    expect(placeBuilding(s, 'rug', corner, 0).ok).toBe(true)
  })

  it('checks wall decorations on both faces, keeps corner mounts supported and isolates each floor', () => {
    const s = createGame(true)
    const upper = s.rooms[0]!, lower = { x: 0, z: 0, floor: 2 }
    expect(expandShelter(s, 'east', upper).ok).toBe(true)
    expect(digFloor(s).ok).toBe(true)
    expect(expandShelter(s, 'east', lower).ok).toBe(true)
    expect(placeBuilding(s, 'walllamp', { x: 8, z: 2, floor: 2 }, 0).ok).toBe(true)
    const lamp = s.buildings.at(-1)!
    const corner = { x: 8, z: 7, floor: 2 }
    expect(placeBuilding(s, 'painting', corner, 0).ok).toBe(true)
    expect(wallSideAt(s, corner)).toBe('west')
    expect(roomWallRemovalCheck(s, lower, 'east').blocker?.uid).toBe(lamp.uid)
    const before = structuredClone(s)
    expect(removeRoomWall(s, lower, 'east').ok).toBe(false)
    expect(s).toEqual(before)

    expect(moveBuilding(s, lamp.uid, { x: 9, z: 0, floor: 2 }, 0).ok).toBe(true)
    expect(removeRoomWall(s, lower, 'east').ok).toBe(true)
    expect(wallSideAt(s, corner)).toBe('south')
    expect(canPlace(s, 'walllamp', { x: 8, z: 2, floor: 2 }, 0).ok).toBe(false)
    expect(canPlace(s, 'stove', { x: 8, z: 3, floor: 2 }, 0).ok).toBe(true)
    expect(canPlace(s, 'stove', { x: 8, z: 3 }, 0).message).toContain('门口')
  })
  it('lets furniture occupy an exterior wall until excavation opens its doorway', () => {
    const s = playing()
    s.resources.materials = 100
    expect(placeBuilding(s, 'purifier', { x: 3, z: 0 }, false).ok).toBe(true)
    const purifier = s.buildings.at(-1)!
    expect(parseSave(JSON.stringify(s))).toEqual(s)
    const before = structuredClone(s)
    expect(expansionDoorCheck(s, { x: 0, z: -1 }).blocker?.uid).toBe(purifier.uid)
    expect(expandShelter(s, 'north')).toMatchObject({ ok: false, message: expect.stringContaining('移开挡住新房门的融雪净水器') })
    expect(s).toEqual(before)
    expect(moveBuilding(s, purifier.uid, { x: 2, z: 2 }, false).ok).toBe(true)
    expect(expandShelter(s, 'north').ok).toBe(true)
    expect(moveBuilding(s, purifier.uid, { x: 3, z: 0 }, false).ok).toBe(false)
    expect(expandShelter(s, 'east').ok).toBe(true)
    expect(canPlace(s, 'growbed', { x: 7, z: 4 }, false).ok).toBe(false)
    expect(canPlace(s, 'purifier', { x: 9, z: 1 }, false).ok).toBe(true)
  })
  it('checks both tiles and every neighboring room when digging a shared frontier', () => {
    const s = createGame(true)
    expect(expandShelter(s, 'north').ok).toBe(true)
    expect(expandShelter(s, 'east').ok).toBe(true)
    expect(placeBuilding(s, 'walllamp', { x: 12, z: 0 }, false).ok).toBe(true)
    const lamp = s.buildings.at(-1)!
    // The chosen anchor is the north room, but the east room will get a doorway too.
    expect(expansionDoorCheck(s, { x: 1, z: -1 }).blocker?.uid).toBe(lamp.uid)
    expect(expandShelter(s, 'east', { x: 0, z: -1 }).ok).toBe(false)
    expect(moveBuilding(s, lamp.uid, { x: 13, z: 0 }, false).ok).toBe(true)
    expect(placeBuilding(s, 'rug', { x: 11, z: 0 }, false).ok).toBe(true)
    expect(placeBuilding(s, 'chandelier', { x: 12, z: 0 }, false).ok).toBe(true)
    expect(expandShelter(s, 'east', { x: 0, z: -1 }).ok).toBe(true)
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })

  it('requests a route to an isolated future doorway only when the player expands that way', () => {
    const s = createGame(true)
    s.buildings = []
    for (const [x, z] of [[2, 0], [3, 1], [4, 1], [5, 0]] as const) {
      expect(placeBuilding(s, 'stove', { x, z }, false).ok).toBe(true)
    }
    expect(expandShelter(s, 'east').ok).toBe(true)
    const before = structuredClone(s)
    expect(expandShelter(s, 'north')).toMatchObject({ ok: false, message: expect.stringContaining('通往新房门') })
    expect(s).toEqual(before)
  })

  it('fills all 81 rooms, keeps every frontier in bounds, and connects all four corners', () => {
    const s = playing(); s.resources.materials = 30000; s.credits = 600000
    for (let i = 0; i < 80; i++) {
      s.actions = 3
      const plots = expansionPlots(s)
      expect(plots.every(p => inWorld(p.room))).toBe(true)
      expect(new Set(plots.map(p => `${p.room.x},${p.room.z}`)).size).toBe(plots.length)
      const option = plots[0]!
      expect(expandShelter(s, option.direction, option.from).ok).toBe(true)
      expect(houseArea(s)).toBe(64 * (i + 2))
    }
    expect(s.rooms).toHaveLength(81)
    expect(houseArea(s)).toBe(5184)
    expect(expansionPlots(s)).toEqual([])
    for (const x of [-31, 38]) for (const z of [-31, 38]) expect(findPath(s, s.player, { x, z }).length).toBeGreaterThan(0)
    expect(parseSave(JSON.stringify(s))).toEqual(s)
    const before = structuredClone(s)
    expect(expandShelter(s, 'north').ok).toBe(false)
    expect(s).toEqual(before)
  })
  it('rejects expanding off the board without spending anything', () => {
    const s = createGame(true)
    for (let z = 0; z < 4; z++) expect(expandShelter(s, 'south', { x: 0, z }).ok).toBe(true)
    const before = structuredClone(s)
    expect(expandShelter(s, 'south', { x: 0, z: 4 }).message).toContain('地下边界')
    expect(s).toEqual(before)
  })
  it('rejects overlap, disconnected anchors, or insufficient construction funds', () => {
    const s = playing(); s.resources.materials = 100; expandShelter(s, 'north')
    const before = structuredClone(s)
    expect(expandShelter(s, 'north').ok).toBe(false)
    expect(expandShelter(s, 'south', { x: 9, z: 9 }).ok).toBe(false)
    expect(s).toEqual(before)
    s.credits = 0
    expect(expandShelter(s, 'south').ok).toBe(false)
  })
  it('increases heating requirements by connected room count', () => {
    const s = playing(); s.day = 8
    expect(fuelNeed(s)).toBe(4)
    expandShelter(s, 'east')
    expect(fuelNeed(s)).toBe(8)
    s.heating = 'eco'; expect(fuelNeed(s)).toBe(4)
    s.heating = 'off'; expect(fuelNeed(s)).toBe(0)
  })
})

describe('powered production, survival and decisions', () => {
  it('applies cold damage to an uninsulated cabin even when food and fuel are available', () => {
    const s = playing(); s.day = 8
    expect(indoorTemp(s)).toBe(-20)
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.temperature).toBe(-20)
    expect(s.lastReport?.fuel).toBe(4)
    expect(s.lastReport?.health).toBe(-20)
    expect(s.health).toBe(80)
  })
  it('can keep the cabin warm in the first winter blizzard with insulation and boost heating', () => {
    const s = playing()
    expect(buyResource(s, 'materials').ok).toBe(true)
    for (let i = 0; i < 3; i++) expect(upgradeInsulation(s).ok).toBe(true)
    s.day = 8
    expect(indoorTemp(s)).toBe(7)
    s.heating = 'boost'
    expect(indoorTemp(s)).toBe(19)
    const unfueled = structuredClone(s)
    unfueled.resources.fuel = 0
    expect(indoorTemp(unfueled)).toBe(-21)
    expect(endDay(unfueled).ok).toBe(true)
    expect(unfueled.lastReport?.health).toBe(-21)
    expect(endDay(s).ok).toBe(true)
    expect(s.health).toBe(100)
  })
  it('keeps a prepared shelter alive for more than a year without a winter ending', () => {
    const s = playing(); s.credits = 10000; s.resources.materials = 170
    // The late-winter -100°C blizzards require more heaters and their supporting infrastructure.
    for (let i = 0; i < 3; i++) {
      s.actions = 3
      expect(expandShelter(s, 'north', s.rooms.at(-1)!).ok).toBe(true)
    }
    expect(buyResource(s, 'materials', 2).ok).toBe(true)
    for (const kind of ['stove','stove','stove','stove','growbed','purifier','generator','generator'] as BuildingKind[]) install(s, kind)
    expect(buyResource(s, 'materials').ok).toBe(true)
    for (let i = 0; i < 3; i++) { s.actions = 3; expect(upgradeInsulation(s).ok).toBe(true) }
    for (const room of s.rooms.slice(1)) {
      s.actions = 3
      expect(placeBuilding(s, 'walllamp', { x: room.x * 8 + 1, z: room.z * 8 }, false).ok).toBe(true)
    }
    s.day = 8
    for (let i = 0; i < 370; i++) {
      if (s.event) {
        const event = s.event
        const choice = event.id.startsWith('knock') ? 2 : event.choices.findIndex(c => !choiceDisabled(s, c))
        expect(resolveEvent(s, choice).ok).toBe(true)
      }
      // Supply both heating and the generators, without spending on unused output.
      s.heating = 'normal'
      if (indoorTemp(s, true) < 8) s.heating = 'boost'
      while (s.resources.fuel < fuelNeed(s)) {
        const purchase = buyResource(s, 'fuel')
        expect(purchase.ok, `day ${s.day}: ${purchase.message}, credits ${s.credits}, ${JSON.stringify(s.resources)}`).toBe(true)
      }
      if (s.resources.materials < 6) buyResource(s, 'materials')
      expect(endDay(s).ok).toBe(true)
      expect(s.lastReport?.temperature, `winter day ${i + 1}`).toBeGreaterThanOrEqual(8)
      expect(s.gameOver, `day ${s.day}, ${JSON.stringify(s.resources)}`).toBeNull()
      expect(storageUsed(s)).toBeLessThanOrEqual(storageCapacity(s))
    }
    expect(s.day).toBe(378)
    expect(isWinter(s)).toBe(true)
  })
  it('prioritizes essentials instead of letting surplus water starve the shelter', () => {
    const s = playing(); s.resources.materials = 100; s.credits = 10000
    install(s, 'growbed'); install(s, 'purifier'); install(s, 'generator'); install(s, 'generator')
    for (let i = 0; i < 3; i++) { s.actions = 3; expect(upgradeInsulation(s).ok).toBe(true) }
    s.day = 8; s.resources = { food: 0, water: 200, fuel: 10, materials: 0, medicine: 0 }
    endDay(s)
    expect(s.lastReport?.food).toBe(2)
    expect(s.lastReport?.fuel).toBe(10)
    // Supplies are covered; only the first day's blizzard causes minor cold damage.
    expect(s.lastReport?.temperature).toBe(7)
    expect(s.lastReport?.health).toBe(-1)
    expect(s.health).toBe(99)
  })
  it('stops growing food when the unprepared cabin freezes', () => {
    const s = playing(); s.resources.materials = 100; s.credits = 10000
    install(s, 'growbed')
    s.day = 8
    expect(endDay(s).ok).toBe(true)
    expect(s.lastReport?.production).toContain('室温低于 0°C，种植箱停产')
    expect(s.resources.food).toBe(12)
  })
  it('awards rescue credits and counts the new survivor in consumption', () => {
    const s = playing(); s.day = 8; endDay(s)
    s.event = buildWinterEvent(s, 'knock', () => 0)
    expect(s.event?.id).toBe('knock-9')
    const before = s.credits
    expect(resolveEvent(s, 0).ok).toBe(true)
    expect(s.survivors).toHaveLength(1)
    expect(s.credits).toBe(before + 240)
    expect(s.rescued).toBe(1)
    endDay(s)
    expect(s.lastReport?.food).toBe(4)
    expect(s.lastReport?.water).toBe(6)
  })
  it('counts giving supplies as a rescue without adding a resident', () => {
    const s = playing(); s.day = 8; endDay(s)
    s.event = buildWinterEvent(s, 'knock', () => 0)
    const before = { credits: s.credits, food: s.resources.food, fuel: s.resources.fuel }
    expect(resolveEvent(s, 1).ok).toBe(true)
    expect(s.rescued).toBe(1)
    expect(s.survivors).toHaveLength(0)
    expect(s.credits).toBe(before.credits + 140)
    expect(s.resources.food).toBe(before.food - 6)
    expect(s.resources.fuel).toBe(before.fuel - 2)
    expect(s.logs[0]?.type).toBe('info')
    expect(s).not.toHaveProperty('humanity')
    expect(s).not.toHaveProperty('morale')
  })
  it('records declining help without a moral score or rescue reward', () => {
    const s = playing(); s.day = 8; endDay(s)
    s.event = buildWinterEvent(s, 'knock', () => 0)
    const before = { credits: s.credits, resources: { ...s.resources } }
    expect(resolveEvent(s, 2).ok).toBe(true)
    expect(s.rescued).toBe(0)
    expect(s.survivors).toHaveLength(0)
    expect(s.credits).toBe(before.credits)
    expect(s.resources).toEqual(before.resources)
    expect(s.logs[0]?.type).toBe('info')
    expect(s.logs[0]?.text).toContain('保持沉默')
    expect(s.logs[0]?.text).not.toMatch(/人性|情绪/)
    expect(s).not.toHaveProperty('humanity')
    expect(s).not.toHaveProperty('morale')
  })
  it('recovers health on rest without tracking mood', () => {
    const s = playing()
    s.health = 70
    const result = rest(s)
    expect(result).toEqual({ ok: true, message: '健康 +5' })
    expect(s.health).toBe(75)
    expect(s.logs[0]?.text).toBe('休息了一会儿。健康 +5。')
    expect(s).not.toHaveProperty('morale')
  })
})

describe('save integrity', () => {
  it('loads old moral and mood scores without losing progress or pending rescue rewards', () => {
    const original = playing(); original.day = 8; endDay(original)
    original.event = buildWinterEvent(original, 'knock', () => 0)
    const raw = JSON.parse(JSON.stringify(original))
    raw.humanity = 62
    raw.morale = 68
    if (raw.previousDay) raw.previousDay.morale = 72
    delete raw.event.choices[1].effect.helpedSurvivor
    raw.event.choices[0].effect.humanity = 12
    raw.event.choices[0].effect.morale = 10
    raw.event.choices[1].effect.humanity = 6
    raw.event.choices[1].effect.morale = 3
    raw.event.choices[2].effect.humanity = -12
    raw.event.choices[2].effect.morale = -10
    raw.event.choices[0].description += ' · 人性 +12'
    raw.event.choices[1].description += ' · 人性 +6'
    raw.event.choices[2].description = '保留物资 · 人性 −12 · 希望 −10'
    raw.logs.unshift({ id: 100, day: 7, type: 'good', text: '「最后一次，看见日落」：向附近的人广播避难信息。人性 +10 · 希望 +5 · 回响 +100' })
    raw.logs.unshift({ id: 101, day: 8, type: 'warning', text: '「那些还没烧掉的书」：把纸张用作燃料。燃料 +12 · 人性 −5' })
    raw.logs.unshift({ id: 102, day: 8, type: 'good', text: '休息了一会儿。情绪 +12，健康 +5。' })
    const loaded = parseSave(JSON.stringify(raw))!
    expect(loaded).not.toBeNull()
    expect(loaded).toMatchObject({ day: original.day, credits: original.credits, resources: original.resources, rooms: original.rooms, buildings: original.buildings, rescued: original.rescued, survivors: original.survivors })
    expect(loaded).not.toHaveProperty('humanity')
    expect(loaded).not.toHaveProperty('morale')
    expect(loaded.previousDay).not.toHaveProperty('morale')
    expect(loaded.event?.choices.map(c => c.description)).toEqual(original.event?.choices.map(c => c.description))
    expect(loaded.event?.choices.every(c => !('humanity' in c.effect) && !('morale' in c.effect))).toBe(true)
    expect(loaded.logs[0]?.text).toBe('休息了一会儿。健康 +5。')
    expect(loaded.logs.slice(1, 3).map(l => l.type)).toEqual(['info', 'info'])
    expect(loaded.logs[2]?.text).toBe('「最后一次，看见日落」：向附近的人广播避难信息。回响 +100')
    expect(JSON.stringify(loaded)).not.toMatch(/humanity|morale|人性|情绪|希望/)
    expect(resolveEvent(loaded, 1).ok).toBe(true)
    expect(loaded.rescued).toBe(original.rescued + 1)
    expect(loaded.survivors).toHaveLength(0)
    expect(loaded.credits).toBe(original.credits + 140)
    expect(parseSave(JSON.stringify(loaded))).toEqual({ ...loaded, lastReport: null })
  })
  it('replaces legacy mood-only event choice descriptions cleanly on load', () => {
    const s = playing()
    s.day = 18; endDay(s)
    s.event = buildWinterEvent(s, 'radio', () => 0)
    expect(s.event?.id).toBe('radio-19')
    const raw = JSON.parse(JSON.stringify(s))
    raw.morale = 55
    raw.event.choices[2].description = '情绪 −6'
    raw.event.choices[2].effect = { morale: -6 }
    const loaded = parseSave(JSON.stringify(raw))!
    expect(loaded).not.toBeNull()
    expect(loaded).not.toHaveProperty('morale')
    expect(loaded.event?.choices[2]).toEqual({ label: '关闭频道', description: '保留物资', effect: {} })
  })
  it('rejects a malformed rescue flag', () => {
    const s = playing(); s.day = 8; endDay(s)
    s.event = buildWinterEvent(s, 'knock', () => 0)
    const raw = JSON.parse(JSON.stringify(s))
    raw.event.choices[1].effect.helpedSurvivor = 'yes'
    expect(parseSave(JSON.stringify(raw))).toBeNull()
  })
  it('round-trips negative-coordinate rooms and their facilities', () => {
    const s = playing(); s.resources.materials = 100; expandShelter(s, 'west')
    expect(placeBuilding(s, 'purifier', { x: -7, z: 1 }, false).ok).toBe(true)
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })
  it('rejects disconnected rooms and broken numbers', () => {
    const s = playing(); s.rooms.push({ x: 4, z: 4 }); s.expansion = 1
    expect(parseSave(JSON.stringify(s))).toBeNull()
    const t = playing(); t.health = NaN
    expect(parseSave(JSON.stringify(t))).toBeNull()
    expect(parseSave('{broken')).toBeNull()
  })
  it('moves a legacy twelve-room wing onto the board with its furniture and player', () => {
    const s = playing()
    const raw = JSON.parse(JSON.stringify(s))
    delete raw.worldVersion
    raw.expansion = 12
    raw.rooms = Array.from({ length: 13 }, (_, i) => ({ x: -i, z: 0 }))
    raw.buildings.push({ uid: 'distant-purifier', kind: 'purifier', x: -95, z: 1, rotated: false })
    raw.player = { x: -94, z: 2 }
    const loaded = parseSave(JSON.stringify(raw))!
    expect(loaded).not.toBeNull()
    expect(loaded.rooms).toHaveLength(13)
    expect(loaded.rooms.every(inWorld)).toBe(true)
    expect(loaded.credits).toBe(s.credits)
    expect(loaded.resources).toEqual(s.resources)
    expect(loaded.buildings.map(b => b.uid)).toEqual(raw.buildings.map((b: { uid: string }) => b.uid))
    const moved = loaded.buildings.find(b => b.uid === 'distant-purifier')!
    expect(roomAt(moved)).toEqual(roomAt(loaded.player))
    expect(findPath(loaded, loaded.player, { x: 5, z: 6 }).length).toBeGreaterThan(0)
    expect(parseSave(JSON.stringify(loaded))).toEqual(loaded)
  })
  it('rejects out-of-bounds rooms in the new world save format', () => {
    const s = playing(); s.expansion = 5
    for (let z = 1; z <= 5; z++) s.rooms.push({ x: 0, z })
    expect(parseSave(JSON.stringify(s))).toBeNull()
  })
  it('migrates the old large floor without losing owned facilities or credits', () => {
    const s = playing() as GameState & { extensions?: Record<string,number> }
    const raw = JSON.parse(JSON.stringify(s))
    delete raw.rooms
    raw.extensions = { north: 0, east: 0, south: 0, west: 0 }
    raw.buildings[1].x = 11; raw.buildings[2].x = 11; raw.buildings[2].z = 9
    raw.buildings.push({ uid: 'extra-locker', kind: 'locker', x: 8, z: 4, rotated: false })
    const loaded = parseSave(JSON.stringify(raw))!
    expect(loaded).not.toBeNull()
    expect(loaded.credits).toBe(s.credits)
    expect(countBuilding(loaded, 'locker')).toBe(2)
    expect(loaded.rooms).toEqual([{ x: 0, z: 0 }])
  })
})
