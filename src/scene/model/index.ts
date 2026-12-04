import { BoundingBox, BoundingSphere, Matrix, Quaternion, Vector2 } from '@galacean/engine-math'
import { Bounds3, eulerQuaternion, Tint, Vector3 } from './math'
import { Geometry, floats } from './geometry'
export * from './math'
export * from './geometry'

/** Source assets can be shared by the live world and an independent thumbnail engine. */
export class TextureSource extends EventTarget {
  readonly repeat = new Vector2(1, 1)
  repeatWrap = false
  mipmaps = true
  anisotropy = 1
  constructor(readonly source: HTMLCanvasElement | Uint8Array, readonly width: number, readonly height: number) { super() }
  dispose() { this.dispatchEvent(new Event('dispose')) }
}
export const canvasTexture = (canvas: HTMLCanvasElement) => new TextureSource(canvas, canvas.width, canvas.height)

export interface SurfaceOptions {
  color?: string | Tint
  map?: TextureSource | null
  roughness?: number
  metalness?: number
  bumpMap?: TextureSource | null
  bumpScale?: number
  roughnessMap?: TextureSource | null
  emissive?: string
  emissiveIntensity?: number
  emissiveMap?: TextureSource | null
  clearcoat?: number
  clearcoatRoughness?: number
  sheen?: number
  sheenColor?: Tint
  sheenRoughness?: number
  doubleSided?: boolean
  transparent?: boolean
  depthTest?: boolean
  depthWrite?: boolean
  opacity?: number
  additive?: boolean
  depthBias?: number
  vertexColors?: boolean
  effect?: 'toon' | 'grass' | 'flower' | 'leaf' | 'glass' | 'water' | 'pond' | 'pondbed' | 'sand' | 'bubble' | 'fish'
  powered?: boolean
  fog?: boolean
  exteriorOnly?: boolean
}
let nextMaterial = 0
export class Surface extends EventTarget {
  readonly id = nextMaterial++
  name = ''
  color: Tint
  emissive: Tint
  readonly spec: SurfaceOptions
  opacity: number
  depthTest: boolean
  depthWrite: boolean
  transparent: boolean
  map: TextureSource | null
  emissiveMap: TextureSource | null
  roughness: number
  emissiveIntensity: number
  constructor(options: SurfaceOptions = {}) {
    super()
    this.spec = options
    this.color = new Tint(options.color)
    this.emissive = new Tint(options.emissive ?? '#000000')
    this.opacity = options.opacity ?? 1
    this.transparent = options.transparent ?? false
    this.depthTest = options.depthTest ?? true
    this.depthWrite = options.depthWrite ?? true
    this.map = options.map ?? null
    this.emissiveMap = options.emissiveMap ?? null
    this.roughness = options.roughness ?? .7
    this.emissiveIntensity = options.emissiveIntensity ?? 1
  }
  clone() {
    const copy = new Surface({ ...this.spec, color: this.color, map: this.map, roughness: this.roughness })
    copy.emissive.copyFrom(this.emissive)
    copy.name = this.name
    return copy
  }
  dispose() { this.dispatchEvent(new Event('dispose')) }
}
export class Unlit extends Surface {}

export interface ModelBinding {
  dirty(): void
  added(child: Node): void
  detach(): void
}

