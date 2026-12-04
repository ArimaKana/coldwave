import { bevelBox, type Geometry } from './model/geometry'

const roundedBoxes = new Map<string, Geometry>()
const MAX_TEMPLATES = 256

export function roundedBoxGeometry(width: number, height: number, depth: number, segments: number, radius: number) {
  radius = Math.min(radius, width / 2, height / 2, depth / 2)
  const key = `${width}:${height}:${depth}:${segments}:${radius}`
  let geometry = roundedBoxes.get(key)
  if (!geometry) {
    geometry = bevelBox(width, height, depth, segments, radius)
    roundedBoxes.set(key, geometry)
    if (roundedBoxes.size > MAX_TEMPLATES) roundedBoxes.delete(roundedBoxes.keys().next().value!)
  }
  return geometry.clone()
}

export function disposeGeometryTemplates() { roundedBoxes.clear() }
