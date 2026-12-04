import * as Model from './model'
import type { CharacterAppearance } from '../game/types'
import { headSurfacePoint, projectOnHeadFront } from './characterGeometry'

const { Vector3, clamp, lerp, smoothstep } = Model
type Point = [number, number, number]

const tint = (color: string, toward: string, amount: number) =>
  `#${new Model.Tint(color).lerp(new Model.Tint(toward), amount).getHexString()}`

interface HairShellConfig {
  frontReach: number
  sideReach: number
  backReach: number
  earArch: number
  thickness: number
  crownLift: number
  /** Sculpted longitudinal hair-clump flutes radiating naturally from crown to tips. */
  fluteFreq?: number
  fluteAmp?: number
  /** Soft crown hair parting crease (e.g., 0 = center part, -0.45 = left side part). */
  partPhi?: number
  partDepth?: number
  /** Optional flared bell bob expansion below equator. */
  bobFlare?: number
  /** Optional smooth forehead fringe profile. */
  bangsProfile?: (aNorm: number) => number
  /** Optional feathered nape tuft profile along the back hairline. */
  napeProfile?: (aNorm: number) => number
  /** Optional continuous billowing curl-wave modulation (for fluffy curly cut!). */
  curlWaves?: boolean
  /** Pull-up crown gathering factor for ponytails/buns. */
  pullTight?: boolean
}

/**
 * Full 360° volumetric Animal Crossing hair shell conformed to headSurfacePoint:
 * - Sculpted crown parting & radial hair-clump flutes break up any helmet-like glare
 * - Feathered nape & fringe profiles give natural layered silhouettes from every angle
 * - Root-to-tip UVs align cleanly with the silky combed hair texture
 */
