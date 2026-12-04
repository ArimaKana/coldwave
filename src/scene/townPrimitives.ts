import * as Model from './model'
import { box, createFoliage, createTree, cylinder, material } from './models'
import { lawnMaterial, type MeadowZone } from './vegetation'
import { createArchTexture, type ArchTextureKind } from './townTextures'

export interface Footprint2D {
  name: string
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface TownBuildContext {
  palette: TownPalette
  foliage?: ReturnType<typeof createFoliage>
  trees: Model.Group[]
  steamPuffs: { node: Model.Node; baseY: number; baseX: number; phase: number }[]
  meadowZones: MeadowZone[]
  flowerSpots: [number, number][]
  buildingFootprints: Footprint2D[]
  treePositions: { x: number; z: number; radius: number }[]
}

export interface TownPalette {
  winter: boolean
  glow: (color: string, strength: number) => Model.Surface
  gloss: (color: string, roughness?: number, metalness?: number, clearcoat?: number) => Model.Surface
  arch: (kind: ArchTextureKind, color: string, roughness?: number, metalness?: number, bumpScale?: number) => Model.Surface
  litPane: Model.Surface
  darkPane: Model.Surface
  lamp: Model.Surface
  snow: Model.Surface
  snowShade: Model.Surface
  ice: Model.Surface
  water: Model.Surface
  pondBed: Model.Surface
  concrete: Model.Surface
  sidewalk: Model.Surface
  lawn: Model.Surface
  asphalt: Model.Surface
  plinth: Model.Surface
}

export function createTownPalette(winter: boolean): TownPalette {
  const glowCache = new Map<string, Model.Surface>()
  const glossCache = new Map<string, Model.Surface>()
  const archCache = new Map<string, Model.Surface>()
  const textures = new Map<ArchTextureKind, Model.TextureSource | null>()
  const tex = (kind: ArchTextureKind) => {
    if (!textures.has(kind)) textures.set(kind, createArchTexture(kind))
    return textures.get(kind)!
  }

  const glow = (color: string, strength: number) => {
    const key = `${color}:${strength}`
    let mat = glowCache.get(key)
    if (!mat) {
      mat = new Model.Surface({ color, emissive: color, emissiveIntensity: strength, roughness: .38 })
      glowCache.set(key, mat)
    }
    return mat
  }

  const gloss = (color: string, roughness = .22, metalness = .14, clearcoat = .5) => {
    const key = `${color}:${roughness}:${metalness}:${clearcoat}`
    let mat = glossCache.get(key)
    if (!mat) {
      mat = new Model.Surface({ color, roughness, metalness, clearcoat, clearcoatRoughness: .2 })
      glossCache.set(key, mat)
    }
    return mat
  }

  const arch = (kind: ArchTextureKind, color: string, roughness = .84, metalness = .04, bumpScale = .018) => {
    const key = `${kind}:${color}:${roughness}:${metalness}:${bumpScale}`
    let mat = archCache.get(key)
    if (!mat) {
      const map = tex(kind)
      mat = new Model.Surface({
        color,
        map,
        bumpMap: map,
        bumpScale: map ? bumpScale : 0,
        roughness,
        metalness,
      })
      archCache.set(key, mat)
    }
    return mat
  }

  const snowTex = tex('snow')
  const snow = new Model.Surface({
    color: '#e5eff7',
    map: snowTex,
    bumpMap: snowTex,
    bumpScale: snowTex ? .015 : 0,
    roughness: .74,
    clearcoat: .16,
    clearcoatRoughness: .55,
  })
  const snowShade = new Model.Surface({
    color: '#c7d9e8',
    map: snowTex,
    bumpMap: snowTex,
    bumpScale: snowTex ? .012 : 0,
    roughness: .8,
  })
  const iceTex = tex('ice')
  const ice = new Model.Surface({
    color: '#cde4f2',
    map: iceTex,
    bumpMap: iceTex,
    bumpScale: iceTex ? .024 : 0,
    roughness: .13,
    metalness: .06,
    clearcoat: .78,
    clearcoatRoughness: .12,
    transparent: true,
    opacity: .88,
  })
  const water = new Model.Unlit({
    effect: 'pond',
    transparent: true,
    depthWrite: false,
    doubleSided: true,
  })
  const pondBedTex = tex('pondBed')
  const pondBed = winter
    ? new Model.Surface({ color: '#1b3142', roughness: .92 })
    : new Model.Surface({ color: '#e8f0eb', map: pondBedTex, effect: 'pondbed', roughness: .88 })

  return {
    winter,
    glow,
    gloss,
    arch,
    litPane: winter ? gloss('#2a3b4a', .18, .22, .65) : glow('#f6cf82', .82),
    darkPane: gloss(winter ? '#1d2c38' : '#4a6b7d', .14, .24, .7),
    lamp: winter ? material('#46525c') : glow('#ffd996', 1.25),
    snow,
    snowShade,
    ice,
    water,
    pondBed,
    concrete: arch('concrete', winter ? '#8998a4' : '#c9c2b3', .9, .02, .016),
    sidewalk: arch('concrete', winter ? '#bccdd9' : '#d8d1c2', .88, .02, .012),
    lawn: lawnMaterial(winter),
    asphalt: winter
      ? arch('snowRoad', '#cadbe8', .76, .02, .022)
      : arch('asphalt', '#484e54', .92, .02, .022),
    plinth: arch('concrete', winter ? '#38434e' : '#4d4137', .95, 0, .02),
  }
}

export function createTownContext(winter: boolean): TownBuildContext {
  return {
    palette: createTownPalette(winter),
    foliage: winter ? undefined : createFoliage(),
    trees: [],
    steamPuffs: [],
    meadowZones: [],
    flowerSpots: [],
    buildingFootprints: [],
    treePositions: [],
  }
}

export function meshBox(parent: Model.Node, x: number, y: number, z: number, w: number, h: number, d: number, mat: Model.Surface) {
  return box(parent, '#888888', x, y, z, w, h, d, mat)
}

export function meshCylinder(parent: Model.Node, x: number, y: number, z: number, top: number, bottom: number, height: number, segments: number, mat: Model.Surface) {
  const mesh = cylinder(parent, '#888888', x, y, z, top, bottom, height, segments)
  mesh.material = mat
  return mesh
}

export function meshSphere(parent: Model.Node, x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: Model.Surface, nx = 8, ny = 6) {
  const mesh = new Model.Mesh(Model.sphere(1, nx, ny), mat)
  mesh.position.set(x, y, z)
  mesh.scale.set(sx, sy, sz)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

export function snowCap(parent: Model.Node, x: number, y: number, z: number, w: number, d: number, p: TownPalette, h = .16) {
  if (!p.winter) return
  meshBox(parent, x, y + h / 2, z, w, h, d, p.snow)
}

export function snowDrift(parent: Model.Node, x: number, y: number, z: number, sx: number, sy: number, sz: number, p: TownPalette, rotY = 0) {
  if (!p.winter) return
  const drift = new Model.Mesh(Model.pebble(1, 1), p.snow)
  drift.position.set(x, y + sy * .3, z)
  drift.scale.set(sx, sy, sz)
  drift.rotation.y = rotY
  drift.castShadow = false
  drift.receiveShadow = true
  parent.add(drift)
}

/** Place one original broadleaf tree (green/pink in summer, snow-dusted bare branches in winter). */
export function placeTree(parent: Model.Node, ctx: TownBuildContext, x: number, y: number, z: number, height: number, kind: 'green' | 'pink', variant: number) {
  const tree = createTree(height, ctx.palette.winter, variant, kind, ctx.foliage)
  tree.position.set(x, y, z)
  tree.rotation.y = variant * 1.13
  parent.add(tree)
  ctx.trees.push(tree)
  ctx.treePositions.push({ x, z, radius: height * .35 })
  return tree
}

export function recordBuilding(ctx: TownBuildContext, name: string, cx: number, cz: number, w: number, d: number) {
  ctx.buildingFootprints.push({ name, minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 })
}

/** Organic waisted lake/pond contour: pinches gracefully at the center waist where the bridge crosses. */
function pondPoint(a: number, rx: number, rz: number, pinch: number): [number, number] {
  const ca = Math.cos(a), sa = Math.sin(a)
  // Smooth waist pinch near x = 0 (cos(a) ~ 0) so a single continuous rim forms a natural figure-8 pond.
  const waist = 1 - pinch * Math.exp(-(ca * ca) / .18)
  return [ca * rx, sa * rz * waist]
}

/** Planar or gently bowled organic water/bed/ice mesh with radial UVs matching the rim. */
export function pondDiscGeometry(rx: number, rz: number, radialSegs = 36, rings = 8, pinch = 0, bowlDepth = 0) {
  const positions: number[] = [0, -bowlDepth, 0]
  const normals: number[] = [0, 1, 0]
  const uvs: number[] = [.5, .5]
  const indices: number[] = []
  for (let r = 1; r <= rings; r++) {
    const frac = r / rings
    const y = -bowlDepth * (1 - frac * frac)
    for (let s = 0; s < radialSegs; s++) {
      const a = s / radialSegs * Math.PI * 2
      const [px, pz] = pondPoint(a, rx, rz, pinch)
      positions.push(px * frac, y, pz * frac)
      normals.push(0, 1, 0)
      uvs.push(.5 + .5 * Math.cos(a) * frac, .5 + .5 * Math.sin(a) * frac)
    }
  }
  for (let s = 0; s < radialSegs; s++) {
    const next = (s + 1) % radialSegs
    indices.push(0, 1 + next, 1 + s)
  }
  for (let r = 1; r < rings; r++) {
    const inner = 1 + (r - 1) * radialSegs
    const outer = 1 + r * radialSegs
    for (let s = 0; s < radialSegs; s++) {
      const next = (s + 1) % radialSegs
      indices.push(inner + s, inner + next, outer + s)
      indices.push(inner + next, outer + next, outer + s)
    }
  }
  const geo = new Model.Geometry()
  geo.setAttribute('position', Model.floats(positions, 3))
  geo.setAttribute('normal', Model.floats(normals, 3))
  geo.setAttribute('uv', Model.floats(uvs, 2))
  geo.setIndex(indices)
  if (bowlDepth > 0) geo.computeVertexNormals()
  return geo
}

/** Open ring stone border around a recessed pond or fountain basin. */
export function pondRimMesh(parent: Model.Node, x: number, y: number, z: number, rx: number, rz: number, thickness: number, height: number, mat: Model.Surface, segs = 36, pinch = 0) {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const addRing = (pad: number, yPos: number, v: number) => {
    const start = positions.length / 3
    for (let s = 0; s <= segs; s++) {
      const a = s / segs * Math.PI * 2
      const [px, pz] = pondPoint(a, rx + pad, rz + pad, pinch)
      positions.push(px, yPos, pz)
      uvs.push(s / segs * 4, v)
    }
    return start
  }
  const topIn = addRing(0, height, 0)
  const topOut = addRing(thickness, height, .5)
  const botOut = addRing(thickness, 0, 1)
  const botIn = addRing(0, 0, .5)
  const stitch = (a: number, b: number) => {
    for (let s = 0; s < segs; s++) {
      indices.push(a + s, a + s + 1, b + s, a + s + 1, b + s + 1, b + s)
    }
  }
  stitch(topIn, topOut)
  stitch(topOut, botOut)
  stitch(botIn, topIn)
  const geo = new Model.Geometry()
  geo.setAttribute('position', Model.floats(positions, 3))
  geo.setAttribute('uv', Model.floats(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mesh = new Model.Mesh(geo, mat)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

export function flowerBed(parent: Model.Node, x: number, y: number, z: number, w: number, d: number, p: TownPalette, seed = 0) {
  meshBox(parent, x, y + .11, z, w, .22, d, p.concrete)
  if (p.winter) {
    snowCap(parent, x, y + .22, z, w - .16, d - .16, p, .22)
    return
  }
  meshBox(parent, x, y + .22, z, w - .2, .12, d - .2, material('#4d8d46'))
  const blooms = ['#f07b92', '#f3ca5a', '#f29563', '#c88ce0']
  const cols = Math.max(2, Math.floor(w / .95))
  const rows = Math.max(1, Math.floor(d / .95))
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const bx = x - (w - .7) / 2 + (cols === 1 ? 0 : c / (cols - 1) * (w - .7))
    const bz = z - (d - .7) / 2 + (rows === 1 ? 0 : r / (rows - 1) * (d - .7))
    meshSphere(parent, bx, y + .34, bz, .2, .13, .2, material(blooms[(r * 3 + c + seed) % blooms.length]!), 6, 4)
  }
}

export function bench(parent: Model.Node, x: number, y: number, z: number, p: TownPalette, rotY = 0) {
  const group = new Model.Group()
  group.position.set(x, y, z)
  group.rotation.y = rotY
  const wood = p.arch('plaster', p.winter ? '#626366' : '#9e754d', .78, 0, .01)
  const metal = p.gloss(p.winter ? '#4c5964' : '#41494d', .42, .45, .1)
  for (const zz of [-.22, 0, .22]) meshBox(group, 0, .42, zz, 1.7, .09, .16, wood)
  meshBox(group, 0, .8, -.29, 1.7, .38, .09, wood)
  for (const xx of [-.64, .64]) {
    meshBox(group, xx, .21, 0, .08, .42, .48, metal)
    meshBox(group, xx, .62, -.32, .08, .72, .08, metal)
  }
  snowCap(group, 0, .47, 0, 1.66, .58, p, .11)
  snowCap(group, 0, .99, -.29, 1.66, .14, p, .08)
  parent.add(group)
}

export function vehicle(parent: Model.Node, x: number, y: number, z: number, p: TownPalette, kind: 'sedan' | 'bus' | 'ambulance' | 'fire', variant = 0, rotY = 0) {
  const group = new Model.Group()
  group.position.set(x, y, z)
  group.rotation.y = rotY + (p.winter ? (variant % 2 ? .12 : -.1) : 0)
  const tyre = material('#23282d')
  const glass = p.gloss(p.winter ? '#283846' : '#588296', .14, .22, .75)
  const headlight = p.winter ? material('#6f7c86') : p.glow('#fff2c4', 1.1)
  const taillight = p.winter ? material('#64494d') : p.glow('#ff5648', .9)
  const wheelAt = (wx: number, wz: number, r = .25) => {
    const w = meshCylinder(group, wx, r, wz, r, r, .14, 10, tyre)
    w.rotation.z = Math.PI / 2
  }
  if (kind === 'bus') {
    const body = p.gloss(p.winter ? '#667a8a' : '#4289b5', .34, .18, .45)
    const stripe = p.gloss(p.winter ? '#b9cad6' : '#f4efe3', .38, .08, .35)
    meshBox(group, 0, .78, 0, 1.72, 1.08, 4.2, body)
    meshBox(group, 0, 1.12, 0, 1.75, .36, 4.24, stripe)
    meshBox(group, 0, 1.05, 0, 1.76, .34, 3.6, glass)
    meshBox(group, 0, 1.05, 2.11, 1.46, .46, .04, glass)
    for (const dx of [-.56, .56]) {
      meshBox(group, dx, .48, 2.11, .26, .14, .04, headlight)
      meshBox(group, dx, .48, -2.11, .26, .14, .04, taillight)
    }
    for (const xx of [-.86, .86]) for (const zz of [-1.28, 1.28]) wheelAt(xx, zz, .3)
    snowCap(group, 0, 1.32, 0, 1.66, 4.05, p, .18)
  } else if (kind === 'ambulance') {
    const body = p.gloss(p.winter ? '#9eb0be' : '#f2f5f5', .32, .12, .5)
    const red = p.gloss(p.winter ? '#844b50' : '#d84540', .36, .12, .35)
    meshBox(group, 0, .58, -.25, 1.54, .78, 2.25, body)
    meshBox(group, 0, .44, 1.15, 1.48, .5, .72, body)
    meshBox(group, 0, .75, .96, 1.38, .34, .64, body)
    meshBox(group, 0, .58, -.25, 1.57, .14, 2.26, red)
    meshBox(group, 0, .99, -.25, .64, .05, .2, red)
    meshBox(group, 0, .99, -.25, .2, .05, .64, red)
    meshBox(group, 0, .78, 1.29, 1.24, .28, .04, glass)
    meshBox(group, 0, 1.03, .95, .62, .12, .22, p.winter ? material('#4a6275') : p.glow('#4aa8ff', 1.1))
    for (const xx of [-.78, .78]) for (const zz of [-.92, .92]) wheelAt(xx, zz, .26)
    snowCap(group, 0, .99, -.25, 1.44, 2.1, p, .15)
  } else if (kind === 'fire') {
    const red = p.gloss(p.winter ? '#82474a' : '#d83f36', .32, .18, .5)
    const metal = p.gloss(p.winter ? '#95a5b2' : '#d4dade', .32, .55, .3)
    meshBox(group, 0, .64, -.35, 1.64, .88, 2.55, red)
    meshBox(group, 0, .68, 1.25, 1.6, .94, .95, red)
    meshBox(group, 0, .86, 1.73, 1.36, .38, .04, glass)
    meshBox(group, 0, 1.16, -.32, .62, .14, 2.4, metal)
    meshBox(group, 0, 1.2, 1.24, .72, .12, .24, p.winter ? material('#66474c') : p.glow('#ff6454', 1.1))
    for (const xx of [-.84, .84]) for (const zz of [-1.1, 1.15]) wheelAt(xx, zz, .28)
    snowCap(group, 0, 1.18, -.1, 1.52, 3.1, p, .16)
  } else {
    const paint = p.gloss(
      p.winter
        ? ['#5b6a77', '#6c7782', '#646f78'][variant % 3]!
        : ['#d6674c', '#4a8ea8', '#e0b850', '#549670', '#dfd9cc'][variant % 5]!,
      .28, .22, .6,
    )
    meshBox(group, 0, .38, 0, 1.42, .42, 2.48, paint)
    meshBox(group, 0, .74, -.12, 1.18, .46, 1.3, paint)
    meshBox(group, 0, .77, .54, 1.0, .32, .04, glass)
    meshBox(group, 0, .77, -.78, 1.0, .3, .04, glass)
    for (const dx of [-.48, .48]) {
      meshBox(group, dx, .4, 1.25, .24, .12, .04, headlight)
      meshBox(group, dx, .4, -1.25, .24, .12, .04, taillight)
    }
    for (const xx of [-.72, .72]) for (const zz of [-.78, .78]) wheelAt(xx, zz, .24)
    snowCap(group, 0, .97, -.12, 1.12, 1.22, p, .14)
    snowCap(group, 0, .59, .84, 1.26, .66, p, .1)
  }
  parent.add(group)
  return group
}

export function blockBase(parent: Model.Node, cx: number, cz: number, w: number, d: number, y: number, groundMat: Model.Surface, p: TownPalette) {
  meshBox(parent, cx, y - .42, cz, w, .84, d, p.plinth)
  meshBox(parent, cx, y + .04, cz, w, .08, d, p.sidewalk)
  const curb = p.arch('concrete', p.winter ? '#9eb0be' : '#b7b0a1', .9, 0, .016)
  meshBox(parent, cx, y + .09, cz - d / 2 + .08, w, .05, .16, curb)
  meshBox(parent, cx, y + .09, cz + d / 2 - .08, w, .05, .16, curb)
  meshBox(parent, cx - w / 2 + .08, y + .09, cz, .16, .05, d, curb)
  meshBox(parent, cx + w / 2 - .08, y + .09, cz, .16, .05, d, curb)
  meshBox(parent, cx, y + .085, cz, w - 1.2, .05, d - 1.2, groundMat)
}

export function windowUnit(parent: Model.Node, x: number, y: number, z: number, pane: Model.Surface, p: TownPalette, boarded = false, w = .88, h = .76) {
  const frame = p.gloss(p.winter ? '#394651' : '#585c5e', .45, .35, .15)
  const sill = p.concrete
  meshBox(parent, x, y, z, w, h, .09, frame)
  meshBox(parent, x, y, z + .045, w - .18, h - .18, .035, pane)
  meshBox(parent, x, y, z + .075, .04, h - .14, .03, frame)
  meshBox(parent, x, y - h / 2 - .02, z + .08, w + .14, .07, .16, sill)
  meshBox(parent, x, y + h / 2 + .01, z + .06, w + .08, .05, .1, sill)
  if (boarded) {
    const board = meshBox(parent, x, y, z + .13, w + .14, .11, .05, p.arch('plaster', '#6a5847', .9, 0, .015))
    board.rotation.z = .22
  }
}

export function balconyUnit(parent: Model.Node, x: number, y: number, z: number, p: TownPalette) {
  const concrete = p.arch('concrete', p.winter ? '#7a8a97' : '#ccc5b6', .88, 0, .014)
  const rail = p.gloss(p.winter ? '#44525c' : '#5e6b6b', .4, .4, .15)
  meshBox(parent, x, y - .38, z + .38, 1.42, .12, .76, concrete)
  meshBox(parent, x, y - .07, z + .74, 1.4, .055, .055, rail)
  for (const dx of [-.62, -.22, .22, .62]) meshBox(parent, x + dx, y - .22, z + .74, .04, .32, .04, rail)
  snowCap(parent, x, y - .32, z + .4, 1.32, .62, p, .09)
}

export function solarHeater(parent: Model.Node, x: number, y: number, z: number, p: TownPalette) {
  const group = new Model.Group()
  group.position.set(x, y, z)
  const frame = p.gloss(p.winter ? '#556572' : '#7b878c', .38, .55, .2)
  const tank = p.gloss(p.winter ? '#d4e2ec' : '#f1f4f5', .25, .2, .55)
  const panel = p.gloss(p.winter ? '#354859' : '#213f5c', .14, .32, .7)
  const cyl = meshCylinder(group, 0, .54, -.26, .16, .16, 1.1, 8, tank)
  cyl.rotation.z = Math.PI / 2
  const glass = meshBox(group, 0, .28, .12, 1.05, .05, .82, panel)
  glass.rotation.x = .46
  for (const dx of [-.42, .42]) meshBox(group, dx, .26, -.24, .05, .52, .05, frame)
  snowCap(group, 0, .68, -.26, 1.04, .24, p, .08)
  parent.add(group)
}

export function apartmentBuilding(
  parent: Model.Node,
  ctx: TownBuildContext,
  name: string,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  floors: number,
  wallColor: string,
  trimColor: string,
  options: { rotY?: number; streetShops?: boolean; variant?: number; shelterUnit?: boolean } = {},
) {
  const p = ctx.palette
  const b = new Model.Group()
  b.position.set(x, y, z)
  b.rotation.y = options.rotY ?? 0
  const floorH = 1.18
  const h = floors * floorH
  const variant = options.variant ?? 0
  const wall = p.arch('plaster', wallColor, .85, .02, .016)
  const plinthBrick = p.arch('brick', p.winter ? '#5f6d78' : '#968371', .88, .02, .022)
  const trim = p.arch('concrete', trimColor, .84, .02, .012)
  const concrete = p.concrete
  const metal = p.arch('metal', p.winter ? '#53626e' : '#859094', .42, .42, .016)

  meshBox(b, 0, .12, 0, w + .5, .24, d + .55, concrete)
  meshBox(b, 0, h / 2 + .24, 0, w, h, d, wall)
  meshBox(b, 0, .52, 0, w + .1, .58, d + .1, plinthBrick)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    meshBox(b, sx * (w / 2 + .02), h / 2 + .24, sz * (d / 2 + .02), .26, h + .04, .26, trim)
  }

  for (let fl = 0; fl <= floors; fl++) {
    meshBox(b, 0, .25 + fl * floorH, d / 2 + .04, w + .12, .09, .12, trim)
    meshBox(b, w / 2 + .04, .25 + fl * floorH, 0, .12, .09, d + .12, trim)
  }

  const cols = Math.max(4, Math.floor((w - 1.2) / 1.75))
  const startFloor = options.streetShops ? 1 : 0
  if (options.streetShops) {
    const awnings = p.winter ? ['#5b7080', '#69727c', '#746c72'] : ['#42916c', '#4284b5', '#dc7542']
    const shopLights = [p.glow('#ffe19c', .92), p.glow('#c4f1e8', .82), p.glow('#ffd4a0', .92)]
    const shopCount = Math.max(3, Math.floor(w / 3))
    const segW = (w - .5) / shopCount
    for (let i = 0; i < shopCount; i++) {
      const sx = -((shopCount - 1) / 2) * segW + i * segW
      const awningMat = p.arch('roofTile', awnings[(i + variant) % awnings.length]!, .78, .05, .014)
      meshBox(b, sx, .84, d / 2 + .08, segW - .34, 1.02, .12, p.winter ? p.darkPane : shopLights[(i + variant) % shopLights.length]!)
      const awning = meshBox(b, sx, 1.44, d / 2 + .46, segW - .16, .12, .82, awningMat)
      awning.rotation.x = .24
      snowCap(b, sx, 1.52, d / 2 + .44, segW - .2, .74, p, .12)
      if (p.winter && i % 2 === 0) {
        const board = meshBox(b, sx, .85, d / 2 + .18, segW - .45, .13, .06, p.arch('plaster', '#695645', .9, 0, .015))
        board.rotation.z = .14
      }
    }
  } else {
    meshBox(b, 0, .98, d / 2 + .12, 1.05, 1.52, .18, p.gloss(p.winter ? '#445059' : '#655849', .5, .15, .1))
    meshBox(b, 0, 1.82, d / 2 + .42, 1.75, .12, .68, concrete)
    snowCap(b, 0, 1.88, d / 2 + .42, 1.65, .6, p, .1)
    meshBox(b, 0, .18, d / 2 + .65, 2.0, .24, 1.1, concrete)
    snowCap(b, 0, .3, d / 2 + .65, 1.85, .95, p, .12)
  }

  for (let fl = startFloor; fl < floors; fl++) {
    const wy = .82 + fl * floorH
    for (let c = 0; c < cols; c++) {
      const wx = -((cols - 1) / 2) * 1.72 + c * 1.72
      const isShelterWindow = !!options.shelterUnit && fl === 0 && c === cols - 1
      const lit = isShelterWindow || (!p.winter && (fl + c + variant) % 3 !== 0)
      const pane = isShelterWindow
        ? p.glow('#ffbe5c', p.winter ? 2.4 : 1.05)
        : (lit ? p.litPane : p.darkPane)
      windowUnit(b, wx, wy, d / 2 + .06, pane, p, !isShelterWindow && p.winter && (fl + c + variant) % 6 === 0)
      if (fl > 0 && (c === 1 || c === cols - 2)) balconyUnit(b, wx, wy, d / 2 + .08, p)
      if ((fl * 3 + c + variant) % 5 === 0) {
        meshBox(b, wx + .56, wy - .28, d / 2 + .22, .38, .26, .3, metal)
      }
    }
    for (let c = 0; c < 2; c++) {
      const side = new Model.Group()
      side.position.set(w / 2 + .06, 0, -.9 + c * 1.8)
      side.rotation.y = Math.PI / 2
      const lit = !p.winter && (fl + c + variant) % 2 === 0
      windowUnit(side, 0, wy, 0, lit ? p.litPane : p.darkPane, p, p.winter && fl === 1 && c === 0)
      b.add(side)
    }
  }

  meshBox(b, 0, h + .3, 0, w + .42, .22, d + .42, concrete)
  for (const zz of [-d / 2, d / 2]) meshBox(b, 0, h + .56, zz, w + .26, .4, .16, trim)
  for (const xx of [-w / 2, w / 2]) meshBox(b, xx, h + .56, 0, .16, .4, d + .26, trim)
  meshBox(b, -w * .25, h + .86, -.4, 2.0, 1.05, 1.6, wall)
  meshBox(b, -w * .25, h + 1.42, -.4, 2.2, .12, 1.8, concrete)
  snowCap(b, -w * .25, h + 1.48, -.4, 2.1, 1.7, p, .16)
  meshCylinder(b, w * .26, h + .78, -.35, .52, .52, .92, 12, metal)
  solarHeater(b, .4, h + .42, .45, p)
  if (w > 10) solarHeater(b, -1.6, h + .42, .45, p)
  snowCap(b, 0, h + .42, 0, w - .12, d - .12, p, .22)
  snowDrift(b, -w * .32, 0, d / 2 + .85, 1.3, .38, .72, p, .3)
  if (!options.shelterUnit) snowDrift(b, w * .28, 0, d / 2 + .78, 1.15, .34, .65, p, -.4)
  parent.add(b)
  recordBuilding(ctx, name, x, z, w + .8, d + 1.4)
}
