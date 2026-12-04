import * as Model from './model'
import { batchStaticMeshes } from './batch'
import { addToonOutlines, disposeToonResources, toonMaterial } from './toon'
import { createFacility, clearFurnitureTemplates } from './furnishings'
import { disposeInteriorResources, isInteriorMaterial } from './interior'
import { disposeCharacterMaterials, isCharacterMaterial, releaseCharacterInstances } from './characters'
import { disposeGeometryTemplates } from './geometry'

const materialCache = new Map<string, Model.Surface>()
export function material(color: string) {
  if (!materialCache.has(color)) materialCache.set(color, toonMaterial({ color }))
  return materialCache.get(color)!
}

// Ground grid is drawn after the soil; solid models then occlude it normally.
export function renderAboveGrid(root: Model.Node) {
  root.traverse(object => { if (object instanceof Model.Mesh) object.renderOrder = 2 })
}

export function box(parent: Model.Node, color: string, x: number, y: number, z: number, w: number, h: number, d: number, mat?: Model.Surface) {
  const mesh = new Model.Mesh(Model.box(w, h, d), mat ?? material(color))
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

export function cylinder(parent: Model.Node, color: string, x: number, y: number, z: number, top: number, bottom: number, height: number, segments = 8) {
  // Branches share the same tapered profile. Keep scale in the transform so
  // outline extraction can reuse that profile before static batching bakes it.
  const geometry = Model.cylinder(top / bottom, 1, 1, segments)
  geometry.name = `tree-branch:${top / bottom}:${segments}`
  const mesh = new Model.Mesh(geometry, material(color))
  mesh.scale.set(bottom, height, bottom)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

/** All trees in one landscape share leaf geometry and the wind material. */
export function createFoliage() {
  const outline = [[0,-.5],[-.15,-.29],[-.41,-.32],[-.33,-.1],[-.52,.04],[-.29,.19],[-.32,.39],[-.12,.31],
    [0,.56],[.12,.31],[.32,.39],[.29,.19],[.52,.04],[.33,-.1],[.41,-.32],[.15,-.29]] as const
  const vertices = [0,.08,0], uvs = [.5,.5], indices: number[] = []
  outline.forEach(([x,z], i) => {
    vertices.push(x,0,z); uvs.push(x + .5, (z + .5) / 1.06)
    indices.push(0,i+1,(i+1) % outline.length + 1)
  })
  const geometry = new Model.Geometry()
  geometry.setAttribute('position', Model.floats(vertices, 3))
  geometry.setAttribute('uv', Model.floats(uvs, 2))
  geometry.setIndex(indices); geometry.computeVertexNormals()
  const material = toonMaterial({ doubleSided: true, effect: 'leaf' })
  return { geometry, material }
}

export function createTree(height: number, snowy: boolean, variant = 0, kind: 'green' | 'pink' = 'green', foliage?: ReturnType<typeof createFoliage>) {
  const tree = new Model.Group()
  const up = new Model.Vector3(0, 1, 0)
  const branch = (start: Model.Vector3, end: Model.Vector3, radius: number) => {
    const direction = end.clone().subtract(start)
    const wood = cylinder(tree, '#67513c', 0, 0, 0, radius * 0.45, radius, direction.length(), 6)
    wood.position.copyFrom(start).add(end).scale(0.5)
    wood.useQuaternion = true
    Model.rotateBetween(up, direction.normalize(), wood.orientation)
    if (snowy && radius < height * 0.04) {
      const snow = cylinder(tree, '#e5f0f4', 0, 0, 0, radius * 0.6, radius * 0.95, Model.Vector3.distance(start, end) * 0.92, 5)
      snow.position.copyFrom(wood.position).y += radius * 0.8
      snow.setOrientation(wood.orientation)
    }
  }
  branch(new Model.Vector3(), new Model.Vector3(0.12, height * 0.91, 0.06), height * 0.054)
  // A visible forked trunk remains when the broadleaf crown disappears in winter.
  const crown = new Model.Group()
  crown.position.y = height * 0.68
  crown.userData.crown = true
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.399 + variant * 0.7
    const reach = height * (0.26 + (i % 3) * 0.035)
    const base = new Model.Vector3(0, height * (0.36 + i * 0.062), 0)
    const tip = new Model.Vector3(Math.cos(angle) * reach, height * (0.66 + i * 0.036), Math.sin(angle) * reach)
    branch(base, tip, height * (0.025 - i * 0.0015))
    for (const side of [-1, 1]) {
      const twig = tip.clone().add(new Model.Vector3(Math.cos(angle + side * 0.8) * height * 0.13, height * 0.14, Math.sin(angle + side * 0.8) * height * 0.13))
      branch(tip, twig, height * 0.012)
    }
  }
  if (!snowy) {
    // Broad, lobed leaves overlap in tiers to make a full crown with a leafy silhouette.
    foliage ??= createFoliage()
    const leafAnchors = [new Model.Vector3(0, height * .24, 0)]
    const tiers = [{ count: 6, y: .08, radius: .24 }, { count: 7, y: .27, radius: .21 }, { count: 4, y: .44, radius: .095 }]
    for (const [tier, layer] of tiers.entries()) for (let i = 0; i < layer.count; i++) {
      const angle = i / layer.count * Math.PI * 2 + tier * 1.3 + variant * .7
      const radius = height * layer.radius * (.94 + Math.sin(angle * 3 + variant) * .1)
      leafAnchors.push(new Model.Vector3(Math.cos(angle) * radius, height * (layer.y + Math.sin(angle * 2 + variant) * .025), Math.sin(angle) * radius))
    }
    const leavesPerCluster = 18
    const leaves = new Model.Instances(foliage.geometry, foliage.material, leafAnchors.length * leavesPerCluster)
    const dummy = new Model.Node(), tint = new Model.Tint(), outward = new Model.Vector3()
    const shades = kind === 'pink'
      ? ['#b483a3', '#c898b0', '#d7a9bc', '#e4bbc8']
      : ['#3c7d37', '#518f3e', '#6ba147', '#7ead4e']
    let seed = 7919 + variant * 337 + Math.round(height * 100)
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
    leafAnchors.forEach((anchor, index) => {
      const shade = shades[Math.floor(random() * shades.length)]!
      for (let j = 0; j < leavesPerCluster; j++) {
        const angle = j * 2.399 + random() * .45, vertical = 1 - (j + .5) / leavesPerCluster * 2
        const radius = height * (.17 + random() * .04), horizontal = Math.sqrt(1 - vertical * vertical)
        outward.set(Math.cos(angle) * horizontal, vertical, Math.sin(angle) * horizontal)
        dummy.position.copyFrom(anchor).addScaledVector(outward, radius)
        outward.y += .45; outward.normalize()
        dummy.useQuaternion = true
        Model.rotateBetween(up, outward, dummy.orientation); dummy.orientation.rotateY(random() * Math.PI * 2)
        const scale = (.68 + random() * .28) * height / 3.5
        dummy.scale.fill(scale); dummy.updateMatrix()
        const i = index * leavesPerCluster + j
        leaves.setMatrixAt(i, dummy.matrix); leaves.setColorAt(i, tint.setHex(shade).multiplyScalar(.92 + random() * .12))
      }
    })
    leaves.castShadow = true; leaves.receiveShadow = true; leaves.updateBounds()
    if (leaves.boundingSphere) leaves.boundingSphere.radius += .04
    crown.add(leaves)
  }
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2 + variant
    branch(new Model.Vector3(Math.cos(angle) * height * 0.12, 0.04, Math.sin(angle) * height * 0.12), new Model.Vector3(0, height * 0.16, 0), height * 0.035)
  }
  tree.add(crown)
  if (snowy) {
    const drift = new Model.Mesh(Model.pebble(1, 1), material('#e2edf0'))
    drift.position.y = 0.05; drift.scale.set(height * 0.18, 0.2, height * 0.16); drift.receiveShadow = true; tree.add(drift)
  }
  addToonOutlines(tree)
  batchStaticMeshes(tree)
  return tree
}

export const buildingModel = createFacility

export function disposeGroup(root: Model.Node, disposeMaterials = false) {
  const materials = new Set<Model.Surface>(), textures = new Set<Model.TextureSource>()
  const sharedMaterials = new Set<Model.Surface>(materialCache.values())
  const releaseMaterial = (mat: Model.Surface) => {
    if (materials.has(mat) || isCharacterMaterial(mat) || (!disposeMaterials && (sharedMaterials.has(mat) || isInteriorMaterial(mat)))) return
    materials.add(mat)
    if (mat.map && !textures.has(mat.map)) {
      textures.add(mat.map); mat.map.dispose()
    }
    mat.dispose()
  }
  root.traverse(object => {
    if (object instanceof Model.Mesh) releaseMaterial(object.material)
  })
  releaseCharacterInstances(root)
}

export function disposeSharedMaterials() {
  materialCache.forEach(m => m.dispose())
  materialCache.clear()
  clearFurnitureTemplates()
  disposeInteriorResources()
  disposeCharacterMaterials()
  disposeToonResources()
  disposeGeometryTemplates()
}
