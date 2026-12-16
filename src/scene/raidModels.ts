import * as Model from './model'
import { batchStaticMeshes } from './batch'
import { roundedBoxGeometry } from './geometry'
import { createTree } from './models'
import { getCharacterRig } from './characters'
import type { RaidContainerKind, RaidRect } from '../game/raid'
import type { RaidWeapon, SurfaceLocation } from '../game/extraction'
import { EXTRACTION_POINT } from '../game/raidMaps'

export interface BeastLegRig {
  hip: Model.Group
  lower: Model.Group
  phase: number
  front: boolean
  side: number
}

export interface BeastRig {
  kind: 'wolf' | 'bear'
  motion: Model.Group
  rearPivot: Model.Group
  body: Model.Group
  head: Model.Group
  jaw: Model.Group
  ears: Model.Group[]
  legs: BeastLegRig[]
  tail: Model.Group[]
}

export interface DroneRig {
  body: Model.Group
  gimbal: Model.Group
  rotors: Model.Group[]
  scanCone: Model.Mesh
}

export interface WheelbotLegRig {
  hip: Model.Group
  knee: Model.Group
  wheel: Model.Group
  front: boolean
  side: number
}

export interface WheelbotRig {
  motion: Model.Group
  chassis: Model.Group
  turret: Model.Group
  barrels: Model.Group
  legs: WheelbotLegRig[]
}

export interface RaidPalette {
  snow: Model.Surface
  concrete: Model.Surface
  metal: Model.Surface
  darkMetal: Model.Surface
  wood: Model.Surface
  glass: Model.Surface
  ice: Model.Surface
  cloth: Model.Surface
  red: Model.Surface
  crimson: Model.Surface
  brass: Model.Surface
  gold: Model.Surface
  olive: Model.Surface
  sand: Model.Surface
  hazard: Model.Surface
  rubber: Model.Surface
  mint: Model.Surface
  glossyDark: Model.Surface
  iceCrystal: Model.Surface
  shadow: Model.Surface
  glow: (color: string, intensity?: number) => Model.Surface
  surface: (color: string, roughness?: number, metalness?: number) => Model.Surface
  unlit: (key: string, options: Model.SurfaceOptions) => Model.Surface
  dispose: () => void
}

function makeTexture(kind: 'snow' | 'concrete' | 'wood' | 'shadow') {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = kind === 'shadow' ? 128 : 256
  const ctx = canvas.getContext('2d')!
  if (kind === 'shadow') {
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62)
    grad.addColorStop(0, 'rgba(6, 14, 22, 0.56)')
    grad.addColorStop(0.55, 'rgba(6, 14, 22, 0.28)')
    grad.addColorStop(1, 'rgba(6, 14, 22, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 128, 128)
    const tex = Model.canvasTexture(canvas)
    tex.mipmaps = false
    return tex
  }
  let seed = kind.length * 7919
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  ctx.fillStyle = kind === 'snow' ? '#dce7ed' : kind === 'wood' ? '#8c6949' : '#a7aeb0'
  ctx.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 5400; i++) {
    const light = random() > .48
    ctx.fillStyle = light ? `rgba(255,255,255,${random() * .13})` : `rgba(15,25,30,${random() * .1})`
    const size = .5 + random() * 2.1
    ctx.fillRect(random() * 256, random() * 256, size, size)
  }
  if (kind === 'concrete') {
    ctx.strokeStyle = '#53626a26'; ctx.lineWidth = 1.2
    for (let i = 0; i < 16; i++) {
      ctx.beginPath()
      const x = random() * 256, y = random() * 256
      ctx.moveTo(x, y); ctx.lineTo(x + random() * 34 - 17, y + random() * 30)
      ctx.stroke()
    }
  } else if (kind === 'wood') {
    for (let i = 0; i < 95; i++) {
      ctx.strokeStyle = `rgba(52,30,17,${.05 + random() * .13})`; ctx.lineWidth = .45 + random()
      const y = random() * 256
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(70, y + random() * 8, 170, y - random() * 8, 256, y + random() * 4)
      ctx.stroke()
    }
  }
  const result = Model.canvasTexture(canvas)
  result.repeatWrap = true
  result.anisotropy = 4
  return result
}

export function createRaidPalette(): RaidPalette {
  const snowTex = makeTexture('snow')
  const concreteTex = makeTexture('concrete')
  const woodTex = makeTexture('wood')
  const shadowTex = makeTexture('shadow')
  const ownedSurfaces: Model.Surface[] = []
  const surfaceCache = new Map<string, Model.Surface>()
  const glowCache = new Map<string, Model.Surface>()
  const unlitCache = new Map<string, Model.Surface>()

  const track = <T extends Model.Surface>(s: T): T => { ownedSurfaces.push(s); return s }
  const makeSurface = (color: string, roughness = .72, metalness = 0, map?: Model.TextureSource) =>
    track(new Model.Surface({ color, roughness, metalness, map: map ?? null, bumpMap: map ?? null, bumpScale: map ? .024 : 0 }))

  const snow = makeSurface('#e1ecf1', .82, 0, snowTex)
  const concrete = makeSurface('#a4afb4', .86, 0, concreteTex)
  const metal = makeSurface('#748690', .36, .58)
  const darkMetal = makeSurface('#273842', .32, .68)
  const wood = makeSurface('#9c7751', .72, 0, woodTex)
  const glass = track(new Model.Surface({ color: '#78adc0', roughness: .14, metalness: .38, clearcoat: .78 }))
  const ice = track(new Model.Surface({ color: '#8ac2d4', roughness: .16, metalness: .16, clearcoat: .85, transparent: true, opacity: .88 }))
  const cloth = makeSurface('#dbe4e2', .95)
  const red = makeSurface('#ad4e46', .46, .22)
  const crimson = makeSurface('#cf433c', .38, .28)
  const brass = makeSurface('#cca15d', .26, .74)
  const gold = makeSurface('#e7bd65', .22, .82)
  const olive = makeSurface('#5b6d54', .68, .12)
  const sand = makeSurface('#a7997f', .92, 0, concreteTex)
  const hazard = makeSurface('#e2b84a', .5, .14)
  const rubber = makeSurface('#1f282f', .88)
  const mint = makeSurface('#deecea', .44, .1)
  const glossyDark = track(new Model.Surface({ color: '#1b1d26', roughness: .14, clearcoat: .82 }))
  const iceCrystal = track(new Model.Surface({ color: '#8de3ff', roughness: .14, metalness: .15, clearcoat: .9, emissive: '#45b8e6', emissiveIntensity: .38 }))
  const shadow = track(new Model.Unlit({ map: shadowTex, color: '#ffffff', transparent: true, opacity: .9, depthWrite: false }))

  return {
    snow, concrete, metal, darkMetal, wood, glass, ice, cloth, red, crimson, brass, gold, olive, sand, hazard, rubber, mint, glossyDark, iceCrystal, shadow,
    glow(color: string, intensity = 2) {
      const key = `${color}:${intensity}`
      let s = glowCache.get(key)
      if (!s) {
        s = track(new Model.Unlit({ color, emissive: color, emissiveIntensity: intensity, fog: true }))
        glowCache.set(key, s)
      }
      return s
    },
    surface(color: string, roughness = .74, metalness = 0) {
      const key = `${color}:${roughness}:${metalness}`
      let s = surfaceCache.get(key)
      if (!s) {
        s = makeSurface(color, roughness, metalness)
        surfaceCache.set(key, s)
      }
      return s
    },
    unlit(key: string, options: Model.SurfaceOptions) {
      let s = unlitCache.get(key)
      if (!s) {
        s = track(new Model.Unlit(options))
        unlitCache.set(key, s)
      }
      return s
    },
    dispose() {
      for (const s of ownedSurfaces) s.dispose()
      ownedSurfaces.length = 0
      surfaceCache.clear()
      glowCache.clear()
      unlitCache.clear()
      for (const tex of [snowTex, concreteTex, woodTex, shadowTex]) tex.dispose()
    },
  }
}

function mesh(parent: Model.Node, geometry: Model.Geometry, material: Model.Surface, x: number, y: number, z: number, castShadow = true) {
  const object = new Model.Mesh(geometry, material)
  object.position.set(x, y, z)
  object.castShadow = castShadow
  object.receiveShadow = true
  parent.add(object)
  return object
}
function rounded(parent: Model.Node, material: Model.Surface, x: number, y: number, z: number, w: number, h: number, d: number, radius = .04) {
  return mesh(parent, roundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 3, h / 3, d / 3)), material, x, y, z)
}
function cylinder(parent: Model.Node, material: Model.Surface, x: number, y: number, z: number, top: number, bottom: number, height: number, segments = 12) {
  return mesh(parent, Model.cylinder(top, bottom, height, segments), material, x, y, z)
}
function sphere(parent: Model.Node, material: Model.Surface, x: number, y: number, z: number, sx: number, sy: number, sz: number, detail = 2) {
  const object = mesh(parent, Model.sphere(1, detail * 8, detail * 6), material, x, y, z)
  object.scale.set(sx, sy, sz)
  return object
}
function capsule(parent: Model.Node, material: Model.Surface, x: number, y: number, z: number, radius: number, length: number) {
  return mesh(parent, Model.capsule(radius, length, 5, 12), material, x, y, z)
}
function bar(parent: Model.Node, material: Model.Surface, from: Model.Vector3, to: Model.Vector3, radius: number) {
  const direction = to.clone().subtract(from)
  const object = cylinder(parent, material, 0, 0, 0, radius, radius, direction.length(), 8)
  object.position.copyFrom(from).add(to).scale(.5)
  object.useQuaternion = true
  Model.rotateBetween(new Model.Vector3(0, 1, 0), direction.normalize(), object.orientation)
  return object
}

