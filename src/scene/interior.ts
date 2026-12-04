import * as Model from './model'
import { roundedBoxGeometry } from './geometry'
import { createScreenTexture, type ScreenProgram } from './screenTextures'
import type { RoomStyleId } from '../game/roomFinishes'
import { finishTile } from './finishPatterns'

export type Finish = 'walnut' | 'floor' | 'panel' | 'paint' | 'velvet' | 'leather' | 'linen' | 'brass' | 'copper' | 'iron' | 'stone' | 'ceramic' | 'glass' | 'ember' | 'bulb' | 'rug' | 'paper' | 'leaf'
const finishes: Record<Finish, { color: string; roughness: number; metalness?: number; texture?: 'wood' | 'weave' | 'grain' | 'rug'; bump?: number; glow?: string }> = {
  walnut: { color: '#643027', roughness: .36, texture: 'wood', bump: .018 },
  floor: { color: '#a45b43', roughness: .48, texture: 'wood', bump: .012 },
  panel: { color: '#4e2028', roughness: .4, texture: 'wood', bump: .012 },
  paint: { color: '#943542', roughness: .6, texture: 'grain', bump: .006 },
  velvet: { color: '#9d2438', roughness: .94, texture: 'weave', bump: .014 },
  leather: { color: '#8b2936', roughness: .48, texture: 'grain', bump: .012 },
  linen: { color: '#e4cbb1', roughness: .95, texture: 'weave', bump: .01 },
  brass: { color: '#c9a170', roughness: .29, metalness: .72 },
  copper: { color: '#ba7350', roughness: .32, metalness: .65 },
  iron: { color: '#2d2a30', roughness: .44, metalness: .48, texture: 'grain', bump: .008 },
  stone: { color: '#dac7b6', roughness: .39, texture: 'grain', bump: .008 },
  ceramic: { color: '#f0d5bd', roughness: .22 },
  glass: { color: '#7394ab', roughness: .18, metalness: .32 },
  ember: { color: '#ff913e', roughness: .9, glow: '#ff5c13' },
  bulb: { color: '#ffdbac', roughness: .4, glow: '#ffb866' },
  rug: { color: '#ffffff', roughness: .98, texture: 'rug', bump: .012 },
  paper: { color: '#e8d4b7', roughness: .95 },
  leaf: { color: '#59804b', roughness: .86 },
}
const materials = new Map<string, Model.Surface>()
const sharedMaterials = new Set<Model.Surface>()
const textures = new Map<string, Model.TextureSource>()

function surfaceTexture(kind: 'wood' | 'weave' | 'grain' | 'rug') {
  if (textures.has(kind)) return textures.get(kind)!
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = kind === 'rug' ? 512 : 256
  const c = canvas.getContext('2d')!, size = canvas.width
  let seed = 7919
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  c.fillStyle = kind === 'rug' ? '#7f2033' : '#ddd5cd'
  c.fillRect(0, 0, size, size)
  if (kind === 'wood') {
    for (let row = 0; row < 240; row++) {
      c.strokeStyle = `rgba(${row % 3 ? '65,33,21' : '255,240,218'},${.05 + random() * .14})`
      c.lineWidth = .3 + random() * 1.2
      c.beginPath()
      const y = random() * size, phase = random() * 8
      for (let x = 0; x <= size; x += 4) {
        const yy = y + Math.sin(x * .026 + phase) * 2 + Math.sin(x * .068 + phase) * .8
        if (!x) c.moveTo(x, yy); else c.lineTo(x, yy)
      }
      c.stroke()
    }
  } else if (kind === 'rug') {
    c.strokeStyle = '#cca779'; c.lineWidth = 9; c.strokeRect(17, 17, 478, 478)
    c.strokeStyle = '#3f1725'; c.lineWidth = 18; c.strokeRect(37, 37, 438, 438)
    c.strokeStyle = '#d6b488'; c.lineWidth = 3; c.strokeRect(54, 54, 404, 404)
    const diamond = (x: number, y: number, radius: number, color: string) => {
      c.fillStyle = color; c.beginPath(); c.moveTo(x, y - radius); c.lineTo(x + radius * .6, y); c.lineTo(x, y + radius); c.lineTo(x - radius * .6, y); c.closePath(); c.fill()
    }
    for (let p = 76; p < 460; p += 30) for (const edge of [37, 475]) { diamond(p, edge, 8, '#d0aa79'); diamond(edge, p, 8, '#d0aa79') }
    diamond(256, 256, 164, '#c6a070'); diamond(256, 256, 151, '#471b2b'); diamond(256, 256, 130, '#a14449'); diamond(256, 256, 106, '#722037')
    diamond(256, 256, 45, '#cfab79'); diamond(256, 256, 32, '#512432')
    for (let x = 88; x < 450; x += 42) for (let y = 88; y < 450; y += 42) if (Math.abs(x - 256) + Math.abs(y - 256) > 165) {
      diamond(x, y, 9, '#b87660'); diamond(x, y, 4, '#dfbb88')
    }
  }
  for (let i = 0; i < size * 18; i++) {
    const light = random() > .5
    c.fillStyle = `rgba(${light ? '255,245,225' : '35,22,20'},${kind === 'grain' ? .05 + random() * .12 : .035})`
    c.fillRect(random() * size, random() * size, 1, kind === 'wood' ? .5 : 1)
  }
  if (kind === 'weave' || kind === 'rug') {
    c.lineWidth = .5
    for (let p = 0; p < size; p += 3) {
      c.strokeStyle = '#ffffff12'; c.beginPath(); c.moveTo(p, 0); c.lineTo(p, size); c.stroke()
      c.strokeStyle = '#00000012'; c.beginPath(); c.moveTo(0, p); c.lineTo(size, p); c.stroke()
    }
  }
  const texture = Model.canvasTexture(canvas)

  texture.repeatWrap = true
  texture.anisotropy = 4
  textures.set(kind, texture)
  return texture
}

