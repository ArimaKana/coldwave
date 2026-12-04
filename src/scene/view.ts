import { Matrix, Quaternion, Ray, Vector2 } from '@galacean/engine-math'
import { Billboard, clamp, Instances, Lines, Mesh, Node, Vector3 } from './model'

/** The same orthographic projection drives rendering, picking, screen anchors and captures. */
export class OrthoView {
  readonly position = new Vector3(0, 0, 1)
  readonly target = new Vector3()
  readonly up = new Vector3(0, 1, 0)
  readonly orientation = new Quaternion()
  readonly projection = new Matrix()
  readonly viewProjection = new Matrix()
  readonly inverse = new Matrix()
  private readonly view = new Matrix()
  zoom = 1
  revision = 0
  constructor(public left: number, public right: number, public top: number, public bottom: number, public near: number, public far: number) {}
  lookAt(target: Vector3) { this.target.copyFrom(target); this.updateProjectionMatrix() }
  updateProjectionMatrix() {
    Matrix.lookAt(this.position, this.target, this.up, this.view)
    Matrix.ortho(this.left / this.zoom, this.right / this.zoom, this.bottom / this.zoom, this.top / this.zoom, this.near, this.far, this.projection)
    Matrix.multiply(this.projection, this.view, this.viewProjection)
    Matrix.invert(this.viewProjection, this.inverse)
    this.view.invert().getRotation(this.orientation)
    this.revision++
  }
  project(position: Vector3) { position.transformCoordinate(this.viewProjection); return position }
  ray(point: Vector2, out: Ray) {
    out.origin.set(point.x, point.y, -1).transformCoordinate(this.inverse)
    out.direction.set(point.x, point.y, 1).transformCoordinate(this.inverse).subtract(out.origin).normalize()
  }
  height() { return (this.top - this.bottom) / this.zoom }
}

export type DragMode = 'pan' | 'rotate'

const TWIST_THRESHOLD = .12

function wrapAngle(angle: number) {
  if (angle > Math.PI) return angle - Math.PI * 2
  if (angle < -Math.PI) return angle + Math.PI * 2
  return angle
}

