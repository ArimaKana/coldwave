import * as Model from './model'
import { GRID_DEPTH, GRID_WIDTH, WORLD_COLUMNS, WORLD_MIN_X, WORLD_MIN_Z, WORLD_ROWS } from '../game/catalog'
import type { plotVisibility } from '../game/layout'
import { toonMaterial } from './toon'

const randomSource = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }

/** A fine, low-contrast turf grain. The lawn reads as a continuous soft surface. */
export function lawnMaterial(winter: boolean) {
  const size = 256, pixels = new Uint8Array(size * size * 4), random = randomSource(6127)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const grain = 246 + random() * 8
    const i = (y * size + x) * 4
    pixels[i] = pixels[i + 1] = pixels[i + 2] = grain; pixels[i + 3] = 255
  }
  const map = new Model.TextureSource(pixels, size, size)
  map.repeatWrap = true
  map.repeat.set(2, 2)
  map.mipmaps = true
  return toonMaterial({ color: winter ? '#d5e5ec' : '#70a15b', map })
}

function grassBladeGeometry() {
  // Slim, curved ribbons with rounded tips: meadow grass rather than triangular spikes.
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = []
  for (let row = 0; row <= 3; row++) {
    const t = row / 3, halfWidth = .028 * (1 - t * .83)
    const bend = t * t * .065
    vertices.push(-halfWidth + bend, t * .65, t * t * .025, halfWidth + bend, t * .65, t * t * .025)
    uvs.push(0, t, 1, t)
    if (row < 3) { const i = row * 2; indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2) }
  }
  const geometry = new Model.Geometry()
  geometry.setAttribute('position', Model.floats(vertices, 3))
  geometry.setAttribute('uv', Model.floats(uvs, 2))
  geometry.setIndex(indices); geometry.computeVertexNormals()
  return geometry
}

interface BloomSpec { x: number; y: number; z: number; height: number; color: string; angle: number }

function addWildflowers(root: Model.Group, blooms: BloomSpec[]) {
  if (!blooms.length) return
  const dummy = new Model.Node(), tint = new Model.Tint()
  // Every part of a flower uses the same rooted bend, so petals stay attached to stems.
  const flowerMaterial = (shade: string) => toonMaterial({ color: shade, effect: 'flower' })
  const stems = new Model.Instances(Model.cylinder(.012, .016, 1, 4, 4), flowerMaterial('#527a37'), blooms.length)
  const leaves = new Model.Instances(Model.sphere(1, 6, 4), flowerMaterial('#7ba34c'), blooms.length * 2)
  const petals = new Model.Instances(Model.sphere(1, 7, 4), flowerMaterial('#ffffff'), blooms.length * 5)
  const hearts = new Model.Instances(Model.sphere(1, 7, 4), flowerMaterial('#d6a743'), blooms.length)
  for (const [mesh, count] of [[stems, 1], [leaves, 2], [petals, 5], [hearts, 1]] as const) {
    const anchors = new Float32Array(mesh.count * 3)
    blooms.forEach((b, i) => { for (let j = 0; j < count; j++) anchors.set([b.x, b.y, b.z], (i * count + j) * 3) })
    mesh.roots = anchors
  }
  function put(mesh: Model.Instances, index: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rotation = 0) {
    dummy.position.set(x, y, z); dummy.rotation.set(0, rotation, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); mesh.setMatrixAt(index, dummy.matrix)
  }
  blooms.forEach((b, i) => {
    const y = b.y + b.height
    put(stems, i, b.x, b.y + b.height / 2, b.z, 1, b.height, 1)
    for (let j = 0; j < 2; j++) {
      const a = b.angle + j * Math.PI
      put(leaves, i * 2 + j, b.x + Math.cos(a) * .07, b.y + b.height * .4, b.z + Math.sin(a) * .07, .14, .026, .055, -a)
    }
    for (let j = 0; j < 5; j++) {
      const a = b.angle + j / 5 * Math.PI * 2
      put(petals, i * 5 + j, b.x + Math.cos(a) * .105, y, b.z + Math.sin(a) * .105, .105, .035, .065, -a)
      petals.setColorAt(i * 5 + j, tint.setHex(b.color))
    }
    put(hearts, i, b.x, y + .02, b.z, .063, .033, .063)
  })
  for (const mesh of [stems, leaves, petals, hearts]) { mesh.renderOrder = 2; mesh.receiveShadow = true; mesh.updateBounds(); root.add(mesh) }
}

