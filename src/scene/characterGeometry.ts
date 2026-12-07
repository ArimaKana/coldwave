import * as Model from './model'

const { Vector3, clamp, lerp, smoothstep } = Model

export interface TorsoProfileOptions {
  height: number
  topRx: number
  topRz: number
  midRx: number
  midRz: number
  botRx: number
  botRz: number
  bellyShiftZ?: number
  pleatCount?: number
  pleatDepth?: number
  roundTop?: number
  roundBot?: number
  segU?: number
  segV?: number
  openBottom?: boolean
}

export function createSculptedTorsoGeometry(opts: TorsoProfileOptions): Model.Geometry {
  const {
    height,
    topRx,
    topRz,
    midRx,
    midRz,
    botRx,
    botRz,
    bellyShiftZ = 0.012,
    pleatCount = 0,
    pleatDepth = 0,
    roundTop = 0.14,
    roundBot = 0.10,
    segU = 32,
    segV = 18,
    openBottom = false,
  } = opts

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  // Build smooth vertical rings including soft domed/beveled top & bottom caps
  const rows: { y: number; rx: number; rz: number; zShift: number; v: number; pleatAmt: number }[] = []

  const evalProfile = (t: number) => {
    // Smooth quadratic Bezier interpolation through bottom (0), mid (0.5), top (1)
    const inv = 1 - t
    const rx = inv * inv * botRx + 2 * inv * t * midRx + t * t * topRx
    const rz = inv * inv * botRz + 2 * inv * t * midRz + t * t * topRz
    const zShift = Math.sin(t * Math.PI) * bellyShiftZ
    return { rx, rz, zShift }
  }

  // Bottom cap center (if closed)
  if (!openBottom) {
    rows.push({ y: -height * 0.5, rx: 0.001, rz: 0.001, zShift: 0, v: 0, pleatAmt: 0 })
    rows.push({ y: -height * 0.5 + height * roundBot * 0.12, rx: botRx * 0.72, rz: botRz * 0.72, zShift: 0, v: 0.03, pleatAmt: 0.3 })
  }

  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV
    const { rx, rz, zShift } = evalProfile(t)
    let y = (t - 0.5) * height
    let shrink = 1
    if (t > 1 - roundTop) {
      const u = (t - (1 - roundTop)) / roundTop
      shrink = Math.cos(u * Math.PI * 0.42)
      y = (0.5 - roundTop) * height + Math.sin(u * Math.PI * 0.5) * roundTop * height
    } else if (!openBottom && t < roundBot) {
      const u = (roundBot - t) / roundBot
      shrink = lerp(1, 0.88, u * u)
    }
    const pleatAmt = (1 - smoothstep(t, 0.0, 0.85))
    rows.push({ y, rx: rx * shrink, rz: rz * shrink, zShift, v: 0.05 + t * 0.9, pleatAmt })
  }

  // Soft closed neck/shoulder dome cap
  rows.push({ y: height * 0.5, rx: 0.001, rz: 0.001, zShift: 0, v: 1, pleatAmt: 0 })

  const stride = segU + 1
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU
      const angle = u * Math.PI * 2
      const sinA = Math.sin(angle)
      const cosA = Math.cos(angle)
      const pleat = pleatCount > 0 ? 1 + Math.sin(angle * pleatCount) * pleatDepth * row.pleatAmt : 1
      // Gentle superellipse roundness (0.94 keeps shoulders soft while feeling lush & full)
      const x = sinA * row.rx * pleat
      const z = cosA * row.rz * pleat + row.zShift
      positions.push(x, row.y, z)
      uvs.push(u * 2, row.v)
    }
  }

  for (let r = 0; r < rows.length - 1; r++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = r * stride + iu
      const b = a + stride
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }

  const geo = new Model.Geometry()
    .setAttribute('position', Model.floats(positions, 3))
    .setAttribute('uv', Model.floats(uvs, 2))
    .setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Smooth rounded-end tapered limb segment (sleeves & cute stubby legs). */
