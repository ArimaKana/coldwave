import { BoundingBox } from '@galacean/engine-math'
import { Bounds, Group, type Ray } from './model'
import { DEFAULT_FURNITURE_MATERIAL } from '../game/furnitureMaterials'
import { furnitureRotation } from '../game/rotation'
import type { Building, FurnitureRotation, GameState } from '../game/types'
import { buildingModel, disposeGroup } from './models'
import { positionFurniture, wallMountSide } from './placementPreview'

interface PlacedModel {
  model: Group
  bounds: Bounds
  x: number
  z: number
  rotation: FurnitureRotation
}

export class FurnitureModels extends Group {
  private readonly worldBounds = new BoundingBox()
  private readonly placed = new Map<string, PlacedModel>()

  modelFor(uid: string | null | undefined) {
    return uid == null ? null : this.placed.get(uid)?.model ?? null
  }

  pickCandidates(ray: Ray) {
    return this.children.filter(model => {
      const item = this.placed.get(model.userData.uid)
      if (!model.visible || !item) return false
      model.updateWorldMatrix(true, false)
      BoundingBox.transform(item.bounds, model.matrixWorld, this.worldBounds)
      return ray.intersectBox(this.worldBounds) >= 0
    })
  }

  /** Yield after expensive model work during loading. Return whether the set of model objects changed. */
  *syncSteps(buildings: Building[], isPowered: (building: Building) => boolean, layout?: Pick<GameState, 'removedWalls'>) {
    const present = new Set<string>()
    let modelsChanged = false
    for (const building of buildings) {
      const { uid, kind, x, z } = building
      present.add(uid)
      const powered = isPowered(building)
      const material = building.material ?? DEFAULT_FURNITURE_MATERIAL
      const rotation = furnitureRotation(building)
      const wallSide = wallMountSide(building, layout)
      const previous = this.placed.get(uid)
      if (previous && previous.model.userData.kind === kind && previous.model.userData.powered === powered && previous.model.userData.material === material) {
        if (previous.x !== x || previous.z !== z || previous.rotation !== rotation || previous.model.userData.wallSide !== wallSide) {
          positionFurniture(previous.model, building, wallSide)
          previous.model.userData.wallSide = wallSide
          Object.assign(previous, { x, z, rotation })
        }
        continue
      }

      const model = buildingModel(kind, powered, material)
      const bounds = new Bounds().setFromObject(model).expandByScalar(.15)
      positionFurniture(model, building, wallSide)
      Object.assign(model.userData, { uid, kind, powered, material, wallSide })
      if (previous) this.release(previous.model)
      this.add(model)
      // Saves and Vue can mutate a building in place. Store its last rendered coordinates by value.
      this.placed.set(uid, { model, bounds, x, z, rotation })
      modelsChanged = true
      yield
    }
    for (const [uid, entry] of this.placed) {
      if (present.has(uid)) continue
      this.release(entry.model)
      this.placed.delete(uid)
      modelsChanged = true
      yield
    }
    // Keep equal-distance picking in save order, including after a power-state replacement.
    for (const [index, building] of buildings.entries()) this.children[index] = this.placed.get(building.uid)!.model
    return modelsChanged
  }

  private release(model: Group) {
    this.remove(model)
    disposeGroup(model)
  }
}
