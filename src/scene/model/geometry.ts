import * as primitive from 'primitive-geometry'
import { Bounds3, Matrix, Vector3 } from './math'

type Numbers = Float32Array | Uint8Array
export type Indices = Uint8Array | Uint16Array | Uint32Array
export class Attribute {
  constructor(readonly array: Numbers, readonly itemSize: number, readonly normalized = false) {}
  get count() { return this.array.length / this.itemSize }
  getX(i: number) { return this.array[i * this.itemSize] }
  getY(i: number) { return this.array[i * this.itemSize + 1] }
  getZ(i: number) { return this.array[i * this.itemSize + 2] }
  getW(i: number) { return this.array[i * this.itemSize + 3] / (this.normalized ? 255 : 1) }
  setX(i: number, x: number) { this.array[i * this.itemSize] = x }
  setY(i: number, y: number) { this.array[i * this.itemSize + 1] = y }
  setZ(i: number, z: number) { this.array[i * this.itemSize + 2] = z }
  setXY(i: number, x: number, y: number) { this.setX(i, x); this.setY(i, y) }
  setXYZ(i: number, x: number, y: number, z: number) { this.setXY(i, x, y); this.setZ(i, z) }
}
export const floats = (data: ArrayLike<number>, size: number) => new Attribute(data instanceof Float32Array ? data : new Float32Array(data), size)
export const bytes = (data: ArrayLike<number>, size: number, normalized: boolean) => new Attribute(new Uint8Array(data), size, normalized)

/** CPU authoring data. GPU buffers are owned and reference-counted per Galacean engine. */
export class Geometry {
  name = ''
  attributes: Record<string, Attribute> = {}
  index: Indices | null = null
  boundingBox: Bounds3 | null = null
  constructor(data?: primitive.SimplicialComplex) {
    if (!data) return
    this.setAttribute('position', floats(data.positions, 3))
    this.setAttribute('normal', floats(data.normals, 3))
    this.setAttribute('uv', floats(data.uvs, 2))
    this.index = data.cells
  }
  clone() {
    const other = new Geometry()
    other.name = this.name
    for (const [name, a] of Object.entries(this.attributes)) other.setAttribute(name, new Attribute(a.array.slice(), a.itemSize, a.normalized))
    other.index = this.index?.slice() ?? null
    return other
  }
  setAttribute(key: string, value: Attribute) { this.attributes[key] = value; return this }
  getAttribute(key: string) { return this.attributes[key] }
  setIndex(indices: number[]) { this.index = this.attributes.position.count > 65535 ? new Uint32Array(indices) : new Uint16Array(indices); return this }
  computeBoundingBox() { this.boundingBox = new Bounds3().setFromArray(this.attributes.position.array) }
  applyMatrix4(matrix: Matrix) {
    const p = this.attributes.position, n = this.attributes.normal
    const normalMatrix = n ? matrix.clone().invert().transpose() : null
    const v = new Vector3()
    for (let i = 0; i < p.count; i++) {
      v.copyFromArray(p.array, i * 3).transformCoordinate(matrix)
      p.setXYZ(i, v.x, v.y, v.z)
      if (normalMatrix) {
        v.copyFromArray(n.array, i * 3).transformNormal(normalMatrix).normalize()
        n.setXYZ(i, v.x, v.y, v.z)
      }
    }
    this.boundingBox = null
    return this
  }
  translate(x: number, y: number, z: number) { return this.applyMatrix4(new Matrix().translate(new Vector3(x, y, z))) }
  rotateX(r: number) { return this.applyMatrix4(new Matrix().rotateAxisAngle(new Vector3(1, 0, 0), r)) }
  rotateY(r: number) { return this.applyMatrix4(new Matrix().rotateAxisAngle(new Vector3(0, 1, 0), r)) }
  rotateZ(r: number) { return this.applyMatrix4(new Matrix().rotateAxisAngle(new Vector3(0, 0, 1), r)) }
  computeVertexNormals() {
    const p = this.attributes.position, normals = new Float32Array(p.count * 3)
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3()
    this.boundingBox = null
    for (let i = 0, end = this.index?.length ?? p.count; i < end; i += 3) {
      const ia = this.index?.[i] ?? i, ib = this.index?.[i + 1] ?? i + 1, ic = this.index?.[i + 2] ?? i + 2
      a.copyFromArray(p.array, ia * 3); b.copyFromArray(p.array, ib * 3).subtract(a); c.copyFromArray(p.array, ic * 3).subtract(a)
      Vector3.cross(b, c, n)
      for (const key of [ia, ib, ic]) {
        normals[key * 3] += n.x; normals[key * 3 + 1] += n.y; normals[key * 3 + 2] += n.z
      }
    }
    for (let i = 0; i < normals.length; i += 3) n.copyFromArray(normals, i).normalize().copyToArray(normals, i)
    this.setAttribute('normal', floats(normals, 3))
  }
}