function building(obstacle: RaidRect, p: RaidPalette) {
  const root = new Model.Group(), { w, d, h } = obstacle
  const wall = obstacle.color ? p.surface(obstacle.color, .78) : p.concrete
  rounded(root, wall, 0, h / 2, 0, w, h, d, .06)
  rounded(root, p.darkMetal, 0, .14, 0, w + .08, .28, d + .08, .03)
  rounded(root, p.darkMetal, 0, .18, d / 2 + .02, Math.min(1.08, w * .22), .36, .06)
  rounded(root, p.glass, 0, Math.min(.95, h * .38), d / 2 + .04, Math.min(1.15, w * .24), Math.min(1.55, h * .52), .06)
  rounded(root, p.metal, 0, Math.min(1.75, h * .64), d / 2 + .18, Math.min(1.5, w * .3), .08, .36, .02)
  rounded(root, p.concrete, 0, h + .07, 0, w + .18, .18, d + .18, .03)
  rounded(root, p.snow, 0, h + .19, -.02, w + .06, .14, d + .06, .06)
  const floors = Math.max(1, Math.floor(h / 1.15)), columns = Math.max(2, Math.floor(w / 1.25))
  const warmGlass = p.glow('#f5c97a', 1.2)
  for (let floor = 0; floor < floors; floor++) for (let column = 0; column < columns; column++) {
    const x = -w / 2 + (column + .5) * w / columns, y = .68 + floor * (h - .52) / floors
    if (Math.abs(x) < .65 && floor === 0) continue
    const lit = (floor + column * 3) % 5 === 1
    rounded(root, p.darkMetal, x, y, d / 2 + .045, .64, .58, .07, .016)
    rounded(root, lit ? warmGlass : p.glass, x, y, d / 2 + .086, .5, .44, .025, .01)
    rounded(root, p.metal, x, y, d / 2 + .106, .035, .46, .025, .005)
    rounded(root, p.snow, x, y - .3, d / 2 + .09, .68, .055, .12, .02)
  }
  for (let floor = 0; floor < floors; floor++) for (let column = 0; column < Math.max(2, Math.floor(d / 1.3)); column++) {
    const z = -d / 2 + (column + .5) * d / Math.max(2, Math.floor(d / 1.3)), y = .68 + floor * (h - .52) / floors
    rounded(root, p.darkMetal, w / 2 + .035, y, z, .05, .52, .56, .012)
    rounded(root, p.glass, w / 2 + .06, y, z, .025, .42, .46, .008)
  }
  rounded(root, p.metal, w * .26, h + .38, 0, .9, .44, .74, .03)
  for (let i = 0; i < 5; i++) rounded(root, p.darkMetal, w * .26 - .32 + i * .16, h + .61, 0, .055, .03, .56, .005)
  cylinder(root, p.darkMetal, -w / 2 - .08, h * .52, -d * .25, .075, .075, h * .84, 8)
  return root
}

function crate(obstacle: RaidRect, p: RaidPalette) {
  const root = new Model.Group(), { w, d, h } = obstacle
  rounded(root, p.wood, 0, h / 2, 0, w, h, d, .03)
  for (const side of [-1, 1]) {
    for (let y = .12; y < h; y += .24) rounded(root, p.wood, 0, y, side * (d / 2 + .018), w * .94, .035, .035, .008)
    for (const x of [-w * .37, w * .37]) rounded(root, p.darkMetal, x, h / 2, side * (d / 2 + .04), .06, h * .92, .038, .008)
  }
  for (const x of [-w * .37, w * .37]) rounded(root, p.darkMetal, x, h + .016, 0, .06, .035, d * .94, .008)
  rounded(root, p.wood, 0, h * .53, d / 2 + .064, w * .62, .055, .025, .008).rotation.z = -.42
  return root
}

function shelf(obstacle: RaidRect, p: RaidPalette, index: number) {
  const root = new Model.Group(), { w, d, h } = obstacle
  for (const x of [-w / 2 + .05, w / 2 - .05]) for (const z of [-d / 2 + .05, d / 2 - .05]) rounded(root, p.darkMetal, x, h / 2, z, .075, h, .075, .012)
  const productColors = ['#b85e4c', '#68937c', '#cfa657', '#6c8dab', '#c47b8c'].map(color => p.surface(color, .6))
  for (let level = 0; level < 3; level++) {
    const y = .16 + level * (h - .16) / 2.45
    rounded(root, p.metal, 0, y, 0, w, .07, d, .015)
    const count = Math.floor(d * 2.2)
    for (let item = 0; item < count; item++) {
      const z = -d / 2 + .22 + item * (d - .38) / Math.max(1, count - 1)
      const mat = productColors[(item + level * 2 + index) % productColors.length]!
      if ((item + level) % 3) rounded(root, mat, 0, y + .18, z, w * .56, .28 + (item % 2) * .09, .18, .028)
      else cylinder(root, mat, 0, y + .19, z, .075, .085, .3, 10)
      rounded(root, p.cloth, w / 2 + .012, y + .03, z, .015, .065, .15, .003)
    }
  }
  return root
}

function bed(obstacle: RaidRect, p: RaidPalette) {
  const root = new Model.Group(), { w, d, h } = obstacle
  for (const x of [-w * .4, w * .4]) for (const z of [-d * .36, d * .36]) cylinder(root, p.metal, x, .22, z, .035, .035, .44, 8)
  rounded(root, p.metal, 0, .34, 0, w, .09, d)
  rounded(root, p.cloth, 0, h * .75, 0, w * .95, h * .4, d * .95, .09)
  const blanket = p.surface('#7198a8', .92)
  rounded(root, blanket, 0, h + .04, d * .1, w * .94, .085, d * .64, .04)
  rounded(root, p.snow, 0, h + .095, -d * .31, w * .65, .14, d * .23, .06)
  rounded(root, p.metal, 0, .72, -d / 2, w, .75, .06)
  return root
}

function firetruck(obstacle: RaidRect, p: RaidPalette) {
  const root = new Model.Group(), { w, d, h } = obstacle
  rounded(root, p.crimson, 0, .68, 0, w, .86, d, .09)
  rounded(root, p.crimson, -w * .25, 1.15, 0, w * .42, .56, d * .94, .07)
  rounded(root, p.glass, -w * .25, 1.22, d / 2 + .018, w * .31, .3, .035)
  rounded(root, p.cloth, w * .12, .72, d / 2 + .022, w * .56, .11, .03, .008)
  for (const x of [-w * .32, w * .32]) for (const z of [-d * .44, d * .44]) {
    const wheel = cylinder(root, p.rubber, x, .32, z, .25, .25, .18, 14)
    wheel.rotation.x = Math.PI / 2
    cylinder(root, p.metal, x, .32, z + Math.sign(z) * .1, .11, .11, .03, 10).rotation.x = Math.PI / 2
  }
  for (const z of [-d * .25, d * .25]) bar(root, p.metal, new Model.Vector3(-w * .05, h + .14, z), new Model.Vector3(w * .45, h + .14, z), .038)
  for (let i = 0; i < 7; i++) rounded(root, p.metal, .14 + i * w * .056, h + .14, 0, .04, .04, d * .55, .008)
  rounded(root, p.glow('#ff6054', 2.4), -w * .36, h + .22, -d * .16, .2, .12, .22, .03)
  rounded(root, p.glow('#5eb8ff', 2.2), -w * .36, h + .22, d * .16, .2, .12, .22, .03)
  rounded(root, p.snow, w * .15, h + .04, 0, w * .45, .08, d * .75, .04)
  return root
}

function abandonedCar(obstacle: RaidRect, p: RaidPalette) {
  const root = new Model.Group(), { w, d } = obstacle
  const bodyColor = p.surface(obstacle.color ?? '#587484', .45, .32)
  rounded(root, bodyColor, 0, .48, 0, w * .94, .48, d * .88, .08)
  rounded(root, bodyColor, -.08 * w, .88, 0, w * .54, .38, d * .8, .08)
  rounded(root, p.glass, -.08 * w, .88, d * .41, w * .46, .24, .04, .01)
  rounded(root, p.glass, -.08 * w, .88, -d * .41, w * .46, .24, .04, .01)
  rounded(root, p.glass, w * .2, .88, 0, .05, .24, d * .7, .01)
  rounded(root, p.snow, -.08 * w, 1.09, 0, w * .48, .08, d * .74, .04)
  rounded(root, p.snow, w * .3, .74, 0, w * .26, .06, d * .78, .03)
  for (const z of [-d * .28, d * .28]) {
    rounded(root, p.glow('#ffe1a8', 1.5), w * .48, .5, z, .04, .12, .18, .015)
    rounded(root, p.glow('#e85a50', 1.4), -w * .48, .5, z, .04, .12, .18, .015)
  }
  for (const x of [-w * .3, w * .3]) for (const z of [-d * .44, d * .44]) {
    const wheel = cylinder(root, p.rubber, x, .22, z, .22, .22, .14, 14)
    wheel.rotation.x = Math.PI / 2
    cylinder(root, p.metal, x, .22, z + Math.sign(z) * .075, .1, .1, .025, 10).rotation.x = Math.PI / 2
  }
  return root
}

function jerseyBarrier(obstacle: RaidRect, p: RaidPalette) {
  const root = new Model.Group(), { w, d, h } = obstacle
  rounded(root, p.concrete, 0, .18, 0, w, .36, d, .04)
  rounded(root, p.concrete, 0, h * .56, 0, w * .96, h * .68, d * .62, .05)
  const count = Math.max(3, Math.floor(w / .42))
  for (let i = 0; i < count; i++) {
    const x = -w * .44 + (i + .5) * (w * .88) / count
    rounded(root, i % 2 === 0 ? p.hazard : p.rubber, x, h * .76, d * .32, (w * .86) / count, .14, .035, .006)
    rounded(root, i % 2 === 0 ? p.hazard : p.rubber, x, h * .76, -d * .32, (w * .86) / count, .14, .035, .006)
  }
  rounded(root, p.snow, 0, h * .95, 0, w * .9, .08, d * .5, .04)
  return root
}

