import { describe, expect, it } from 'vitest'
import { createGame, findPath, occupied } from './engine'
import { canCrossWall, worldRooms } from './layout'
import { createNavigation } from './navigation'
import { freeResidentTiles, interactionTiles, reachableInteraction } from './residentActivities'
import { rotationState } from './rotation'

describe('resident navigation snapshots', () => {
  it.each([0, 1, 2, 3] as const)('preserves obstacles, layered furnishings and exact route choices with rotation %i', rotation => {
    const state = createGame()
    state.rooms.push({ x: -1, z: 0 }, { x: -1, z: -1 })
    state.buildings.push(
      { uid: 'negative-bed', kind: 'bunk', x: -7, z: -7, ...rotationState(rotation) },
      { uid: 'negative-sofa', kind: 'sofa', x: -7, z: 1, ...rotationState(rotation) },
      { uid: 'negative-rug', kind: 'rug', x: -6, z: -5, rotated: false },
      { uid: 'negative-light', kind: 'chandelier', x: -5, z: -5, rotated: false },
    )
    const navigation = createNavigation(state), routes = navigation.search(state.player)
    expect(navigation.freeTiles).toEqual(freeResidentTiles(state))
    for (let z = -9; z <= 8; z++) for (let x = -9; x <= 8; x++) {
      expect(navigation.occupied(x, z), `${x},${z}`).toBe(occupied(state, x, z))
    }
    for (const tile of navigation.freeTiles.filter((_, i) => i % 11 === 0)) {
      const path = routes.pathTo(tile)
      expect(path).toEqual(findPath(state, state.player, tile))
      expect(routes.distanceTo(tile)).toBe(path.length)
      expect([state.player, ...path].every((p, i, all) => !i || canCrossWall(state, all[i - 1]!, p))).toBe(true)
    }
    const bed = state.buildings.find(b => b.uid === 'negative-bed')!
    const reserved = interactionTiles(state, bed).slice(0, 1)
    expect(reachableInteraction(state, bed, state.player, reserved, routes)).toEqual(reachableInteraction(state, bed, state.player, reserved))
  })

  it('preserves door crossings and distant routes across all 81 rooms', () => {
    const state = createGame(); state.rooms = worldRooms()
    const navigation = createNavigation(state), routes = navigation.search(state.player)
    for (const to of [{ x: -31, z: -31 }, { x: 38, z: -31 }, { x: -31, z: 38 }]) {
      const path = routes.pathTo(to)
      expect(path.length).toBeGreaterThan(18)
      expect(path).toEqual(findPath(state, state.player, to))
    }
    const shortRoutes = navigation.search(state.player, 18)
    for (const tile of navigation.freeTiles.filter((_, i) => i % 17 === 0)) {
      const path = routes.pathTo(tile)
      expect(shortRoutes.pathTo(tile)).toEqual(path.length <= 18 ? path : [])
    }
  })

  it('handles blocked, disconnected and same-tile goals without sharing mutable routes', () => {
    const state = createGame(); state.rooms.push({ x: -2, z: -2 })
    const navigation = createNavigation(state), routes = navigation.search(state.player)
    expect(routes.distanceTo(state.player)).toBe(0)
    expect(routes.pathTo(state.player)).toEqual([])
    for (const goal of [{ x: 0, z: 0 }, { x: -15, z: -15 }, { x: 100, z: 100 }]) {
      expect(routes.pathTo(goal)).toEqual([])
      expect(routes.distanceTo(goal)).toBe(Infinity)
    }
    const target = { x: 3, z: 7 }, original = findPath(state, state.player, target)
    const path = routes.pathTo(target); path[0]!.x = 999; path.pop()
    navigation.search(target)
    expect(routes.pathTo(target)).toEqual(original)
  })

  it('keeps a snapshot stable until a changed layout is explicitly rebuilt', () => {
    const state = createGame(); state.buildings = []
    const navigation = createNavigation(state), target = { x: 2, z: 2 }
    state.buildings.push({ uid: 'new-stove', kind: 'stove', ...target, rotated: false })
    expect(navigation.occupied(target.x, target.z)).toBe(false)
    expect(navigation.search(state.player).pathTo(target).at(-1)).toEqual(target)
    const rebuilt = createNavigation(state)
    expect(rebuilt.occupied(target.x, target.z)).toBe(true)
    expect(rebuilt.search(state.player).pathTo(target)).toEqual([])
  })
})