export interface MeadowZone {
  x0: number
  z0: number
  w: number
  d: number
  scale?: number
  skip?: (x: number, z: number) => boolean
}

/** Populate county-town lawns with the original curved grass blades and rooted wildflowers. */
export function* buildTownMeadow(
  root: Model.Group,
  zones: readonly MeadowZone[],
  y: number,
  density: number,
  flowerSpots: readonly [number, number][] = [],
) {
  if (density > 0) {
    const geometry = grassBladeGeometry()
    const mat = toonMaterial({ doubleSided: true, effect: 'grass' })
    const cool = new Model.Tint('#5ea97a'), neutral = new Model.Tint('#7db065'), warm = new Model.Tint('#93b565'), tint = new Model.Tint()
    for (let zi = 0; zi < zones.length; zi++) {
      const zone = zones[zi]!
      const target = Math.max(1, Math.round(zone.w * zone.d * density))
      const random = randomSource((zi + 1) * 7103 + Math.round(zone.x0 * 37 + zone.z0 * 53))
      const pts: [number, number][] = []
      for (let i = 0; i < target; i++) {
        const px = zone.x0 + random() * zone.w
        const pz = zone.z0 + random() * zone.d
        if (zone.skip?.(px, pz)) continue
        pts.push([px, pz])
      }
      if (!pts.length) continue
      const grass = new Model.Instances(geometry, mat, pts.length)
      grass.colors = new Float32Array(pts.length * 3)
      const matrices = grass.matrices, colors = grass.colors
      const heightScale = zone.scale ?? 1
      root.add(grass)
      for (let i = 0; i < pts.length; i++) {
        const [px, pz] = pts[i]!
        const angle = random() * Math.PI * 2, scale = (.52 + random() * .58) * heightScale
        const cosine = Math.cos(angle) * scale, sine = Math.sin(angle) * scale, offset = i * 16
        matrices[offset] = cosine; matrices[offset + 2] = -sine
        matrices[offset + 5] = scale
        matrices[offset + 8] = sine; matrices[offset + 10] = cosine
        matrices[offset + 12] = px; matrices[offset + 13] = y; matrices[offset + 14] = pz
        const variation = random()
        const warmth = Model.clamp(.5
          + Math.sin(px * .47 + Math.sin(pz * .31) * 1.4) * .24
          + Math.sin(pz * .68 - px * .29) * .18
          + (variation - .5) * .24, 0, 1)
        if (warmth < .5) tint.lerpColors(cool, neutral, warmth * 2)
        else tint.lerpColors(neutral, warm, warmth * 2 - 1)
        tint.multiplyScalar(.86 + variation * .14).toArray(colors, i * 3)
        if ((i + 1) % 2048 === 0) yield
      }
      grass.receiveShadow = true
      grass.boundingBox = new Model.Bounds(new Model.Vector3(zone.x0 - .25, y, zone.z0 - .25), new Model.Vector3(zone.x0 + zone.w + .25, y + .7 * heightScale, zone.z0 + zone.d + .25))
      grass.boundingSphere = grass.boundingBox.sphere()
      yield
    }
  }

  const blooms: BloomSpec[] = []
  const shades = ['#fff4df', '#fff4df', '#f0d273', '#e7aebf']
  flowerSpots.forEach(([cx, cz], idx) => {
    const r = randomSource((idx + 11) * 1193 + Math.round(cx * 31 + cz * 73))
    const count = 5 + Math.floor(r() * 4), shade = shades[Math.floor(r() * shades.length)]!
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2, radius = Math.sqrt(r()) * .7
      blooms.push({ x: cx + Math.cos(a) * radius, y, z: cz + Math.sin(a) * radius, height: .48 + r() * .22, color: shade, angle: r() * Math.PI * 2 })
    }
  })
  addWildflowers(root, blooms)
}