function sandbagWall(obstacle: RaidRect, p: RaidPalette) {
  const root = new Model.Group(), { w, d, h } = obstacle
  const cols = Math.max(3, Math.floor(w / .56))
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < cols; col++) {
      const stagger = (row % 2) * .16 - .08
      const x = -w * .42 + (col + .5) * (w * .84) / cols + stagger * .5
      const y = .14 + row * (h * .28)
      const bag = sphere(root, row === 2 && col % 2 === 0 ? p.snow : p.sand, x, y, (row % 2 - .5) * .06, (w / cols) * .54, .16, d * .42, 1)
      bag.rotation.y = (col - cols / 2) * .05
    }
  }
  return root
}

const sharedGeometries = {
  crateGlow: Model.torus(.52, .022, 6, 24),
  crateBeaconRare: Model.cylinder(.04, .34, 2.4, 14, 1, true),
  crateBeaconStd: Model.cylinder(.04, .34, 1.45, 14, 1, true),
  barrelRing: Model.torus(.4, .018, 6, 20),
  shadowPlane: Model.plane(1, 1),
  markerRings: new Map<string, Model.Geometry>(),
}
function markerRingGeometry(radius: number, elite: boolean) {
  const key = `${radius.toFixed(2)}:${elite ? 1 : 0}`
  let g = sharedGeometries.markerRings.get(key)
  if (!g) {
    g = Model.torus(radius, elite ? .034 : .022, 6, 24)
    sharedGeometries.markerRings.set(key, g)
  }
  return g
}

function streetLamp(obstacle: RaidRect, p: RaidPalette) {
  const root = new Model.Group(), { h } = obstacle
  cylinder(root, p.darkMetal, 0, .18, 0, .14, .22, .36, 10)
  cylinder(root, p.metal, 0, h * .5, 0, .055, .08, h, 10)
  bar(root, p.metal, new Model.Vector3(0, h - .15, 0), new Model.Vector3(.72, h + .1, 0), .04)
  rounded(root, p.darkMetal, .78, h + .08, 0, .38, .12, .22, .03)
  rounded(root, p.glow('#ffe6ab', 2.4), .78, h + .02, 0, .39, .08, .24, .02)
  for (const y of [.44, .61]) cylinder(root, p.hazard, 0, y, 0, .085, .085, .08, 10)
  return root
}

function obstacleModel(obstacle: RaidRect, p: RaidPalette, index: number) {
  if (obstacle.kind === 'building') return building(obstacle, p)
  if (obstacle.kind === 'crate') return crate(obstacle, p)
  if (obstacle.kind === 'shelf') return shelf(obstacle, p, index)
  if (obstacle.kind === 'bed') return bed(obstacle, p)
  if (obstacle.kind === 'firetruck') return firetruck(obstacle, p)
  if (obstacle.kind === 'car') return abandonedCar(obstacle, p)
  if (obstacle.kind === 'barrier') return jerseyBarrier(obstacle, p)
  if (obstacle.kind === 'sandbag') return sandbagWall(obstacle, p)
  if (obstacle.kind === 'lamp') return streetLamp(obstacle, p)
  if (obstacle.kind === 'tree') return createTree(obstacle.h, true, index)
  const root = new Model.Group(), { w, d, h } = obstacle
  if (obstacle.kind === 'tower') {
    for (let i = 0; i < 10; i++) {
      const angle = i / 10 * Math.PI * 2
      bar(root, p.metal, new Model.Vector3(Math.cos(angle) * w * .38, 0, Math.sin(angle) * d * .38), new Model.Vector3(Math.cos(angle) * w * .3, .95, Math.sin(angle) * d * .3), .07)
    }
    cylinder(root, p.concrete, 0, h / 2 + .4, 0, w * .32, w * .5, h, 24)
    cylinder(root, p.darkMetal, 0, h + .43, 0, w * .3, w * .3, .1, 24)
    for (const y of [1, h * .55, h]) cylinder(root, p.hazard, 0, y + .4, 0, w * .37, w * .37, .075, 24)
  } else if (obstacle.kind === 'pond') {
    const ice = cylinder(root, p.ice, 0, .025, 0, 1, 1, .05, 40)
    ice.scale.set(w / 2, 1, d / 2)
    for (let i = 0; i < 19; i++) {
      const jitter = Math.sin(i * 7.3) * .12
      const angle = i / 19 * Math.PI * 2 + jitter
      const radMul = .47 + Math.cos(i * 4.1) * .035
      const sx = .2 + Math.abs(Math.sin(i * 3.7)) * .22
      const sy = .1 + Math.abs(Math.cos(i * 5.3)) * .12
      const sz = .18 + Math.abs(Math.sin(i * 2.9)) * .18
      sphere(root, i % 3 === 0 ? p.snow : p.concrete, Math.cos(angle) * w * radMul, sy * .75, Math.sin(angle) * d * radMul, sx, sy, sz, 1)
    }
    for (let i = 0; i < 6; i++) bar(root, p.snow, new Model.Vector3(-w * .28 + i * .3, .065, -.42), new Model.Vector3(-w * .1 + i * .44, .065, .52), .009)
  } else if (obstacle.kind === 'court') {
    rounded(root, p.surface('#88746a', .85), 0, .025, 0, w, .05, d, .01)
    for (const x of [-w / 2, 0, w / 2]) rounded(root, p.cloth, x, .06, 0, .035, .02, d * .9, .002)
    for (const z of [-d / 2, d / 2]) rounded(root, p.cloth, 0, .06, z, w * .95, .02, .035, .002)
  } else if (obstacle.kind === 'gazebo') {
    for (const x of [-w * .38, w * .38]) for (const z of [-d * .38, d * .38]) rounded(root, p.wood, x, h * .43, z, .14, h * .86, .14)
    const roof = cylinder(root, p.red, 0, h, 0, .1, w * .74, .72, 4)
    roof.rotation.y = Math.PI / 4; roof.scale.z = d / w
    const roofSnow = cylinder(root, p.snow, 0, h + .08, 0, .08, w * .68, .6, 4)
    roofSnow.rotation.y = Math.PI / 4; roofSnow.scale.z = d / w
    rounded(root, p.wood, 0, .35, 0, w * .75, .12, d * .4)
  } else if (obstacle.kind === 'pipe') {
    const pipe = cylinder(root, p.brass, 0, h * .55, 0, .23, .23, d, 14)
    pipe.rotation.x = Math.PI / 2
    for (const z of [-d * .35, 0, d * .35]) cylinder(root, p.darkMetal, 0, h * .55, z, .3, .3, .11, 14).rotation.x = Math.PI / 2
    for (const z of [-d * .35, d * .35]) rounded(root, p.metal, 0, h * .24, z, .52, h * .48, .26)
  } else if (obstacle.kind === 'generator') {
    rounded(root, p.metal, 0, h * .42, 0, w, h * .72, d, .08)
    cylinder(root, p.brass, -w * .22, h * .84, 0, .32, .32, .48, 16)
    mesh(root, Model.torus(.35, .05, 6, 20), p.darkMetal, w * .3, h * .65, d / 2 + .06)
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2
      bar(root, p.darkMetal, new Model.Vector3(w * .3, h * .65, d / 2 + .06), new Model.Vector3(w * .3 + Math.cos(a) * .33, h * .65 + Math.sin(a) * .33, d / 2 + .06), .025)
    }
    rounded(root, p.glow('#7cf2b4', 1.8), -w * .02, h * .85, d / 2 + .07, .24, .16, .04, .01)
  } else if (obstacle.kind === 'container') {
    rounded(root, obstacle.color ? p.surface(obstacle.color, .52, .26) : p.metal, 0, h / 2, 0, w, h, d, .035)
    for (let x = -w / 2 + .16; x < w / 2; x += .28) rounded(root, p.darkMetal, x, h / 2, d / 2 + .025, .045, h * .9, .04, .008)
    for (const x of [-w * .25, w * .25]) rounded(root, p.brass, x, h * .5, d / 2 + .07, .045, h * .72, .04, .008)
    rounded(root, p.snow, 0, h + .04, 0, w * .95, .09, d * .94, .04)
  } else if (obstacle.kind === 'locker' || obstacle.kind === 'cabinet') {
    rounded(root, p.metal, 0, h / 2, 0, w, h, d, .035)
    const count = Math.max(2, Math.floor(w / .65))
    for (let i = 0; i < count; i++) {
      const x = -w / 2 + (i + .5) * w / count
      rounded(root, p.darkMetal, x, h * .52, d / 2 + .025, w / count - .06, h * .88, .035, .012)
      rounded(root, p.brass, x + w / count * .28, h * .52, d / 2 + .06, .025, .18, .035, .005)
      for (let vent = 0; vent < 3; vent++) rounded(root, p.metal, x, h * .78 + vent * .07, d / 2 + .05, w / count * .55, .018, .02, .003)
    }
  } else if (obstacle.kind === 'checkout') {
    rounded(root, p.concrete, 0, h / 2, 0, w, h, d, .045)
    rounded(root, p.rubber, 0, h + .025, 0, w * .7, .06, d * .75)
    rounded(root, p.darkMetal, w * .33, h + .22, 0, .38, .4, .35)
    rounded(root, p.glow('#80e0c4', 1.8), w * .33, h + .28, d * .18, .28, .2, .025)
  } else if (obstacle.kind === 'desk') {
    rounded(root, p.wood, 0, h, 0, w, .1, d, .025)
    for (const x of [-w * .38, w * .38]) for (const z of [-d * .32, d * .32]) rounded(root, p.metal, x, h / 2, z, .045, h, .045, .008)
    rounded(root, p.cloth, -.15, h + .065, 0, .35, .025, .28, .008).rotation.y = .12
    rounded(root, p.red, .19, h + .055, .08, .22, .06, .3, .008)
  } else if (obstacle.kind === 'bench') {
    for (let i = 0; i < 4; i++) rounded(root, p.wood, 0, h * .65, -d / 2 + (i + .5) * d / 4, w, .09, d / 4 - .035, .015)
    for (const x of [-w * .35, w * .35]) rounded(root, p.darkMetal, x, h * .3, 0, .08, h * .6, d * .7, .015)
  } else if (obstacle.kind === 'wall') {
    const wallMat = obstacle.color ? p.surface(obstacle.color, .82) : p.concrete
    rounded(root, wallMat, 0, h / 2, 0, w, h, d, .03)
    rounded(root, p.darkMetal, 0, .1, 0, w + .04, .2, d + .04, .015)
    rounded(root, p.snow, 0, h + .05, 0, w + .06, .11, d + .06, .035)
    const span = Math.max(w, d)
    const alongX = w >= d
    const posts = Math.max(2, Math.floor(span / 2.8) + 1)
    for (let i = 0; i < posts; i++) {
      const t = posts === 1 ? 0 : -span / 2 + .22 + i * (span - .44) / (posts - 1)
      if (alongX) rounded(root, p.darkMetal, t, h * .5, 0, .14, h * .96, d + .08, .02)
      else rounded(root, p.darkMetal, 0, h * .5, t, w + .08, h * .96, .14, .02)
    }
  } else if (obstacle.kind === 'ruin' || obstacle.kind === 'cliff') {
    const baseMat = obstacle.color ? p.surface(obstacle.color, .88) : p.concrete
    rounded(root, baseMat, 0, h * .46, 0, w, h * .92, d, .12)
    rounded(root, p.darkMetal, 0, .15, 0, w + .06, .3, d + .06, .04)
    rounded(root, p.snow, 0, h * .94, 0, w * .98, .22, d * .98, .09)
    if (obstacle.kind === 'cliff') {
      const mounds = Math.max(2, Math.min(5, Math.floor((w + d) / 5)))
      for (let i = 0; i < mounds; i++) {
        const fx = -w * .34 + (i / Math.max(1, mounds - 1)) * w * .68
        const fz = ((i % 2) * 2 - 1) * d * .18
        sphere(root, i % 2 === 0 ? p.snow : baseMat, fx, h * .98, fz, Math.min(w * .36, 2.2), .45 + (i % 3) * .16, Math.min(d * .36, 2.0), 1)
      }
    } else {
      // Stepped architectural roof massing on carved-out perimeter structures
      rounded(root, p.concrete, -w * .14, h + .22, -d * .1, w * .48, .36, d * .52, .05)
      rounded(root, p.snow, -w * .14, h + .42, -d * .1, w * .44, .12, d * .48, .05)
    }
  } else if (obstacle.kind === 'fence') {
    const span = Math.max(w, d)
    const alongX = w >= d
    const posts = Math.max(2, Math.floor(span / 2.2) + 1)
    for (let i = 0; i < posts; i++) {
      const t = -span / 2 + .12 + i * (span - .24) / Math.max(1, posts - 1)
      if (alongX) cylinder(root, p.darkMetal, t, h * .5, 0, .04, .05, h, 8)
      else cylinder(root, p.darkMetal, 0, h * .5, t, .04, .05, h, 8)
    }
    for (const y of [.22, h * .55, h - .08]) {
      if (alongX) rounded(root, p.metal, 0, y, 0, span, .05, .05, .01)
      else rounded(root, p.metal, 0, y, 0, .05, .05, span, .01)
    }
    const meshMat = p.unlit('fence-mesh', { color: '#9ab4c2', transparent: true, opacity: .24, depthWrite: false, doubleSided: true })
    const panel = new Model.Mesh(Model.box(alongX ? span - .1 : .03, h * .76, alongX ? .03 : span - .1), meshMat)
    panel.position.set(0, h * .54, 0)
    panel.castShadow = false
    panel.receiveShadow = false
    root.add(panel)
  } else if (obstacle.kind === 'pillar') {
    const colMat = obstacle.color ? p.surface(obstacle.color, .76) : p.concrete
    rounded(root, colMat, 0, h / 2, 0, w, h, d, .06)
    rounded(root, p.hazard, 0, .28, 0, w + .04, .18, d + .04, .02)
    rounded(root, p.darkMetal, 0, .1, 0, w + .08, .2, d + .08, .02)
    rounded(root, p.snow, 0, h + .04, 0, w + .04, .1, d + .04, .03)
  } else if (obstacle.kind === 'fridge') {
    const bodyMat = obstacle.color ? p.surface(obstacle.color, .45, .28) : p.metal
    rounded(root, bodyMat, 0, h / 2, 0, w, h, d, .04)
    rounded(root, p.glass, w / 2 + .02, h * .52, 0, .04, h * .72, d * .88, .01)
    rounded(root, p.glass, -w / 2 - .02, h * .52, 0, .04, h * .72, d * .88, .01)
    rounded(root, p.glow('#9ee8f5', 1.25), 0, h * .86, 0, w + .06, .06, d * .9, .01)
    rounded(root, p.darkMetal, 0, h + .04, 0, w * .92, .08, d * .92, .02)
  } else if (obstacle.kind === 'booth') {
    const wallMat = obstacle.color ? p.surface(obstacle.color, .74) : p.metal
    rounded(root, wallMat, 0, h * .28, 0, w, h * .56, d, .05)
    rounded(root, p.glass, 0, h * .72, 0, w * .92, h * .34, d * .92, .03)
    for (const sx of [-w * .45, w * .45]) for (const sz of [-d * .45, d * .45]) {
      rounded(root, p.darkMetal, sx, h * .5, sz, .08, h, .08, .015)
    }
    rounded(root, p.darkMetal, 0, h + .05, 0, w + .24, .12, d + .24, .03)
    rounded(root, p.snow, 0, h + .14, 0, w + .14, .1, d + .14, .05)
  } else if (obstacle.kind === 'hedge') {
    const foliage = obstacle.color ? p.surface(obstacle.color, .92) : p.olive
    rounded(root, foliage, 0, h * .46, 0, w, h * .92, d, .18)
    rounded(root, p.snow, 0, h * .92, 0, w * .92, .16, d * .92, .09)
  } else return crate(obstacle, p)
  return root
}

