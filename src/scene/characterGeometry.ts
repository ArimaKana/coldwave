import * as Model from './model'

const { Vector3, clamp, lerp, smoothstep } = Model

/**
 * Evaluates a point on the iconic Animal Crossing chubby-cheeked "mochi" head
 * given a unit-sphere direction (nx, ny, nz).
 * Wider soft lower cheeks, gently domed forehead, rounded chin, and clean
 * forehead depth so bangs and tactical goggles/helmets sit flush without clipping.
 */
export function headSurfacePoint(nx: number, ny: number, nz: number, out = new Vector3()): Model.Vector3 {
  const cheekBand = Math.exp(-Math.pow((ny + 0.27) / 0.40, 2))
  const crownTaper = smoothstep(ny, 0.15, 0.92)
  const jawSoften = smoothstep(-ny, 0.55, 0.98)

  const rx = 0.368 * (1 + 0.095 * cheekBand - 0.045 * crownTaper - 0.03 * jawSoften)
  const ry = 0.358 * (1 - 0.035 * jawSoften)
  const frontFullness = nz > 0 ? 1 + 0.045 * cheekBand * smoothstep(nz, 0.0, 0.85) : 1 + 0.025 * cheekBand
  const rz = 0.308 * frontFullness * (1 - 0.02 * crownTaper)

  out.set(nx * rx, ny * ry, nz * rz)
  return out
}

/**
 * Maps a front-face 2D coordinate (x, y) onto the exact front (+Z) head surface
 * plus an outward normal lift so facial features conform smoothly without floating.
 */
export function projectOnHeadFront(x: number, y: number, lift = 0, outPos = new Vector3(), outNorm = new Vector3()) {
  let nx = clamp(x / 0.38, -0.92, 0.92)
  let ny = clamp(y / 0.355, -0.92, 0.92)
  const tmp = new Vector3()
  for (let iter = 0; iter < 5; iter++) {
    const nz = Math.sqrt(Math.max(0.02, 1 - nx * nx - ny * ny))
    headSurfacePoint(nx, ny, nz, tmp)
    nx = clamp(nx + (x - tmp.x) * 2.1, -0.94, 0.94)
    ny = clamp(ny + (y - tmp.y) * 2.1, -0.94, 0.94)
  }
  const nz = Math.sqrt(Math.max(0.02, 1 - nx * nx - ny * ny))
  headSurfacePoint(nx, ny, nz, outPos)

  // Finite-difference surface normal for accurate outward offset
  const eps = 0.012
  const pU = headSurfacePoint(clamp(nx + eps, -0.98, 0.98), ny, Math.sqrt(Math.max(0.01, 1 - clamp(nx + eps, -0.98, 0.98) ** 2 - ny * ny)))
  const pV = headSurfacePoint(nx, clamp(ny + eps, -0.98, 0.98), Math.sqrt(Math.max(0.01, 1 - nx * nx - clamp(ny + eps, -0.98, 0.98) ** 2)))
  pU.subtract(outPos)
  pV.subtract(outPos)
  Vector3.cross(pU, pV, outNorm)
  if (outNorm.z < 0) outNorm.scale(-1)
  outNorm.normalize()
  outPos.addScaledVector(outNorm, lift)
  return outPos
}

/** Sculpted chubby-cheeked Animal Crossing head geometry. */
export function createHeadGeometry(segU = 36, segV = 24): Model.Geometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const p = new Vector3()

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV
    const theta = v * Math.PI // 0 = top pole, PI = bottom pole
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU
      const phi = u * Math.PI * 2
      const nx = Math.sin(phi) * sinT
      const ny = cosT
      const nz = Math.cos(phi) * sinT
      headSurfacePoint(nx, ny, nz, p)
      positions.push(p.x, p.y, p.z)
      uvs.push(u, 1 - v)
    }
  }
  const stride = segU + 1
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu
      const b = a + stride
      indices.push(a, b, a + 1, a + 1, b, b + 1)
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
 * Curved thin oval dome conformed directly onto the head surface around (cx, cy).
 * Used for blush cheeks and curved eye layers (sclera, iris, catchlights); when
 * anchorXY is provided, vertices are emitted relative to that joint anchor on the
 * head so off-center iris/catchlight layers stay positioned accurately while blinking!
 */
