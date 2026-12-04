import type { Building, FurnitureRotation } from './types'

// Older saves only recorded whether width and depth were swapped (0° or 90°).
export function furnitureRotation(building: Pick<Building, 'rotated' | 'rotation'>): FurnitureRotation {
  return building.rotation ?? (building.rotated ? 1 : 0)
}

export const nextRotation = (rotation: FurnitureRotation) => ((rotation + 1) % 4) as FurnitureRotation

export function rotationState(value: FurnitureRotation | boolean) {
  const rotation = typeof value === 'boolean' ? (value ? 1 : 0) : value
  return { rotation, rotated: rotation % 2 === 1 }
}