export function createObstacleModel(obstacle: RaidRect, palette: RaidPalette, index: number) {
  const root = obstacleModel(obstacle, palette, index)
  root.position.set(obstacle.x, 0, obstacle.z)
  root.userData.kind = obstacle.kind
  return root
}

export function createArenaPerimeter(location: SurfaceLocation, p: RaidPalette, size: number) {
  const root = new Model.Group()
  const accent = p.surface(location.palette.accent, .62, .15)
  const edges = [.18, size - .18]
  const posts = Math.round(size / 3)
  // The evacuation line runs outside the playable fence, behind the pad.
  for (const sign of [-1, 1]) {
    const z = EXTRACTION_POINT.z + sign * 4
    cylinder(root, p.darkMetal, -.8, 1.6, z, .09, .16, 3.2)
    rounded(root, p.metal, -.8, 3, z, 1.18, .11, .14)
    for (const y of [.82, 1.1, 1.38]) cylinder(root, p.hazard, -.8, y, z, .16, .16, .12)
    cylinder(root, p.glow('#ffb860'), -.8, 3.28, z, .08, .12, .18)
  }
  for (const x of [-1.24, -.36]) {
    const cable = (t: number) => new Model.Vector3(x, 3 - .78 * (1 - t * t), EXTRACTION_POINT.z + t * 4)
    for (let i = -5; i < 5; i++) {
      bar(root, p.rubber, cable(i / 5), cable((i + 1) / 5), .019)
      if (x > -1 && i % 2 === 0) {
        const point = cable(i / 5)
        cylinder(root, p.glow('#ffda94'), x, point.y - .06, point.z, .045, .07, .13)
      }
    }
  }
  for (let i = 0; i < posts; i++) {
    const along = (i + .5) * size / posts
    for (const z of edges) {
      cylinder(root, p.darkMetal, along, .52, z, .04, .055, 1.04, 8)
      rounded(root, i % 2 === 0 ? p.hazard : accent, along, 1.05, z, .16, .08, .16, .02)
    }
    for (const x of edges) {
      cylinder(root, p.darkMetal, x, .52, along, .04, .055, 1.04, 8)
      rounded(root, i % 2 === 1 ? p.hazard : accent, x, 1.05, along, .16, .08, .16, .02)
    }
  }
  for (const edge of edges) {
    for (const y of [.34, .68]) {
      rounded(root, p.metal, size / 2, y, edge, size - .6, .06, .06, .01)
      rounded(root, p.metal, edge, y, size / 2, .06, .06, size - .6, .01)
    }
  }
  for (let i = 0; i < Math.floor(size / 2.15); i++) {
    const a = 1.2 + i * 2.15 + Math.sin(i * 3.7) * .35
    const rx = 1.3 + (i % 3) * .55
    const ry = .18 + ((i * 7) % 5) * .06
    const rz = .7 + ((i * 3) % 4) * .18
    sphere(root, p.snow, a, ry * .3, -.58 - (i % 2) * .18, rx, ry, rz, 1)
    sphere(root, p.snow, a, ry * .3, size + .58 + ((i + 1) % 2) * .18, rx * .95, ry * 1.05, rz, 1)
    sphere(root, p.snow, -.58 - ((i + 1) % 2) * .18, ry * .3, a, rz, ry * .95, rx, 1)
    sphere(root, p.snow, size + .58 + (i % 2) * .18, ry * .3, a, rz, ry, rx * .95, 1)
  }
  return root
}