export class PanControls extends EventTarget {
  readonly target: Vector3
  enabled = true
  enableDamping = true
  dragMode: DragMode = 'pan'
  minZoom = .45
  maxZoom = 4
  private readonly contacts = new Map<number, { x: number; y: number; action: DragMode }>()
  private readonly pan = new Vector3()
  private readonly offset = new Vector3()
  private readonly right = new Vector3()
  private readonly forward = new Vector3()
  private readonly listeners = new AbortController()
  private readonly lastPosition = new Vector3()
  private readonly lastTarget = new Vector3()
  private yawDelta = 0
  private twistAccum = 0
  private twisting = false
  private lastZoom = NaN
  private lastTop = NaN
  private lastRight = NaN
  constructor(readonly object: OrthoView, canvas: HTMLCanvasElement) {
    super()
    this.target = object.target.clone()
    const options = { signal: this.listeners.signal }
    canvas.style.touchAction = 'none'
    canvas.addEventListener('pointerdown', event => {
      if (!this.enabled) return
      const secondary = event.pointerType !== 'touch' && (event.button === 2 || event.button === 1 || event.altKey || event.shiftKey)
      const action: DragMode = secondary ? (this.dragMode === 'pan' ? 'rotate' : 'pan') : this.dragMode
      this.contacts.set(event.pointerId, { x: event.clientX, y: event.clientY, action })
      if (this.contacts.size === 2) { this.twistAccum = 0; this.twisting = false }
      canvas.setPointerCapture?.(event.pointerId)
    }, options)
    canvas.addEventListener('pointermove', event => {
      const point = this.contacts.get(event.pointerId)
      if (!point || !this.enabled) return
      const dx = event.clientX - point.x, dy = event.clientY - point.y
      const other = [...this.contacts.entries()].find(([id]) => id !== event.pointerId)?.[1]
      if (other) {
        const before = Math.hypot(other.x - point.x, other.y - point.y)
        const after = Math.hypot(other.x - event.clientX, other.y - event.clientY)
        if (before > 1) this.zoomBy(after / before)
        if (before > 20 && after > 20) {
          const dAngle = wrapAngle(Math.atan2(event.clientY - other.y, event.clientX - other.x) - Math.atan2(point.y - other.y, point.x - other.x))
          if (!this.twisting) {
            this.twistAccum += dAngle
            if (Math.abs(this.twistAccum) >= TWIST_THRESHOLD) {
              this.twisting = true
              this.yawDelta += this.twistAccum - Math.sign(this.twistAccum) * TWIST_THRESHOLD
            }
          } else {
            this.yawDelta += dAngle
          }
        }
        this.dispatchEvent(new Event('start'))
        this.addPan(dx, dy, canvas.clientHeight, 2)
      } else if (point.action === 'rotate') {
        this.dispatchEvent(new Event('start'))
        this.yawDelta -= dx * (Math.PI * 1.35 / Math.max(320, canvas.clientWidth))
      } else {
        this.dispatchEvent(new Event('start'))
        this.addPan(dx, dy, canvas.clientHeight, 1)
      }
      point.x = event.clientX; point.y = event.clientY
    }, options)
    const release = (e: PointerEvent) => {
      this.contacts.delete(e.pointerId)
      if (this.contacts.size < 2) { this.twistAccum = 0; this.twisting = false }
    }
    for (const event of ['pointerup','pointercancel','lostpointercapture'] as const) canvas.addEventListener(event, release, options)
    canvas.addEventListener('contextmenu', event => event.preventDefault(), options)
    canvas.addEventListener('wheel', this.wheel.bind(this), { ...options, passive: false })
    window.addEventListener('blur', () => { this.contacts.clear(); this.clearInertia() }, options)
  }
  private addPan(dx: number, dy: number, clientHeight: number, fingers: number) {
    this.offset.copyFrom(this.object.position).subtract(this.target)
    this.right.set(this.offset.z, 0, -this.offset.x).normalize()
    this.forward.set(-this.offset.x, 0, -this.offset.z).normalize()
    const scale = this.object.height() / Math.max(1, clientHeight) * .85 / fingers
    this.pan.addScaledVector(this.right, -dx * scale).addScaledVector(this.forward, dy * scale)
  }
  private orbitOffset(dyaw: number) {
    this.offset.copyFrom(this.object.position).subtract(this.target)
    const horizontal = Math.hypot(this.offset.x, this.offset.z)
    if (horizontal < 1e-6) return
    const yaw = Math.atan2(this.offset.x, this.offset.z) + dyaw
    this.object.position.set(
      this.target.x + Math.sin(yaw) * horizontal,
      this.object.position.y,
      this.target.z + Math.cos(yaw) * horizontal,
    )
  }
  private wheel(event: WheelEvent) {
    if (!this.enabled) return
    event.preventDefault()
    this.dispatchEvent(new Event('start'))
    this.zoomBy(Math.exp(-event.deltaY * (event.deltaMode === 1 ? .025 : .0015)))
  }
  private zoomBy(factor: number) { this.object.zoom = clamp(this.object.zoom * factor, this.minZoom, this.maxZoom) }
  rotateBy(yaw: number) {
    this.dispatchEvent(new Event('start'))
    this.yawDelta += yaw
  }
  clearInertia() {
    this.pan.fill(0)
    this.yawDelta = 0
    this.twistAccum = 0
    this.twisting = false
  }
  update() {
    const camera = this.object
    const amount = this.enableDamping ? .3 : 1
    if (this.pan.lengthSquared() > 1e-8) {
      this.target.addScaledVector(this.pan, amount)
      camera.position.addScaledVector(this.pan, amount)
      this.pan.scale(1 - amount)
    }
    if (Math.abs(this.yawDelta) > 1e-5) {
      this.orbitOffset(this.yawDelta * amount)
      this.yawDelta = this.enableDamping && Math.abs(this.yawDelta * (1 - amount)) > 1e-5 ? this.yawDelta * (1 - amount) : 0
    }
    if (Vector3.equals(this.lastTarget, this.target) && Vector3.equals(this.lastPosition, camera.position)
      && this.lastZoom === camera.zoom && this.lastTop === camera.top && this.lastRight === camera.right) return
    this.lastTarget.copyFrom(this.target)
    this.lastPosition.copyFrom(camera.position)
    this.lastZoom = camera.zoom
    this.lastTop = camera.top
    this.lastRight = camera.right
    camera.lookAt(this.target)
    this.dispatchEvent(new Event('change'))
  }
  dispose() { this.listeners.abort(); this.contacts.clear(); this.clearInertia() }
}