export const box = (sx = 1, sy = 1, sz = 1) => new Geometry(primitive.cube({ sx, sy, sz }))
export const bevelBox = (sx: number, sy: number, sz: number, roundSegments: number, radius: number) =>
  new Geometry(primitive.roundedCube({ sx, sy, sz, roundSegments, radius }))
export const plane = (sx: number, sy: number, nx = 1, ny = 1) => new Geometry(primitive.plane({ sx, sy, nx, ny }))
export const sphere = (radius: number, nx: number, ny: number, phiOffset = 0, phi = 2 * Math.PI, top = 0, sweep = Math.PI) =>
  new Geometry(primitive.sphere({ radius, nx, ny, phiOffset, phi, thetaOffset: Math.PI - top - sweep, theta: sweep }))
export const cylinder = (radiusApex: number, radiusBase: number, height: number, nx: number, ny = 1, open = false, start = 0, phi = 2 * Math.PI) =>
  new Geometry(primitive.cylinder({ radiusApex, radius: radiusBase, height, nx, ny, capBase: !open, capApex: !open, phiOffset: Math.PI / 2 + start, phi }))
export const cone = (radius: number, height: number, sides: number) => cylinder(0, radius, height, sides)
export const torus = (radius: number, minorRadius: number, minorSegments: number, segments: number) =>
  new Geometry(primitive.torus({ radius, minorRadius, minorSegments, segments }))
export const capsule = (radius: number, height: number, roundSegments: number, nx: number) => new Geometry(primitive.capsule({ radius, height, roundSegments, nx }))
export const pebble = (radius: number, subdivisions: number) => new Geometry(primitive.icosphere({ radius, subdivisions }))
export const octahedron = (radius: number) => new Geometry(primitive.octahedron({ radius }))

export function mergeGeometries(list: Geometry[]) {
  if (!list.length) return null
  const first = list[0], result = new Geometry()
  const keys = Object.keys(first.attributes)
  if (list.some(g => Object.keys(g.attributes).length !== keys.length || keys.some(k => g.attributes[k]?.itemSize !== first.attributes[k].itemSize))) return null
  const count = list.reduce((n, g) => n + g.attributes.position.count, 0)
  for (const key of keys) {
    const a = first.attributes[key]
    const data = a.array instanceof Float32Array ? new Float32Array(count * a.itemSize) : new Uint8Array(count * a.itemSize)
    let offset = 0
    for (const g of list) { const arr = g.attributes[key].array; data.set(arr, offset); offset += arr.length }
    result.setAttribute(key, new Attribute(data, a.itemSize, a.normalized))
  }
  if (list.some(g => g.index)) {
    const length = list.reduce((n, g) => n + (g.index?.length ?? g.attributes.position.count), 0)
    const indices = count > 65535 ? new Uint32Array(length) : new Uint16Array(length)
    let offset = 0, vertex = 0
    for (const g of list) {
      const size = g.index?.length ?? g.attributes.position.count
      for (let i = 0; i < size; i++) indices[offset++] = vertex + (g.index?.[i] ?? i)
      vertex += g.attributes.position.count
    }
    result.index = indices
  }
  return result
}