export function* buildMeadow(root: Model.Group, visibility: ReturnType<typeof plotVisibility>, padding: number, density: number) {
  const tint = new Model.Tint()
  // Low quality skips grass geometry and materials entirely; flowers keep their wind.
  if (density > 0) {
    const left = WORLD_MIN_X * GRID_WIDTH - GRID_WIDTH / 2, back = WORLD_MIN_Z * GRID_DEPTH - GRID_DEPTH / 2
    const width = WORLD_COLUMNS * GRID_WIDTH, depth = WORLD_ROWS * GRID_DEPTH, front = back + depth, right = left + width
    const geometry = grassBladeGeometry()
    const mat = toonMaterial({ doubleSided: true, effect: 'grass' })
    const cool = new Model.Tint('#5ea97a'), neutral = new Model.Tint('#7db065'), warm = new Model.Tint('#93b565')
    const xCuts = [left - padding, ...Array.from({ length: WORLD_COLUMNS + 1 }, (_, i) => left + i * GRID_WIDTH), right + padding]
    const zCuts = [back - padding, ...Array.from({ length: WORLD_ROWS + 1 }, (_, i) => back + i * GRID_DEPTH), front + padding]
    // The same blades-per-area rule covers both the board and its grass-only border.
    // Separate batches let the camera cull off-screen patches when playing on a phone.
    for (let x = 0; x < xCuts.length - 1; x++) for (let z = 0; z < zCuts.length - 1; z++) {
      const column = Model.clamp(x, 1, WORLD_COLUMNS), row = Model.clamp(z, 1, WORLD_ROWS)
      const plot = visibility.at(WORLD_MIN_X + column - 1, WORLD_MIN_Z + row - 1)
      if (plot === 'hidden' || (plot === 'built' && x === column && z === row)) continue
      const x0 = xCuts[x]!, z0 = zCuts[z]!, w = xCuts[x + 1]! - x0, d = zCuts[z + 1]! - z0
      const count = Math.round(w * d * density), random = randomSource((x + 1) * 7103 + (z + 1) * 3517)
      const grass = new Model.Instances(geometry, mat, count)
      grass.colors = new Float32Array(count * 3)
      const matrices = grass.matrices, colors = grass.colors
      // Attach before yielding so a cancelled load can release every partial batch.
      root.add(grass)
      for (let i = 0; i < count; i++) {
        const px = x0 + random() * w, pz = z0 + random() * d
        const angle = random() * Math.PI * 2, scale = .55 + random() * .65
        const cosine = Math.cos(angle) * scale, sine = Math.sin(angle) * scale, offset = i * 16
        // Grass only rotates around Y: write the matrix directly, without
        // per-blade quaternion updates or a second per-instance bounds scan.
        matrices[offset] = cosine; matrices[offset + 2] = -sine
        matrices[offset + 5] = scale
        matrices[offset + 8] = sine; matrices[offset + 10] = cosine
        matrices[offset + 12] = px; matrices[offset + 13] = -.38; matrices[offset + 14] = pz
        const variation = random()
        // Continuous color patches cross plot boundaries, with small per-blade offsets.
        const warmth = Model.clamp(.5
          + Math.sin(px * .47 + Math.sin(pz * .31) * 1.4) * .24
          + Math.sin(pz * .68 - px * .29) * .18
          + (variation - .5) * .24, 0, 1)
        if (warmth < .5) tint.lerpColors(cool, neutral, warmth * 2)
        else tint.lerpColors(neutral, warm, warmth * 2 - 1)
        tint.multiplyScalar(.86 + variation * .14).toArray(colors, i * 3)
        if ((i + 1) % 2048 === 0) yield
      }
      grass.receiveShadow = true
      grass.boundingBox = new Model.Bounds(new Model.Vector3(x0 - .25, -.4, z0 - .25), new Model.Vector3(x0 + w + .25, .65, z0 + d + .25))
      grass.boundingSphere = grass.boundingBox.sphere()
      yield
    }
  }

  const blooms: BloomSpec[] = []
  const shades = ['#fff4df', '#fff4df', '#f0d273', '#e7aebf']
  function cluster(cx: number, y: number, cz: number, seed: number) {
    const r = randomSource(seed), count = 5 + Math.floor(r() * 4), shade = shades[Math.floor(r() * shades.length)]!
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2, radius = Math.sqrt(r()) * .65
      blooms.push({ x: cx + Math.cos(a) * radius, y, z: cz + Math.sin(a) * radius, height: .64 + r() * .28, color: shade, angle: r() * Math.PI * 2 })
    }
  }
  for (const room of visibility.clearings) {
    const seed = (room.x + 6) * 179 + (room.z + 7) * 1193, r = randomSource(seed)
    cluster(room.x * GRID_WIDTH + (r() > .5 ? 2.2 : -2.2), -.38, room.z * GRID_DEPTH + (r() > .5 ? 2.1 : -2.1), seed)
  }
  addWildflowers(root, blooms)
}