/** Broad-phase bounds then local-space triangle picking, including hollow furniture and thin wall objects. */
export class Picker {
  readonly ray: Ray
  constructor(origin = new Vector3(), direction = new Vector3(0, 0, -1)) { this.ray = new Ray(origin, direction) }
  setFromCamera(pointer: Vector2, camera: OrthoView) { camera.ray(pointer, this.ray) }
  intersectObject(root: Node, recursive = true) { return this.intersectObjects([root], recursive) }
  intersectObjects(roots: Node[], recursive = true) {
    const hits: { object: Mesh; distance: number }[] = []
    const inverse = new Matrix(), ray = new Ray(), point = new Vector3()
    const visit = (node: Node) => {
      if (!(node instanceof Mesh) || node instanceof Instances || node instanceof Billboard || node instanceof Lines) return
      const g = node.geometry, p = g.attributes.position
      if (!p?.count) return
      if (!g.boundingBox) g.computeBoundingBox()
      Matrix.invert(node.matrixWorld, inverse)
      ray.origin.copyFrom(this.ray.origin).transformCoordinate(inverse)
      ray.direction.copyFrom(this.ray.direction).transformNormal(inverse).normalize()
      if (ray.intersectBox(g.boundingBox!) < 0) return
      const positions = p.array, indices = g.index, d = ray.direction, o = ray.origin
      let nearest = Infinity
      for (let i = 0, end = indices?.length ?? p.count; i < end; i += 3) {
        const a = (indices?.[i] ?? i)*3, b = (indices?.[i+1] ?? i+1)*3, c = (indices?.[i+2] ?? i+2)*3
        const ax = positions[a], ay = positions[a+1], az = positions[a+2]
        const ex = positions[b]-ax, ey = positions[b+1]-ay, ez = positions[b+2]-az
        const fx = positions[c]-ax, fy = positions[c+1]-ay, fz = positions[c+2]-az
        const px = d.y*fz-d.z*fy, py = d.z*fx-d.x*fz, pz = d.x*fy-d.y*fx
        const det = ex*px+ey*py+ez*pz
        if (Math.abs(det) < 1e-9) continue
        const ox = o.x-ax, oy = o.y-ay, oz = o.z-az, u = (ox*px+oy*py+oz*pz)/det
        if (u < 0 || u > 1) continue
        const qx = oy*ez-oz*ey, qy = oz*ex-ox*ez, qz = ox*ey-oy*ex
        const v = (d.x*qx+d.y*qy+d.z*qz)/det
        if (v < 0 || u + v > 1) continue
        const t = (fx*qx+fy*qy+fz*qz)/det
        if (t >= 0) nearest = Math.min(nearest, t)
      }
      if (nearest < Infinity) {
        ray.getPoint(nearest, point).transformCoordinate(node.matrixWorld)
        hits.push({ object: node, distance: Vector3.distance(point, this.ray.origin) })
      }
    }
    for (const root of roots) {
      if (!root.visible) continue
      root.updateWorldMatrix(true, recursive)
      if (recursive) root.traverseVisible(visit)
      else visit(root)
    }
    return hits.sort((a, b) => a.distance - b.distance)
  }
}
