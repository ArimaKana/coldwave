import { BoundsFrame, box, Group, Mesh, Ray, Unlit, Vector3 } from './model'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { roomWallKey } from '../game/layout'
import type { Building } from '../game/types'
import { createFurnitureHighlight } from './furnitureHighlight'
import { FurnitureModels } from './furnitureModels'
import { finishBuild } from './loading'
import * as models from './models'
import { positionFurniture } from './placementPreview'

const item = (uid: string, kind: Building['kind']): Building => ({ uid, kind, x: 0, z: 0, rotated: false })
const powered = () => true

describe('placed furniture models', () => {
  beforeEach(() => {
    vi.spyOn(models, 'buildingModel').mockImplementation(() => {
      const model = new Group()
      model.add(new Mesh(box(2, 1, 1), new Unlit()))
      return model
    })
    vi.spyOn(models, 'disposeGroup')
  })
  afterEach(() => { vi.restoreAllMocks() })

  it('reuses models for in-place moves, rotations and nonvisual changes, including legacy wall furniture', () => {
    const furniture = new FurnitureModels()
    const sofa = item('sofa', 'sofa'), painting = item('painting', 'painting')
    const layout = [sofa, painting]
    expect([...furniture.syncSteps(layout, powered)]).toHaveLength(2)
    const originals = [...furniture.children]
    for (const rotation of [0, 1, 2, 3] as const) {
      Object.assign(sofa, { rotation, rotated: rotation % 2 === 1, x: -5, z: 3 })
      Object.assign(painting, { x: -8, z: 2, rotated: true })
      expect(finishBuild(furniture.syncSteps(layout, powered))).toBe(false)
      for (const [index, building] of layout.entries()) {
        const expected = new Group()
        positionFurniture(expected, building)
        const model = furniture.modelFor(building.uid)!
        expect(model).toBe(originals[index])
        expect(model.position.toArray()).toEqual(expected.position.toArray())
        expect(model.rotation.y).toBe(expected.rotation.y)
      }
    }
    sofa.paid = { credits: 50, materials: 1 }
    finishBuild(furniture.syncSteps(structuredClone(layout), powered))
    expect(models.buildingModel).toHaveBeenCalledTimes(2)
    expect(models.disposeGroup).not.toHaveBeenCalled()
    finishBuild(furniture.syncSteps([], powered))
  })

  it('disposes only deleted or replaced models and preserves picking order across save replacements', () => {
    const furniture = new FurnitureModels()
    const lamp = item('lamp', 'floorlamp'), chair = item('seat', 'armchair'), rug = item('rug', 'rug')
    finishBuild(furniture.syncSteps([lamp, chair, rug], powered))
    const lit = furniture.modelFor('lamp'), seat = furniture.modelFor('seat'), removed = furniture.modelFor('rug')
    const added = item('plant', 'growbed')
    expect(finishBuild(furniture.syncSteps([chair, lamp, added], b => b.uid !== 'lamp'))).toBe(true)
    expect(furniture.modelFor('seat')).toBe(seat)
    expect(furniture.modelFor('rug')).toBeNull()
    const unlit = furniture.modelFor('lamp')
    expect(unlit).not.toBe(lit)
    expect(unlit?.userData.powered).toBe(false)
    expect(vi.mocked(models.disposeGroup).mock.calls.map(([model]) => model)).toEqual([lit, removed])
    const otherSeat = item('seat', 'bunk')
    finishBuild(furniture.syncSteps([added, lamp, otherSeat], powered))
    expect(furniture.modelFor('seat')).not.toBe(seat)
    expect(furniture.modelFor('lamp')?.userData.powered).toBe(true)
    expect(furniture.children.map(child => child.userData.uid)).toEqual(['plant', 'lamp', 'seat'])
    expect(furniture.children.every(child => child.parent === furniture)).toBe(true)
    finishBuild(furniture.syncSteps([], powered))
    expect(furniture.children).toHaveLength(0)
    expect(models.disposeGroup).toHaveBeenCalledTimes(7)
  })

  it('turns retained corner furniture to the remaining wall when its mount is removed', () => {
    const furniture = new FurnitureModels()
    const painting = { ...item('painting', 'painting'), x: 8, z: 7 }
    const layout = { removedWalls: [roomWallKey({ x: 0, z: 0, floor: 2 }, 'east')] }
    finishBuild(furniture.syncSteps([painting], powered, layout))
    const model = furniture.modelFor(painting.uid)!
    expect(model.rotation.y).toBe(Math.PI / 2)

    layout.removedWalls.push(roomWallKey({ x: 0, z: 0 }, 'east'))
    expect(finishBuild(furniture.syncSteps([painting], powered, layout))).toBe(false)
    expect(furniture.modelFor(painting.uid)).toBe(model)
    expect(model.rotation.y).toBe(Math.PI)
    finishBuild(furniture.syncSteps([], powered, layout))
  })

  it('filters picking by current placement, visibility and parent transform', () => {
    const furniture = new FurnitureModels()
    const near = item('near', 'armchair'), far = { ...item('far', 'locker'), x: 20 }
    finishBuild(furniture.syncSteps([near, far], powered))
    const model = furniture.modelFor('near')!
    const ray = new Ray(new Vector3(model.position.x, 15, model.position.z), new Vector3(0, -1, 0))
    expect(furniture.pickCandidates(ray)).toEqual([model])
    model.visible = false
    expect(furniture.pickCandidates(ray)).toEqual([])
    model.visible = true
    furniture.position.x = 4
    expect(furniture.pickCandidates(ray)).toEqual([])
    ray.origin.x += 4
    expect(furniture.pickCandidates(ray)).toEqual([model])
    near.z += 5
    finishBuild(furniture.syncSteps([near, far], powered))
    expect(furniture.pickCandidates(ray)).toEqual([])
  })

  it('moves the highlight frame and tint with a retained model', () => {
    const furniture = new FurnitureModels(), chair = item('seat', 'armchair')
    finishBuild(furniture.syncSteps([chair], powered))
    const highlight = createFurnitureHighlight('#ffcc88', .2), model = furniture.modelFor('seat')!
    highlight.setTarget(model)
    const frame = highlight.root.children[0] as BoundsFrame
    const overlay = highlight.root.children[1]!
    const center = frame.box.getCenter(new Vector3())
    chair.x += 4
    finishBuild(furniture.syncSteps([chair], powered))
    highlight.setTarget(model, true)
    expect(highlight.root.children[1]).toBe(overlay)
    expect(overlay.matrix.elements[12]).toBe(model.position.x)
    expect(frame.box.getCenter(new Vector3()).x).toBeCloseTo(center.x + 4)
    highlight.dispose()
    finishBuild(furniture.syncSteps([], powered))
  })

  it('rebuilds only the updated furniture model when its material variant changes', () => {
    const furniture = new FurnitureModels()
    const sofa = item('sofa', 'sofa'), table = item('table', 'table')
    finishBuild(furniture.syncSteps([sofa, table], powered))
    const originalSofa = furniture.modelFor('sofa')
    const originalTable = furniture.modelFor('table')

    sofa.material = 'emerald'
    expect(finishBuild(furniture.syncSteps([sofa, table], powered))).toBe(true)
    expect(furniture.modelFor('sofa')).not.toBe(originalSofa)
    expect(furniture.modelFor('sofa')?.userData.material).toBe('emerald')
    expect(furniture.modelFor('table')).toBe(originalTable)
    expect(models.buildingModel).toHaveBeenLastCalledWith('sofa', true, 'emerald')
    finishBuild(furniture.syncSteps([], powered))
  })
})