export function interiorMaterial(finish: Finish, tint?: string) {
  const key = `${finish}:${tint ?? ''}`
  if (!materials.has(key)) {
    const spec = finishes[finish]
    const texture = spec.texture ? surfaceTexture(spec.texture) : undefined
    const mat = new Model.Surface({
      color: tint ?? spec.color, roughness: spec.roughness, metalness: spec.metalness ?? 0,
      map: texture ?? null, bumpMap: (spec.texture === 'rug' ? surfaceTexture('weave') : texture) ?? null, bumpScale: spec.bump ?? 0,
      // Warm indirect fill keeps furnishings readable without adding a light to every annex.
      emissive: spec.glow ?? '#6d2416', emissiveIntensity: spec.glow ? (finish === 'ember' ? 2.8 : 1.3) : .08,
      fog: false,
    })
    mat.name = `interior-${key}`
    materials.set(key, mat)
    sharedMaterials.add(mat)
  }
  return materials.get(key)!
}

export const isInteriorMaterial = (mat: Model.Surface) => sharedMaterials.has(mat)
export function roomFinishMaterial(id: RoomStyleId, color?: string) {
  const key = color ? `room-finish:${id}:${color}` : `room-finish:${id}`
  if (!materials.has(key)) {
    const texture = Model.canvasTexture(finishTile(id, color))

    texture.repeatWrap = true
    texture.anisotropy = 4
    textures.set(key, texture)
    const mat = interiorMaterial('paper').clone()
    mat.name = key
    mat.color.setHex('#ffffff')
    mat.map = texture
    mat.roughness = id === 'checker' ? .45 : id === 'oak' ? .55 : .88
    materials.set(key, mat)
    sharedMaterials.add(mat)
  }
  return materials.get(key)!
}

export function pruneRoomFinishMaterials(activeCustomKeys: ReadonlySet<string>) {
  for (const [key, mat] of materials) {
    if (!key.startsWith('room-finish:') || key.indexOf(':', 12) < 0 || activeCustomKeys.has(key)) continue
    materials.delete(key)
    sharedMaterials.delete(mat)
    mat.dispose()
    const texture = textures.get(key)
    if (texture) {
      textures.delete(key)
      texture.dispose()
    }
  }
}

export function screenMaterial(program: ScreenProgram) {
  const key = `screen:${program}`
  if (!materials.has(key)) {
    const texture = createScreenTexture(program)
    textures.set(key, texture)
    const mat = new Model.Surface({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: .8, roughness: .3, metalness: .1, fog: false })
    mat.name = `interior-${key}`
    materials.set(key, mat); sharedMaterials.add(mat)
  }
  return materials.get(key)!
}

