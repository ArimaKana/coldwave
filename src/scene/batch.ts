import * as Model from './model'
import { mergeGeometries } from './model/geometry'

/** Merge static siblings while retaining groups used for wind, wall visibility and picking. */
export function batchStaticMeshes(root: Model.Node, recursive = true) {
  if (recursive) for (const child of root.children) if (child instanceof Model.Group) batchStaticMeshes(child)
  const batches = new Map<string, Model.Mesh[]>()
  for (const child of root.children) {
    if (!(child instanceof Model.Mesh) || child instanceof Model.Instances || child instanceof Model.Lines || child instanceof Model.Billboard) continue
    const key = `${child.material.id}:${child.castShadow}:${child.receiveShadow}:${child.renderOrder}`
    const list = batches.get(key) ?? []
    list.push(child)
    batches.set(key, list)
  }
  for (const meshes of batches.values()) {
    if (meshes.length < 2) continue
    const geometries = meshes.map(mesh => mesh.geometry.clone().applyMatrix4(mesh.readMatrix()))
    const combined = mergeGeometries(geometries)
    if (!combined) continue
    const first = meshes[0]!
    const mesh = new Model.Mesh(combined, first.material)
    mesh.castShadow = first.castShadow
    mesh.receiveShadow = first.receiveShadow
    // Solid models must still render after the soil's overlaid plot lines.
    mesh.renderOrder = first.renderOrder
    root.add(mesh)
    for (const source of meshes) root.remove(source)
  }
}

/**
 * Flatten and merge all static descendant meshes across nested groups into direct children of `root`.
 * Use for fully static world geometry (such as raid maps) where individual sub-groups never animate.
 */
export function flattenStaticMeshes(root: Model.Node) {
  const batches = new Map<string, { mesh: Model.Mesh; matrix: Model.Matrix }[]>()
  const identity = new Model.Matrix()
  const collect = (node: Model.Node, parentMatrix: Model.Matrix) => {
    for (const child of node.children.slice()) {
      const world = new Model.Matrix()
      Model.Matrix.multiply(parentMatrix, child.readMatrix(), world)
      if (child instanceof Model.Mesh && !(child instanceof Model.Instances) && !(child instanceof Model.Lines) && !(child instanceof Model.Billboard)) {
        const key = `${child.material.id}:${child.castShadow}:${child.receiveShadow}:${child.renderOrder}`
        const list = batches.get(key) ?? []
        list.push({ mesh: child, matrix: world })
        batches.set(key, list)
      } else if (child instanceof Model.Group) {
        collect(child, world)
      }
    }
  }
  collect(root, identity)

  for (const entries of batches.values()) {
    if (entries.length < 2) continue
    const geometries = entries.map(({ mesh, matrix }) => mesh.geometry.clone().applyMatrix4(matrix))
    const combined = mergeGeometries(geometries)
    if (!combined) continue
    const first = entries[0]!.mesh
    const merged = new Model.Mesh(combined, first.material)
    merged.castShadow = first.castShadow
    merged.receiveShadow = first.receiveShadow
    merged.renderOrder = first.renderOrder
    root.add(merged)
    for (const { mesh } of entries) mesh.removeFromParent()
  }

  const pruneEmpty = (node: Model.Node) => {
    for (const child of node.children.slice()) {
      if (child instanceof Model.Group) {
        pruneEmpty(child)
        if (child.children.length === 0) node.remove(child)
      }
    }
  }
  pruneEmpty(root)
}
