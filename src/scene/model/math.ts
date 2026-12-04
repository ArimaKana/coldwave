import { BoundingBox, BoundingSphere, Color as EngineColor, MathUtil, Quaternion, Vector3 as EngineVector3 } from '@galacean/engine-math'
export { Matrix, Plane, Quaternion, Ray, Vector2 } from '@galacean/engine-math'

export const clamp = MathUtil.clamp
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const modulo = (a: number, b: number) => ((a % b) + b) % b
export function smoothstep(x: number, low: number, high: number) {
  const t = clamp((x - low) / (high - low), 0, 1)
  return t * t * (3 - 2 * t)
}

export class Vector3 extends EngineVector3 {
  override clone() { return new Vector3(this.x, this.y, this.z) }
  override copyFrom(source: EngineVector3) { super.copyFrom(source); return this }
  override set(x: number, y: number, z: number) { super.set(x, y, z); return this }
  override subtract(other: EngineVector3) { super.subtract(other); return this }
  override add(other: EngineVector3) { super.add(other); return this }
  fill(s: number) { return this.set(s, s, s) }
  addScaledVector(v: EngineVector3, s: number) { return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s) }
  lerp(v: EngineVector3, t: number) { EngineVector3.lerp(this, v, t, this); return this }
  rotateAround(axis: EngineVector3, angle: number) {
    const q = new Quaternion()
    Quaternion.rotationAxisAngle(axis, angle, q)
    this.transformByQuat(q)
    return this
  }
  toArray(): [number, number, number] { return [this.x, this.y, this.z] }
}

export class Tint extends EngineColor {
  constructor(color: string | Tint = '#ffffff') {
    super()
    if (typeof color === 'string') this.setHex(color)
    else this.copyFrom(color)
  }
  override copyFrom(source: EngineColor) { super.copyFrom(source); return this }
  setHex(hex: string) {
    const rgb = parseInt(hex.slice(1), 16)
    this.set((rgb >> 16 & 255) / 255, (rgb >> 8 & 255) / 255, (rgb & 255) / 255, 1)
    return this
  }
  lerpColors(a: EngineColor, b: EngineColor, t: number) { EngineColor.lerp(a, b, t, this); return this }
  lerp(to: EngineColor, t: number) { return this.lerpColors(this, to, t) }
  multiplyScalar(s: number) { this.set(this.r * s, this.g * s, this.b * s, this.a); return this }
  toArray(out: Float32Array, offset: number) { out.set([this.r, this.g, this.b], offset) }
  getHexString() { return [this.r, this.g, this.b].map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('') }
}

export class Bounds3 extends BoundingBox {
  constructor(min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity)) { super(min, max) }
  makeEmpty() {
    this.min.set(Infinity, Infinity, Infinity)
    this.max.set(-Infinity, -Infinity, -Infinity)
    return this
  }
  isEmpty() { return this.min.x > this.max.x || this.min.y > this.max.y || this.min.z > this.max.z }
  setFromArray(data: ArrayLike<number>) {
    this.makeEmpty()
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
    for (let i = 0; i < data.length; i += 3) {
      x0 = Math.min(x0, data[i]); y0 = Math.min(y0, data[i + 1]); z0 = Math.min(z0, data[i + 2])
      x1 = Math.max(x1, data[i]); y1 = Math.max(y1, data[i + 1]); z1 = Math.max(z1, data[i + 2])
    }
    this.min.set(x0, y0, z0)
    this.max.set(x1, y1, z1)
    return this
  }
  expandByScalar(s: number) {
    this.min.set(this.min.x - s, this.min.y - s, this.min.z - s)
    this.max.set(this.max.x + s, this.max.y + s, this.max.z + s)
    return this
  }
  containsBox(b: BoundingBox) { return this.min.x <= b.min.x && this.min.y <= b.min.y && this.min.z <= b.min.z && this.max.x >= b.max.x && this.max.y >= b.max.y && this.max.z >= b.max.z }
  sphere() {
    const result = new BoundingSphere()
    BoundingSphere.fromBox(this, result)
    return result
  }
}

export function eulerQuaternion(r: EngineVector3, out: Quaternion) {
  // Authored rotations apply local X, Y, then Z. Galacean transforms accept their quaternion directly.
  const x = r.x / 2, y = r.y / 2, z = r.z / 2
  const cx = Math.cos(x), cy = Math.cos(y), cz = Math.cos(z), sx = Math.sin(x), sy = Math.sin(y), sz = Math.sin(z)
  out.set(sx*cy*cz + cx*sy*sz, cx*sy*cz - sx*cy*sz, cx*cy*sz + sx*sy*cz, cx*cy*cz - sx*sy*sz)
}
export function rotateBetween(from: EngineVector3, to: EngineVector3, out: Quaternion) {
  const dot = EngineVector3.dot(from, to)
  if (dot < -.999999) {
    const axis = Math.abs(from.x) > Math.abs(from.z) ? new Vector3(-from.y, from.x, 0) : new Vector3(0, -from.z, from.y)
    Quaternion.rotationAxisAngle(axis.normalize(), Math.PI, out)
  } else {
    out.set(from.y*to.z - from.z*to.y, from.z*to.x - from.x*to.z, from.x*to.y - from.y*to.x, 1 + dot).normalize()
  }
}
