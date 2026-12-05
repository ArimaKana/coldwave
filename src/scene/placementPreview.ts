import * as Model from './model'
import { BUILDINGS, GRID_DEPTH, GRID_WIDTH } from '../game/catalog'
import { footprint } from '../game/engine'
import { wallSideAt } from '../game/layout'
import { furnitureRotation, rotationState } from '../game/rotation'
import type { Building, BuildingKind, Direction, FurnitureRotation, GameState, Position } from '../game/types'
import { buildingModel, disposeGroup } from './models'

const intactWalls = { removedWalls: [] }

export function wallMountSide(building: Position & Pick<Building, 'kind'>, layout: Pick<GameState, 'removedWalls'> = intactWalls): Direction | null {
  if (BUILDINGS.find(def => def.id === building.kind)?.layer !== 'wall') return null
  return wallSideAt(layout, building)
}

/** The finished model and its preview must occupy the same tiles and face the same wall. */
export function positionFurniture(model: Model.Node, building: Position & Pick<Building, 'kind' | 'rotated' | 'rotation'>, wallSide = wallMountSide(building)) {
  const size = footprint(building)
  model.position.set(building.x - GRID_WIDTH / 2 + size.width / 2, .49, building.z - GRID_DEPTH / 2 + size.depth / 2)
  model.rotation.y = furnitureRotation(building) * Math.PI / 2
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
  let lastWallSide: Direction | null = null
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
  function show(next: BuildingKind, tile: Position, rotation: FurnitureRotation, valid: boolean, layout: Pick<GameState, 'removedWalls'>) {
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
    const building = { kind: next, ...tile, ...rotationState(rotation) }
    const wallSide = wallMountSide(building, layout)
    if (lastTile?.x === tile.x && lastTile.z === tile.z && lastRotation === rotation && lastWallSide === wallSide) return
    positionFurniture(root, building, wallSide)
    bounds.setFromObject(root)
    lastTile = tile
    lastRotation = rotation
    lastWallSide = wallSide
  }
  return { root, bounds, tint, show, clear, dispose() { clear(); root.removeFromParent(); tint.dispose() } }
}