/** Tiered Duckov-style loot containers: supply crate, medical hardcase, military ammo box, golden safe. */
export function createLootCrate(kind: RaidContainerKind, rare: boolean, p: RaidPalette) {
  const root = new Model.Group()
  const lid = new Model.Group()
  lid.position.set(0, .54, -.33)

  let glowColor = '#93dfd2'
  if (kind === 'safe' || rare) {
    glowColor = '#ffd46b'
    rounded(root, p.darkMetal, 0, .28, 0, .82, .56, .68, .04)
    for (const x of [-.38, .38]) rounded(root, p.gold, x, .28, 0, .06, .58, .7, .015)
    const dial = cylinder(root, p.gold, 0, .28, .35, .11, .11, .05, 14)
    dial.rotation.x = Math.PI / 2
    rounded(root, p.glow('#ffd46b', 1.8), 0, .44, .35, .26, .045, .03, .01)
    rounded(lid, p.darkMetal, 0, 0, .33, .84, .1, .7, .03)
    rounded(lid, p.gold, 0, .055, .33, .62, .03, .5, .01)
  } else if (kind === 'medical') {
    glowColor = '#7cf0b5'
    rounded(root, p.mint, 0, .25, 0, .76, .5, .58, .05)
    rounded(root, p.crimson, 0, .25, .3, .26, .08, .03, .01)
    rounded(root, p.crimson, 0, .25, .3, .08, .26, .03, .01)
    for (const x of [-.26, .26]) rounded(root, p.metal, x, .28, .3, .06, .16, .04, .01)
    rounded(lid, p.mint, 0, -.02, .29, .78, .09, .6, .04)
    rounded(lid, p.crimson, 0, .035, .29, .24, .025, .08, .006)
    rounded(lid, p.crimson, 0, .035, .29, .08, .025, .24, .006)
  } else if (kind === 'military') {
    glowColor = '#f4b566'
    rounded(root, p.olive, 0, .26, 0, .86, .52, .62, .035)
    for (const x of [-.34, 0, .34]) rounded(root, p.darkMetal, x, .26, .32, .055, .48, .035, .008)
    rounded(root, p.hazard, 0, .26, .325, .52, .08, .025, .006)
    rounded(lid, p.olive, 0, -.01, .31, .88, .1, .64, .03)
    for (const x of [-.28, .28]) rounded(lid, p.brass, x, .05, .31, .07, .04, .6, .01)
  } else {
    const body = crate({ x: 0, z: 0, w: .78, d: .64, h: .5, kind: 'crate' }, p)
    root.add(body)
    rounded(lid, p.wood, 0, -.01, .32, .8, .085, .66, .022)
    for (const x of [-.26, .26]) rounded(lid, p.darkMetal, x, .045, .32, .055, .035, .64, .008)
    rounded(lid, p.brass, 0, -.02, .65, .14, .08, .035, .01)
  }
  batchStaticMeshes(root)
  batchStaticMeshes(lid)
  root.add(lid)

  const isRare = kind === 'safe' || rare
  const glow = new Model.Mesh(
    sharedGeometries.crateGlow,
    p.unlit(`crate-glow:${glowColor}`, { color: glowColor, transparent: true, opacity: .82, depthWrite: false, additive: true }),
  )
  glow.rotation.x = Math.PI / 2; glow.position.y = .04
  root.add(glow)

  const beaconHeight = isRare ? 2.4 : 1.45
  const beacon = new Model.Mesh(
    isRare ? sharedGeometries.crateBeaconRare : sharedGeometries.crateBeaconStd,
    p.unlit(`crate-beacon:${glowColor}:${isRare ? 1 : 0}`, { color: glowColor, transparent: true, opacity: isRare ? .18 : .1, depthWrite: false, additive: true, doubleSided: true }),
  )
  beacon.position.y = beaconHeight / 2 + .2
  root.add(beacon)

  root.userData.lid = lid
  root.userData.glow = glow
  root.userData.beacon = beacon
  return root
}

/** Interactive explosive red fuel barrel with yellow hazard band & warning glint. */
export function createExplosiveBarrel(p: RaidPalette) {
  const root = new Model.Group()
  cylinder(root, p.crimson, 0, .44, 0, .31, .31, .86, 14)
  for (const y of [.08, .3, .58, .82]) cylinder(root, p.darkMetal, 0, y, 0, .33, .33, .055, 14)
  cylinder(root, p.hazard, 0, .44, 0, .322, .322, .16, 14)
  cylinder(root, p.metal, .11, .89, .06, .045, .045, .06, 10)
  cylinder(root, p.metal, -.12, .885, -.05, .028, .028, .05, 8)
  batchStaticMeshes(root, false)
  const ring = new Model.Mesh(
    sharedGeometries.barrelRing,
    p.unlit('barrel-ring', { color: '#ff7b4a', transparent: true, opacity: .42, depthWrite: false, additive: true }),
  )
  ring.rotation.x = Math.PI / 2
  ring.position.y = .03
  root.add(ring)
  root.userData.ring = ring
  return root
}

// Join eight-sided cross sections into a tapered solid along local Z.
function facetedBody(root: Model.Group, material: Model.Surface, sections: [z: number, bottom: number, top: number, halfWidth: number][]) {
  const geometry = Model.cylinder(1, 1, 1, 8, sections.length - 1, false, Math.PI / 8)
  const positions = geometry.getAttribute('position')
  for (let i = 0; i < positions.count; i++) {
    const station = Math.round((positions.getY(i) + .5) * (sections.length - 1))
    const [z, bottom, top, halfWidth] = sections[station]
    const y = (top + bottom) / 2 - positions.getZ(i) * (top - bottom) / 2
    positions.setXYZ(i, positions.getX(i) * halfWidth, y, z)
  }
  geometry.computeVertexNormals()
  return mesh(root, geometry, material, 0, 0, 0)
}

function barrelSection(root: Model.Group, material: Model.Surface, y: number, z: number, radius: number, length: number, frontRadius = radius) {
  const part = cylinder(root, material, 0, y, z, frontRadius, radius, length)
  part.rotation.x = Math.PI / 2
}

function triggerGuard(root: Model.Group, material: Model.Surface, back: number, front: number, top: number, bottom: number) {
  const curve = [
    new Model.Vector3(0, top, back), new Model.Vector3(0, bottom, back),
    new Model.Vector3(0, bottom, front - .015), new Model.Vector3(0, bottom + .012, front),
    new Model.Vector3(0, top, front + .012),
  ]
  mesh(root, Model.tube(curve, 12, .009, 6), material, 0, 0, 0)
  const middle = (back + front) / 2
  const trigger = [
    new Model.Vector3(0, top, middle), new Model.Vector3(0, (top + bottom) / 2, middle + .004),
    new Model.Vector3(0, bottom + .018, middle - .009),
  ]
  mesh(root, Model.tube(trigger, 5, .006, 6), material, 0, 0, 0)
}

/** The in-hand models also supply the shop and loadout portraits. All face local +Z. */
export function createWeapon(kind: RaidWeapon, p: RaidPalette) {
  const root = new Model.Group()
  if (kind === 'unarmed') return root
  if (kind === 'axe') {
    facetedBody(root, p.wood, [
      [-.23, -.042, .035, .039], [-.16, -.03, .025, .032], [.08, -.024, .028, .029],
      [.31, -.012, .043, .032], [.50, -.03, .035, .04],
    ])
    barrelSection(root, p.rubber, -.003, -.13, .038, .2)
    for (const z of [-.20, -.15, -.10, -.05]) barrelSection(root, p.crimson, -.003, z, .039, .018)
    barrelSection(root, p.brass, .004, .40, .044, .035)

    const head = new Model.Group()
    head.position.z = .49
    head.rotation.set(Math.PI / 2, Math.PI / 2, 0)
    root.add(head)
    facetedBody(head, p.crimson, [
      [-.17, .022, .052, .012], [-.079, -.016, .058, .034], [-.033, -.053, .076, .048],
      [.033, -.057, .078, .048], [.092, -.047, .081, .037], [.174, -.115, .099, .026],
    ])
    facetedBody(head, p.metal, [
      [.174, -.115, .099, .026], [.203, -.133, .105, .017], [.224, -.126, .091, .004],
    ])
    cylinder(root, p.brass, 0, .044, .50, .017, .017, .009, 8)
    batchStaticMeshes(root)
    return root
  }

  if (kind === 'pistol') {
    const teal = p.surface('#507e79', .48, .32)
    const grip = new Model.Group()
    grip.position.set(0, -.08, .048)
    grip.rotation.x = .28
    root.add(grip)
    rounded(grip, p.rubber, 0, 0, 0, .085, .19, .102, .022)
    rounded(grip, teal, 0, -.006, 0, .091, .146, .081, .016)
    for (const y of [-.05, -.025, 0, .025]) {
      rounded(grip, p.darkMetal, 0, y, 0, .094, .008, .062, .003).rotation.x = -.15
    }
    rounded(grip, p.rubber, 0, -.092, .003, .096, .026, .115, .008)

    triggerGuard(root, p.darkMetal, .084, .178, -.012, -.081)
    rounded(root, p.darkMetal, 0, .001, .152, .088, .066, .312, .014)
    rounded(root, teal, 0, .054, .164, .099, .076, .334, .015)
    for (const z of [.031, .049, .067]) {
      rounded(root, p.darkMetal, 0, .055, z, .101, .052, .006, .002).rotation.x = -.18
    }
    rounded(root, p.darkMetal, -.048, .066, .156, .007, .025, .083, .003)
    rounded(root, p.metal, -.052, .065, .17, .004, .015, .046, .002)
    barrelSection(root, p.metal, .057, .33, .029, .015)
    barrelSection(root, p.rubber, .057, .338, .017, .002)
    for (const z of [.017, .301]) rounded(root, p.darkMetal, 0, .098, z, .03, .016, .021, .004)
    rounded(root, p.glow('#9de4c9', 1), 0, .107, .30, .012, .005, .015, .002)
    root.userData.muzzle = new Model.Vector3(0, .057, .34)
  } else if (kind === 'rifle') {
    const slate = p.surface('#7695ac', .58, .18)
    facetedBody(root, slate, [
      [-.36, -.102, .042, .053], [-.26, -.09, .055, .053],
      [-.15, -.038, .05, .045], [-.04, -.043, .014, .033], [.065, -.02, .041, .04],
    ])
    rounded(root, p.rubber, 0, -.032, -.361, .102, .147, .028, .01)
    rounded(root, p.mint, 0, .049, -.235, .102, .043, .18, .015)
    rounded(root, p.darkMetal, 0, .041, .135, .087, .096, .33, .017)
    rounded(root, p.mint, 0, .013, .315, .097, .09, .31, .024)
    for (const z of [.274, .316, .358, .40]) {
      rounded(root, slate, 0, .019, z, .10, .035, .015, .005).rotation.x = -.32
    }
    rounded(root, p.rubber, 0, -.079, .014, .067, .16, .072, .014).rotation.x = .32
    triggerGuard(root, p.darkMetal, .047, .134, -.012, -.072)
    rounded(root, slate, 0, -.081, .194, .064, .144, .091, .012).rotation.x = -.15
    barrelSection(root, p.metal, .053, .57, .024, .34)
    barrelSection(root, p.darkMetal, .053, .708, .031, .082)
    barrelSection(root, p.rubber, .053, .75, .018, .002)

    for (const z of [.038, .166]) rounded(root, p.darkMetal, 0, .108, z, .043, .075, .029, .006)
    barrelSection(root, p.darkMetal, .15, .09, .031, .236)
    cylinder(root, p.metal, 0, .184, .102, .024, .024, .022)
    barrelSection(root, slate, .15, -.036, .039, .053)
    barrelSection(root, p.darkMetal, .15, .227, .031, .083, .054)
    barrelSection(root, slate, .15, .268, .054, .022)
    barrelSection(root, p.glass, .15, .28, .042, .004)
    root.userData.muzzle = new Model.Vector3(0, .053, .752)
  } else {
    facetedBody(root, p.wood, [
      [-.406, -.14, .018, .056], [-.33, -.122, .029, .057], [-.20, -.065, .035, .05],
      [-.13, -.042, -.002, .038], [-.07, -.08, .012, .036], [.035, -.016, .05, .045],
    ])
    rounded(root, p.rubber, 0, -.061, -.41, .106, .155, .028, .012)
    triggerGuard(root, p.darkMetal, -.018, .092, -.018, -.078)
    rounded(root, p.darkMetal, 0, .022, .133, .093, .108, .294, .021)
    for (const x of [-.046, .046]) {
      rounded(root, p.rubber, x, .037, .16, .008, .039, .145, .008)
      rounded(root, p.brass, x * 1.08, .037, .145, .004, .025, .098, .003)
    }
    barrelSection(root, p.darkMetal, .063, .53, .034, .55)
    barrelSection(root, p.metal, -.006, .457, .026, .41)
    barrelSection(root, p.brass, -.006, .657, .028, .023)
    const pump = new Model.Group()
    pump.position.set(0, -.008, .42)
    root.add(pump)
    rounded(pump, p.wood, 0, 0, 0, .094, .076, .235, .027)
    const walnut = p.surface('#925b36', .65)
    for (let rib = -2; rib <= 2; rib++) rounded(pump, walnut, 0, -.002, rib * .039, .101, .078, .023, .008)
    barrelSection(root, p.metal, .063, .783, .036, .043)
    barrelSection(root, p.rubber, .063, .806, .024, .003)
    rounded(root, p.brass, 0, .103, .769, .018, .014, .022, .004)
    root.userData.pump = pump
    root.userData.muzzle = new Model.Vector3(0, .063, .81)
  }
  batchStaticMeshes(root)
  return root
}

