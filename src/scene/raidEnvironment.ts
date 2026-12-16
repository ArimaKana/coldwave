import { EXTRACTION_POINT, RAID_WORLD_SIZE, type RaidState } from '../game/raid'
import * as Model from './model'
import type { RaidPalette } from './raidModels'
import { weatherSurface } from './raidSurface'
import type { installMachinery } from './raidMachinery'

// The camera looks down the X/Z diagonal. Bake the fixed light pools and broken
// reflections once, leaving the point lights for moving actors and flashes.
export function addRaidLighting(root: Model.Group, state: RaidState, palette: RaidPalette,
  lamps: ReturnType<typeof installMachinery>['lamps'], wear: HTMLCanvasElement) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1152
  const ctx = canvas.getContext('2d')!
  const scale = canvas.width / RAID_WORLD_SIZE
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(scale, scale)
  ctx.globalCompositeOperation = 'lighter'

  const haloCanvas = document.createElement('canvas')
  haloCanvas.width = haloCanvas.height = 64
  const haloCtx = haloCanvas.getContext('2d')!
  const glow = haloCtx.createRadialGradient(32, 32, 0, 32, 32, 32)
  glow.addColorStop(0, '#fff')
  glow.addColorStop(.20, '#ffffff70')
  glow.addColorStop(.55, '#ffffff23')
  glow.addColorStop(1, '#ffffff00')
  haloCtx.fillStyle = glow
  haloCtx.fillRect(0, 0, 64, 64)
  const haloMap = Model.canvasTexture(haloCanvas)
  const quad = Model.plane(1, 1)
  const warm = '#ff802d', cool = '#44cfd8'
  function fixture(x: number, y: number, z: number, color: string, radius: number) {
    const halo = new Model.Mesh(quad, palette.unlit(color, {
      color, map: haloMap, transparent: true, opacity: .88, depthWrite: false, additive: true, fog: true,
    }))
    halo.position.set(x, y, z)
    halo.rotation.y = Math.PI / 4
    halo.scale.fill(radius * 1.06)
    halo.castShadow = false
    root.add(halo)

    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(Math.PI / 4)
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
    pool.addColorStop(0, color + 'cf')
    pool.addColorStop(.46, color + '64')
    pool.addColorStop(1, color + '00')
    ctx.fillStyle = pool
    ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius)
    // The reflected point lies one fixture height towards this 45° camera.
    const length = .7 + y * 1.36
    for (let i = 0; i < 68; i++) {
      const t = i / 68
      const spec = Math.max(0, 1 - Math.abs(t * length - y) / (y * .56 + .15))
      ctx.globalAlpha = (.28 + spec * .7) * (.63 + .37 * Math.sin(i * 17 + z))
      const width = .5 + Math.sin(i * 7.8 + x) * .24
      const offset = Math.sin(i * 1.2 + z) * .088 + Math.cos(i * 6 + x) * .125
      ctx.fillStyle = color
      ctx.fillRect(t * length, offset - width / 2, length / 60, width)
      ctx.fillStyle = color === warm ? '#ffce7c' : '#b2ffff'
      ctx.globalAlpha *= spec * .78
      ctx.fillRect(t * length, offset - width * .22, .038, width * .44)
    }
    ctx.restore()
  }
  for (const lamp of lamps) fixture(lamp.x, lamp.y, lamp.z, lamp.cool ? cool : warm, lamp.radius)
  for (const c of state.containers) {
    if (c.rare) fixture(c.x, .64, c.z, warm, 2.25)
  }
  for (const sign of [-1, 1]) {
    fixture(.35, 2.8, EXTRACTION_POINT.z + sign * 4, warm, 4.55)
    fixture(2.5, .36, EXTRACTION_POINT.z + sign * 1.62, cool, 2.25)
  }
  for (const obstacle of state.obstacles) {
    if (obstacle.kind === 'lamp') fixture(obstacle.x + .78, obstacle.h + .08, obstacle.z, warm, 4.2)
    if (obstacle.kind === 'generator') fixture(obstacle.x, obstacle.h * .85, obstacle.z + obstacle.d / 2 + .1, warm, 3)
    if (obstacle.kind === 'checkout') fixture(obstacle.x + obstacle.w * .33, obstacle.h + .28, obstacle.z + obstacle.d * .18, cool, 2.4)
  }

  // Flush door jambs mark both sides of each opening without narrowing the path.
  for (const door of state.doorways) {
    const span = door.horizontal ? door.w : door.d
    const depth = (door.horizontal ? door.d : door.w) - .35
    for (const sign of [-1, 1]) {
      const offset = sign * (span / 2 + .1)
      const x = door.x + (door.horizontal ? offset : 0)
      const z = door.z + (door.horizontal ? 0 : offset)
      const jamb = new Model.Group()
      jamb.position.set(x, 0, z)
      if (!door.horizontal) jamb.rotation.y = -Math.PI / 2
      const strip = (mat: Model.Surface, y: number, w: number, h: number, d: number) => {
        const mesh = new Model.Mesh(Model.box(w, h, d), mat)
        mesh.position.y = y
        jamb.add(mesh)
      }
      strip(palette.darkMetal, .97, .25, 1.94, depth + .16)
      strip(palette.hazard, .3, .26, .15, depth + .18)
      strip(palette.glow('#ffdb96'), 1.48, .1, .72, depth + .19)
      strip(palette.glow('#ffbc5f'), 1.02, .1, .07, depth + .19)
      root.add(jamb)
      fixture(x + (door.horizontal ? 0 : depth * .6), 1.42, z + (door.horizontal ? depth * .6 : 0), warm, 2.85)
    }
  }
  ctx.resetTransform()
  weatherSurface(ctx, wear, true)
  return Model.canvasTexture(canvas)
}

