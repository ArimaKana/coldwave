import { describe, expect, it } from 'vitest'
import { box, Group, Mesh, Unlit } from './model'
import { batchStaticMeshes, flattenStaticMeshes } from './batch'

describe('static batches and scene occlusion', () => {
  it('keeps merged character parts above the plot-grid render layer', () => {
    const character = new Group(), joint = new Group(), material = new Unlit()
    character.add(joint)
    for (const x of [-.3, .3]) {
      const part = new Mesh(box(.2, .4, .2), material)
      part.position.x = x
      part.renderOrder = 2
      joint.add(part)
    }
    batchStaticMeshes(character)
    expect(joint.children).toHaveLength(1)
    expect(joint.children[0]!.renderOrder).toBe(2)
    const combined = joint.children[0] as Mesh
    combined.geometry.computeBoundingBox()
    expect(combined.geometry.boundingBox!.min.x).toBeCloseTo(-.4)
    expect(combined.geometry.boundingBox!.max.x).toBeCloseTo(.4)
    material.dispose()
  })

  it('does not merge same-material objects from different render layers', () => {
    const root = new Group(), material = new Unlit()
    for (const order of [0, 0, 2, 2]) {
      const part = new Mesh(box(), material)
      part.renderOrder = order
      root.add(part)
    }
    batchStaticMeshes(root)
    expect(root.children).toHaveLength(2)
    expect(root.children.map(child => child.renderOrder).sort()).toEqual([0, 2])
    material.dispose()
  })

  it('flattens same-material meshes across nested static groups while preserving world bounds', () => {
    const root = new Group()
    const matA = new Unlit()
    const matB = new Unlit()
    const g1 = new Group()
    g1.position.set(2, 0, 0)
    g1.add(new Mesh(box(1, 1, 1), matA), new Mesh(box(1, 1, 1), matB))
    const g2 = new Group()
    g2.position.set(6, 0, 0)
    const nested = new Group()
    nested.position.set(1, 0, 0)
    nested.add(new Mesh(box(1, 1, 1), matA))
    g2.add(nested)
    root.add(g1, g2)

    flattenStaticMeshes(root)

    // matA meshes from g1 and g2/nested merged into one child on root; matB remains solo inside g1; empty g2 pruned.
    const meshes: Mesh[] = []
    root.traverse(node => { if (node instanceof Mesh) meshes.push(node) })
    expect(meshes).toHaveLength(2)
    const mergedA = meshes.find(m => m.material === matA)!
    expect(mergedA.parent).toBe(root)
    mergedA.geometry.computeBoundingBox()
    expect(mergedA.geometry.boundingBox!.min.x).toBeCloseTo(1.5)
    expect(mergedA.geometry.boundingBox!.max.x).toBeCloseTo(7.5)
    expect(root.children.includes(g2)).toBe(false)
    matA.dispose()
    matB.dispose()
  })
})