/** Attaches tactical backpack, goggles/helmet & role badges right to the character rig joints. */
export function attachTacticalGear(characterRoot: Model.Group, role: 'player' | 'companion' | 'raider', p: RaidPalette) {
  const rig = getCharacterRig(characterRoot)
  if (!rig) return
  if (role === 'player') {
    const pack = new Model.Group()
    pack.position.set(0, .03, -.24)
    rounded(pack, p.olive, 0, 0, 0, .32, .36, .17, .045)
    rounded(pack, p.darkMetal, 0, -.06, -.095, .24, .16, .06, .025)
    const roll = cylinder(pack, p.sand, 0, .21, -.01, .062, .062, .34, 12)
    roll.rotation.z = Math.PI / 2
    for (const x of [-.1, .1]) rounded(pack, p.rubber, x, .21, -.01, .025, .135, .135, .006)
    cylinder(pack, p.darkMetal, .12, .32, -.02, .008, .012, .3, 6)
    rounded(pack, p.glow('#88f2d4', 2), -.11, .08, -.1, .055, .055, .02, .01)
    batchStaticMeshes(pack)
    rig.spine.add(pack)

    const goggles = new Model.Group()
    goggles.position.set(0, .14, .26)
    rounded(goggles, p.darkMetal, 0, 0, 0, .29, .09, .08, .025)
    rounded(goggles, p.glow('#78d8e8', 1.2), 0, 0, .038, .24, .06, .02, .015)
    batchStaticMeshes(goggles)
    rig.head.add(goggles)
  } else if (role === 'companion') {
    const pack = new Model.Group()
    pack.position.set(0, .03, -.22)
    rounded(pack, p.surface('#476b6c', .7), 0, 0, 0, .28, .32, .15, .04)
    rounded(pack, p.glow('#7cf0b5', 2.2), 0, .18, -.03, .08, .06, .06, .02)
    batchStaticMeshes(pack)
    rig.spine.add(pack)
  } else {
    const armor = new Model.Group()
    rounded(armor, p.darkMetal, 0, .02, .01, .39, .34, .34, .05)
    rounded(armor, p.gold, 0, .23, .02, .35, .11, .31, .035)
    for (const side of [-1, 1]) {
      rounded(armor, p.darkMetal, side * .26, .16, 0, .14, .12, .22, .04)
      rounded(armor, p.gold, side * .27, .21, 0, .12, .035, .18, .01)
    }
    rounded(armor, p.crimson, 0, -.04, -.21, .36, .42, .06, .02)
    batchStaticMeshes(armor)
    rig.spine.add(armor)
    const helm = new Model.Group()
    helm.position.set(0, .14, -.01)
    sphere(helm, p.darkMetal, 0, .04, 0, .355, .24, .33, 2)
    rounded(helm, p.gold, 0, .24, 0, .08, .09, .34, .02)
    rounded(helm, p.glow('#ff3b5c', 2.3), 0, -.04, .29, .26, .075, .06, .02)
    batchStaticMeshes(helm)
    rig.head.add(helm)
  }
}

/** Ground shadow disc + stylized tactical foot ring for crisp isometric spatial readability. */
export function createActorMarker(role: 'player' | 'companion' | 'enemy' | 'drone' | 'wheelbot', radius: number, p: RaidPalette, elite = false) {
  const root = new Model.Group()
  const shadow = new Model.Mesh(sharedGeometries.shadowPlane, p.shadow)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = .016
  shadow.scale.set(radius * 2.6, radius * 2.6, 1)
  shadow.renderOrder = 1
  root.add(shadow)

  const color = role === 'player' ? '#8ce8f5' : role === 'companion' ? '#7cf0b5' : role === 'drone' ? '#5fe6ff' : role === 'wheelbot' ? '#f5be64' : elite ? '#ffbe42' : '#ff6859'
  const opacity = role === 'player' ? .52 : role === 'companion' ? .4 : role === 'drone' ? .46 : role === 'wheelbot' ? .5 : elite ? .68 : .28
  const ringMat = p.unlit(`marker-ring:${role}:${elite ? 1 : 0}`, {
    color, transparent: true, opacity, depthWrite: false, additive: true,
  })
  const ring = new Model.Mesh(markerRingGeometry(radius, elite), ringMat)
  ring.rotation.x = Math.PI / 2
  ring.position.y = .028
  ring.renderOrder = 1
  root.add(ring)

  root.userData.ring = ring
  return root
}