export function paintRaidDetails(ctx: CanvasRenderingContext2D, state: RaidState, scale: number, random: () => number) {
  ctx.save()
  ctx.scale(scale, scale)
  // Contact shadows also anchor the scenery when real-time shadows are off.
  ctx.fillStyle = '#0d2035'
  for (const o of state.obstacles) {
    if (o.h < .3 || o.kind === 'tree' || o.kind === 'lamp') continue
    // Directional shadows remain legible on the low graphics preset.
    ctx.globalAlpha = .44
    const l = o.x - o.w * .5, r = o.x + o.w * .5, t = o.z - o.d * .5, b = o.z + o.d * .5
    ctx.beginPath()
    ctx.moveTo(l, b)
    ctx.lineTo(r, t)
    ctx.lineTo(r + o.h * .82, t + o.h * .18)
    ctx.lineTo(r + o.h * .82, b + o.h * .18)
    ctx.lineTo(l + o.h * .82, b + o.h * .18)
    ctx.fill()
    for (let i = 1; i <= 6; i++) {
      const r = .012 * i * i
      ctx.globalAlpha = .12 - i * .014
      ctx.fillRect(o.x - o.w / 2 - r, o.z - o.d / 2 - r, o.w + r * 2, o.d + r * 2)
    }
  }
  ctx.globalAlpha = 1
  for (const door of state.doorways) {
    ctx.save()
    ctx.translate(door.x, door.z)
    if (!door.horizontal) ctx.rotate(Math.PI / 2)
    const half = (door.horizontal ? door.w : door.d) * .5
    ctx.fillStyle = '#15252e'
    ctx.fillRect(-half, -.55, 2 * half, 1.1)
    ctx.fillStyle = '#839294'
    for (let u = -half + .08; u < half; u += .16) ctx.fillRect(u, -.3, .065, .6)
    ctx.transform(1, 0, -.45, 1, 0, 0)
    ctx.fillStyle = '#efb551'
    for (let u = -half + .14; u < half - .22; u += .4) {
      ctx.fillRect(u + .2, .36, .21, .17)
      ctx.fillRect(u - .2, -.53, .21, .17)
    }
    ctx.restore()
  }
  for (const zone of state.zones) {
    if (zone.surface === 'snow' || zone.surface === 'ice') continue
    for (let i = 0; i < zone.w * zone.d * .55; i++) {
      ctx.save()
      ctx.translate(zone.x + (random() - .5) * zone.w, zone.z + (random() - .5) * zone.d)
      ctx.rotate(random() * Math.PI)
      ctx.fillStyle = random() < .6 ? '#d9ebfa38' : '#0b1b323d'
      ctx.fillRect(0, 0, random() * .32 + .06, random() * .1 + .03)
      ctx.restore()
    }
  }
  // Recessed landing pad and approach arrows, aligned with the extraction radius.
  ctx.translate(EXTRACTION_POINT.x, EXTRACTION_POINT.z)
  ctx.save()
  ctx.translate(2.85, 1.4)
  ctx.rotate(-Math.PI / 2)
  ctx.fillStyle = '#c9d7d6a8'
  ctx.font = '900 1.08px sans-serif'
  ctx.fillText('EVAC', 0, 0)
  ctx.fillStyle = '#fdb654'
  for (let i = 0; i < 8; i++) ctx.fillRect(i * .36, .15, .23, .12)
  ctx.restore()
  ctx.fillStyle = '#142532'
  ctx.beginPath()
  ctx.arc(0, 0, 1.9, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#709798'
  ctx.lineWidth = .06
  ctx.beginPath()
  ctx.arc(0, 0, 1.22, 0, Math.PI * 2)
  ctx.stroke()
  for (let i = 0; i < 48; i++) {
    ctx.rotate(Math.PI / 24)
    ctx.fillStyle = i % 6 < 2 ? '#ecb768' : '#425967'
    ctx.fillRect(1.56, -.075, .29, .15)
    ctx.fillStyle = '#3d5360'
    ctx.fillRect(.6, -.035, .5, .07)
  }
  ctx.strokeStyle = '#c1dfcb'
  ctx.lineWidth = .12
  for (const x of [3.36, 3.8]) {
    ctx.beginPath()
    ctx.moveTo(x + .32, -.5)
    ctx.lineTo(x, 0)
    ctx.lineTo(x + .32, .5)
    ctx.stroke()
  }
  ctx.restore()
}