export function createFacePatchGeometry(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  baseLift: number,
  domeHeight = 0.004,
  anchorXY?: [number, number],
  rings = 5,
  slices = 20,
  tilt = 0,
): Model.Geometry {
  const anchorPos = new Vector3()
  if (anchorXY) projectOnHeadFront(anchorXY[0], anchorXY[1], 0, anchorPos, new Vector3())

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const pt = new Vector3()
  const norm = new Vector3()
  const cosTilt = Math.cos(tilt)
  const sinTilt = Math.sin(tilt)

  // Center vertex
  projectOnHeadFront(cx, cy, baseLift + domeHeight, pt, norm)
  if (anchorXY) pt.subtract(anchorPos)
  positions.push(pt.x, pt.y, pt.z)
  uvs.push(0.5, 0.5)

  for (let r = 1; r <= rings; r++) {
    const frac = r / rings
    // Smooth cosine pillow profile so edges tuck neatly flush to the head
    const lift = baseLift + domeHeight * Math.cos(frac * Math.PI * 0.5)
    for (let s = 0; s < slices; s++) {
      const a = (s / slices) * Math.PI * 2
      const lx = Math.cos(a) * rx * frac
      const ly = Math.sin(a) * ry * frac
      const dx = lx * cosTilt - ly * sinTilt
      const dy = lx * sinTilt + ly * cosTilt
      projectOnHeadFront(cx + dx, cy + dy, lift, pt, norm)
      if (anchorXY) pt.subtract(anchorPos)
      positions.push(pt.x, pt.y, pt.z)
      uvs.push(0.5 + 0.5 * Math.cos(a) * frac, 0.5 + 0.5 * Math.sin(a) * frac)
    }
  }

  for (let s = 0; s < slices; s++) {
    const next = (s + 1) % slices
    indices.push(0, 1 + s, 1 + next)
  }
  for (let r = 1; r < rings; r++) {
    const ringA = 1 + (r - 1) * slices
    const ringB = 1 + r * slices
    for (let s = 0; s < slices; s++) {
      const next = (s + 1) % slices
      indices.push(ringA + s, ringB + s, ringA + next, ringA + next, ringB + s, ringB + next)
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
 * Conformed rounded stroke (tube with hemispherical rounded end-caps) on the front head surface.
 * Used for cute Animal Crossing smile, curved eyelashes, and gentle eyebrows.
 */
export function createFaceArcGeometry(
  pointsXY: [number, number][],
  radius: number,
  lift: number,
  anchorXY?: [number, number],
  taperEnds = true,
): Model.Geometry {
  const anchorPos = new Vector3()
  if (anchorXY) projectOnHeadFront(anchorXY[0], anchorXY[1], 0, anchorPos, new Vector3())

  const worldPts = pointsXY.map(([px, py]) => {
    const v = new Vector3()
    projectOnHeadFront(px, py, lift, v, new Vector3())
    if (anchorXY) v.subtract(anchorPos)
    return v
  })

  const radii = worldPts.map((_, idx) => {
    const t = idx / Math.max(1, worldPts.length - 1)
    const cap = taperEnds ? 0.58 + 0.42 * Math.sin(t * Math.PI) : 1
    return [radius * cap, radius * cap] as [number, number]
  })
  return createTaperedTubeGeometry(worldPts, radii, Math.max(10, pointsXY.length * 4), 8)
}

/**
 * Iconic Animal Crossing plump soft-triangle button nose!
 * Gently rounded triangular contour facing +Z with a warm pill-shaped bridge.
 */
export function createButtonNoseGeometry(width = 0.062, height = 0.054, depth = 0.032): Model.Geometry {
  const segU = 20
  const segV = 14
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV
    const theta = v * Math.PI
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    // Iconic Animal Crossing soft rounded triangle: gently pinched top bridge flaring to plump rounded base
    const tDown = (1 - cosT) * 0.5 // 0 at top, 1 at bottom
    const triWidth = lerp(0.36, 1.24, smoothstep(tDown, 0.06, 0.80)) * (1 - 0.16 * smoothstep(tDown, 0.80, 1.0))
    const frontDrop = lerp(0.48, 1.16, smoothstep(tDown, 0.12, 0.76))

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU
      const phi = u * Math.PI * 2
      const sx = Math.sin(phi) * sinT
      const sy = cosT
      const sz = Math.cos(phi) * sinT
      // Plump rounded tip projecting forward (+Z), flatly seated into face on (-Z)
      const zScale = sz > 0 ? depth * frontDrop : depth * 0.38
      positions.push(sx * (width * 0.5) * triWidth, sy * (height * 0.5), sz * zScale)
      uvs.push(u, 1 - v)
    }
  }
  const stride = segU + 1
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu
      const b = a + stride
      indices.push(a, b, a + 1, a + 1, b, b + 1)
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
 * Smooth 360°-rounded pear/bell doll torso, sweater, coat, skirt, or capelet geometry.
 * Eliminates flat rectangular box walls completely; produces soft tactile ACNH silhouettes
 * with clean cylindrical UVs so knit/wool/twill fabric maps tile smoothly.
 */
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
 * Plump, bulbous, rounded-toe Animal Crossing doll boot / shoe upper & matching sole.
 * Seated with bottom at y = 0 and ankle opening around y = height.
 */
export function createBootUpperGeometry(width = 0.172, height = 0.118, length = 0.245): Model.Geometry {
  const segU = 24
  const segV = 14
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV
    const theta = v * Math.PI // 0 = top, PI = bottom
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU
      const phi = u * Math.PI * 2
      const sx = Math.sin(phi) * sinT
      const sy = cosT
      const sz = Math.cos(phi) * sinT

      // Flat-ish cozy bottom resting on sole, plump bulbous toe dome toward +Z, narrower heel toward -Z
      const toeFactor = smoothstep(sz, -0.35, 0.9)
      const x = sx * (width * 0.5) * lerp(0.84, 1.08, toeFactor)
      // Gently lift the very front toe tip for cheerful chibi bounce
      const toeLift = smoothstep(sz, 0.35, 1.0) * 0.014
      // Lower half flattens slightly to sit crisply on the sole
      const yNorm = sy < 0 ? -Math.pow(-sy, 0.72) : Math.pow(sy, 0.88)
      // Ankle collar rises higher at the heel (-Z) and slopes gently down over the vamp (+Z)
      const vampSlope = sy > 0 ? lerp(1.12, 0.78, toeFactor) : 1
      const y = (yNorm * 0.5 + 0.5) * height * vampSlope + toeLift
      // Extend toe forward (+Z) more than heel (-Z)
      const z = (sz > 0 ? sz * length * 0.60 : sz * length * 0.40)

      positions.push(x, y, z)
      uvs.push(u, 1 - v)
    }
  }
  const stride = segU + 1
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu
      const b = a + stride
      indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const geo = new Model.Geometry()
    .setAttribute('position', Model.floats(positions, 3))
    .setAttribute('uv', Model.floats(uvs, 2))
    .setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Curved oval outsole matching the bulbous ACNH boot footprint. */
export function createBootSoleGeometry(width = 0.180, height = 0.026, length = 0.252): Model.Geometry {
  const segU = 24
  const rows = [
    { y: 0, scale: 0.001, v: 0 },
    { y: 0, scale: 0.94, v: 0.2 },
    { y: height * 0.3, scale: 1.0, v: 0.5 },
    { y: height * 0.85, scale: 1.0, v: 0.85 },
    { y: height, scale: 0.92, v: 0.95 },
    { y: height, scale: 0.001, v: 1 },
  ]
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const stride = segU + 1

  for (const row of rows) {
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU
      const phi = u * Math.PI * 2
      const sinA = Math.sin(phi)
      const cosA = Math.cos(phi)
      const toeFactor = smoothstep(cosA, -0.35, 0.9)
      const x = sinA * (width * 0.5) * lerp(0.84, 1.08, toeFactor) * row.scale
      const z = (cosA > 0 ? cosA * length * 0.60 : cosA * length * 0.40) * row.scale
      positions.push(x, row.y, z)
      uvs.push(u, row.v)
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
