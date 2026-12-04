import type { OrthoView } from './view'
import { Vector3, type Billboard, type Vector2 } from './model'
import type { Room } from '../game/types'

const projected = new Vector3()

/** Map controls are drawn above the world and get a 44px circular touch target. */
export function hitExpansionMarker(markers: readonly Billboard[], camera: OrthoView, pointer: Vector2, width: number, height: number): Room | undefined {
  let closest: Room | undefined
  let distance = 22 ** 2
  for (const marker of markers) {
    if (!marker.visible || !marker.userData.expansionRoom) continue
    camera.project(marker.getWorldPosition(projected))
    if (Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1 || Math.abs(projected.z) > 1) continue
    const squared = ((projected.x - pointer.x) * width / 2) ** 2 + ((projected.y - pointer.y) * height / 2) ** 2
    if (squared <= distance) {
      distance = squared
      closest = marker.userData.expansionRoom
    }
  }
  return closest
}