export function clearGlassMaterial(tint = '#d8eef8', opacity = .18) {
  const key = `clear-glass:${tint}:${opacity}`
  if (!materials.has(key)) {
    const mat = new Model.Surface({
      color: tint,
      roughness: .12,
      metalness: .18,
      transparent: true,
      opacity,
      depthWrite: false,
      emissive: '#ffffff',
      emissiveIntensity: .06,
      fog: false,
    })
    mat.name = `interior-${key}`
    materials.set(key, mat)
    sharedMaterials.add(mat)
  }
  return materials.get(key)!
}

export function glassPane(parent: Model.Node, x: number, y: number, z: number, w: number, h: number, d: number, tint = '#d8eef8', opacity = .18) {
  const mesh = new Model.Mesh(Model.box(w, h, d), clearGlassMaterial(tint, opacity))
  mesh.position.set(x, y, z)
  mesh.castShadow = false
  mesh.receiveShadow = false
  parent.add(mesh)
  return mesh
}

export function unlitMaterial(source: Model.Surface) {
  const key = `${source.name}:unlit`
  if (!materials.has(key)) {
    const mat = source.clone()
    mat.name = key
    mat.emissive.setHex('#000000'); mat.emissiveIntensity = 0
    mat.color.setHex(source.name.includes('ember') ? '#30252a' : '#8c8075')
    if (source.name.startsWith('interior-screen:')) {
      mat.map = null; mat.emissiveMap = null; mat.color.setHex('#111923')
    }
    materials.set(key, mat); sharedMaterials.add(mat)
  }
  return materials.get(key)!
}
export function disposeInteriorResources() {
  materials.forEach(mat => mat.dispose()); materials.clear()
  sharedMaterials.clear()
  textures.forEach(texture => texture.dispose()); textures.clear()
}

export function interiorMesh(parent: Model.Node, geometry: Model.Geometry, finish: Finish, x: number, y: number, z: number, tint?: string) {
  const mesh = new Model.Mesh(geometry, interiorMaterial(finish, tint))
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
export function softBox(parent: Model.Node, finish: Finish, x: number, y: number, z: number, w: number, h: number, d: number, radius = .025, tint?: string) {
  return interiorMesh(parent, radius ? roundedBoxGeometry(w, h, d, 2, radius) : Model.box(w, h, d), finish, x, y, z, tint)
}
export function round(parent: Model.Node, finish: Finish, x: number, y: number, z: number, top: number, bottom: number, height: number, tint?: string) {
  return interiorMesh(parent, Model.cylinder(top, bottom, height, 20), finish, x, y, z, tint)
}
export function ring(parent: Model.Node, finish: Finish, x: number, y: number, z: number, radius: number, tube: number, tint?: string) {
  return interiorMesh(parent, Model.torus(radius, tube, 6, 24), finish, x, y, z, tint)
}
export function pipe(parent: Model.Node, finish: Finish, points: [number, number, number][], radius = .025) {
  const curve = points.map(p => new Model.Vector3(...p))
  return interiorMesh(parent, Model.tube(curve, 18, radius, 8), finish, 0, 0, 0)
}
export function ellipsoid(parent: Model.Node, finish: Finish, x: number, y: number, z: number, sx: number, sy: number, sz: number, tint?: string) {
  const mesh = interiorMesh(parent, Model.sphere(1, 16, 10), finish, x, y, z, tint)
  mesh.scale.set(sx, sy, sz)
  return mesh
}
export function seam(parent: Model.Node, finish: Finish, points: [number, number, number][], radius = .006, tint?: string) {
  return interiorMesh(parent, Model.tube(points.map(p => new Model.Vector3(...p)), 16, radius, 4, .1), finish, 0, 0, 0, tint)
}
export function mug(parent: Model.Node, x: number, y: number, z: number, tint = '#ead2b8') {
  round(parent, 'ceramic', x, y + .1, z, .1, .08, .2, tint)
  round(parent, 'walnut', x, y + .202, z, .078, .078, .006, '#361b1c')
  ring(parent, 'ceramic', x + .12, y + .11, z, .067, .018, tint)
}
export function book(parent: Model.Node, x: number, y: number, z: number, w: number, d: number, tint: string) {
  softBox(parent, 'paper', x, y, z, w - .03, .07, d - .025, .008)
  for (const yy of [y - .043, y + .043]) softBox(parent, 'leather', x, yy, z, w, .018, d, .006, tint)
  softBox(parent, 'leather', x - w / 2, y, z, .028, .09, d, .008, tint)
  for (const zz of [z - d * .3, z + d * .3]) softBox(parent, 'brass', x - w / 2 - .015, y, zz, .008, .06, .016, .002)
}