export function createTaperedLimbGeometry(topRadius: number, bottomRadius: number, length: number, segU = 18, capRings = 4): Model.Geometry {
  const half = length * 0.5
  const rings: { y: number; r: number; v: number }[] = []

  // Bottom hemisphere cap
  for (let i = 0; i <= capRings; i++) {
    const a = (i / capRings) * Math.PI * 0.5
    rings.push({ y: -half - Math.cos(a) * bottomRadius, r: Math.max(0.0008, Math.sin(a) * bottomRadius), v: (i / capRings) * 0.2 })
  }
  // Mid shaft rings
  for (let i = 1; i < 4; i++) {
    const t = i / 4
    rings.push({ y: lerp(-half, half, t), r: lerp(bottomRadius, topRadius, t), v: 0.2 + t * 0.6 })
  }
  // Top hemisphere cap
  for (let i = 0; i <= capRings; i++) {
    const a = (i / capRings) * Math.PI * 0.5
    rings.push({ y: half + Math.sin(a) * topRadius, r: Math.max(0.0008, Math.cos(a) * topRadius), v: 0.8 + (i / capRings) * 0.2 })
  }

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const stride = segU + 1

  for (const ring of rings) {
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU
      const phi = u * Math.PI * 2
      positions.push(Math.sin(phi) * ring.r, ring.y, Math.cos(phi) * ring.r)
      uvs.push(u, ring.v)
    }
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = r * stride + iu
      const b = a + stride
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geo = new Model.Geometry()
    .setAttribute('position', Model.floats(positions, 3))
    .setAttribute('uv', Model.floats(uvs, 2))
    .setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Smooth Catmull-Rom sculpted tapered strand / lock with elliptical cross-section
 * and clean closed rounded caps. Ideal for sculpted ACNH bangs, ponytails, cowlicks,
 * curved lashes, smiles, and cozy collars!
 */
export function createTaperedTubeGeometry(
  points: Model.Vector3[],
  radii: [number, number][],
  steps = 16,
  sides = 10,
  tension = 0.5,
): Model.Geometry {
  const nPts = points.length
  const samplePos = (t: number) => {
    const u = clamp(t, 0, 1) * (nPts - 1)
    const i = Math.min(nPts - 2, Math.floor(u))
    const s = u - i
    const p0 = points[Math.max(0, i - 1)]!
    const p1 = points[i]!
    const p2 = points[i + 1]!
    const p3 = points[Math.min(nPts - 1, i + 2)]!
    const c = (k: 'x' | 'y' | 'z') =>
      (2 * s * s * s - 3 * s * s + 1) * p1[k] +
      (s * s * s - 2 * s * s + s) * tension * (p2[k] - p0[k]) +
      (-2 * s * s * s + 3 * s * s) * p2[k] +
      (s * s * s - s * s) * tension * (p3[k] - p1[k])
    return new Vector3(c('x'), c('y'), c('z'))
  }
  const sampleRadius = (t: number): [number, number] => {
    const u = clamp(t, 0, 1) * (radii.length - 1)
    const i = Math.min(radii.length - 2, Math.floor(u))
    const s = u - i
    return [lerp(radii[i]![0], radii[i + 1]![0], s), lerp(radii[i]![1], radii[i + 1]![1], s)]
  }

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const normal = new Vector3()
  const binormal = new Vector3()
  const prevTangent = new Vector3()

  // Include start & end rounded pole vertices
  const startCenter = samplePos(0)
  const startTan = samplePos(0.01).subtract(startCenter).normalize()
  const endCenter = samplePos(1)
  const endTan = endCenter.clone().subtract(samplePos(0.99)).normalize()
  const [sr0, sr1] = sampleRadius(0)
  const [er0, er1] = sampleRadius(1)

  const ringCount = steps + 3 // start tip + (steps+1) body rings + end tip
  const stride = sides + 1

  const pushRing = (center: Model.Vector3, n: Model.Vector3, b: Model.Vector3, rx: number, ry: number, vCoord: number) => {
    for (let col = 0; col <= sides; col++) {
      const a = (col / sides) * Math.PI * 2
      const ca = Math.cos(a) * rx
      const sa = Math.sin(a) * ry
      positions.push(center.x + n.x * ca + b.x * sa, center.y + n.y * ca + b.y * sa, center.z + n.z * ca + b.z * sa)
      uvs.push(col / sides, vCoord)
    }
  }

  for (let row = 0; row <= steps; row++) {
    const t = row / steps
    const center = samplePos(t)
    const tan = samplePos(Math.min(1, t + 0.005)).subtract(samplePos(Math.max(0, t - 0.005))).normalize()
    if (row === 0) {
      const ref = Math.abs(tan.z) < 0.85 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0)
      Vector3.cross(ref, tan, normal); normal.normalize()
      Vector3.cross(tan, normal, binormal); binormal.normalize()
      // Push rounded start cap vertex ring
      const tip = startCenter.clone().addScaledVector(startTan, -Math.min(sr0, sr1) * 0.65)
      pushRing(tip, normal, binormal, 0.0005, 0.0005, 0)
    } else {
      // Parallel transport frame so ribbon never twists abruptly
      const axis = new Vector3()
      Vector3.cross(prevTangent, tan, axis)
      if (axis.lengthSquared() > 1e-10) {
        const dot = clamp(Vector3.dot(prevTangent, tan), -1, 1)
        const angle = Math.acos(dot)
        axis.normalize()
        normal.rotateAround(axis, angle)
      }
      Vector3.cross(tan, normal, binormal); binormal.normalize()
      Vector3.cross(binormal, tan, normal); normal.normalize()
    }
    prevTangent.copyFrom(tan)
    const [rx, ry] = sampleRadius(t)
    pushRing(center, normal, binormal, rx, ry, 0.05 + t * 0.9)
    if (row === steps) {
      const tip = endCenter.clone().addScaledVector(endTan, Math.min(er0, er1) * 0.65)
      pushRing(tip, normal, binormal, 0.0005, 0.0005, 1)
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let col = 0; col < sides; col++) {
      const a = r * stride + col
      const b = a + stride
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }

  const geo = new Model.Geometry()
    .setAttribute('position', Model.floats(positions, 3))
    .setAttribute('uv', Model.floats(uvs, 2))
    .setIndex(indices)
  geo.computeVertexNormals()
  return geo
}