/** A model can be assembled and batched before allocating WebGL resources. */
export class Node {
  name = ''
  parent: Node | null = null
  readonly children: Node[] = []
  readonly userData: Record<string, any> = {}
  binding?: ModelBinding
  private readonly translation = new Vector3()
  private readonly angles = new Vector3()
  private readonly scaling = new Vector3(1, 1, 1)
  private readonly localMatrix = new Matrix()
  readonly matrixWorld = new Matrix()
  readonly orientation = new Quaternion()
  useQuaternion = false
  matrixAutoUpdate = true
  private active = true
  castShadow = false
  receiveShadow = false
  renderOrder = 0
  get position() { this.binding?.dirty(); return this.translation }
  get rotation() { this.binding?.dirty(); return this.angles }
  get scale() { this.binding?.dirty(); return this.scaling }
  get matrix() { this.binding?.dirty(); return this.localMatrix }
  get visible() { return this.active }
  set visible(value) { if (this.active !== value) { this.active = value; this.binding?.dirty() } }
  setOrientation(q: Quaternion) { this.useQuaternion = true; this.orientation.copyFrom(q); this.binding?.dirty() }
  add(...nodes: Node[]) {
    for (const node of nodes) { node.removeFromParent(); node.parent = this; this.children.push(node); this.binding?.added(node) }
    return this
  }
  remove(node: Node) {
    if (node.parent !== this) return
    node.binding?.detach()
    this.children.splice(this.children.indexOf(node), 1)
    node.parent = null
  }
  removeFromParent() { this.parent?.remove(this) }
  clear() { for (const child of this.children.slice()) this.remove(child) }
  traverse(visit: (node: Node) => void) { visit(this); for (const child of this.children) child.traverse(visit) }
  traverseVisible(visit: (node: Node) => void) { if (this.active) { visit(this); for (const child of this.children) child.traverseVisible(visit) } }
  getObjectByName(name: string): Node | undefined {
    if (this.name === name) return this
    for (const child of this.children) { const hit = child.getObjectByName(name); if (hit) return hit }
  }
  updateMatrix() {
    if (!this.useQuaternion) eulerQuaternion(this.angles, this.orientation)
    Matrix.affineTransformation(this.scaling, this.orientation, this.translation, this.localMatrix)
    return this.localMatrix
  }
  readMatrix() { return this.matrixAutoUpdate ? this.updateMatrix() : this.localMatrix }
  updateWorldMatrix(parents: boolean, children: boolean) {
    if (parents) this.parent?.updateWorldMatrix(true, false)
    if (this.parent) Matrix.multiply(this.parent.matrixWorld, this.readMatrix(), this.matrixWorld)
    else this.matrixWorld.copyFrom(this.readMatrix())
    if (children) for (const child of this.children) child.updateWorldMatrix(false, true)
  }
  getWorldPosition(out: Vector3) { this.updateWorldMatrix(true, false); this.matrixWorld.getTranslation(out); return out }
  applyMatrix4(from: Matrix) {
    Matrix.multiply(from, this.readMatrix(), this.localMatrix)
    this.localMatrix.decompose(this.translation, this.orientation, this.scaling)
    this.useQuaternion = true
    this.binding?.dirty()
  }
}
export class Group extends Node {}
export class Mesh extends Node {
  private shape: Geometry
  private surface: Surface
  constructor(geometry: Geometry, material: Surface) { super(); this.shape = geometry; this.surface = material }
  get geometry() { return this.shape }
  set geometry(value) { this.shape = value; this.binding?.dirty() }
  get material() { return this.surface }
  set material(value) { this.surface = value; this.binding?.dirty() }
}
export class Lines extends Mesh {}
const billboardQuad = new Geometry().setAttribute('position', floats([-.5,-.5,0, .5,-.5,0, -.5,.5,0, .5,.5,0], 3))
  .setAttribute('uv', floats([0,0,1,0,0,1,1,1], 2)).setIndex([0,1,2,2,1,3])
export class Billboard extends Mesh {
  constructor(material = new Unlit()) { super(billboardQuad, material) }
  clone() {
    const copy = new Billboard(this.material)
    Object.assign(copy.userData, this.userData)
    copy.position.copyFrom(this.position); copy.scale.copyFrom(this.scale); copy.visible = this.visible
    return copy
  }
}

export class Instances extends Mesh {
  readonly matrices: Float32Array
  colors?: Float32Array
  roots?: Float32Array
  boundingBox: Bounds3 | null = null
  boundingSphere: BoundingSphere | null = null
  dynamic = false
  alwaysVisible = false
  version = 0
  constructor(geometry: Geometry, material: Surface, public count: number) {
    super(geometry, material)
    this.matrices = new Float32Array(count * 16)
    for (let i = 0; i < count; i++) this.matrices[i * 16 + 15] = 1
  }
  setMatrixAt(i: number, m: Matrix) { this.matrices.set(m.elements, i * 16) }
  getMatrixAt(i: number, m: Matrix) { m.copyFromArray(this.matrices, i * 16) }
  setColorAt(i: number, c: Tint) {
    this.colors ??= new Float32Array(this.matrices.length / 16 * 3).fill(1)
    this.colors.set([c.r,c.g,c.b], i * 3)
  }
  updateBounds() {
    if (!this.geometry.boundingBox) this.geometry.computeBoundingBox()
    const matrix = new Matrix(), part = new Bounds3(), box = new Bounds3()
    for (let i = 0; i < this.count; i++) {
      this.getMatrixAt(i, matrix)
      BoundingBox.transform(this.geometry.boundingBox!, matrix, part)
      BoundingBox.merge(box, part, box)
    }
    this.boundingBox = box
    this.boundingSphere = box.sphere()
  }
}

export class Bounds extends Bounds3 {
  setFromObject(root: Node) {
    this.makeEmpty()
    root.updateWorldMatrix(true, true)
    const transformed = new Bounds3()
    root.traverseVisible(node => {
      if (!(node instanceof Mesh) || !node.geometry.attributes.position?.count) return
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox()
      const box = node instanceof Instances ? node.boundingBox : node.geometry.boundingBox
      if (!box || box.isEmpty()) return
      BoundingBox.transform(box, node.matrixWorld, transformed)
      BoundingBox.merge(this, transformed, this)
    })
    return this
  }
  getSize(out: Vector3) { return out.copyFrom(this.max).subtract(this.min) }
}

const edges: number[] = []
for (let a = 0; a < 8; a++) for (const axis of [1,2,4]) if (!(a & axis)) {
  for (const i of [a, a | axis]) edges.push(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1)
}
const frameGeometry = new Geometry().setAttribute('position', floats(edges, 3))
export class BoundsFrame extends Lines {
  constructor(readonly box: Bounds, color: string) {
    super(frameGeometry, new Unlit({ color, transparent: true, opacity: .9, depthWrite: false, fog: false }))
  }
  fit() { this.box.getCenter(this.position); this.box.getExtent(this.scale) }
}
