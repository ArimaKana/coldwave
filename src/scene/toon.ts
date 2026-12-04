import * as Model from './model'
import { mergeGeometries } from './model/geometry'

const branchEdges = new Map<string, Model.Geometry>()

export function toonMaterial(parameters: Model.SurfaceOptions = {}) {
  return new Model.Surface({ effect: 'toon', ...parameters })
}

/** One thin ink pass per static group; avoid tracing every grass blade and leaf. */
export function addToonOutlines(root: Model.Node) {
  for (const child of root.children) if (child instanceof Model.Group) addToonOutlines(child)
  const edges: Model.Geometry[] = []
  for (const child of root.children) {
    if (!(child instanceof Model.Mesh) || child instanceof Model.Instances) continue
    child.updateMatrix()
    const key = child.geometry.name
    let geometry: Model.Geometry
    if (key.startsWith('tree-branch:')) {
      if (!branchEdges.has(key)) branchEdges.set(key, Model.creaseEdges(child.geometry, 35))
      geometry = branchEdges.get(key)!.clone()
    } else geometry = Model.creaseEdges(child.geometry, 35)
    edges.push(geometry.applyMatrix4(child.matrix))
  }
  if (!edges.length) return
  const geometry = mergeGeometries(edges)
  if (!geometry) return
  const outline = new Model.Lines(geometry, new Model.Unlit({ color: '#34473e', transparent: true, opacity: .5, depthWrite: false }))
  outline.renderOrder = 3
  root.add(outline)
}

export function disposeToonResources() {
  branchEdges.clear()
}