function createHairShellGeometry(cfg: HairShellConfig, segU = 68, segV = 28): Model.Geometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const p = new Vector3()

  const totalRings = segV + 2
  const stride = segU + 1
  const fluteFreq = cfg.fluteFreq ?? 14
  const fluteAmp = cfg.fluteAmp ?? 0.0045

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU
    const phi = u * Math.PI * 2 // 0 = +Z front, PI/2 = +X right, PI = -Z back
    const aNorm = Math.atan2(Math.sin(phi), Math.cos(phi)) // -PI..PI
    const sinP = Math.sin(phi)
    const cosP = Math.cos(phi)

    const backFactor = smoothstep(-cosP, -0.15, 0.70)
    const frontFactor = smoothstep(cosP, 0.12, 0.78)
    const earProximity = Math.exp(-Math.pow((Math.abs(sinP) - 0.96) / 0.22, 2)) * smoothstep(cosP, -0.45, 0.35)

    let maxTheta = lerp(cfg.sideReach, cfg.backReach, backFactor)
    maxTheta = lerp(maxTheta, cfg.frontReach, frontFactor)
    maxTheta -= cfg.earArch * earProximity
    if (cfg.bangsProfile && cosP > 0.05) {
      maxTheta += cfg.bangsProfile(aNorm) * smoothstep(cosP, 0.08, 0.50)
    }
    if (cfg.napeProfile && backFactor > 0.15) {
      maxTheta += cfg.napeProfile(aNorm) * backFactor
    }

    let partFactor = 0
    if (cfg.partPhi !== undefined && cfg.partDepth) {
      const dPart = Math.atan2(Math.sin(phi - cfg.partPhi), Math.cos(phi - cfg.partPhi))
      partFactor = Math.exp(-Math.pow(dPart / 0.24, 2)) * cfg.partDepth
    }

    for (let iv = 0; iv <= segV + 1; iv++) {
      const isTuck = iv === segV + 1
      const v = Math.min(1, iv / segV)
      const theta = isTuck ? Math.max(0.05, maxTheta - 0.032) : v * maxTheta
      const sinT = Math.sin(theta)
      const cosT = Math.cos(theta)
      const nx = sinP * sinT
      const ny = cosT
      const nz = cosP * sinT

      headSurfacePoint(nx, ny, nz, p)

      // Smooth radial hair-clump fluting (fades cleanly at crown pole so there's zero pinch!)
      const fluteMask = smoothstep(v, 0.18, 0.55) * (isTuck ? 0.15 : 1)
      const flute =
        (Math.sin(phi * fluteFreq + v * 0.9) * 0.65 + Math.cos(phi * (fluteFreq * 1.5) - v * 0.7) * 0.35) *
        fluteAmp *
        fluteMask

      const partDip = partFactor * Math.sin(clamp(v * 2.1, 0, Math.PI)) * smoothstep(cosP, -0.35, 0.55)

      const edgeFade = isTuck ? -0.009 : 1 - 0.30 * smoothstep(v, 0.84, 1.0)
      const crownBoost = cfg.crownLift * Math.pow(Math.max(0, cosT), 1.45)
      // Keep center forehead hairline sleek so bangs blades sit flush and raid visors/goggles never clip
      const foreheadSleek = cosP > 0.25 ? lerp(1, 0.44, smoothstep(cosP, 0.25, 0.85) * smoothstep(theta, 0.42, 1.22)) : 1

      let lift = cfg.thickness * edgeFade * foreheadSleek + crownBoost + flute - partDip

      if (cfg.curlWaves && !isTuck) {
        // Lush, continuous multi-scale pillowy fluffy curl-cloud silhouette (strictly integer phi harmonics so u=0/1 seam is 100% watertight!)
        const lobeA = Math.sin(phi * 6 + theta * 4.4) * Math.cos(theta * 4.2 - phi * 3)
        const lobeB = Math.sin(phi * 10 - theta * 5.8 + 1.1) * Math.sin(theta * 5.2 + phi * 3)
        const lobeC = Math.cos(phi * 4 + theta * 2.8)
        const poleFade = smoothstep(theta, 0.28, 0.62)
        const edgeSoft = 1 - 0.32 * smoothstep(v, 0.86, 1.0)
        // Fuller fluffy waves around crown/sides/back, slightly gentler over forehead so eyes shine clearly
        const puffScale = lerp(1.08, 0.60, smoothstep(cosP, 0.32, 0.88) * smoothstep(theta, 0.52, 1.24))
        lift += (0.020 + (lobeA * 0.020 + lobeB * 0.014 + lobeC * 0.011) * poleFade) * edgeSoft * puffScale
        // Soft fluffy cheek-framing volume on the lower sides & back
        const sideCloud = smoothstep(theta, Math.PI * 0.36, Math.PI * 0.68) * (1 - smoothstep(cosP, 0.42, 0.86))
        p.x *= 1 + sideCloud * 0.095
        p.z *= 1 + sideCloud * 0.075
      }

      if (cfg.bobFlare && !isTuck) {
        // Lush, silky Animal Crossing tulip/bell bob curling softly inward toward the jawline
        const belowMid = smoothstep(theta, Math.PI * 0.34, Math.PI * 0.74)
        const curlIn = smoothstep(theta, Math.PI * 0.70, maxTheta)
        const sideWrap = 1 - smoothstep(cosP, 0.52, 0.88)
        const skirtWave = 1 + Math.sin(phi * 10 + 0.4) * 0.020 * belowMid * sideWrap
        const puff = cfg.bobFlare * belowMid * sideWrap * (1 - 0.62 * curlIn)
        p.x *= (1 + puff * 1.10) * skirtWave
        p.z *= (1 + puff * 0.85) * skirtWave
        p.y -= belowMid * sideWrap * 0.048
        if (curlIn > 0) {
          p.x *= 1 - curlIn * 0.12 * sideWrap
          p.z *= 1 - curlIn * 0.08 * sideWrap
        }
      }

      const len = Math.max(0.001, p.length())
      p.addScaledVector(p.clone().scale(1 / len), lift)

      const idx = iv * stride + iu
      positions[idx * 3] = p.x
      positions[idx * 3 + 1] = p.y
      positions[idx * 3 + 2] = p.z
      uvs[idx * 2] = u * 2.5
      uvs[idx * 2 + 1] = 1 - v * (cfg.pullTight ? 0.92 : 1.0)
    }
  }

  for (let iv = 0; iv < totalRings - 1; iv++) {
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
 * Sculpted Nintendo/ACNH flat-backed curved hair-blade ribbon!
 * Uses a strict right-handed frame (side × out = +tan) so every triangle faces OUTWARD
 * cleanly with zero backface culling: sleek flat-ish back hugging the head, softly arched
 * outer ridge, crisp wispy teardrop point, and root-to-tip combed UVs.
 */
function createHairBladeGeometry(
  points: Model.Vector3[],
  widths: number[],
  thicknesses: number[],
  outwardDirs?: Model.Vector3[],
  steps = 14,
  profileSides = 10,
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
  const sampleScalar = (arr: number[], t: number) => {
    const u = clamp(t, 0, 1) * (arr.length - 1)
    const i = Math.min(arr.length - 2, Math.floor(u))
    return lerp(arr[i]!, arr[i + 1]!, u - i)
  }
  const sampleOut = (t: number, center: Model.Vector3) => {
    if (!outwardDirs) return center.clone().normalize()
    const u = clamp(t, 0, 1) * (outwardDirs.length - 1)
    const i = Math.min(outwardDirs.length - 2, Math.floor(u))
    const s = u - i
    return outwardDirs[i]!.clone().lerp(outwardDirs[i + 1]!, s).normalize()
  }

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const sideVec = new Vector3()
  const outVec = new Vector3()
  const stride = profileSides + 1

  const pushRing = (center: Model.Vector3, side: Model.Vector3, out: Model.Vector3, w: number, th: number, vCoord: number) => {
    for (let col = 0; col <= profileSides; col++) {
      const frac = col / profileSides
      const ang = frac * Math.PI * 2
      const cosA = Math.cos(ang)
      const sinA = Math.sin(ang)
      const sx = cosA * w
      const sy = sinA >= 0 ? Math.pow(sinA, 0.85) * th : -Math.pow(-sinA, 1.35) * th * 0.45
      positions.push(
        center.x + side.x * sx + out.x * sy,
        center.y + side.y * sx + out.y * sy,
        center.z + side.z * sx + out.z * sy,
      )
      uvs.push(frac * 0.45, vCoord)
    }
  }

  const totalRings = steps + 3
  for (let row = 0; row <= steps; row++) {
    const t = row / steps
    const center = samplePos(t)
    const tan = samplePos(Math.min(1, t + 0.008)).subtract(samplePos(Math.max(0, t - 0.008))).normalize()
    const rawOut = sampleOut(t, center)
    Vector3.cross(rawOut, tan, sideVec)
    if (sideVec.lengthSquared() < 1e-6) {
      Vector3.cross(new Vector3(0, 1, 0), tan, sideVec)
    }
    sideVec.normalize()
    Vector3.cross(tan, sideVec, outVec)
    outVec.normalize()
    if (Vector3.dot(outVec, rawOut) < 0) {
      outVec.scale(-1)
      sideVec.scale(-1)
    }

    const w = sampleScalar(widths, t)
    const th = sampleScalar(thicknesses, t)

    if (row === 0) {
      const rootCap = center.clone().addScaledVector(tan, -th * 0.4)
      pushRing(rootCap, sideVec, outVec, 0.0005, 0.0005, 1)
    }
    pushRing(center, sideVec, outVec, w, th, 1 - t)
    if (row === steps) {
      const tipCap = center.clone().addScaledVector(tan, Math.max(w, th) * 0.65)
      pushRing(tipCap, sideVec, outVec, 0.0005, 0.0005, 0)
    }
  }

  for (let r = 0; r < totalRings - 1; r++) {
    for (let col = 0; col < profileSides; col++) {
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

/** Projects a sculpted hair-blade smoothly onto the forehead/face contour. */
function foreheadBlade(
  xyLiftPoints: [number, number, number][],
  widths: number[],
  thicknesses: number[],
  steps = 12,
): Model.Geometry {
  const pts: Model.Vector3[] = []
  const outs: Model.Vector3[] = []
  for (const [x, y, lift] of xyLiftPoints) {
    const p = new Vector3()
    const n = new Vector3()
    projectOnHeadFront(x, y, lift, p, n)
    pts.push(p)
    outs.push(n)
  }
  return createHairBladeGeometry(pts, widths, thicknesses, outs, steps, 10)
}

/**
 * Sculpted gently twisted/coiled Animal Crossing top-bun (chignon) with organic
 * wrapped strand flutes so it looks like wound hair rather than a plain sphere!
 */
function createTwistedBunGeometry(rx = 0.172, ry = 0.148, rz = 0.162, segU = 36, segV = 20): Model.Geometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV
    const theta = v * Math.PI
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU
      const phi = u * Math.PI * 2
      const spiral = Math.sin(phi * 8 + v * 7.5) * 0.040 + Math.cos(phi * 4 - v * 5.0) * 0.024
      const waistPinch = 1 - 0.12 * smoothstep(-cosT, 0.35, 0.95)
      const topDimple = 1 - 0.05 * Math.exp(-Math.pow(theta / 0.38, 2))
      const rMod = (1 + spiral * Math.sin(theta)) * waistPinch * topDimple

      const x = Math.sin(phi) * sinT * rx * rMod
      const y = cosT * ry * topDimple
      const z = Math.cos(phi) * sinT * rz * rMod
      positions.push(x, y, z)
      uvs.push(v * 1.4, (u + v * 0.35) * 1.6)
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
 * Sculpted soft fluted ponytail cascade strand with wispy feathered tip & natural flow.
 */
function createPonytailLock(
  points: Model.Vector3[],
  radiiX: number[],
  radiiZ: number[],
  flutes = 8,
  steps = 20,
  sides = 16,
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
      (s * s * s - 2 * s * s + s) * 0.5 * (p2[k] - p0[k]) +
      (-2 * s * s * s + 3 * s * s) * p2[k] +
      (s * s * s - s * s) * 0.5 * (p3[k] - p1[k])
    return new Vector3(c('x'), c('y'), c('z'))
  }
  const sampleVal = (arr: number[], t: number) => {
    const u = clamp(t, 0, 1) * (arr.length - 1)
    const i = Math.min(arr.length - 2, Math.floor(u))
    return lerp(arr[i]!, arr[i + 1]!, u - i)
  }

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const right = new Vector3()
  const back = new Vector3()
  const stride = sides + 1
  const totalRings = steps + 3

  const pushRing = (center: Model.Vector3, rVec: Model.Vector3, bVec: Model.Vector3, rx: number, rz: number, t: number) => {
    const fluteAmt = 0.078 * Math.sin(t * Math.PI)
    for (let col = 0; col <= sides; col++) {
      const frac = col / sides
      const ang = frac * Math.PI * 2
      const mod = 1 + Math.sin(ang * flutes + t * 2.0) * fluteAmt
      const ca = Math.cos(ang) * rx * mod
      const sa = Math.sin(ang) * rz * mod
      positions.push(center.x + rVec.x * ca + bVec.x * sa, center.y + rVec.y * ca + bVec.y * sa, center.z + rVec.z * ca + bVec.z * sa)
      uvs.push(frac * 1.4, 1 - t)
    }
  }

  for (let row = 0; row <= steps; row++) {
    const t = row / steps
    const center = samplePos(t)
    const tan = samplePos(Math.min(1, t + 0.008)).subtract(samplePos(Math.max(0, t - 0.008))).normalize()
    Vector3.cross(new Vector3(0, 0, -1), tan, right)
    if (right.lengthSquared() < 0.05) right.set(1, 0, 0)
    else right.normalize()
    Vector3.cross(tan, right, back); back.normalize()

    const rx = sampleVal(radiiX, t)
    const rz = sampleVal(radiiZ, t)
    if (row === 0) pushRing(center.clone().addScaledVector(tan, -0.02), right, back, 0.001, 0.001, 0)
    pushRing(center, right, back, rx, rz, t)
    if (row === steps) pushRing(center.clone().addScaledVector(tan, 0.035), right, back, 0.0005, 0.0005, 1)
  }

  for (let r = 0; r < totalRings - 1; r++) {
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

/** Sculpted full-coverage Animal Crossing: New Horizons hairstyles with silky strand depth & feathered blades. */
export function createHair(a: CharacterAppearance, material: (color: string) => Model.Surface) {
  const root = new Model.Group()
  root.name = 'hair'
  const style = a.hairstyle ?? 'swept'
  const scrunchieColor = tint(a.color, '#5c3f49', 0.36)
  const ribbonAccent = tint(scrunchieColor, '#fff4ea', 0.25)

  const addPart = (geometry: Model.Geometry, color = a.hair, position: Point = [0, 0, 0]) => {
    const part = new Model.Mesh(geometry, material(color))
    part.position.set(...position)
    part.castShadow = true
    part.receiveShadow = true
    part.renderOrder = 2
    root.add(part)
    return part
  }

  // Soft tapered cheek-framing sideburns tucked neatly in front of the ears
  const addSideburns = (length = 0.135, width = 0.038, curvedIn = false) => {
    for (const side of [-1, 1]) {
      const pts = [
        new Vector3(side * 0.342, 0.145, 0.072),
        new Vector3(side * 0.366, 0.045, 0.092),
        new Vector3(side * (curvedIn ? 0.346 : 0.356), 0.045 - length * 0.62, curvedIn ? 0.125 : 0.102),
        new Vector3(side * (curvedIn ? 0.312 : 0.336), 0.045 - length, curvedIn ? 0.150 : 0.114),
      ]
      addPart(createHairBladeGeometry(pts, [width, width * 0.90, width * 0.56, 0.008], [0.017, 0.015, 0.011, 0.005], undefined, 10, 8))
    }
  }

  if (style === 'swept') {
    // Classic Animal Crossing protagonist swept short cut: side-parted fluted crown, graceful diagonal swept bangs & perky twin-leaf cowlick!
    addPart(createHairShellGeometry({
      frontReach: Math.PI * 0.352,
      sideReach: Math.PI * 0.56,
      backReach: Math.PI * 0.745,
      earArch: 0.14,
      thickness: 0.032,
      crownLift: 0.030,
      fluteFreq: 14,
      fluteAmp: 0.0052,
      partPhi: -0.52,
      partDepth: 0.015,
      bangsProfile: aNorm =>
        0.068 * Math.exp(-Math.pow((aNorm - 0.24) / 0.52, 2)) +
        0.042 * Math.exp(-Math.pow((aNorm + 0.50) / 0.36, 2)),
      // Smoothly scalloped feathered nape hairline right on the shell (no pasted-on tabs!)
      napeProfile: aNorm => Math.cos((aNorm - Math.PI) * 5) * 0.045 + Math.cos((aNorm - Math.PI) * 2) * 0.024,
    }))
    addSideburns(0.13, 0.038)

    // Layered flat-backed sweeping crescent bangs radiating cleanly from the left side part!
    addPart(foreheadBlade(
      [[-0.19, 0.275, 0.009], [-0.02, 0.192, 0.013], [0.135, 0.135, 0.013], [0.245, 0.102, 0.010]],
      [0.052, 0.066, 0.048, 0.008],
      [0.012, 0.013, 0.011, 0.005],
      12,
    ))
    addPart(foreheadBlade(
      [[-0.16, 0.255, 0.010], [-0.055, 0.172, 0.013], [0.06, 0.112, 0.010]],
      [0.046, 0.054, 0.009],
      [0.012, 0.013, 0.005],
      10,
    ))
    addPart(foreheadBlade(
      [[-0.21, 0.245, 0.010], [-0.25, 0.165, 0.013], [-0.205, 0.102, 0.010]],
      [0.042, 0.046, 0.008],
      [0.012, 0.012, 0.005],
      10,
    ))

    // Iconic Animal Crossing perky sculpted twin-leaf cowlick on the crown
    addPart(createHairBladeGeometry(
      [new Vector3(-0.04, 0.370, 0.018), new Vector3(0.015, 0.438, 0.030), new Vector3(0.100, 0.448, 0.014), new Vector3(0.160, 0.412, -0.006)],
      [0.034, 0.038, 0.022, 0.005],
      [0.016, 0.016, 0.010, 0.004],
      [new Vector3(0, 1, 0.2), new Vector3(0, 1, 0.2), new Vector3(0.2, 1, 0), new Vector3(0.4, 0.9, 0)],
      10,
      8,
    ))
    addPart(createHairBladeGeometry(
      [new Vector3(-0.06, 0.368, 0.010), new Vector3(-0.105, 0.412, 0.012), new Vector3(-0.152, 0.398, 0.002)],
      [0.024, 0.022, 0.005],
      [0.012, 0.010, 0.004],
      [new Vector3(-0.2, 1, 0.1), new Vector3(-0.3, 1, 0.1), new Vector3(-0.5, 0.9, 0)],
      8,
      8,
    ))
  } else if (style === 'crop') {
    // Airy, fluffy Animal Crossing feathered boyish short crop with sleek layered V-wedge bangs & smooth scalloped nape!
    addPart(createHairShellGeometry({
      frontReach: Math.PI * 0.378,
      sideReach: Math.PI * 0.56,
      backReach: Math.PI * 0.735,
      earArch: 0.15,
      thickness: 0.028,
      crownLift: 0.028,
      fluteFreq: 16,
      fluteAmp: 0.0054,
      partPhi: 0.18,
      partDepth: 0.010,
      bangsProfile: aNorm => {
        const waves = 0.030 * Math.cos(aNorm * 6.0)
        const partGap = -0.044 * Math.exp(-Math.pow((aNorm - 0.18) / 0.085, 2))
        return 0.012 + waves + partGap
      },
      napeProfile: aNorm => Math.cos((aNorm - Math.PI) * 6) * 0.044 + Math.cos((aNorm - Math.PI) * 2) * 0.020,
    }))
    addSideburns(0.115, 0.036)

    // Sleek, outward-facing tapered leaf-wedge fringe locks (airy ACNH choppy bangs, clears raid visors!)
    const cropFeathers: [startX: number, endX: number, tipY: number, width: number][] = [
      [-0.22, -0.245, 0.112, 0.042],
      [-0.12, -0.145, 0.098, 0.048],
      [-0.01, -0.032, 0.095, 0.050],
      [0.10, 0.125, 0.100, 0.046],
      [0.21, 0.238, 0.112, 0.040],
    ]
    for (const [sx, ex, ty, w] of cropFeathers) {
      addPart(foreheadBlade(
        [[sx, 0.248, 0.008], [lerp(sx, ex, 0.55), 0.172, 0.010], [ex, ty, 0.008]],
        [w * 0.84, w, 0.007],
        [0.010, 0.011, 0.004],
        10,
      ))
    }
    // Subtle playful tousled crown tuft
    addPart(createHairBladeGeometry(
      [new Vector3(0.02, 0.365, -0.01), new Vector3(0.068, 0.414, -0.015), new Vector3(0.130, 0.398, -0.025)],
      [0.034, 0.032, 0.006],
      [0.015, 0.013, 0.004],
      [new Vector3(0.1, 1, 0), new Vector3(0.2, 1, 0), new Vector3(0.4, 0.9, 0)],
      8,
      8,
    ))
  } else if (style === 'bob') {
    // Iconic Animal Crossing silky plush tulip bob — one seamless sculpted continuous volume with airy notched bangs & crown parting!
    addPart(createHairShellGeometry({
      frontReach: Math.PI * 0.435,
      sideReach: Math.PI * 0.83,
      backReach: Math.PI * 0.84,
      earArch: 0,
      thickness: 0.038,
      crownLift: 0.030,
      fluteFreq: 18,
      fluteAmp: 0.0045,
      partPhi: 0.14,
      partDepth: 0.013,
      bobFlare: 0.150,
      bangsProfile: aNorm => {
        // Airy sculpted Animal Crossing wispy-parted curtain bangs right on the seamless bob edge (zero bump pips!)
        const partMain = -0.082 * Math.exp(-Math.pow((aNorm - 0.15) / 0.068, 2))
        const partLeft = -0.052 * Math.exp(-Math.pow((aNorm + 0.24) / 0.062, 2))
        const partRight = -0.038 * Math.exp(-Math.pow((aNorm - 0.44) / 0.062, 2))
        const cheekDrop = 0.090 * Math.exp(-Math.pow((Math.abs(aNorm) - 0.72) / 0.22, 2))
        return 0.026 + partMain + partLeft + partRight + cheekDrop
      },
      napeProfile: aNorm => Math.cos((aNorm - Math.PI) * 6) * 0.016,
    }, 76, 30))
  } else if (style === 'ponytail') {
    // High bouncy Animal Crossing ponytail: pulled-back fluted crown, graceful parted bangs, ribbon-bow scrunchie & 3-layer swishy cascade!
    addPart(createHairShellGeometry({
      frontReach: Math.PI * 0.352,
      sideReach: Math.PI * 0.57,
      backReach: Math.PI * 0.76,
      earArch: 0.15,
      thickness: 0.030,
      crownLift: 0.026,
      fluteFreq: 18,
      fluteAmp: 0.0042,
      partPhi: 0,
      partDepth: 0.014,
      pullTight: true,
      bangsProfile: aNorm => {
        const centerPart = -0.048 * Math.exp(-Math.pow(aNorm / 0.22, 2))
        const curtainSweep = 0.095 * Math.exp(-Math.pow((Math.abs(aNorm) - 0.58) / 0.32, 2))
        return centerPart + curtainSweep
      },
      napeProfile: aNorm => Math.cos((aNorm - Math.PI) * 5) * 0.032,
    }))
    addSideburns(0.155, 0.032, true)

    // Graceful outward-facing sweeping curtain bangs framing both temples!
    for (const side of [-1, 1]) {
      addPart(foreheadBlade(
        [[side * 0.012, 0.278, 0.008], [side * 0.135, 0.212, 0.013], [side * 0.252, 0.125, 0.013], [side * 0.312, 0.042, 0.009]],
        [0.036, 0.060, 0.052, 0.008],
        [0.012, 0.014, 0.012, 0.005],
        12,
      ))
      addPart(foreheadBlade(
        [[side * 0.018, 0.262, 0.009], [side * 0.092, 0.186, 0.013], [side * 0.162, 0.118, 0.009]],
        [0.026, 0.034, 0.007],
        [0.010, 0.011, 0.004],
        10,
      ))
    }

    // Raised chunky ribbon scrunchie + sculpted bow ears peeking charmingly above the crown!
    const band = addPart(Model.torus(0.088, 0.030, 10, 24), scrunchieColor, [0, 0.255, -0.275])
    band.rotation.x = Math.PI * 0.36
    for (const side of [-1, 1]) {
      const bowLoop = addPart(Model.sphere(1, 14, 10), ribbonAccent, [side * 0.072, 0.308, -0.295])
      bowLoop.scale.set(0.056, 0.036, 0.024)
      bowLoop.rotation.z = side * -0.32
      bowLoop.rotation.y = side * 0.28
    }

    // Lush 3-strand multi-layered swishy ponytail cascade!
    addPart(createPonytailLock(
      [
        new Vector3(0, 0.265, -0.275),
        new Vector3(0, 0.335, -0.375),
        new Vector3(0, 0.205, -0.468),
        new Vector3(0, -0.015, -0.472),
        new Vector3(0, -0.205, -0.435),
        new Vector3(0, -0.315, -0.475),
      ],
      [0.072, 0.122, 0.145, 0.122, 0.072, 0.014],
      [0.064, 0.100, 0.110, 0.092, 0.054, 0.012],
      8,
      20,
      16,
    ))
    // Two soft flanking outward-facing side-swish ribbons fanning gently off the main ponytail!
    for (const side of [-1, 1]) {
      addPart(createHairBladeGeometry(
        [
          new Vector3(side * 0.032, 0.275, -0.295),
          new Vector3(side * 0.098, 0.285, -0.392),
          new Vector3(side * 0.132, 0.125, -0.452),
          new Vector3(side * 0.114, -0.085, -0.435),
          new Vector3(side * 0.138, -0.220, -0.450),
        ],
        [0.034, 0.056, 0.058, 0.042, 0.008],
        [0.022, 0.026, 0.024, 0.018, 0.006],
        [new Vector3(side, 0.4, -0.6), new Vector3(side, 0.25, -0.7), new Vector3(side, 0, -0.7), new Vector3(side, -0.1, -0.7), new Vector3(side, -0.2, -0.7)],
        14,
        10,
      ))
    }
  } else if (style === 'bun') {
    // Cozy Animal Crossing twisted chignon top-bun: pulled-up fluted scalp, graceful swept bangs, spiraled bun & woven scrunchie!
    addPart(createHairShellGeometry({
      frontReach: Math.PI * 0.345,
      sideReach: Math.PI * 0.56,
      backReach: Math.PI * 0.76,
      earArch: 0.15,
      thickness: 0.030,
      crownLift: 0.026,
      fluteFreq: 18,
      fluteAmp: 0.0044,
      partPhi: -0.42,
      partDepth: 0.012,
      pullTight: true,
      bangsProfile: aNorm =>
        0.068 * Math.exp(-Math.pow((aNorm - 0.22) / 0.52, 2)) +
        0.045 * Math.exp(-Math.pow((aNorm + 0.52) / 0.36, 2)),
      napeProfile: aNorm => Math.cos((aNorm - Math.PI) * 5) * 0.032,
    }))
    addSideburns(0.145, 0.032, true)

    // Graceful outward-facing layered side-swept bangs!
    addPart(foreheadBlade(
      [[-0.17, 0.270, 0.009], [-0.02, 0.198, 0.013], [0.135, 0.142, 0.013], [0.248, 0.102, 0.009]],
      [0.050, 0.064, 0.050, 0.008],
      [0.013, 0.014, 0.011, 0.005],
      12,
    ))
    addPart(foreheadBlade(
      [[-0.19, 0.242, 0.010], [-0.255, 0.152, 0.013], [-0.295, 0.072, 0.010]],
      [0.040, 0.048, 0.008],
      [0.012, 0.013, 0.005],
      10,
    ))
    addPart(foreheadBlade(
      [[-0.12, 0.248, 0.010], [-0.04, 0.168, 0.013], [0.055, 0.116, 0.009]],
      [0.040, 0.044, 0.008],
      [0.011, 0.012, 0.004],
      10,
    ))

    // Chunky woven scrunchie + tiny ribbon bow at bun base
    const band = addPart(Model.torus(0.118, 0.030, 10, 24), scrunchieColor, [0, 0.348, -0.095])
    band.rotation.x = Math.PI * 0.44
    for (const side of [-1, 1]) {
      const bow = addPart(Model.sphere(1, 14, 10), ribbonAccent, [side * 0.072, 0.362, 0.015])
      bow.scale.set(0.046, 0.030, 0.020)
      bow.rotation.z = side * -0.28
    }

    // Lush spiraled & twisted chignon bun
    addPart(createTwistedBunGeometry(0.172, 0.150, 0.162, 36, 20), a.hair, [0, 0.445, -0.105])
    // Playful soft curled loose hair wisp peeking off the bun
    addPart(createHairBladeGeometry(
      [new Vector3(0.07, 0.515, -0.08), new Vector3(0.158, 0.548, -0.09), new Vector3(0.215, 0.505, -0.11)],
      [0.032, 0.028, 0.006],
      [0.016, 0.014, 0.005],
      [new Vector3(0.2, 1, 0), new Vector3(0.4, 0.9, 0), new Vector3(0.6, 0.8, 0)],
      8,
      8,
    ))
  } else {
    // 'curly': Lush, seamless Animal Crossing billowing wavy-curl cloud + soft forehead C-curl waves (zero marbles, zero half-buried bumps!)
    addPart(createHairShellGeometry({
      frontReach: Math.PI * 0.405,
      sideReach: Math.PI * 0.70,
      backReach: Math.PI * 0.81,
      earArch: 0.04,
      thickness: 0.052,
      crownLift: 0.056,
      fluteFreq: 12,
      fluteAmp: 0.0062,
      curlWaves: true,
      bangsProfile: aNorm => 0.046 * Math.cos(aNorm * 5.2) + 0.024 * Math.sin(aNorm * 8.5),
      napeProfile: aNorm => Math.cos((aNorm - Math.PI) * 5) * 0.050,
    }, 84, 36))

    // Soft sculpted curved C-curl locks framing the forehead cleanly above the eyebrows
    const frontCurls: [x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, w: number][] = [
      [-0.27, 0.22, -0.32, 0.135, -0.28, 0.072, 0.048],
      [-0.16, 0.26, -0.20, 0.175, -0.12, 0.125, 0.054],
      [-0.02, 0.275, -0.05, 0.188, 0.04, 0.128, 0.056],
      [0.14, 0.26, 0.19, 0.175, 0.12, 0.125, 0.052],
      [0.27, 0.22, 0.32, 0.135, 0.28, 0.072, 0.048],
    ]
    for (const [x0, y0, x1, y1, x2, y2, w] of frontCurls) {
      addPart(foreheadBlade(
        [[x0, y0, 0.014], [x1, y1, 0.020], [x2, y2, 0.015]],
        [w * 0.82, w, 0.012],
        [0.016, 0.018, 0.007],
        10,
      ))
    }
  }

  return root
}
