import { describe, expect, it } from 'vitest'
import { BUILDINGS, GRID_DEPTH, GRID_WIDTH, starterFurniture } from './catalog'
import { canPlace, capacity, comfortStatus, countBuilding, createGame, findPath, footprint, moveBuilding, placeBuilding, recycleBuilding, recyclingValue, rotateBuilding, storageCapacity } from './engine'
import { isDoorTile, roomPorts } from './layout'
import { parseSave } from './persistence'
import { furnitureRotation, rotationState } from './rotation'
import { interactionTiles } from './residentActivities'
import type { Building } from './types'

function playing() { const s = createGame(); s.started = true; return s }

describe('owned furnishings', () => {
  it('includes the original decor in the catalogue and preserves all door routes', () => {
    const s = playing()
    for (const item of s.buildings) expect(BUILDINGS.some(b => b.id === item.kind)).toBe(true)
    expect(s.buildings).toHaveLength(3 + starterFurniture().length)
    for (const port of roomPorts(s.rooms[0]!)) expect(findPath(s, s.player, port).length).toBeGreaterThan(0)
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })

  it('places rugs underneath furniture but prevents overlapping rugs', () => {
    const s = playing(), rug = s.buildings.find(b => b.kind === 'rug')!
    expect(canPlace(s, 'rug', rug, false, rug.uid).ok).toBe(true)
    expect(canPlace(s, 'rug', rug, false).ok).toBe(false)
    expect(findPath(s, s.player, { x: 2, z: 3 }).length).toBeGreaterThan(0)
    expect(canPlace(s, 'walllamp', { x: 2, z: 2 }, false).ok).toBe(false)
  })

  it.each([
    ['stove', 4], ['bunk', 5], ['walllamp', 9], ['chandelier', 3], ['rug', 4], ['spa', 3],
  ] as const)('builds and reloads %s (%i items) beyond the former quantity cap without expanding', (kind, quantity) => {
    const s = playing(), def = BUILDINGS.find(b => b.id === kind)!
    s.day = 38; s.credits = 100000; s.resources.materials = 1000
    s.buildings = []; s.player = { x: 3, z: 3 }
    const plots = Array.from({ length: GRID_WIDTH * GRID_DEPTH }, (_, i) => ({ x: i % GRID_WIDTH, z: Math.floor(i / GRID_WIDTH) }))
    for (let i = 0; i < quantity; i++) {
      s.actions = 3
      const position = plots.find(p => canPlace(s, kind, p, false).ok)
      expect(position, kind).toBeDefined()
      expect(placeBuilding(s, kind, position!, false).ok).toBe(true)
      expect(s.actions).toBe(2)
    }
    expect(s.expansion).toBe(0)
    expect(countBuilding(s, kind)).toBe(quantity)
    expect(s.credits).toBe(100000 - def.price * quantity)
    expect(s.resources.materials).toBe(1000 - def.materials * quantity)
    expect(parseSave(JSON.stringify(s))).toEqual(s)
    const before = structuredClone(s)
    expect(placeBuilding(s, kind, s.buildings[0]!, false).ok).toBe(false)
    expect(s).toEqual(before)
  })

  it('reloads dense layered furnishings beyond the former total count cap', () => {
    const s = playing()
    s.rooms.push({ x: 0, z: -1 }); s.expansion = 1; s.day = 38
    s.player = { x: 3, z: 3 }
    s.buildings = [{ uid: 'bed', kind: 'bunk', x: 0, z: 0, rotated: false }]
    for (const room of s.rooms) for (let z = 0; z < GRID_DEPTH; z++) for (let x = 0; x < GRID_WIDTH; x++) {
      const position = { x: room.x * GRID_WIDTH + x, z: room.z * GRID_DEPTH + z }
      const uid = `${position.x},${position.z}`
      if (![3, 4].includes(x) && ![3, 4].includes(z) && !(room.z === 0 && x < 2 && z < 2)) {
        s.buildings.push({ uid: `stove-${uid}`, kind: 'stove', ...position, rotated: false })
      }
      if ((x === 0 || x === GRID_WIDTH - 1 || z === 0 || z === GRID_DEPTH - 1) && !isDoorTile(position)) {
        s.buildings.push({ uid: `wall-${uid}`, kind: 'walllamp', ...position, rotated: false })
      }
      if (x % 2 === 0 && z % 2 === 0) s.buildings.push({ uid: `ceiling-${uid}`, kind: 'chandelier', ...position, rotated: false })
      if (x % 4 === 0 && z % 4 === 0) s.buildings.push({ uid: `floor-${uid}`, kind: 'rug', ...position, rotated: false })
    }
    // Two rooms previously allowed only 134 furnishings in total.
    expect(s.buildings).toHaveLength(149)
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })

  it('reloads residents according to actual beds rather than the former bed quantity cap', () => {
    const s = playing()
    s.rooms.push({ x: 0, z: -1 }); s.expansion = 1
    s.player = { x: 3, z: 3 }; s.buildings = []
    s.credits = 10000; s.resources.materials = 100
    for (const room of s.rooms) for (const x of [1, 5]) for (const z of [0, 2, 5]) {
      s.actions = 3
      expect(placeBuilding(s, 'bunk', { x, z: room.z * GRID_DEPTH + z }, false).ok).toBe(true)
    }
    expect(capacity(s)).toBe(24)
    s.survivors = Array.from({ length: 23 }, (_, i) => ({ id: `resident-${i}`, name: `居民 ${i}`, profession: 'farmer', joined: 1 }))
    expect(parseSave(JSON.stringify(s))).toEqual(s)
    s.survivors.push({ id: 'no-bed', name: '多余居民', profession: 'farmer', joined: 1 })
    expect(parseSave(JSON.stringify(s))).toBeNull()
  })

  it('moves and rotates within its own footprint without spending money or actions', () => {
    const s = playing()
    const item = s.buildings.find(b => b.kind === 'sofa')!
    item.paid = { credits: 300, materials: 6 }
    s.actions = 0
    const before = { credits: s.credits, materials: s.resources.materials }
    expect(moveBuilding(s, item.uid, { x: 0, z: 6 }, true).ok).toBe(true)
    expect(item).toMatchObject({ x: 0, z: 6, rotated: true, paid: { credits: 300, materials: 6 } })
    expect({ credits: s.credits, materials: s.resources.materials }).toEqual(before)
    expect(s.actions).toBe(0)
  })

  it('rejects a blocked move atomically and preserves ownership on cancellation', () => {
    const s = playing(), uid = s.buildings.find(b => b.kind === 'sofa')!.uid
    s.rooms.push({ x: 0, z: -1 })
    const before = structuredClone(s)
    expect(moveBuilding(s, uid, { x: 3, z: 0 }, false).ok).toBe(false)
    expect(moveBuilding(s, uid, { x: 6, z: 0 }, false).ok).toBe(false)
    expect(s).toEqual(before)
    expect(moveBuilding(s, 'missing', { x: 1, z: 1 }, false).ok).toBe(false)
  })

  it('rotates owned furniture through four directions for free and saves every facing', () => {
    const s = playing(), item = s.buildings.find(b => b.kind === 'sofa')!
    item.paid = { credits: 300, materials: 6 }; s.actions = 0
    const before = { resources: { ...s.resources }, credits: s.credits, totalSpent: s.totalSpent, x: item.x, z: item.z }
    for (const rotation of [1, 2, 3, 0] as const) {
      expect(rotateBuilding(s, item.uid).ok).toBe(true)
      expect(furnitureRotation(item)).toBe(rotation)
      expect(footprint(item)).toEqual(rotation % 2 ? { width: 2, depth: 1 } : { width: 1, depth: 2 })
      expect({ resources: s.resources, credits: s.credits, totalSpent: s.totalSpent, x: item.x, z: item.z }).toEqual(before)
      expect(item.paid).toEqual({ credits: 300, materials: 6 })
      expect(s.actions).toBe(0)
      expect(parseSave(JSON.stringify(s))).toEqual(s)
    }
  })

  it.each([
    { x: 7, z: 5, obstacle: false, player: { x: 5, z: 6 }, reason: '墙体' },
    { x: 1, z: 1, obstacle: true, player: { x: 5, z: 6 }, reason: '已摆放' },
    { x: 2, z: 0, obstacle: false, player: { x: 5, z: 6 }, reason: '门口' },
    { x: 1, z: 1, obstacle: false, player: { x: 2, z: 1 }, reason: '人物正在这里' },
  ])('leaves a rejected rotation unchanged: $reason', ({ x, z, obstacle, player, reason }) => {
    const s = playing()
    s.rooms.push({ x: 0, z: -1 })
    s.buildings = [{ uid: 'sofa', kind: 'sofa', x, z, rotated: false }]
    if (obstacle) s.buildings.push({ uid: 'obstacle', kind: 'stove', x: 2, z: 1, rotated: false })
    s.player = player
    const before = structuredClone(s), result = rotateBuilding(s, 'sofa')
    expect(result.ok).toBe(false)
    expect(result.message).toContain(reason)
    expect(s).toEqual(before)
  })

  it('keeps wall fixtures attached to their wall and rejects missing or guarded rotations', () => {
    const s = playing(), wall = s.buildings.find(b => b.kind === 'walllamp')!
    const before = structuredClone(s)
    expect(rotateBuilding(s, wall.uid).message).toContain('自动朝向室内')
    expect(rotateBuilding(s, 'missing').ok).toBe(false)
    expect(s).toEqual(before)
    s.gameOver = '测试结束'
    const ended = structuredClone(s)
    expect(rotateBuilding(s, 'initial-bunk').ok).toBe(false)
    expect(s).toEqual(ended)
  })

  it('retains 270° when building, moving and reloading furniture', () => {
    const s = playing()
    s.rooms.push({ x: 0, z: -1 }); s.expansion = 1
    expect(placeBuilding(s, 'sofa', { x: 1, z: -7 }, 3).ok).toBe(true)
    const item = s.buildings.at(-1)!
    expect(moveBuilding(s, item.uid, { x: 5, z: -7 }, furnitureRotation(item)).ok).toBe(true)
    expect(item).toMatchObject({ x: 5, z: -7, rotated: true, rotation: 3 })
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })

  it('preserves legacy 90° furniture and continues rotating it to 180°', () => {
    const s = playing(), item = s.buildings.find(b => b.kind === 'sofa')!
    item.rotated = true
    const loaded = parseSave(JSON.stringify(s))!
    expect(loaded).toEqual(s)
    expect(furnitureRotation(loaded.buildings.find(b => b.uid === item.uid)!)).toBe(1)
    expect(rotateBuilding(loaded, item.uid).ok).toBe(true)
    expect(furnitureRotation(loaded.buildings.find(b => b.uid === item.uid)!)).toBe(2)
  })

  it.each([-1, 4, 1.5, '2', null, 1])('rejects malformed or inconsistent saved rotation %s', rotation => {
    const raw = JSON.parse(JSON.stringify(playing()))
    raw.buildings[0].rotation = rotation
    expect(parseSave(JSON.stringify(raw))).toBeNull()
  })

  it.each([
    [0, { x: 2, z: 4 }], [1, { x: 4, z: 2 }], [2, { x: 2, z: 1 }], [3, { x: 1, z: 2 }],
  ] as const)('approaches the usable front after rotating to quarter-turn %i', (rotation, front) => {
    const s = playing(), item: Building = { uid: 'sofa', kind: 'sofa', x: 2, z: 2, ...rotationState(rotation) }
    s.buildings = [item]
    expect(interactionTiles(s, item)[0]).toEqual(front)
  })

  it('records purchase costs and refunds exactly half once, even after moving', () => {
    const s = playing()
    expect(placeBuilding(s, 'armchair', { x: 1, z: 2 }, false).ok).toBe(true)
    const item = s.buildings.at(-1)!
    expect(item.paid).toEqual({ credits: 360, materials: 6 })
    expect(moveBuilding(s, item.uid, { x: 1, z: 1 }, true).ok).toBe(true)
    const before = { credits: s.credits, materials: s.resources.materials, actions: s.actions }
    expect(recycleBuilding(s, item.uid).ok).toBe(true)
    expect(s.credits).toBe(before.credits + 180)
    expect(s.resources.materials).toBe(before.materials + 3)
    expect(s.actions).toBe(before.actions)
    expect(recycleBuilding(s, item.uid).ok).toBe(false)
    expect(recyclingValue({ ...item, paid: { credits: 101, materials: 3 } })).toEqual({ credits: 50, materials: 1 })
  })

  it('refuses recycling if a resident would lose their bed or refunds would overflow', () => {
    const s = playing(), before = structuredClone(s)
    expect(recycleBuilding(s, 'initial-bunk').message).toContain('床位不足')
    expect(s).toEqual(before)
    s.resources.materials = storageCapacity(s)
    const full = structuredClone(s)
    expect(recycleBuilding(s, 'initial-locker').message).toContain('仓库')
    expect(s).toEqual(full)
  })

  it('migrates fixed decor only once without resetting existing progress', () => {
    const old = JSON.parse(JSON.stringify(playing()))
    delete old.furnitureVersion
    old.buildings = old.buildings.slice(0, 3)
    old.credits = 987; old.day = 19
    const loaded = parseSave(JSON.stringify(old))!
    expect(loaded).not.toBeNull()
    expect(loaded.day).toBe(19); expect(loaded.credits).toBe(987)
    expect(loaded.buildings).toHaveLength(3 + starterFurniture().length)
    const sofa = loaded.buildings.find(b => b.kind === 'sofa')!
    expect(recycleBuilding(loaded, sofa.uid).ok).toBe(true)
    const again = parseSave(JSON.stringify(loaded))!
    expect(again.buildings).toEqual(loaded.buildings)
    expect(again.buildings.some(b => b.kind === 'sofa')).toBe(false)
  })

  it('rewards variety without multiplying comfort from duplicate furniture', () => {
    const s = playing(), initial = comfortStatus(s).score
    s.buildings.push({ uid: 'extra-sofa', kind: 'sofa', x: 1, z: 1, rotated: false })
    expect(comfortStatus(s).score).toBe(initial)
    s.buildings.push({ uid: 'piano', kind: 'piano', x: 5, z: 4, rotated: false })
    expect(comfortStatus(s).score).toBeGreaterThan(initial)
    s.buildings = BUILDINGS.map((def, i) => ({ uid: `collection-${i}`, kind: def.id, x: 0, z: 0, rotated: false }))
    expect(comfortStatus(s)).toMatchObject({ score: 100, bonus: 5, label: '臻享生活' })
  })

  it('preserves decorative lights on the outer walls of legacy annexes', () => {
    const old = JSON.parse(JSON.stringify(playing()))
    delete old.furnitureVersion
    old.rooms.push({ x: 0, z: -1 }); old.expansion = 1
    old.buildings = old.buildings.slice(0, 3)
    const loaded = parseSave(JSON.stringify(old))!
    expect(loaded).not.toBeNull()
    const lamps = loaded.buildings.filter(b => b.kind === 'walllamp')
    expect(lamps).toHaveLength(3)
    expect(lamps).toEqual(expect.arrayContaining([
      expect.objectContaining({ x: 0, z: 6 }), expect.objectContaining({ x: 1, z: -8 }), expect.objectContaining({ x: 0, z: -2 }),
    ]))
    expect(parseSave(JSON.stringify(loaded))).toEqual(loaded)
  })

  it('supports placing, lighting and using the expanded furniture collection', () => {
    const s = playing()
    s.day = 38; s.credits = 20000; s.resources.materials = 200; s.actions = 10
    s.buildings = [{ uid: 'gen', kind: 'generator', x: 6, z: 6, rotated: false }]
    s.player = { x: 3, z: 3 }
    expect(placeBuilding(s, 'neonlamp', { x: 1, z: 0 }, false).ok).toBe(true)
    expect(placeBuilding(s, 'gamingdesk', { x: 0, z: 5 }, false).ok).toBe(true)
    expect(placeBuilding(s, 'figurecabinet', { x: 5, z: 0 }, false).ok).toBe(true)
    expect(placeBuilding(s, 'clawmachine', { x: 0, z: 1 }, false).ok).toBe(true)
    expect(placeBuilding(s, 'barcounter', { x: 5, z: 2 }, false).ok).toBe(true)
    expect(placeBuilding(s, 'catcondo', { x: 0, z: 2 }, false).ok).toBe(true)
    expect(placeBuilding(s, 'plantstand', { x: 7, z: 5 }, false).ok).toBe(true)
    expect(canPlace(s, 'neonlamp', { x: 2, z: 2 }, false).ok).toBe(false)
    expect(comfortStatus(s).score).toBeGreaterThan(50)
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })
})
