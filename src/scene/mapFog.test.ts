import { Picker } from './view'
import { describe, expect, it, vi } from 'vitest'
import { Billboard, Mesh, Vector3 } from './model'
import { createGame } from '../game/engine'
import { plotVisibility, worldRooms } from '../game/layout'
import { createLandscape } from './landscape'
import { SURFACE_Y } from './community'
import { createMapFog, plotBounds } from './mapFog'
import { disposeGroup } from './models'

vi.mock('./house', () => ({ plotLabel: () => new Billboard() }))

describe('landscape visibility', () => {
  it.each([false, true])('shows aligned surface grids except east, south and southeast cutaways (winter=%s)', winter => {
    const state = createGame()
    state.rooms.push({ x: 0, z: 1 })
    const map = plotVisibility(state), scene = createLandscape(state, winter)
    const cutaway = (x: number, z: number) => map.at(x, z) !== 'built' && (map.at(x - 1, z) === 'built' || map.at(x, z - 1) === 'built' || map.at(x - 1, z - 1) === 'built')
    scene.root.updateWorldMatrix(true, true)
    const terrain = scene.root.getObjectByName('revealed-terrain')!
    const ray = new Picker(new Vector3(), new Vector3(0, -1, 0))
    expect(scene.root.getObjectByName('fog-edge')).toBeUndefined()
    for (const { x, z } of worldRooms()) {
      ray.ray.origin.set(x * 8, 10, z * 8)
      expect(ray.intersectObject(terrain).length > 0).toBe(!cutaway(x, z))
    }
    const grid = scene.root.getObjectByName('surface-plot-grid') as Mesh
    const positions = grid.geometry.attributes.position!
    expect(positions.count / 8).toBe(worldRooms().filter(room => !cutaway(room.x, room.z) && map.at(room.x, room.z) !== 'built').length)
    for (let i = 0; i < positions.count; i++) expect(positions.getY(i)).toBeCloseTo(SURFACE_Y + .025)
    let vegetation = 0
    scene.root.getObjectByName('basement-landscape')!.traverse(node => { if (node.userData.crown) vegetation++ })
    expect(vegetation).toBe(0)
    expect(scene.expansionMarkers).toHaveLength(6)
    expect(scene.expansionMarkers.map(marker => marker.userData.expansionRoom)).toEqual(map.frontier.map(p => p.room))
    for (const marker of scene.expansionMarkers) {
      const room = marker.userData.expansionRoom!
      const expectedY = cutaway(room.x, room.z) ? (1.06 + SURFACE_Y) / 2 : SURFACE_Y + .035
      expect(marker.position.x).toBe(room.x * 8)
      expect(marker.position.y).toBeCloseTo(expectedY)
      expect(marker.position.z).toBe(room.z * 8)
    }
    scene.expansionMarkers.forEach(marker => marker.material.dispose())
    disposeGroup(scene.root)
  })

  it('switches soil cutaways, surface grid and expansion marker heights across all four camera quadrants', () => {
    const state = createGame()
    const map = plotVisibility(state), scene = createLandscape(state, false)
    const terrain = scene.root.getObjectByName('revealed-terrain')!
    const ray = new Picker(new Vector3(), new Vector3(0, -1, 0))
    for (const [ox, oz] of [[46, 46], [-46, 46], [-46, -46], [46, -46]] as const) {
      scene.setViewDirection(ox, oz)
      scene.root.updateWorldMatrix(true, true)
      const sx = ox >= 0 ? 1 : -1, sz = oz >= 0 ? 1 : -1
      const cutaway = (x: number, z: number) => map.at(x, z) !== 'built' && (map.at(x - sx, z) === 'built' || map.at(x, z - sz) === 'built' || map.at(x - sx, z - sz) === 'built')
      for (const { x, z } of worldRooms()) {
        ray.ray.origin.set(x * 8, 10, z * 8)
        expect(ray.intersectObject(terrain).length > 0).toBe(!cutaway(x, z))
      }
      const grid = scene.root.getObjectByName('surface-plot-grid') as Mesh
      expect(grid.geometry.attributes.position!.count / 8).toBe(worldRooms().filter(room => !cutaway(room.x, room.z) && map.at(room.x, room.z) !== 'built').length)
      for (const marker of scene.expansionMarkers) {
        const room = marker.userData.expansionRoom!
        expect(marker.position.y).toBeCloseTo(cutaway(room.x, room.z) ? (1.06 + SURFACE_Y) / 2 : SURFACE_Y + .035)
      }
    }
    scene.expansionMarkers.forEach(marker => marker.material.dispose())
    disposeGroup(scene.root)
  })

  it('blends the four outer sides into the background even on a fully revealed map', () => {
    const state = createGame()
    state.rooms = worldRooms()
    const edge = createMapFog(plotVisibility(state), 3.2, true)
    edge.updateWorldMatrix(true, true)
    const { right, front } = plotBounds({ x: 4, z: 4 }, 3.2)
    const ray = new Picker(new Vector3(), new Vector3(0, -1, 0))
    const hitsEdge = (x: number, z: number) => {
      ray.ray.origin.set(x, 10, z)
      return ray.intersectObject(edge).length > 0
    }
    for (const sign of [-1, 1]) {
      expect(hitsEdge(sign * (right - .3), 0)).toBe(true)
      expect(hitsEdge(0, sign * (front - .3))).toBe(true)
      expect(hitsEdge(sign * (right + .3), 0)).toBe(false)
      expect(hitsEdge(0, sign * (front + .3))).toBe(false)
    }
    expect(hitsEdge(0, 0)).toBe(false)
    disposeGroup(edge)
  })
})