/** Stylized chibi-heroic Arctic Wolf & Tundra Boss Bear models matching Coldwave's vinyl-diorama charm + Duckov attitude. */
export function createBeast(kind: 'wolf' | 'bear', p: RaidPalette, elite = false, boss = false) {
  const root = new Model.Group()
  const motion = new Model.Group()
  root.add(motion)
  const rearPivot = new Model.Group()
  const body = new Model.Group()
  const ears: Model.Group[] = []
  const legs: BeastLegRig[] = []
  const tail: Model.Group[] = []

  const glossyDark = p.glossyDark
  const eyeSpec = p.glow('#ffffff', 1.8)
  const iceCrystal = p.iceCrystal

  if (kind === 'wolf') {
    const coat = p.surface(elite ? '#313d52' : '#405368', .78)
    const darkCoat = p.surface(elite ? '#1c2433' : '#263445', .84)
    const snowMask = p.surface('#eff6fa', .82)
    const innerEar = p.surface('#c4888e', .8)
    const eyeIris = p.glow(elite ? '#ff4a42' : '#ffbe3b', 2.4)
    const collarMat = elite ? p.gold : p.crimson

    rearPivot.position.set(0, .5, -.3)
    motion.add(rearPivot)
    body.position.set(0, 0, .3)
    rearPivot.add(body)

    // Compact stylized vinyl-toy predator body with strong dark-back / white-belly color blocking
    rounded(body, coat, 0, .06, .08, .44, .38, .66, .16)
    sphere(body, snowMask, 0, -.07, .12, .2, .16, .34, 2)
    sphere(body, darkCoat, 0, .2, -.02, .18, .12, .38, 2)

    // Sculpted fluffy snow-white neck ruff (6 layered stylized tufts!)
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2
      const tuft = sphere(body, snowMask, Math.cos(a) * .2, .07 + Math.sin(a) * .12, .34 + Math.cos(a * 2) * .03, .13, .13, .15, 1)
      tuft.rotation.y = a
    }
    // Wasteland hazard collar + brass tag (classic Duckov charm!)
    const collar = mesh(body, Model.torus(.22, .036, 8, 24), collarMat, 0, .12, .39)
    collar.rotation.x = .35
    rounded(body, p.brass, 0, -.06, .52, .075, .075, .025, .01)

    // Dorsal frost spines (bigger & glowing on Elite Wolf!)
    const spineCount = elite ? 4 : 2
    for (let i = 0; i < spineCount; i++) {
      const crystal = cylinder(body, iceCrystal, 0, .28 + (i % 2) * .04, .18 - i * .16, .005, elite ? .06 : .04, elite ? .24 : .15, 5)
      crystal.rotation.x = -.45
    }

    // Heroic chibi-sculpted Wolf Head (larger, super expressive from 45° camera!)
    const head = new Model.Group()
    head.position.set(0, .27, .47)
    body.add(head)
    sphere(head, coat, 0, .05, .05, .3, .27, .28, 2)
    // Iconic sculpted cheek-fur triangles & snow face mask
    sphere(head, snowMask, 0, -.04, .14, .27, .16, .22, 2)
    for (const side of [-1, 1]) {
      const cheek = cylinder(head, snowMask, side * .28, -.03, .05, .01, .11, .22, 5)
      cheek.rotation.z = side * -1.18
      cheek.rotation.y = side * .25
    }
    // Bold tapered snout + glossy black nose
    rounded(head, snowMask, 0, -.03, .31, .18, .12, .22, .05)
    rounded(head, coat, 0, .03, .29, .15, .075, .21, .03)
    sphere(head, glossyDark, 0, .02, .43, .068, .052, .05, 1)

    // Articulated lower jaw with sharp chibi fangs
    const jaw = new Model.Group()
    jaw.position.set(0, -.08, .15)
    rounded(jaw, snowMask, 0, -.015, .12, .13, .06, .19, .025)
    rounded(jaw, p.crimson, 0, .018, .11, .09, .02, .12, .008)
    for (const side of [-1, 1]) cylinder(jaw, p.snow, side * .05, .032, .17, 0, .02, .058, 5)
    head.add(jaw)

    // Big glossy expressive stylized eyes + catchlights + fierce brow ridges!
    for (const side of [-1, 1]) {
      const eye = new Model.Group()
      eye.position.set(side * .135, .085, .24)
      eye.rotation.y = side * .28
      sphere(eye, glossyDark, 0, 0, 0, .062, .072, .034, 1)
      sphere(eye, eyeIris, side * -.006, -.004, .022, .042, .048, .02, 1)
      sphere(eye, eyeSpec, -.018, .026, .034, .017, .02, .008, 1)
      sphere(eye, eyeSpec, .016, -.022, .032, .008, .009, .005, 1)
      head.add(eye)
      // Angled fierce brow ridge
      const brow = rounded(head, darkCoat, side * .14, .165, .23, .13, .045, .07, .016)
      brow.rotation.z = side * -.28
      brow.rotation.y = side * .22

      // Oversized expressive double-layered ears
      const ear = new Model.Group()
      ear.position.set(side * .16, .22, .01)
      const outer = cylinder(ear, darkCoat, 0, .14, 0, .018, .105, .28, 6)
      outer.rotation.z = side * -.18
      const inner = cylinder(ear, innerEar, 0, .13, .028, .012, .065, .2, 5)
      inner.rotation.z = side * -.18
      const tip = cylinder(ear, snowMask, side * .025, .25, 0, .008, .038, .07, 5)
      tip.rotation.z = side * -.18
      head.add(ear)
      ears.push(ear)
    }

    // 4 chunky stylized legs with snowy socks & dark paw pads
    for (const front of [true, false]) {
      for (const side of [-1, 1]) {
        const hip = new Model.Group()
        hip.position.set(side * (front ? .19 : .17), -.05, front ? .28 : -.26)
        capsule(hip, coat, 0, -.11, 0, .078, .12)
        const lower = new Model.Group()
        lower.position.set(0, -.21, 0)
        capsule(lower, snowMask, 0, -.09, .01, .064, .12)
        rounded(lower, darkCoat, 0, -.19, .055, .13, .078, .18, .035)
        for (const t of [-.035, 0, .035]) sphere(lower, snowMask, t, -.2, .135, .028, .028, .03, 1)
        hip.add(lower)
        body.add(hip)
        legs.push({ hip, lower, phase: front ? (side > 0 ? 0 : .4) : (side > 0 ? Math.PI : Math.PI + .4), front, side })
      }
    }

    // Big lush curved 3-segment plume tail with snow-white brush tip!
    const t1 = new Model.Group()
    t1.position.set(0, .14, -.34)
    t1.rotation.x = -.45
    sphere(t1, darkCoat, 0, .02, -.15, .12, .12, .2, 1)
    const t2 = new Model.Group()
    t2.position.set(0, .05, -.28)
    t2.rotation.x = .3
    sphere(t2, coat, 0, .02, -.14, .14, .14, .22, 1)
    const t3 = new Model.Group()
    t3.position.set(0, .04, -.26)
    sphere(t3, snowMask, 0, .02, -.12, .13, .13, .22, 1)
    t2.add(t3); t1.add(t2); body.add(t1)
    tail.push(t1, t2, t3)

    if (elite) root.scale.fill(1.16)
    batchStaticMeshes(root)
    const rig: BeastRig = { kind: 'wolf', motion, rearPivot, body, head, jaw, ears, legs, tail }
    root.userData.beastRig = rig
    return root
  }

  // Stylized Tundra Boss Bear — Chunky Vinyl-Toy Juggernaut!
  const fur = p.surface(elite ? '#364252' : '#5e3b2d', .86)
  const darkFur = p.surface(elite ? '#1e2733' : '#35221b', .9)
  const creamFur = p.surface(elite ? '#dceaf2' : '#cbb299', .84)
  const snowCape = p.surface('#e8f2f7', .84)
  const innerEar = p.surface('#9e7463', .82)
  const eyeIris = p.glow(elite ? '#ff3848' : '#ff942e', 2.5)

  rearPivot.position.set(0, .62, -.38)
  motion.add(rearPivot)
  body.position.set(0, 0, .38)
  rearPivot.add(body)

  // Massive chunky round-beveled bear powerhouse torso
  rounded(body, fur, 0, .12, .05, .88, .76, .96, .34)
  // Cream belly shield + frost-snow dorsal shoulder mantle
  sphere(body, creamFur, 0, -.06, .34, .34, .28, .28, 2)
  sphere(body, darkFur, 0, .34, .16, .36, .22, .34, 2)
  sphere(body, snowCape, 0, .49, .14, .32, .14, .3, 2)
  // Jagged tundra ice-armor crystals on the shoulders & back!
  for (const [cx, cy, cz, r, h, rx, rz] of (elite
    ? [[-.24, .58, .16, .09, .36, -.2, .35], [.24, .58, .16, .09, .36, -.2, -.35], [0, .63, .04, .11, .44, -.35, 0], [0, .52, -.2, .08, .3, -.5, 0]]
    : [[-.2, .56, .14, .065, .24, -.2, .3], [.2, .56, .14, .065, .24, -.2, -.3], [0, .6, .02, .075, .28, -.35, 0]]) as [number, number, number, number, number, number, number][]) {
    const shard = cylinder(body, iceCrystal, cx, cy, cz, .006, r, h, 5)
    shard.rotation.set(rx, 0, rz)
  }
  // Broken wasteland steel collar & hanging chain links!
  const steelCollar = mesh(body, Model.torus(.36, .042, 8, 24), elite ? p.gold : p.darkMetal, 0, .2, .44)
  steelCollar.rotation.x = .3
  for (let i = 0; i < 3; i++) {
    const link = mesh(body, Model.torus(.055, .016, 6, 12), p.metal, .26 + i * .03, .05 - i * .09, .54)
    link.rotation.y = (i % 2) * (Math.PI / 2)
  }

  // Heroic Chunky Expressive Bear Head
  const head = new Model.Group()
  head.position.set(0, .34, .58)
  body.add(head)
  sphere(head, fur, 0, .05, .04, .38, .34, .35, 2)
  // Plump cheeks + big cream snout + glossy obsidian nose
  for (const side of [-1, 1]) sphere(head, fur, side * .25, -.05, .1, .17, .15, .16, 1)
  rounded(head, creamFur, 0, -.05, .3, .28, .2, .24, .08)
  sphere(head, glossyDark, 0, .03, .43, .095, .07, .065, 1)

  // Articulated roaring jaw + 4 chunky white fangs!
  const jaw = new Model.Group()
  jaw.position.set(0, -.13, .16)
  rounded(jaw, darkFur, 0, -.02, .12, .22, .09, .22, .035)
  rounded(jaw, p.crimson, 0, .025, .11, .16, .028, .15, .01)
  for (const side of [-1, 1]) {
    cylinder(jaw, p.snow, side * .075, .045, .18, 0, .026, .068, 5)
    cylinder(jaw, p.snow, side * .032, .035, .19, 0, .018, .045, 5)
  }
  head.add(jaw)

  // Expressive glossy eyes + specular catchlights + heavy furrowed angry brows + round cup ears
  for (const side of [-1, 1]) {
    const eye = new Model.Group()
    eye.position.set(side * .165, .11, .28)
    eye.rotation.y = side * .24
    sphere(eye, glossyDark, 0, 0, 0, .062, .068, .034, 1)
    sphere(eye, eyeIris, 0, -.004, .022, .042, .046, .02, 1)
    sphere(eye, eyeSpec, -.018, .024, .034, .016, .018, .008, 1)
    head.add(eye)
    const brow = rounded(head, darkFur, side * .17, .195, .26, .16, .058, .08, .02)
    brow.rotation.z = side * -.32
    brow.rotation.y = side * .2

    const ear = new Model.Group()
    ear.position.set(side * .28, .29, -.02)
    sphere(ear, darkFur, 0, 0, 0, .12, .12, .075, 1)
    sphere(ear, innerEar, 0, -.005, .042, .072, .072, .035, 1)
    head.add(ear)
    ears.push(ear)
  }

  // 4 Massive Heavy Club-Legs with Broad Paws & 3 Chunky Glossy Ivory Claws
  for (const front of [true, false]) {
    for (const side of [-1, 1]) {
      const hip = new Model.Group()
      hip.position.set(side * (front ? .38 : .34), -.04, front ? .34 : -.32)
      capsule(hip, fur, 0, -.15, 0, .165, .15)
      const lower = new Model.Group()
      lower.position.set(0, -.29, 0)
      capsule(lower, darkFur, 0, -.11, .02, .145, .13)
      rounded(lower, darkFur, 0, -.22, .08, .26, .13, .29, .05)
      for (const c of [-.075, 0, .075]) {
        const claw = cylinder(lower, p.snow, c, -.24, .24, .004, .028, .11, 5)
        claw.rotation.x = Math.PI / 2.3
      }
      hip.add(lower)
      body.add(hip)
      legs.push({ hip, lower, phase: front ? (side > 0 ? 0 : Math.PI) : (side > 0 ? Math.PI : 0), front, side })
    }
  }

  // Plump pom-pom tail
  const t1 = new Model.Group()
  t1.position.set(0, .18, -.52)
  sphere(t1, darkFur, 0, 0, -.08, .15, .15, .15, 1)
  body.add(t1)
  tail.push(t1)

  if (boss) {
    const glacier = p.surface('#42aaca', .28)
    const tip = p.glow('#b0f8ff', 1.5)
    // Paired pauldrons fan out from the spine, above the animated forelegs.
    for (const side of [-1, 1]) {
      sphere(body, glacier, side * .43, .29, .17, .25, .26, .38, 1)
      for (let i = 0; i < 3; i++) {
        const fan = new Model.Group()
        fan.position.set(side * (.32 + .04 * i), .39, .28 - i * .26)
        fan.rotation.set(-.35 - .19 * i, 0, -side * (.84 - .22 * i))
        cylinder(fan, glacier, 0, .21, 0, .094, .18, .48, 5)
        cylinder(fan, tip, 0, .58, 0, 0, .096, .28, 5)
        body.add(fan)
      }
      cylinder(head, p.snow, side * .18, -.13, .37, .047, 0, .28, 5).rotation.z = side * .25
    }
    for (let i = -2; i <= 2; i++) {
      const height = .43 - .08 * Math.abs(i)
      const horn = cylinder(head, i === 0 ? tip : iceCrystal, i * .118, .27 + height / 2, .16, 0, .09, height, 5)
      horn.rotation.z = -i * .34
    }
    rounded(head, p.gold, 0, .26, .23, .53, .075, .11, .03)
    mesh(head, Model.octahedron(.092), tip, 0, .26, .3)
    root.scale.fill(1.55)
  } else if (elite) root.scale.fill(1.16)
  batchStaticMeshes(root)
  const rig: BeastRig = { kind: 'bear', motion, rearPivot, body, head, jaw, ears, legs, tail }
  root.userData.beastRig = rig
  return root
}

