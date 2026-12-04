import * as Model from './model'
import { BUILDINGS, GRID_DEPTH, GRID_WIDTH } from '../game/catalog'
import { footprint } from '../game/engine'
import { furnitureRotation, rotationState } from '../game/rotation'
import type { Building, BuildingKind, Direction, FurnitureRotation, Position } from '../game/types'
import { buildingModel, disposeGroup } from './models'

export function wallMountSide(building: Pick<Building, 'kind' | 'x' | 'z'>): Direction | null {
  if (BUILDINGS.find(def => def.id === building.kind)?.layer !== 'wall') return null
  const x = ((building.x % GRID_WIDTH) + GRID_WIDTH) % GRID_WIDTH
  const z = ((building.z % GRID_DEPTH) + GRID_DEPTH) % GRID_DEPTH
  return z === 0 ? 'north' : x === 0 ? 'west' : z === GRID_DEPTH - 1 ? 'south' : 'east'
}

/** The finished model and its preview must occupy the same tiles and face the same wall. */
export function positionFurniture(model: Model.Node, building: Pick<Building, 'kind' | 'x' | 'z' | 'rotated' | 'rotation'>) {
  const size = footprint(building)
  model.position.set(building.x - GRID_WIDTH / 2 + size.width / 2, .49, building.z - GRID_DEPTH / 2 + size.depth / 2)
  model.rotation.y = furnitureRotation(building) * Math.PI / 2
  const wallSide = wallMountSide(building)
  if (wallSide) {
    model.rotation.y = wallSide === 'north' ? 0 : wallSide === 'west' ? Math.PI / 2 : wallSide === 'south' ? Math.PI : -Math.PI / 2
  }
}

export function createPlacementPreview() {
  const root = new Model.Group()
  const bounds = new Model.Bounds()
  const tint = new Model.Surface({ transparent: true, opacity: .7, depthWrite: false })
  const originals = new Map<Model.Mesh, Model.Surface>()
  let kind: BuildingKind | null = null
  let lastTile: Position | null = null
  let lastRotation: FurnitureRotation | undefined
  function clear() {
    if (!kind) return
    // Cached furniture materials belong to the model factory. Restore them before disposal.
    for (const [mesh, original] of originals) mesh.material = original
    originals.clear()
    disposeGroup(root)
    root.clear()
    bounds.makeEmpty()
    kind = null
    lastTile = null
  }
  function show(next: BuildingKind, tile: Position, rotation: FurnitureRotation, valid: boolean) {
    if (next !== kind) {
      clear()
      const model = buildingModel(next)
      model.traverse(child => {
        if (!(child instanceof Model.Mesh)) return
        originals.set(child, child.material)
        child.material = tint
        child.castShadow = child.receiveShadow = false
        child.renderOrder = 8
      })
      root.add(model)
      kind = next
    }
    tint.color.setHex(valid ? '#86d7ff' : '#ff8185')
    tint.emissive.copyFrom(tint.color); tint.emissive.multiplyScalar(.35)
    tint.depthTest = valid
    if (lastTile?.x === tile.x && lastTile.z === tile.z && lastRotation === rotation) return
    positionFurniture(root, { kind: next, ...tile, ...rotationState(rotation) })
    bounds.setFromObject(root)
    lastTile = tile
    lastRotation = rotation
  }
  return { root, bounds, tint, show, clear, dispose() { clear(); root.removeFromParent(); tint.dispose() } }
}