/** Catmull-Rom centreline and a transported frame for pipes, seams and stitches. */
export function tube(points: Vector3[], steps: number, radius: number, sides: number, tension = .5) {
  function sample(t: number) {
    const u = Math.max(0, Math.min(1, t)) * (points.length - 1)
    const i = Math.min(points.length - 2, Math.floor(u)), s = u - i
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)]
    const coord = (k: 'x' | 'y' | 'z') => (2*s*s*s-3*s*s+1)*p1[k] + (s*s*s-2*s*s+s)*tension*(p2[k]-p0[k]) + (-2*s*s*s+3*s*s)*p2[k] + (s*s*s-s*s)*tension*(p3[k]-p1[k])
    return new Vector3(coord('x'), coord('y'), coord('z'))
  }
  const p: number[] = [], n: number[] = [], uv: number[] = [], indices: number[] = []
  const normal = new Vector3(), binormal = new Vector3()
  for (let row = 0; row <= steps; row++) {
    const t = row / steps, center = sample(t), tangent = sample(t + .0001).subtract(sample(t - .0001)).normalize()
    if (row === 0) normal.set(Math.abs(tangent.x) < .8 ? 1 : 0, Math.abs(tangent.x) < .8 ? 0 : 1, 0)
    Vector3.cross(tangent, normal, binormal); binormal.normalize()
    Vector3.cross(binormal, tangent, normal); normal.normalize()
    for (let col = 0; col <= sides; col++) {
      const angle = 2 * Math.PI * col / sides
      const v = normal.clone().scale(Math.cos(angle)).add(binormal.clone().scale(Math.sin(angle)))
      p.push(center.x + radius*v.x, center.y + radius*v.y, center.z + radius*v.z)
      n.push(v.x, v.y, v.z); uv.push(t, col / sides)
      if (row < steps && col < sides) { const a = row*(sides+1)+col, b = a+sides+1; indices.push(a,a+1,b, a+1,b+1,b) }
    }
  }
  return new Geometry().setAttribute('position', floats(p, 3)).setAttribute('normal', floats(n, 3)).setAttribute('uv', floats(uv, 2)).setIndex(indices)
}

/** Crease edges on the low-poly tree branches. Weld UV seams when comparing face normals. */
export function creaseEdges(geometry: Geometry, degrees: number) {
  const p = geometry.attributes.position, indices = geometry.index
  const vertices = Array.from({ length: p.count }, (_, i) => new Vector3(p.getX(i), p.getY(i), p.getZ(i)))
  const keys = vertices.map(v => v.toArray().map(n => Math.round(n * 1e5)).join(','))
  const edges = new Map<string, { a: number; b: number; normal: Vector3; draw: boolean; boundary: boolean }>()
  const threshold = Math.cos(degrees * Math.PI / 180)
  for (let i = 0; i < (indices?.length ?? p.count); i += 3) {
    const a = indices?.[i] ?? i, b = indices?.[i+1] ?? i+1, c = indices?.[i+2] ?? i+2
    const normal = new Vector3()
    Vector3.cross(vertices[b].clone().subtract(vertices[a]), vertices[c].clone().subtract(vertices[a]), normal)
    if (normal.lengthSquared() < 1e-16) continue
    normal.normalize()
    for (const [s, e] of [[a,b],[b,c],[c,a]]) {
      const key = keys[s] < keys[e] ? keys[s]+'|'+keys[e] : keys[e]+'|'+keys[s]
      const existing = edges.get(key)
      if (existing) { existing.draw ||= Vector3.dot(existing.normal, normal) < threshold; existing.boundary = false }
      else edges.set(key, { a:s, b:e, normal, draw:false, boundary:true })
    }
  }
  const data: number[] = []
  for (const edge of edges.values()) if (edge.draw || edge.boundary) data.push(...vertices[edge.a].toArray(), ...vertices[edge.b].toArray())
  return new Geometry().setAttribute('position', floats(data, 3))
}