/** High-altitude tactical recon quadcopter with spinning rotors & holographic downward scan cone. */
export function createDroneModel(p: RaidPalette) {
  const root = new Model.Group()
  const body = new Model.Group()
  root.add(body)

  const hullLight = p.surface('#d8e6ed', .35, .28)
  const cyanAccent = p.glow('#5beaff', 2.2)

  // Central aerodynamic chassis
  rounded(body, p.darkMetal, 0, 0, 0, .34, .11, .42, .04)
  rounded(body, hullLight, 0, .065, -.02, .28, .085, .34, .04)
  rounded(body, cyanAccent, 0, .09, .15, .14, .035, .04, .01)
  rounded(body, p.glow('#ff8866', 1.6), 0, .06, -.21, .1, .03, .025, .008)

  // Optical gimbal & micro pulse emitters mounted below belly
  const gimbal = new Model.Group()
  gimbal.position.set(0, -.085, .07)
  sphere(gimbal, p.darkMetal, 0, 0, 0, .095, .08, .095, 2)
  sphere(gimbal, cyanAccent, 0, -.01, .068, .052, .048, .035, 1)
  for (const side of [-1, 1]) {
    const emitter = cylinder(gimbal, p.metal, side * .09, -.02, .06, .014, .018, .15, 8)
    emitter.rotation.x = Math.PI / 2
  }
  body.add(gimbal)

  // Four diagonal arms, brushless motor bells, spinning twin blades & rotor blur discs
  const blurMat = p.unlit('drone-blur', { color: '#9ceeff', transparent: true, opacity: .24, depthWrite: false, doubleSided: true })
  const scanMat = p.unlit('drone-scan', { color: '#58e8ff', transparent: true, opacity: .075, depthWrite: false, additive: true, doubleSided: true })

  const rotors: Model.Group[] = []
  const armOffsets = [
    [-.34, .32], [.34, .32], [-.34, -.32], [.34, -.32],
  ] as const
  for (const [ax, az] of armOffsets) {
    bar(body, p.darkMetal, new Model.Vector3(ax * .3, 0, az * .3), new Model.Vector3(ax, .025, az), .024)
    cylinder(body, p.metal, ax, .045, az, .046, .054, .07, 10)
    cylinder(body, cyanAccent, ax, .085, az, .022, .022, .018, 8)
    const guard = new Model.Mesh(Model.torus(.19, .014, 6, 20), p.darkMetal)
    guard.rotation.x = Math.PI / 2
    guard.position.set(ax, .075, az)
    body.add(guard)

    const rotor = new Model.Group()
    rotor.position.set(ax, .095, az)
    rounded(rotor, p.rubber, 0, 0, 0, .33, .01, .034, .004)
    rounded(rotor, p.rubber, 0, 0, 0, .034, .01, .33, .004)
    const disc = new Model.Mesh(Model.cylinder(.175, .175, .005, 18), blurMat)
    rotor.add(disc)
    body.add(rotor)
    rotors.push(rotor)
  }

  // Downward translucent holographic recon scan cone
  const scanCone = new Model.Mesh(Model.cylinder(.08, 1.35, 2.2, 24, 1, true), scanMat)
  scanCone.position.set(0, -1.18, .12)
  body.add(scanCone)

  batchStaticMeshes(root)
  const rig: DroneRig = { body, gimbal, rotors, scanCone }
  root.userData.droneRig = rig
  return root
}

/** All-terrain wheeled-legged quadruped combat robot with articulated wheeled legs & rotating twin-autocannon turret. */
export function createWheelbotModel(p: RaidPalette) {
  const root = new Model.Group()
  const motion = new Model.Group()
  root.add(motion)

  const chassis = new Model.Group()
  chassis.position.set(0, .54, 0)
  motion.add(chassis)

  const armor = p.surface('#4e626c', .42, .45)
  const amber = p.glow('#ffc552', 2.0)

  // Armored sloped hull + hazard trim + optical sensor bar + rear battery pack
  rounded(chassis, p.darkMetal, 0, 0, 0, .54, .22, .74, .05)
  rounded(chassis, armor, 0, .09, -.02, .5, .14, .66, .05)
  for (const side of [-1, 1]) {
    rounded(chassis, p.hazard, side * .275, .05, .02, .055, .095, .54, .02)
  }
  rounded(chassis, p.darkMetal, 0, .04, .37, .34, .11, .07, .02)
  rounded(chassis, amber, 0, .045, .405, .24, .048, .022, .01)
  // Rear battery & status LEDs
  rounded(chassis, p.metal, 0, .05, -.38, .34, .14, .12, .03)
  rounded(chassis, p.glow('#6bf0c6', 1.8), 0, .08, -.442, .18, .035, .02, .008)

  // 4 Articulated Wheeled Legs (shoulder hip -> angled knee strut -> motorized wheel!)
  const legs: WheelbotLegRig[] = []
  for (const front of [true, false]) {
    for (const side of [-1, 1]) {
      const hip = new Model.Group()
      hip.position.set(side * .31, -.02, front ? .27 : -.27)
      const joint = cylinder(hip, p.metal, 0, 0, 0, .062, .062, .09, 10)
      joint.rotation.z = Math.PI / 2
      bar(hip, p.darkMetal, new Model.Vector3(0, 0, 0), new Model.Vector3(side * .1, -.22, front ? .08 : -.08), .042)

      const knee = new Model.Group()
      knee.position.set(side * .1, -.22, front ? .08 : -.08)
      const kneeCap = cylinder(knee, p.hazard, 0, 0, 0, .052, .052, .085, 10)
      kneeCap.rotation.z = Math.PI / 2
      bar(knee, p.metal, new Model.Vector3(0, 0, 0), new Model.Vector3(side * .02, -.16, front ? .04 : -.04), .036)

      const wheel = new Model.Group()
      wheel.position.set(side * .05, -.16, front ? .04 : -.04)
      const tire = cylinder(wheel, p.rubber, 0, 0, 0, .145, .145, .09, 16)
      tire.rotation.z = Math.PI / 2
      const rim = cylinder(wheel, p.metal, side * .018, 0, 0, .078, .078, .096, 12)
      rim.rotation.z = Math.PI / 2
      // Visible spoke bar so wheel spin reads clearly at isometric distance
      rounded(wheel, p.hazard, side * .052, 0, 0, .016, .16, .03, .004)
      rounded(wheel, p.hazard, side * .052, 0, 0, .016, .03, .16, .004)

      knee.add(wheel)
      hip.add(knee)
      chassis.add(hip)
      legs.push({ hip, knee, wheel, front, side })
    }
  }

  // 360° Rotating Dorsal Twin-Autocannon Turret
  const turret = new Model.Group()
  turret.position.set(0, .2, -.02)
  cylinder(turret, p.darkMetal, 0, .02, 0, .17, .2, .08, 14)
  rounded(turret, p.darkMetal, 0, .12, -.02, .28, .17, .32, .04)
  rounded(turret, p.hazard, 0, .21, -.04, .22, .045, .24, .015)
  // Ammo drum & targeting optic on turret sides
  const drum = cylinder(turret, p.olive, -.19, .12, -.04, .085, .085, .12, 12)
  drum.rotation.z = Math.PI / 2
  rounded(turret, p.darkMetal, .17, .14, .04, .08, .08, .14, .02)
  rounded(turret, p.glow('#6ef2ff', 2.0), .17, .14, .115, .055, .055, .02, .01)

  const barrels = new Model.Group()
  barrels.position.set(0, .12, .14)
  for (const bx of [-.065, .065]) {
    const barrel = cylinder(barrels, p.metal, bx, 0, .22, .024, .028, .44, 10)
    barrel.rotation.x = Math.PI / 2
    const muzzle = cylinder(barrels, p.brass, bx, 0, .44, .032, .03, .055, 10)
    muzzle.rotation.x = Math.PI / 2
  }
  turret.add(barrels)
  chassis.add(turret)

  batchStaticMeshes(root)
  const rig: WheelbotRig = { motion, chassis, turret, barrels, legs }
  root.userData.wheelbotRig = rig
  return root
}
