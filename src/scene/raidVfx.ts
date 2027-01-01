import { Layer } from '@galacean/engine-core'
import * as Model from './model'
import type { Viewport } from './galacean/viewport'
import type { RaidPalette } from './raidModels'
import type { RaidEvent, RaidLootItem, RaidState } from '../game/raid'
import { EXTRACTION_POINT, MELEE_ATTACKS, RAID_MUZZLE_OFFSET, RAID_SHOT_HEIGHT, raiderShotRange, raiderWeapon, shotPathDistance, slamRadius } from '../game/raid'
import { isPointVisible } from '../game/raidFog'
import { FIREARMS, isFirearm } from '../game/firearms'
import { GUNFIRE } from './raidGunfire'
import { makeJetTexture, makeShockTexture } from './raidFlash'
import { createRaidStreaks } from './raidStreaks'

interface Particle {
  node: Model.Mesh
  poolKeyGeom: Model.Geometry
  poolKeyMat: Model.Surface
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  gravity: number
  drag: number
  bounce: boolean
  spinX: number
  spinY: number
  spinZ: number
  startScale: number
  endScale: number
  elongated?: boolean
  aspect?: number
  flat?: boolean
  sweepStart?: number
  sweepEnd?: number
}

interface LootOrb {
  node: Model.Mesh
  mat: Model.Surface
  vx: number
  vy: number
  vz: number
  age: number
  hoverTime: number
}

interface EnemyTelegraphView {
  root: Model.Group
  laser: Model.Mesh
  lunge: Model.Mesh
  slamOuter: Model.Mesh
  slamFill: Model.Mesh
}

function makeSpriteTexture(kind: 'glow' | 'smoke' | 'ring' | 'slash' | 'cross' | 'footprint' | 'danger' | 'dash' | 'fracture' | 'flare' | 'fire' | 'blade') {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 128, 128)
  if (kind === 'glow') {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 62)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(.28, 'rgba(255,255,255,.78)')
    g.addColorStop(.62, 'rgba(255,255,255,.22)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  } else if (kind === 'flare') {
    ctx.translate(64, 64)
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 63)
    halo.addColorStop(0, '#fff')
    halo.addColorStop(.16, '#fffd')
    halo.addColorStop(.34, '#fff6')
    halo.addColorStop(.66, '#fff1')
    halo.addColorStop(1, '#fff0')
    ctx.fillStyle = halo
    ctx.fillRect(-64, -64, 128, 128)
    ctx.shadowBlur = 5
    ctx.shadowColor = '#fff'
    for (let i = 0; i < 18; i++) {
      ctx.rotate(Math.PI / 9)
      const r = i % 9 === 8 ? 64 : 21 + i * 23 % 33
      const w = i % 3 === 2 ? 6 : 2
      ctx.fillStyle = i % 3 === 2 ? '#fff' : '#fffb'
      ctx.beginPath()
      ctx.moveTo(0, -w)
      ctx.lineTo(r, 0)
      ctx.lineTo(0, w)
      ctx.fill()
    }
  } else if (kind === 'fire') {
    // Distort several overlapping flame fronts. The cool rim also doubles as
    // the edge of the soot decal when multiplied by a near-black tint.
    const image = ctx.createImageData(128, 128)
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const i = (y * 128 + x) * 4
      const px = x - 64 + Math.sin(y * .19) * 4
      const py = y - 64 + Math.cos(x * .26) * 4
      const d = Math.hypot(px, py)
      const curl = Math.sin(px * .18 + py * .09) + Math.sin(.24 * py - .12 * px)
        + Math.cos(.38 * px + Math.sin(py * .16) * 4) * .52 + Math.sin(.72 * py + .81 * px) * .29
      const heat = Math.max(0, (48 - d + curl * 8) / 45)
      const rim = Math.max(0, Math.min(1, (61 - d) / 9))
      image.data[i] = heat * 810
      image.data[i + 1] = 13 + heat * 305
      image.data[i + 2] = 10 + heat ** 3 * 202
      image.data[i + 3] = Math.min(245, heat * 975) * rim
    }
    ctx.putImageData(image, 0, 0)
  } else if (kind === 'blade') {
    ctx.translate(64, 64)
    ctx.shadowColor = '#54ceff'
    ctx.shadowBlur = 6
    for (let i = 0; i < 4; i++) {
      const r = 51 + i * 3
      ctx.fillStyle = ['#0ae2ff68', '#44ecffbc', '#fff', '#c3ffff'][i]
      ctx.beginPath()
      ctx.arc(0, 0, r, -1.45 + .12 * i, 1.32 - .08 * i)
      ctx.quadraticCurveTo(54 + i * 15, 8, Math.cos(-1.45 + .12 * i) * r, Math.sin(-1.45 + .12 * i) * r)
      ctx.fill()
    }
  } else if (kind === 'smoke') {
    for (const [cx, cy, r, a] of [[64, 64, 44, .55], [46, 56, 30, .4], [82, 58, 30, .38], [62, 82, 28, .35]] as const) {
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r)
      g.addColorStop(0, `rgba(255,255,255,${a})`)
      g.addColorStop(.7, `rgba(240,248,252,${a * .45})`)
      g.addColorStop(1, 'rgba(240,248,252,0)')
      ctx.fillStyle = g
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill()
    }
  } else if (kind === 'fracture') {
    ctx.translate(64, 64)
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 62)
    glow.addColorStop(0, '#c9ffffce')
    glow.addColorStop(.53, '#52caff70')
    glow.addColorStop(1, '#27bfff00')
    ctx.fillStyle = glow
    ctx.fillRect(-64, -64, 128, 128)
    ctx.strokeStyle = '#dfffff'
    ctx.shadowColor = '#84efff'
    ctx.shadowBlur = 4
    for (let i = 0; i < 11; i++) {
      ctx.rotate(.57)
      const bend = i % 2 ? -1 : 1
      ctx.lineWidth = i % 3 ? 1.2 : 2.2
      ctx.beginPath()
      ctx.moveTo(3, 0)
      ctx.lineTo(22, 5 * bend)
      ctx.lineTo(31, -2 * bend)
      ctx.lineTo(49 + i % 4 * 4, 5 * bend)
      ctx.moveTo(22, 5 * bend)
      ctx.lineTo(29, 14 * bend)
      ctx.lineTo(44, 17 * bend)
      ctx.stroke()
    }
  } else if (kind === 'danger') {
    ctx.translate(64, 64)
    ctx.strokeStyle = '#fff'
    ctx.fillStyle = '#ffffff25'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.arc(0, 0, 62, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    for (let i = 0; i < 32; i++) {
      ctx.rotate(Math.PI / 16)
      ctx.fillStyle = i % 4 ? '#ffffff99' : '#fff'
      ctx.fillRect(58, -1, i % 4 ? 2 : 4, 2)
      if (i % 8 === 0) {
        ctx.beginPath()
        ctx.moveTo(54, -6)
        ctx.lineTo(48, 0)
        ctx.lineTo(54, 6)
        ctx.stroke()
      }
    }
  } else if (kind === 'dash') {
    ctx.fillStyle = '#ffffff55'
    ctx.fillRect(0, 0, 128, 128)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 5
    ctx.strokeRect(0, 0, 128, 128)
    for (let x = 12; x < 120; x += 30) {
      ctx.beginPath()
      ctx.moveTo(x, 32)
      ctx.lineTo(x + 12, 64)
      ctx.lineTo(x, 96)
      ctx.stroke()
    }
  } else if (kind === 'ring') {
    const g = ctx.createRadialGradient(64, 64, 34, 64, 64, 62)
    g.addColorStop(0, 'rgba(255,255,255,0)')
    g.addColorStop(.48, 'rgba(255,255,255,0)')
    g.addColorStop(.74, 'rgba(255,255,255,.92)')
    g.addColorStop(.9, 'rgba(255,255,255,.55)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  } else if (kind === 'slash') {
    ctx.save()
    ctx.translate(64, 64)
    const grad = ctx.createRadialGradient(0, 0, 22, 0, 0, 62)
    grad.addColorStop(0, 'rgba(18,120,165,0)')
    grad.addColorStop(.45, 'rgba(32,188,238,.55)')
    grad.addColorStop(.76, 'rgba(128,242,255,.96)')
    grad.addColorStop(.92, 'rgba(255,255,255,1)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(0, 0, 62, -1.15, 1.15)
    ctx.arc(0, 0, 24, 1.15, -1.15, true)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  } else if (kind === 'cross') {
    ctx.fillStyle = '#ffffff'
    ctx.shadowColor = '#ffffff'
    ctx.shadowBlur = 12
    ctx.fillRect(50, 22, 28, 84)
    ctx.fillRect(22, 50, 84, 28)
  } else {
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 46)
    g.addColorStop(0, 'rgba(22,38,48,.34)')
    g.addColorStop(.7, 'rgba(22,38,48,.16)')
    g.addColorStop(1, 'rgba(22,38,48,0)')
    ctx.fillStyle = g
    ctx.save(); ctx.scale(.62, 1); ctx.translate(38, 0)
    ctx.beginPath(); ctx.arc(64, 64, 44, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
  }
  const tex = Model.canvasTexture(canvas)
  tex.mipmaps = false
  return tex
}

export function createRaidVfx(effectsRoot: Model.Group, palette: RaidPalette, renderer: Viewport, reducedMotion: MediaQueryList) {
  const streaks = createRaidStreaks(effectsRoot)
  const textures = {
    jet: makeJetTexture(false),
    frostJet: makeJetTexture(true),
    shock: makeShockTexture(),
    flare: makeSpriteTexture('flare'),
    fire: makeSpriteTexture('fire'),
    blade: makeSpriteTexture('blade'),
    glow: makeSpriteTexture('glow'),
    smoke: makeSpriteTexture('smoke'),
    ring: makeSpriteTexture('ring'),
    danger: makeSpriteTexture('danger'),
    fracture: makeSpriteTexture('fracture'),
    dash: makeSpriteTexture('dash'),
    slash: makeSpriteTexture('slash'),
    cross: makeSpriteTexture('cross'),
    footprint: makeSpriteTexture('footprint'),
  }
  const mats: Model.Surface[] = []
  const unlit = (opts: Model.SurfaceOptions) => {
    const m = new Model.Unlit({ depthWrite: false, ...opts })
    mats.push(m)
    return m
  }

  const mMuzzleWhite = unlit({ color: '#fff4d6', transparent: true, opacity: .88, additive: true })
  const mMuzzleOrange = unlit({ color: '#ffae4a', transparent: true, opacity: .86 })
  const mTracerAlly = unlit({ color: '#f5dc9e', transparent: true, opacity: .76 })
  const mTracerDrone = unlit({ color: '#a2e4f5', transparent: true, opacity: .68 })
  const mTracerWheelbot = unlit({ color: '#ffd082', transparent: true, opacity: .8 })
  const mTracerEnemy = unlit({ color: '#ff6e48', transparent: true, opacity: .88 })
  const mBulletWake = unlit({ color: '#dce6ec', transparent: true, opacity: .18 })
  const mSparkGold = unlit({ color: '#ffcf6b', transparent: true, opacity: .92 })
  const mSparkCrit = unlit({ color: '#ffe588', transparent: true, opacity: .96 })
  const mSparkRed = unlit({ color: '#e85848', transparent: true, opacity: .9 })
  const mSparkIce = unlit({ color: '#9cd8ee', transparent: true, opacity: .82 })
  const mSmokeLight = unlit({ map: textures.smoke, color: '#8da3b2', transparent: true, opacity: .34, doubleSided: true })
  const mGunSmoke = unlit({ map: textures.smoke, color: '#c7e2ef', transparent: true, opacity: .38, doubleSided: true })
  const mSmokeDark = unlit({ map: textures.smoke, color: '#192733', transparent: true, opacity: .84, doubleSided: true })
  const mFireGlow = unlit({ map: textures.fire, transparent: true, doubleSided: true })
  const mFireCore = unlit({ map: textures.glow, color: '#ffe7a6', transparent: true, opacity: .86, additive: true, doubleSided: true })
  const light = (map: Model.TextureSource, color: string, opacity = 1) =>
    unlit({ map, color, transparent: true, additive: true, doubleSided: true, opacity })
  const hot = light(textures.flare, '#ffb342')
  const jet = light(textures.jet, '#ffffff')
  const frostJet = light(textures.frostJet, '#ffffff')
  const shock = light(textures.shock, '#ffae57', .72)
  const frostShock = light(textures.shock, '#74e6ff', .84)
  const frozen = light(textures.flare, '#4cefff')
  const glint = light(textures.flare, '#fff8de')
  const iceSpill = light(textures.glow, '#13b5ff', .75)
  const amberSpill = light(textures.glow, '#ff6b18', .83)
  const mintSpill = light(textures.glow, '#29ffb8', .6)
  const mRingAmber = unlit({ map: textures.ring, color: '#f5a64a', transparent: true, opacity: .75, doubleSided: true })
  const mRingRed = unlit({ map: textures.ring, color: '#eb4d3d', transparent: true, opacity: .78, doubleSided: true })
  const mRingCyan = unlit({ map: textures.ring, color: '#58cce8', transparent: true, opacity: .7, doubleSided: true })
  const mFracture = unlit({ map: textures.fracture, transparent: true, additive: true, opacity: .86, doubleSided: true })
  const mRingGreen = unlit({ map: textures.ring, color: '#2ce08e', transparent: true, opacity: .85, doubleSided: true })
  const mSlash = light(textures.blade, '#63caff', .86)
  const mSlashHot = light(textures.blade, '#ffffff')
  const mHealCross = unlit({ map: textures.cross, color: '#2fe68e', transparent: true, opacity: .95, doubleSided: true })
  const mFootprint = unlit({ map: textures.footprint, color: '#ffffff', transparent: true, opacity: .78, doubleSided: true })
  const mScorch = unlit({ map: textures.fire, color: '#181d21', transparent: true, opacity: .85, doubleSided: true })
  const mLootGold = unlit({ color: '#ffc233', transparent: true, opacity: .98 })
  const mLootMint = unlit({ color: '#3ae598', transparent: true, opacity: .96 })
  const mLootCyan = unlit({ color: '#39ccf0', transparent: true, opacity: .95 })

  // Shared geometries
  const gPlane = Model.plane(1, 1)
  const gSpark = Model.octahedron(.034)
  const gShard = Model.box(.044, .044, .09)
  const gDebris = Model.box(.14, .026, .23)
  const gSpire = Model.cone(.24, 1.75, 5)
  const glacialIce = palette.surface('#6acbea', .25)
  const gShell = Model.cylinder(.022, .022, .078, 8)
  const gOrb = Model.octahedron(.13)
  const gTracer = Model.cylinder(.012, .012, 1, 6)
  const gBolt = Model.capsule(.026, .24, 4, 8)
  const gFlashCone = Model.cone(.075, .24, 6)

  // The loading frame draws these meshes under the ground. Keeping the hidden
  // meshes attached afterwards also keeps their GPU resources between shots.
  const combatAssets = new Model.Group()
  combatAssets.position.set(EXTRACTION_POINT.x, -1, EXTRACTION_POINT.z)
  combatAssets.add(
    new Model.Mesh(gFlashCone, mMuzzleOrange),
    ...[jet, frostJet, shock, frostShock].map(mat => new Model.Mesh(gPlane, mat)),
    new Model.Mesh(gTracer, mTracerAlly),
    new Model.Mesh(gTracer, mTracerDrone),
    new Model.Mesh(gTracer, mTracerWheelbot),
    new Model.Mesh(gTracer, mTracerEnemy),
    new Model.Mesh(gTracer, mBulletWake),
    new Model.Mesh(gShell, palette.brass),
    new Model.Mesh(gShell, palette.crimson),
    new Model.Mesh(gBolt, mMuzzleWhite),
    new Model.Mesh(gSpark, mSparkGold),
    new Model.Mesh(gShard, mSparkIce),
    new Model.Mesh(gSpire, glacialIce),
    new Model.Mesh(gSpark, mSparkRed),
    new Model.Mesh(gSpark, mSparkCrit),
    ...[hot, frozen, glint, mSlashHot, amberSpill, iceSpill, mFireCore, mFireGlow, mSmokeLight, mGunSmoke, mSmokeDark, mRingAmber, mRingRed, mScorch].map(mat => new Model.Mesh(gPlane, mat)),
  )
  effectsRoot.add(combatAssets)

  // Galacean keys shader variants by the number of enabled point lights.
  // A culling mask lets an idle flash skip lighting while keeping that count fixed.
  const muzzleLight = renderer.pointLight()
  muzzleLight.cullingMask = Layer.Nothing
  muzzleLight.distance = 3.8

  const blastLight = renderer.pointLight()
  blastLight.cullingMask = Layer.Nothing
  blastLight.distance = 10
  blastLight.color.set(4.5, 1.8, .45, 1)

  let muzzleLightLife = 0
  let blastLightLife = 0
  let rollX = 0, rollZ = 0, rolling = false
  let nextCharge = 0
  let bountyDelay = 0
  const prize = new Model.Group()
  const gem = new Model.Mesh(gOrb, mLootGold)
  const shine = new Model.Mesh(gPlane, hot)
  shine.rotation.set(-Math.PI / 3, Math.PI / 6, 0)
  prize.add(gem, shine)
  effectsRoot.add(prize)

  // Player tactical laser sight, buckshot spread & melee cleave indicator
  const aimGroup = new Model.Group()
  const laserMat = unlit({ color: '#9ed6e6', transparent: true, opacity: .24, doubleSided: true })
  const spreadMat = unlit({ color: '#e6b873', transparent: true, opacity: .18, doubleSided: true })
  const meleeArcMat = unlit({ map: textures.slash, color: '#2ac4f0', transparent: true, opacity: .28, doubleSided: true })
  const laserBeam = new Model.Mesh(gPlane, laserMat)
  laserBeam.rotation.x = -Math.PI / 2
  laserBeam.position.y = .05
  aimGroup.add(laserBeam)
  const spreadLeft = new Model.Mesh(gPlane, spreadMat)
  const spreadRight = new Model.Mesh(gPlane, spreadMat)
  for (const s of [spreadLeft, spreadRight]) { s.rotation.x = -Math.PI / 2; s.position.y = .045; aimGroup.add(s) }
  const meleeRangeArc = new Model.Mesh(gPlane, meleeArcMat)
  meleeRangeArc.rotation.x = -Math.PI / 2
  meleeRangeArc.position.y = .04
  aimGroup.add(meleeRangeArc)
  effectsRoot.add(aimGroup)

  // Diegetic extraction compass chevron orbiting the player
  const compassRoot = new Model.Group()
  const compassMat = unlit({ color: '#7cf2b4', transparent: true, opacity: .82, additive: true, doubleSided: true })
  const compassArrow = new Model.Mesh(Model.cone(.12, .26, 4), compassMat)
  compassArrow.rotation.x = Math.PI / 2
  compassArrow.position.set(0, .06, .95)
  compassRoot.add(compassArrow)
  effectsRoot.add(compassRoot)

  // Persistent enemy telegraph meshes & pooled projectile/particle views
  const telegraphs = new Map<number, EnemyTelegraphView>()
  const projectileNodes = new Map<number, Model.Group>()
  const projectilePool: Model.Group[] = []
  const particles: Particle[] = []
  const lootOrbs: LootOrb[] = []
  const meshPools = new Map<Model.Geometry, Map<Model.Surface, Model.Mesh[]>>()
  const activeTelegraphIds = new Set<number>()
  const activeProjIds = new Set<number>()
  const MAX_PARTICLES = 180

  const _vStart = new Model.Vector3()
  const _vEnd = new Model.Vector3()
  const _vDelta = new Model.Vector3()
  const _vDir = new Model.Vector3()
  const _vMuzzle = new Model.Vector3()
  const _vUp = new Model.Vector3(0, 1, 0)
  const _vLight = new Model.Vector3()

  function acquireMesh(geom: Model.Geometry, mat: Model.Surface) {
    let byMat = meshPools.get(geom)
    if (!byMat) {
      byMat = new Map()
      meshPools.set(geom, byMat)
    }
    const list = byMat.get(mat)
    const recycled = list?.pop()
    if (recycled) {
      recycled.useQuaternion = false
      recycled.rotation.set(0, 0, 0)
      recycled.scale.set(1, 1, 1)
      recycled.renderOrder = 0
      recycled.visible = true
      return recycled
    }
    const node = new Model.Mesh(geom, mat)
    effectsRoot.add(node)
    return node
  }

  function releaseMesh(node: Model.Mesh, geom: Model.Geometry, mat: Model.Surface) {
    node.visible = false
    let byMat = meshPools.get(geom)
    if (!byMat) {
      byMat = new Map()
      meshPools.set(geom, byMat)
    }
    let list = byMat.get(mat)
    if (!list) {
      list = []
      byMat.set(mat, list)
    }
    list.push(node)
  }

  const mTeleLaser = unlit({ color: '#ff4a36', transparent: true, opacity: .9, doubleSided: true })
  const mTeleLunge = unlit({ map: textures.dash, color: '#ff6d42', transparent: true, opacity: .92, doubleSided: true })
  const mTeleSlamOuter = unlit({ map: textures.danger, color: '#ff4933', transparent: true, opacity: .96, doubleSided: true })
  const mTeleSlamFill = unlit({ map: textures.danger, color: '#ff953f', transparent: true, opacity: .8, doubleSided: true })

  function addParticle(p: Particle) {
    if (particles.length >= MAX_PARTICLES) {
      let recycleIndex = 0
      for (let i = 0; i < particles.length; i++) {
        if (particles[i]!.maxLife < 5) { recycleIndex = i; break }
      }
      const oldest = particles[recycleIndex]!
      releaseMesh(oldest.node, oldest.poolKeyGeom, oldest.poolKeyMat)
      particles.splice(recycleIndex, 1)
    }
    if (!p.elongated) p.node.scale.set(p.startScale, p.startScale * (p.aspect ?? 1), p.startScale)
    particles.push(p)
  }

  function illuminate(x: number, z: number, life: number, cold: boolean, power = 1) {
    if (blastLightLife > life) return
    blastLightLife = life
    blastLight.cullingMask = Layer.Everything
    blastLight.distance = life > .2 ? 8 : 4
    blastLight.entity.transform.position.set(x, 1.65, z)
    blastLight.color.set(cold ? .28 : 5.2, cold ? 3.8 : 1.85, cold ? 6 : .33, 1)
    blastLight.color.scale(power * (reducedMotion.matches ? .32 : 1))
  }

  function flare(x: number, y: number, z: number, mat: Model.Surface, size: number, life: number) {
    const node = acquireMesh(gPlane, mat)
    // Offset along the camera axis so the core sits on the visible surface of
    // the target, preserving screen position and the depth of foreground walls.
    node.position.set(x + .65, y + .65 * Math.SQRT2, z + .65)
    node.rotation.set(-Math.PI / 3, Math.PI / 6, Math.PI / 6 + Math.random() * .42)
    node.renderOrder = 5
    addParticle({
      node, poolKeyGeom: gPlane, poolKeyMat: mat, vx: 0, vy: 0, vz: 0, life, maxLife: life,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
      startScale: size * (reducedMotion.matches ? .62 : 1), endScale: .05,
    })
  }

  function debris(x: number, z: number, count: number, kind: 'ore' | 'ice' | 'scrap') {
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + Math.random() * .4
      const v = (kind === 'ore' ? 2.8 : 5.5) * (.55 + Math.random() * .75)
      const life = .58 + Math.random() * .63
      const mat = kind === 'ice' ? (i % 2 ? glacialIce : mSparkIce)
        : kind === 'ore' ? (i % 3 ? mLootGold : palette.brass) : i % 2 ? palette.darkMetal : palette.metal
      const node = acquireMesh(gDebris, mat)
      node.position.set(x, .72, z)
      node.rotation.set(a, i, a * 2)
      addParticle({
        node, poolKeyGeom: gDebris, poolKeyMat: mat, life, maxLife: life,
        vx: Math.cos(a) * v, vy: 2.35 + Math.random() * 3.6, vz: Math.sin(a) * v,
        gravity: 15, drag: 1.8, bounce: true, spinX: 6 + i, spinY: 4, spinZ: -7,
        startScale: .75 + Math.random() * .85, endScale: .08,
      })
    }
  }

  function spawnRing(x: number, y: number, z: number, mat: Model.Surface, startScale: number, endScale: number, life: number) {
    const node = acquireMesh(gPlane, mat)
    node.position.set(x, y, z)
    node.rotation.set(-Math.PI / 2, 0, 0)
    node.scale.fill(startScale)
    node.renderOrder = 3
    addParticle({
      node, poolKeyGeom: gPlane, poolKeyMat: mat, vx: 0, vy: 0, vz: 0, life, maxLife: life,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
      startScale, endScale, flat: true,
    })
  }

  function spawnSmoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, startScale: number, endScale: number, life: number, tone: 'light' | 'gun' | 'dark' = 'light') {
    const mat = tone === 'dark' ? mSmokeDark : tone === 'gun' ? mGunSmoke : mSmokeLight
    const node = acquireMesh(gPlane, mat)
    node.position.set(x, y, z)
    node.rotation.set(-Math.PI / 3, Math.PI / 4, Math.random() * Math.PI * 2)
    node.scale.fill(startScale)
    node.renderOrder = 3
    addParticle({
      node, poolKeyGeom: gPlane, poolKeyMat: mat, vx, vy, vz, life, maxLife: life,
      gravity: -.25, drag: 2.6, bounce: false, spinX: 0, spinY: 0, spinZ: (Math.random() - .5) * 2.5,
      startScale, endScale,
    })
  }

  function spawnSparks(x: number, y: number, z: number, count: number, mat: Model.Surface, speed: number, dirX = 0, dirZ = 0, dirBias = 0) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = speed * (.4 + Math.random() * .85)
      const vx = Math.cos(a) * sp * (1 - dirBias) + dirX * sp * (dirBias + .4)
      const vz = Math.sin(a) * sp * (1 - dirBias) + dirZ * sp * (dirBias + .4)
      const vy = 1.2 + Math.random() * speed * .65
      const geom = Math.random() > .35 ? gSpark : gShard
      const node = acquireMesh(geom, mat)
      node.position.set(x, y, z)
      const sz = .65 + Math.random() * .85
      node.scale.fill(sz)
      addParticle({
        node, poolKeyGeom: geom, poolKeyMat: mat, vx, vy, vz, life: .28 + Math.random() * .32, maxLife: .6,
        gravity: 8.2, drag: 1.4, bounce: true,
        spinX: 8 + Math.random() * 8, spinY: 6, spinZ: 8,
        startScale: sz, endScale: .04,
      })
    }
  }

  function spawnTracer(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: Model.Surface, maxStreak = 1.45, thickness = 1) {
    _vStart.set(x0, y0, z0)
    _vEnd.set(x1, y1, z1)
    _vDelta.copyFrom(_vEnd).subtract(_vStart)
    const len = _vDelta.length()
    if (len < .08) return
    _vDelta.normalize()

    // Fast-flying short ballistic bullet streak (travels from muzzle to impact, never a static laser beam).
    const streakLen = Math.min(len, maxStreak)
    const travelDist = Math.max(0, len - streakLen)
    const speed = 72
    const flightLife = Math.max(.04, Math.min(.095, len / speed))
    const bullet = acquireMesh(gTracer, mat)
    bullet.position.set(x0 + _vDelta.x * streakLen * .5, y0 + _vDelta.y * streakLen * .5, z0 + _vDelta.z * streakLen * .5)
    bullet.scale.set(thickness, streakLen, thickness)
    bullet.useQuaternion = true
    Model.rotateBetween(_vUp, _vDelta, bullet.orientation)
    bullet.renderOrder = 3
    const vel = travelDist / flightLife
    addParticle({
      node: bullet, poolKeyGeom: gTracer, poolKeyMat: mat, vx: _vDelta.x * vel, vy: _vDelta.y * vel, vz: _vDelta.z * vel,
      life: flightLife, maxLife: flightLife,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
      startScale: thickness, endScale: thickness * .35, elongated: true,
    })

    // Hair-thin fading gunpowder air wake along the trajectory.
    const wake = acquireMesh(gTracer, mBulletWake)
    wake.position.set((x0 + x1) * .5, (y0 + y1) * .5, (z0 + z1) * .5)
    wake.scale.set(thickness * .42, len, thickness * .42)
    wake.useQuaternion = true
    Model.rotateBetween(_vUp, _vDelta, wake.orientation)
    wake.renderOrder = 2
    addParticle({
      node: wake, poolKeyGeom: gTracer, poolKeyMat: mBulletWake, vx: 0, vy: 0, vz: 0, life: .075, maxLife: .075,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
      startScale: thickness * .42, endScale: .04, elongated: true,
    })
  }

  function spawnImpact(x: number, z: number, angle: number, kind: 'obstacle' | 'barrel', weapon?: keyof typeof GUNFIRE) {
    const dx = Math.cos(angle), dz = Math.sin(angle)
    const icy = weapon === 'rifle' && kind === 'obstacle'
    const scatter = weapon === 'shotgun'
    flare(x, RAID_SHOT_HEIGHT, z, icy ? frozen : hot, scatter ? .78 : icy ? 1.65 : 1.2, .13)
    streaks.spray(x - dx * .12, RAID_SHOT_HEIGHT, z - dz * .12, scatter ? 4 : 8, 5, icy ? 'ice' : 'gold', -dx, -dz)
    if (kind === 'obstacle') {
      spawnSparks(x, RAID_SHOT_HEIGHT, z, scatter ? 1 : 3, icy ? mSparkIce : mSparkGold, 2.2, -dx, -dz, .55)
      spawnSmoke(x, RAID_SHOT_HEIGHT, z, -dx * .78, .44, -dz * .78, .14, scatter ? .43 : .85, .32, 'gun')
    } else {
      spawnSparks(x, .72, z, 5, mSparkGold, 2.8, -dx, -dz, .45)
    }
  }

  function muzzleSprite(mat: Model.Surface, angle: number, width: number, aspect: number, life: number, offset: number, drift: number) {
    const node = acquireMesh(gPlane, mat)
    node.useQuaternion = true
    Model.Quaternion.rotationYawPitchRoll(Math.PI / 4, -Math.PI / 4, angle, node.orientation)
    node.renderOrder = 5
    node.position.copyFrom(_vMuzzle).addScaledVector(_vDir, offset)
    addParticle({
      node, poolKeyGeom: gPlane, poolKeyMat: mat, life, maxLife: life,
      vx: _vDir.x * drift, vy: _vDir.y * drift, vz: _vDir.z * drift,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0, flat: true,
      startScale: width, endScale: .03, aspect,
    })
  }

  function spawnShot(shot: Extract<RaidEvent, { type: 'shot' }>, source: 'player' | 'ally' | 'enemy', gun?: Model.Group | null) {
    const { x, z, angle, weapon, pellets } = shot
    const dx = Math.cos(angle), dz = Math.sin(angle)
    const playerShot = source === 'player'
    const cold = playerShot && weapon === 'rifle'
    const profile = GUNFIRE[weapon]
    const flashLife = playerShot ? profile.flashLife : .052
    _vMuzzle.set(x + dx * RAID_MUZZLE_OFFSET, RAID_SHOT_HEIGHT, z + dz * RAID_MUZZLE_OFFSET)
    _vDir.set(dx, 0, dz)
    if (gun?.userData.muzzle) {
      gun.updateWorldMatrix(true, false)
      _vMuzzle.copyFrom(gun.userData.muzzle).transformCoordinate(gun.matrixWorld)
    }
    const { x: mx, y: my, z: mz } = _vMuzzle
    const center = pellets[Math.floor(pellets.length / 2)]
    const ahead = center ? (center.endX - mx) * dx + (center.endZ - mz) * dz : 0
    if (playerShot && center) {
      // Align with the actual projected path instead of the recoiling prop.
      if (ahead > .08) _vDir.set(center.endX - mx, RAID_SHOT_HEIGHT - my, center.endZ - mz).normalize()
      const u = Math.SQRT1_2 * (_vDir.x - _vDir.z)
      const v = Math.SQRT1_2 * _vDir.y - .5 * (_vDir.x + _vDir.z)
      const screenAngle = Math.atan2(v, u)
      const length = Math.min(profile.flashScale, Math.max(.36, ahead)) * (reducedMotion.matches ? .6 : 1)
      const width = length * Math.hypot(u, v)
      muzzleSprite(cold ? frostJet : jet, screenAngle, width, profile.flashAspect, flashLife, length * .47, -.16 * length / flashLife)
      if (!reducedMotion.matches && ahead > 1.3) {
        muzzleSprite(cold ? frostShock : shock, screenAngle, length * .32, weapon === 'shotgun' ? 2.9 : 2.2,
          flashLife * 1.34, length * .39, length * 2.1)
      }
      flare(mx + dx * .23, my, mz + dz * .23, cold ? frozen : hot, length * .82, flashLife)
      spawnRing(mx, .06, mz, cold ? iceSpill : amberSpill, profile.flashScale * 1.54, .13, .21)
      streaks.spray(mx, my, mz, weapon === 'shotgun' ? 11 : 6, cold ? 5 : 4, cold ? 'ice' : 'gold', dx, dz)
    } else {
      const flash = acquireMesh(gFlashCone, mMuzzleOrange)
      const size = profile.flashScale * .4
      flash.position.copyFrom(_vMuzzle).addScaledVector(_vDir, .11 * size)
      flash.useQuaternion = true
      Model.rotateBetween(_vUp, _vDir, flash.orientation)
      addParticle({
        node: flash, poolKeyGeom: gFlashCone, poolKeyMat: mMuzzleOrange, vx: dx * .8, vy: 0, vz: dz * .8, life: flashLife, maxLife: flashLife,
        gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
        startScale: size, endScale: .14,
      })
      flare(mx, my, mz, hot, size * .65, flashLife)
    }

    // A short plume unfurls past the flash. Keep the sight line open when firing rapidly.
    const puffs = !playerShot || reducedMotion.matches ? 1 : weapon === 'shotgun' ? 3 : 2
    for (let i = 0; i < puffs; i++) {
      const speed = 1.3 + .88 * i, spread = (Math.random() - .5) * 1.35
      spawnSmoke(mx + dx * .19 * i, my, mz + dz * .19 * i,
        dx * speed - dz * spread, .76 - .23 * i, dz * speed + dx * spread,
        .18, .74 + i * .18, .32 + i * .055, 'gun')
    }
    if (weapon === 'shotgun') spawnSparks(mx, my, mz, 3, mSparkGold, 2.4, dx, dz, .7)

    // Bouncing brass shell / red 12G shotgun hull — scaled by caliber!
    const shellMat = weapon === 'shotgun' ? palette.crimson : weapon === 'rifle' ? palette.gold : palette.brass
    const shell = acquireMesh(gShell, shellMat)
    const shellScale = weapon === 'pistol' ? 1.12 : weapon === 'rifle' ? 1.6 : 1.45
    if (gun) gun.matrixWorld.getTranslation(shell.position)
    else shell.position.set(x + dx * .2, my - .05, z + dz * .2)
    shell.rotation.set(0, 0, Math.PI / 2)
    addParticle({
      node: shell, poolKeyGeom: gShell, poolKeyMat: shellMat,
      vx: -dz * (1.7 + Math.random() * .7) - dx * .3,
      vy: 2.1 + Math.random() * .6,
      vz: dx * (1.7 + Math.random() * .7) - dz * .3,
      life: 1.25, maxLife: 1.25, gravity: 7.4, drag: .5, bounce: true,
      spinX: 12, spinY: 8, spinZ: 14, startScale: shellScale, endScale: shellScale * .92,
    })

    for (const pellet of pellets) {
      if ((pellet.endX - mx) * dx + (pellet.endZ - mz) * dz > 0) {
        if (playerShot) {
          streaks.trace(mx, my, mz, pellet.endX, RAID_SHOT_HEIGHT, pellet.endZ, profile.hue, profile.tracerWidth, profile.tracerLife)
        } else {
          spawnTracer(mx, my, mz, pellet.endX, RAID_SHOT_HEIGHT, pellet.endZ, source === 'ally' ? mTracerAlly : mTracerEnemy)
        }
      }
      if (pellet.hitKind === 'obstacle' || pellet.hitKind === 'barrel') {
        const impactAngle = Math.atan2(pellet.endZ - z, pellet.endX - x)
        spawnImpact(pellet.endX, pellet.endZ, impactAngle, pellet.hitKind, playerShot ? weapon : undefined)
      }
    }

    muzzleLightLife = flashLife
    muzzleLight.cullingMask = Layer.Everything
    // Light the space ahead of the character, keeping the face readable
    // when aiming back towards the camera or standing against a wall.
    const lightOffset = playerShot ? Model.clamp(ahead, 0, .86) : 0
    const brightness = (playerShot ? 1 + profile.kick * .65 + lightOffset : 1) * (reducedMotion.matches ? .45 : 1)
    if (cold) muzzleLight.color.set(.28, 1.33, 2.2, 1)
    else muzzleLight.color.set(1.98, .95, .26, 1)
    muzzleLight.color.scale(brightness)
    _vLight.set(mx + dx * lightOffset, my + .05, mz + dz * lightOffset)
    muzzleLight.entity.transform.position = _vLight
  }

  function spawnSupportShot(kind: 'drone' | 'wheelbot', x: number, z: number, endX: number, endZ: number, angle: number) {
    const dx = Math.cos(angle), dz = Math.sin(angle)
    if (kind === 'drone') {
      const startY = 2.12
      const mx = x + dx * .18, mz = z + dz * .18
      spawnTracer(mx, startY, mz, endX, RAID_SHOT_HEIGHT, endZ, mTracerDrone, 1.3, .72)
      spawnSparks(mx, startY, mz, 2, mSparkIce, 1.6, dx, dz, .5)
      const pulse = acquireMesh(gPlane, mRingCyan)
      pulse.position.set(mx, startY, mz)
      pulse.rotation.set(-Math.PI / 3, Math.PI / 4, Math.random() * Math.PI)
      addParticle({
        node: pulse, poolKeyGeom: gPlane, poolKeyMat: mRingCyan, vx: 0, vy: 0, vz: 0, life: .08, maxLife: .08,
        gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
        startScale: .14, endScale: .32,
      })
      return
    }
    // Wheeled-legged robot kinetic twin-barrel burst
    const startY = .86
    const perpX = -dz * .065, perpZ = dx * .065
    const mx = x + dx * .54, mz = z + dz * .54
    for (const side of [-1, 1]) {
      spawnTracer(mx + perpX * side, startY, mz + perpZ * side, endX, RAID_SHOT_HEIGHT, endZ, mTracerWheelbot, 1.25, .74)
    }
    const flash = acquireMesh(gFlashCone, mMuzzleOrange)
    flash.position.set(mx + dx * .08, startY, mz + dz * .08)
    flash.useQuaternion = true
    _vDir.set(dx, 0, dz)
    Model.rotateBetween(_vUp, _vDir, flash.orientation)
    addParticle({
      node: flash, poolKeyGeom: gFlashCone, poolKeyMat: mMuzzleOrange, vx: dx * .7, vy: 0, vz: dz * .7, life: .048, maxLife: .048,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
      startScale: .72, endScale: .12,
    })
    spawnSmoke(mx, startY, mz, dx * .65, .2, dz * .65, .12, .38, .25, 'gun')
    const shell = acquireMesh(gShell, palette.brass)
    shell.position.set(x + dx * .1, startY, z + dz * .1)
    shell.rotation.set(0, 0, Math.PI / 2)
    addParticle({
      node: shell, poolKeyGeom: gShell, poolKeyMat: palette.brass, vx: -dz * 1.5, vy: 1.85, vz: dx * 1.5,
      life: 1.05, maxLife: 1.05, gravity: 7.4, drag: .5, bounce: true,
      spinX: 11, spinY: 8, spinZ: 12, startScale: .88, endScale: .82,
    })
  }

  function spawnMeleeSlash(x: number, z: number, angle: number, hitCount: number) {
    const outer = acquireMesh(gPlane, mSlash)
    outer.position.set(x + Math.cos(angle) * .45, .82, z + Math.sin(angle) * .45)
    outer.rotation.set(-Math.PI / 2, 0, -angle - .85)
    outer.scale.fill(2.45)
    outer.renderOrder = 3
    addParticle({
      node: outer, poolKeyGeom: gPlane, poolKeyMat: mSlash, vx: Math.cos(angle) * .7, vy: 0, vz: Math.sin(angle) * .7,
      life: .29, maxLife: .29, gravity: 0, drag: 2, bounce: false,
      spinX: 0, spinY: 0, spinZ: 0, startScale: 2.75, endScale: 4.15,
      sweepStart: -angle - .95, sweepEnd: -angle + .8,
    })
    const inner = acquireMesh(gPlane, mSlashHot)
    inner.position.set(x + Math.cos(angle) * .45, .86, z + Math.sin(angle) * .45)
    inner.rotation.set(-Math.PI / 2, 0, -angle - .7)
    inner.scale.fill(1.95)
    inner.renderOrder = 3
    addParticle({
      node: inner, poolKeyGeom: gPlane, poolKeyMat: mSlashHot, vx: Math.cos(angle) * .9, vy: 0, vz: Math.sin(angle) * .9,
      life: .21, maxLife: .21, gravity: 0, drag: 2, bounce: false,
      spinX: 0, spinY: 0, spinZ: 0, startScale: 2.35, endScale: 3.45,
      sweepStart: -angle - .75, sweepEnd: -angle + .9,
    })
    if (hitCount > 0) {
      const ix = x + Math.cos(angle) * 1.15, iz = z + Math.sin(angle) * 1.15
      spawnRing(ix, .15, iz, mRingCyan, .2, 1.5, .2)
      spawnSparks(ix, .85, iz, 10, mSparkCrit, 3.6, Math.cos(angle), Math.sin(angle), .45)
    }
  }

  function spawnHit(x: number, z: number, dirX: number, dirZ: number, crit: boolean, killed: boolean, target: Extract<RaidEvent, { type: 'hit' }>['target'], weapon?: keyof typeof GUNFIRE) {
    const enemy = target === 'enemy'
    const cold = weapon === 'rifle'
    const size = killed ? 3.65 : crit ? 3 : weapon ? 1.96 : 2.36
    flare(x, RAID_SHOT_HEIGHT, z, cold ? frozen : hot, size, .21)
    flare(x, RAID_SHOT_HEIGHT, z, glint, size * .53, .13)
    spawnRing(x, .065, z, cold ? iceSpill : amberSpill, size * 1.08, .12, .23)
    const offset = weapon ? .55 : 0
    illuminate(x + offset, z + offset, .15, cold, crit || killed ? .95 : .55)
    // Start just outside the silhouette so sparks are readable on a large beast.
    const bias = weapon ? .84 : .48
    streaks.spray(x + .72, 1.92, z + .72, killed ? 32 : crit ? 24 : weapon ? 12 : 18,
      killed ? 11 : crit ? 10 : 8.5, cold ? 'ice' : enemy ? 'gold' : 'ember', dirX * bias, dirZ * bias)
    const mat = !enemy ? mSparkRed : crit ? mSparkCrit : cold ? mSparkIce : mSparkGold
    spawnSparks(x, .78, z, killed ? 9 : 5, mat, killed ? 5.8 : 4, dirX, dirZ, .48)
    if (crit || killed) spawnRing(x, .08, z, cold ? mRingCyan : enemy ? mRingAmber : mRingRed, .38, killed ? 2.6 : 1.83, .28)
    if (killed) {
      debris(x, z, 5, 'scrap')
      spawnSmoke(x, .5, z, 0, .82, 0, .45, 1.45, .53)
    }
  }

  function spawnDodge(x: number, z: number, angle: number) {
    const dx = Math.cos(angle), dz = Math.sin(angle)
    rollX = x; rollZ = z
    rolling = true
    streaks.spray(x, .39, z, 9, 3.3, 'ice', -dx, -dz)
    spawnRing(x, .06, z, mRingCyan, .35, 1.65, .26)
    for (let i = 0; i < 6; i++) {
      spawnSmoke(
        x - dx * .2 + (Math.random() - .5) * .4,
        .16 + Math.random() * .2,
        z - dz * .2 + (Math.random() - .5) * .4,
        -dx * (1.2 + Math.random() * 1.3) + (Math.random() - .5) * .9,
        .5 + Math.random() * .4,
        -dz * (1.2 + Math.random() * 1.3) + (Math.random() - .5) * .9,
        .26, .85, .38 + Math.random() * .16,
      )
    }
    spawnSparks(x, .25, z, 7, mSparkIce, 2.5, -dx, -dz, .55)
  }

  function spawnCounter(x: number, z: number, strike: boolean) {
    spawnRing(x, .08, z, mRingCyan, .45, strike ? 4.6 : 2.8, .33)
    spawnRing(x, .07, z, iceSpill, strike ? 5.3 : 2.3, .2, .42)
    flare(x, 1, z, frozen, strike ? 4.5 : 2.7, .3)
    illuminate(x, z, strike ? .38 : .22, true, strike ? 1.32 : .72)
    if (strike) {
      streaks.lightning(x, z)
      streaks.spray(x, .88, z, 25, 10, 'ice')
      spawnRing(x, .075, z, mFracture, 2.3, 4.2, .56)
      debris(x, z, 7, 'ice')
    } else {
      streaks.spray(x, .85, z, 16, 5.3, 'ice')
    }
  }

  // Sample the actual roll rather than predicting an endpoint through a wall.
  function updateRoll(state: RaidState) {
    if (!rolling) return
    const { x, z } = state.player
    const dx = x - rollX, dz = z - rollZ
    const stride = Math.hypot(dx, dz)
    if (stride > .075 && stride < 2) {
      const h = state.counterTimer > 0 ? .6 : .34
      for (const side of [-1, 0, 1]) {
        const px = rollX - dz / stride * side * .27
        const pz = rollZ + dx / stride * side * .27
        streaks.line(px, .39 + side * .2, pz, dx, 0, dz, side ? 'frost' : 'ice', h, .19)
      }
      rollX = x; rollZ = z
    }
    rolling = state.dodgeTimer > 0
  }

  function spawnExplosion(x: number, z: number, radius: number) {
    streaks.spray(x, .52, z, 47, 13.5, 'gold')
    streaks.spray(x, .85, z, 20, 10, 'ember')
    flare(x, 1, z, hot, radius * 2.4, .32)
    spawnRing(x, .06, z, amberSpill, radius * 2.35, .8, .65)
    debris(x, z, 14, 'scrap')
    // Persistent ground blast scorch mark on the snow!
    const scorch = acquireMesh(gPlane, mScorch)
    scorch.position.set(x, .022, z)
    scorch.rotation.set(-Math.PI / 2, 0, 0)
    scorch.scale.fill(radius * 1.15)
    scorch.renderOrder = 1
    addParticle({
      node: scorch, poolKeyGeom: gPlane, poolKeyMat: mScorch, vx: 0, vy: 0, vz: 0, life: 16, maxLife: 16,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
      startScale: radius * 1.15, endScale: radius * .9, flat: true,
    })
    // Blinding core + multi-layer fireball + shockwave + embers + dark smoke
    spawnRing(x, .08, z, mRingAmber, .4, radius * 2.15, .42)
    spawnRing(x, .12, z, mRingRed, .3, radius * 1.85, .34)
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + Math.random() * .4
      const fireMat = i === 0 ? mFireCore : mFireGlow
      const node = acquireMesh(gPlane, fireMat)
      node.position.set(x + Math.cos(a) * .35, .4 + Math.random() * .45, z + Math.sin(a) * .35)
      node.rotation.set(-Math.PI / 3, Math.PI / 4, Math.random() * Math.PI)
      addParticle({
        node, poolKeyGeom: gPlane, poolKeyMat: fireMat, vx: Math.cos(a) * 3.7, vy: 1.4 + Math.random() * 2.6, vz: Math.sin(a) * 3.7,
        life: .34 + Math.random() * .16, maxLife: .5, gravity: -.4, drag: 2.8, bounce: false,
        spinX: 0, spinY: 0, spinZ: (Math.random() - .5) * 4,
        startScale: 3.45, endScale: .22,
      })
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2
      const r = .22 + Math.random() * .81
      spawnSmoke(x + Math.cos(a) * r, .35 + Math.random() * .4, z + Math.sin(a) * r, Math.cos(a) * 1.3, 1.1 + Math.random() * 1.1, Math.sin(a) * 1.3, .85, 3.5, 1.1 + Math.random() * .45, 'dark')
    }
    spawnSparks(x, .65, z, 20, mSparkGold, 6.2)
    spawnSparks(x, .5, z, 10, mSparkRed, 5.2)
    illuminate(x, z, .52, false, 1.6)
  }

  function spawnFrost(x: number, z: number, radius: number, shatter = false) {
    illuminate(x, z, shatter ? .53 : .32, true, shatter ? 1.3 : .8)
    spawnRing(x, .05, z, iceSpill, radius * 2.4, .5, .46)
    flare(x, .65, z, frozen, shatter ? 5.8 : 2.8, .32)
    streaks.spray(x, .34, z, shatter ? 44 : 16, shatter ? 13 : 7.2, 'ice')
    if (shatter) {
      bountyDelay = .28
      debris(x, z, 18, 'ice')
      flare(x, 1.4, z, glint, 4.9, .4)
      streaks.spray(x, 1.1, z, 27, 9.4, 'gold')
    }
    spawnRing(x, .055, z, mFracture, radius * 1.6, radius * 2.1, .39)
    spawnRing(x, .07, z, shatter ? mRingAmber : mRingCyan, .4, radius * 2.4, .42)
    spawnRing(x, .14, z, mRingCyan, .25, radius * 1.65, .26)
    spawnSparks(x, .44, z, shatter ? 24 : 10, shatter ? mSparkGold : mSparkIce, shatter ? 6.8 : 4.8)
    const count = shatter ? 16 : 10
    for (let i = 0; i < count; i++) {
      const angle = i * Math.PI * 2 / count
      const dx = Math.cos(angle), dz = Math.sin(angle)
      const offset = radius * (i % 2 ? .78 : .51)
      const node = acquireMesh(gSpire, i % 3 ? glacialIce : mSparkIce)
      node.position.set(x + dx * offset, -.58, z + dz * offset)
      node.rotation.set(dz * .42, angle, -dx * .42)
      const life = shatter ? .68 : .48
      addParticle({
        node, poolKeyGeom: gSpire, poolKeyMat: i % 3 ? glacialIce : mSparkIce,
        vx: dx * .35, vy: shatter ? 10 : 8 + (i % 2) * 1.5, vz: dz * .35,
        gravity: shatter ? 30 : 38, drag: 1, bounce: false, life, maxLife: life,
        startScale: shatter ? .86 : 1.15, endScale: .32,
        spinX: shatter ? dz * 6 : 0, spinZ: shatter ? -dx * 6 : 0, spinY: 0,
      })
      if (i % 2) spawnSmoke(x + dx * offset, .2, z + dz * offset, dx * 2, .66, dz * 2, .4, 1.3, .43)
    }
  }

  function spawnSlam(x: number, z: number, radius: number) {
    spawnRing(x, .05, z, amberSpill, radius * 2, .4, .31)
    streaks.spray(x, .18, z, 26, 8.5, 'gold')
    debris(x, z, 8, 'scrap')
    spawnRing(x, .08, z, mRingRed, .4, radius * 2.1, .38)
    spawnRing(x, .11, z, mRingAmber, .25, radius * 1.65, .28)
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2
      spawnSmoke(x + Math.cos(a) * .6, .18, z + Math.sin(a) * .6, Math.cos(a) * 3.1, .75, Math.sin(a) * 3.1, .35, 1.15, .48)
    }
    spawnSparks(x, .25, z, 14, mSparkIce, 4.4)
  }

  function updateTreasure(dt: number, elapsed: number, state: RaidState) {
    const chest = state.containers.find(c => c.bossCache && !c.opened)
    const target = chest ?? state.enemies.find(e => e.boss && e.hp <= 0 && !e.looted)
    const delayed = bountyDelay > 0
    bountyDelay = Math.max(0, bountyDelay - dt)
    prize.visible = !!target && bountyDelay === 0 && isPointVisible(state.fog, target.x, target.z)
    if (!prize.visible || !target) return
    const { x, z } = target
    const t = reducedMotion.matches ? 0 : elapsed
    prize.position.set(x, (chest ? 1.42 : 1.85) + Math.sin(t * 3) * .085, z)
    gem.rotation.y = t * 2
    gem.scale.set(1, 1.58, 1)
    shine.scale.fill(.87 + .3 * Math.cos(t * 4))
    shine.rotation.z = t * .65
    if (delayed) {
      // A second, warmer pulse signals the bounty after the ice breaks.
      spawnRing(x, .11, z, mRingAmber, .43, 4.75, .56)
      streaks.spray(x, 1.32, z, 22, 6.5, 'gold')
      flare(x, 1.8, z, hot, 2.7, .35)
    }
  }

  function spawnLootBurst(x: number, z: number, rare: boolean, items: RaidLootItem[]) {
    spawnRing(x, .07, z, rare ? amberSpill : mintSpill, rare ? 3.6 : 2.3, .3, .54)
    flare(x, .96, z, rare ? hot : glint, rare ? 3.4 : 1.72, .34)
    streaks.spray(x, .86, z, rare ? 24 : 11, rare ? 6 : 4, rare ? 'gold' : 'green')
    if (rare) {
      debris(x, z, 9, 'ore')
      for (let i = -2; i <= 2; i++) {
        streaks.line(x + i * .12, .6, z - i * .12, .13 * i, 3.85 - Math.abs(i) * .88, -.13 * i, 'gold', .43, .64 - Math.abs(i) * .065)
      }
    }
    spawnRing(x, .08, z, rare ? mRingAmber : mRingGreen, .3, rare ? 2.2 : 1.5, .36)
    spawnSparks(x, .72, z, rare ? 18 : 10, rare ? mSparkGold : mSparkIce, rare ? 3.8 : 2.6)
    const count = Math.min(5, Math.max(2, items.length))
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2 + Math.random() * .6
      const mat = rare || items[i]?.rarity === 'rare' ? mLootGold : items[i]?.rarity === 'uncommon' ? mLootMint : mLootCyan
      const orb = acquireMesh(gOrb, mat)
      orb.position.set(x, .55, z)
      orb.scale.fill(rare ? 1.15 : .92)
      orb.renderOrder = 3
      lootOrbs.push({
        node: orb, mat,
        vx: Math.cos(a) * (1.8 + Math.random() * 1.1),
        vy: 3.1 + Math.random() * 1.2,
        vz: Math.sin(a) * (1.8 + Math.random() * 1.1),
        age: 0,
        hoverTime: .28 + i * .07,
      })
    }
  }

  function spawnRevivePulse(x: number, z: number, progress: number) {
    const clamped = Math.max(0, Math.min(1, progress))
    spawnRing(x, .08, z, mRingCyan, .2, .85 + clamped * .45, .24)
    spawnSparks(x, .24, z, 3, mSparkIce, 1.5 + clamped * 1.1)
  }

  function spawnHeal(x: number, z: number) {
    spawnRing(x, .08, z, mRingGreen, .3, 2.0, .42)
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2
      const node = acquireMesh(gPlane, mHealCross)
      node.position.set(x + Math.cos(a) * .45, .3 + Math.random() * .3, z + Math.sin(a) * .45)
      node.rotation.set(-Math.PI / 3, Math.PI / 4, 0)
      addParticle({
        node, poolKeyGeom: gPlane, poolKeyMat: mHealCross, vx: Math.cos(a) * .35, vy: 1.5 + Math.random() * .7, vz: Math.sin(a) * .35,
        life: .68 + Math.random() * .2, maxLife: .88, gravity: 0, drag: 1, bounce: false,
        spinX: 0, spinY: 0, spinZ: 0, startScale: .28, endScale: .04,
      })
    }
  }

  function spawnFootstep(x: number, z: number, angle: number, sprinting: boolean) {
    const print = acquireMesh(gPlane, mFootprint)
    print.position.set(x, .018, z)
    print.rotation.set(-Math.PI / 2, 0, Math.PI / 2 - angle)
    print.scale.fill(.32)
    print.renderOrder = 1
    addParticle({
      node: print, poolKeyGeom: gPlane, poolKeyMat: mFootprint, vx: 0, vy: 0, vz: 0, life: 2.6, maxLife: 2.6,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
      startScale: .32, endScale: .05, flat: true,
    })
    if (sprinting) spawnSmoke(x, .1, z, (Math.random() - .5) * .4, .35, (Math.random() - .5) * .4, .18, .52, .32)
  }

  function spawnExtractionFlare(x: number, z: number) {
    spawnRing(x, .07, z, mintSpill, 5.6, .8, .64)
    streaks.spray(x, .95, z, 38, 9.4, 'green')
    for (let i = 0; i < 12; i++) {
      const dx = Math.cos(i * Math.PI / 6), dz = Math.sin(i * Math.PI / 6)
      streaks.line(x + dx * 1.25, .04, z + dz * 1.25, 0, 2.5 + Math.random() * 3.6, 0, 'green', .53, .36 + Math.random() * .32)
      spawnSmoke(x + dx * 1.52, .14, z + dz * 1.52, dx * 2.8, .9, dz * 2.8, 1.32, .04, .78)
    }
    spawnRing(x, .1, z, mRingGreen, .4, 3.8, .58)
    spawnRing(x, .14, z, mRingCyan, .2, 2.9, .46)
    spawnSparks(x, .8, z, 28, mLootMint, 5.2)
  }

  function ensureTelegraph(enemyId: number) {
    let view = telegraphs.get(enemyId)
    if (!view) {
      const root = new Model.Group()
      const laser = new Model.Mesh(gPlane, mTeleLaser)
      laser.rotation.x = -Math.PI / 2
      laser.position.y = .88
      laser.visible = false
      const lunge = new Model.Mesh(gPlane, mTeleLunge)
      lunge.rotation.x = -Math.PI / 2
      lunge.position.y = .045
      lunge.visible = false
      const slamOuter = new Model.Mesh(gPlane, mTeleSlamOuter)
      slamOuter.rotation.x = -Math.PI / 2
      slamOuter.position.y = .045
      slamOuter.visible = false
      const slamFill = new Model.Mesh(gPlane, mTeleSlamFill)
      slamFill.rotation.x = -Math.PI / 2
      slamFill.position.y = .04
      slamFill.visible = false
      root.add(laser, lunge, slamOuter, slamFill)
      effectsRoot.add(root)
      view = { root, laser, lunge, slamOuter, slamFill }
      telegraphs.set(enemyId, view)
    }
    return view
  }

  function updateAimAndCompass(state: RaidState, elapsed: number) {
    // Player laser sight + buckshot spread guide OR melee cleave range arc
    const showAim = state.status === 'playing' && state.dodgeTimer <= 0
    aimGroup.visible = showAim
    if (showAim) {
      const a = state.assistedAim?.angle ?? state.player.angle
      const gun = isFirearm(state.activeWeapon) ? FIREARMS[state.activeWeapon] : null
      const spreadAngle = Math.abs(gun?.pellets[0].offset ?? 0) * (1 + state.spread * .35)
      laserBeam.visible = !!gun
      spreadLeft.visible = spreadRight.visible = spreadAngle > 0
      meleeRangeArc.visible = state.activeWeapon === 'axe'
      if (gun) {
        const reach = shotPathDistance(state, state.player.x, state.player.z, a, gun.range)
        const len = Math.max(0, reach - RAID_MUZZLE_OFFSET)
        const dx = Math.cos(a), dz = Math.sin(a)
        laserBeam.position.set(state.player.x + dx * (len / 2 + RAID_MUZZLE_OFFSET), .05, state.player.z + dz * (len / 2 + RAID_MUZZLE_OFFSET))
        laserBeam.rotation.set(-Math.PI / 2, 0, -a)
        laserBeam.scale.set(len, .022, 1)
      } else if (meleeRangeArc.visible) {
        meleeRangeArc.position.set(state.player.x + Math.cos(a) * .45, .042, state.player.z + Math.sin(a) * .45)
        meleeRangeArc.rotation.set(-Math.PI / 2, 0, -a)
        meleeRangeArc.scale.fill(2.15)
      }
      if (spreadAngle > 0) {
        const sLen = 4.2
        for (const [meshItem, sign] of [[spreadLeft, -1], [spreadRight, 1]] as const) {
          const sa = a + sign * spreadAngle
          const length = Math.max(0, shotPathDistance(state, state.player.x, state.player.z, sa, sLen + .4) - .4)
          meshItem.position.set(state.player.x + Math.cos(sa) * (length / 2 + .4), .045, state.player.z + Math.sin(sa) * (length / 2 + .4))
          meshItem.rotation.set(-Math.PI / 2, 0, -sa)
          meshItem.scale.set(length, .016, 1)
        }
      }
    }

    // Extraction direction arrow around player when outside extraction circle
    const distExit = Math.hypot(EXTRACTION_POINT.x - state.player.x, EXTRACTION_POINT.z - state.player.z)
    compassRoot.visible = state.status === 'playing' && distExit > 2.4
    if (compassRoot.visible) {
      const toExit = Math.atan2(EXTRACTION_POINT.z - state.player.z, EXTRACTION_POINT.x - state.player.x)
      compassRoot.position.set(state.player.x, 0, state.player.z)
      compassRoot.rotation.y = Math.PI / 2 - toExit
      compassArrow.position.z = .98 + Math.sin(elapsed * 5.5) * .08
    }
  }

  function warnCircle(id: number, x: number, z: number, radius: number, frac: number) {
    activeTelegraphIds.add(id)
    const view = ensureTelegraph(id)
    view.root.visible = true
    view.laser.visible = view.lunge.visible = false
    view.slamOuter.visible = view.slamFill.visible = true
    const diam = radius * 128 / 62
    view.slamOuter.position.set(x, .048, z)
    view.slamOuter.scale.fill(diam)
    view.slamFill.position.set(x, .044, z)
    view.slamFill.scale.fill(Math.max(.2, diam * frac))
  }

  function updateTelegraphsAndProjectiles(state: RaidState, elapsed: number) {
    activeTelegraphIds.clear()
    for (const enemy of state.enemies) {
      if (enemy.hp <= 0 || enemy.aiState !== 'telegraph') continue
      const dur = Math.max(.1, enemy.telegraphDuration ?? .5)
      const frac = 1 - Math.max(0, (enemy.stateTimer ?? 0) / dur)
      // Gather ice around the caster during the wind-up. The attack radius and
      // timing remain encoded by the red circles at the actual landing sites.
      if (enemy.boss && elapsed >= nextCharge && !reducedMotion.matches && isPointVisible(state.fog, enemy.x, enemy.z)) {
        nextCharge = elapsed + .048
        const rage = enemy.boss === 'rage'
        for (let i = 0; i < 4; i++) {
          const a = elapsed * 6.3 + i * Math.PI * .5
          const r = 1.78 - frac * .6
          const u = Math.cos(a), v = Math.sin(a)
          const y = .15 + (frac * 1.5 + i * .27) % 1
          streaks.line(enemy.x + u * r, y, enemy.z + v * r,
            (-u - v) * .28, .3 + frac * .45, (u - v) * .28, rage && i % 2 ? 'ember' : 'ice', .22, .19)
        }
      }
      // Warn at the target even when the caster leaves the player's vision.
      if (enemy.telegraphKind === 'frost' && enemy.frostZones) {
        enemy.frostZones.forEach(({ x, z, radius }, i) => {
          if (isPointVisible(state.fog, x, z) || Math.hypot(x - state.player.x, z - state.player.z) <= radius + 1) {
            warnCircle(-(enemy.id * 3 + i), x, z, radius, frac)
          }
        })
        continue
      }
      if (!isPointVisible(state.fog, enemy.x, enemy.z)) continue
      if (enemy.telegraphKind === 'slam') {
        warnCircle(enemy.id, enemy.x, enemy.z, slamRadius(enemy), frac)
        continue
      }
      activeTelegraphIds.add(enemy.id)
      const view = ensureTelegraph(enemy.id)
      view.root.visible = true
      const a = enemy.telegraphAngle ?? enemy.angle
      view.laser.visible = enemy.telegraphKind === 'aim'
      view.lunge.visible = enemy.telegraphKind === 'lunge' || enemy.telegraphKind === 'strike'
      view.slamOuter.visible = view.slamFill.visible = false

      const weapon = raiderWeapon(enemy)
      if (enemy.telegraphKind === 'aim' && isFirearm(weapon)) {
        const reach = shotPathDistance(state, enemy.x, enemy.z, a, raiderShotRange(weapon))
        const len = Math.max(0, reach - RAID_MUZZLE_OFFSET)
        view.laser.position.set(enemy.x + Math.cos(a) * (len / 2 + RAID_MUZZLE_OFFSET), RAID_SHOT_HEIGHT, enemy.z + Math.sin(a) * (len / 2 + RAID_MUZZLE_OFFSET))
        view.laser.rotation.set(-Math.PI / 2, 0, -a)
        const pulse = frac > .7 ? .075 + Math.sin(elapsed * 24) * .012 : .038
        view.laser.scale.set(len, pulse, 1)
      } else if (view.lunge.visible) {
        const strike = enemy.telegraphKind === 'strike' && !isFirearm(weapon)
        const len = strike ? MELEE_ATTACKS[weapon].range : 3.1
        const center = strike ? len / 2 : len / 2 + .3
        view.lunge.position.set(enemy.x + Math.cos(a) * center, .045, enemy.z + Math.sin(a) * center)
        view.lunge.rotation.set(-Math.PI / 2, 0, -a)
        view.lunge.scale.set(len, (strike && weapon === 'axe' ? .9 : .55) + frac * .28, 1)
      }
    }
    for (const [id, view] of telegraphs) if (!activeTelegraphIds.has(id)) view.root.visible = false

    // Active enemy projectiles (pooled to avoid Galacean Entity create/destroy churn)
    activeProjIds.clear()
    for (const proj of state.projectiles) {
      activeProjIds.add(proj.id)
      let group = projectileNodes.get(proj.id)
      if (!group) {
        group = projectilePool.pop()
        if (!group) {
          group = new Model.Group()
          const core = new Model.Mesh(gBolt, mMuzzleWhite)
          core.rotation.x = Math.PI / 2
          core.scale.set(.48, .85, .48)
          const shell = new Model.Mesh(gBolt, mTracerEnemy)
          shell.rotation.x = Math.PI / 2
          shell.scale.set(.95, 1.15, .95)
          const halo = new Model.Mesh(gPlane, amberSpill)
          halo.rotation.set(-Math.PI / 3, Math.PI / 4, 0)
          halo.scale.fill(.34)
          group.add(shell, core, halo)
          effectsRoot.add(group)
        }
        projectileNodes.set(proj.id, group)
      }
      group.position.set(proj.x, RAID_SHOT_HEIGHT, proj.z)
      group.rotation.y = Math.PI / 2 - proj.angle
      group.visible = isPointVisible(state.fog, proj.x, proj.z)
    }
    for (const [id, node] of projectileNodes) {
      if (!activeProjIds.has(id)) {
        node.visible = false
        projectileNodes.delete(id)
        projectilePool.push(node)
      }
    }
  }

  function update(dt: number, elapsed: number, state: RaidState, playerShot: Extract<RaidEvent, { type: 'shot' }> | undefined, gun: Model.Group | null) {
    if (muzzleLightLife > 0) {
      const remaining = Math.max(0, muzzleLightLife - dt)
      muzzleLight.color.scale(remaining / muzzleLightLife)
      muzzleLightLife = remaining
      if (remaining === 0) muzzleLight.cullingMask = Layer.Nothing
    }
    if (blastLightLife > 0) {
      const remaining = Math.max(0, blastLightLife - dt)
      blastLight.color.scale(remaining / blastLightLife)
      blastLightLife = remaining
      if (!remaining) blastLight.cullingMask = Layer.Nothing
    }

    updateRoll(state)
    updateTreasure(dt, elapsed, state)
    updateAimAndCompass(state, elapsed)
    updateTelegraphsAndProjectiles(state, elapsed)

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]!
      p.life -= dt
      if (p.life <= 0) {
        releaseMesh(p.node, p.poolKeyGeom, p.poolKeyMat)
        particles.splice(i, 1)
        continue
      }
      const t = 1 - p.life / p.maxLife
      p.vy -= p.gravity * dt
      if (p.drag > 0) {
        const d = Math.exp(-p.drag * dt)
        p.vx *= d; p.vz *= d
      }
      p.node.position.set(p.node.position.x + p.vx * dt, p.node.position.y + p.vy * dt, p.node.position.z + p.vz * dt)
      if (p.bounce && p.node.position.y < .04) {
        p.node.position.y = .04
        p.vy = Math.abs(p.vy) * .36
        p.vx *= .68; p.vz *= .68
      }
      if (p.sweepStart !== undefined && p.sweepEnd !== undefined) {
        p.node.rotation.z = Model.lerp(p.sweepStart, p.sweepEnd, 1 - Math.pow(1 - t, 2))
      } else if (!p.flat) {
        p.node.rotation.x += p.spinX * dt
        p.node.rotation.y += p.spinY * dt
        p.node.rotation.z += p.spinZ * dt
      }
      const scale = Model.lerp(p.startScale, p.endScale, t)
      if (p.elongated) {
        p.node.scale.x = scale
        p.node.scale.z = scale
      } else {
        const size = Math.max(.02, scale)
        p.node.scale.set(size, size * (p.aspect ?? 1), size)
      }
    }

    // Update magnetizing 3D loot orbs flying into the player!
    for (let i = lootOrbs.length - 1; i >= 0; i--) {
      const orb = lootOrbs[i]!
      orb.age += dt
      orb.node.rotation.y += dt * 7
      orb.node.rotation.x += dt * 4
      if (orb.age < orb.hoverTime) {
        orb.vy -= 9.5 * dt
        orb.node.position.set(orb.node.position.x + orb.vx * dt, Math.max(.18, orb.node.position.y + orb.vy * dt), orb.node.position.z + orb.vz * dt)
        if (orb.node.position.y <= .18) { orb.vy = Math.abs(orb.vy) * .35; orb.vx *= .6; orb.vz *= .6 }
      } else {
        const tx = state.player.x, ty = .85, tz = state.player.z
        const dx = tx - orb.node.position.x, dy = ty - orb.node.position.y, dz = tz - orb.node.position.z
        const dist = Math.hypot(dx, dy, dz)
        if (dist < .38 || orb.age > 1.8) {
          releaseMesh(orb.node, gOrb, orb.mat)
          lootOrbs.splice(i, 1)
          continue
        }
        const pull = 12 + (orb.age - orb.hoverTime) * 18
        orb.node.position.set(orb.node.position.x + dx / dist * pull * dt, orb.node.position.y + dy / dist * pull * dt, orb.node.position.z + dz / dist * pull * dt)
      }
    }
    // Sample the posed muzzle after aging the previous frame. The jet and its
    // instanced trails must appear together even when a frame takes 100ms.
    if (playerShot) spawnShot(playerShot, 'player', gun)
    streaks.update(dt, reducedMotion.matches, combatAssets.visible)
  }

  function dispose() {
    streaks.dispose()
    effectsRoot.remove(prize)
    effectsRoot.remove(combatAssets)
    for (const p of particles) effectsRoot.remove(p.node)
    particles.length = 0
    for (const orb of lootOrbs) effectsRoot.remove(orb.node)
    lootOrbs.length = 0
    for (const byMat of meshPools.values()) {
      for (const list of byMat.values()) {
        for (const node of list) effectsRoot.remove(node)
      }
    }
    meshPools.clear()
    for (const t of telegraphs.values()) effectsRoot.remove(t.root)
    telegraphs.clear()
    for (const n of projectileNodes.values()) effectsRoot.remove(n)
    projectileNodes.clear()
    for (const n of projectilePool) effectsRoot.remove(n)
    projectilePool.length = 0
    for (const m of mats) m.dispose()
    for (const tex of Object.values(textures)) tex.dispose()
  }

  return {
    finishWarmup() { combatAssets.visible = false },
    spawnShot,
    spawnSupportShot,
    spawnImpact,
    spawnMeleeSlash,
    spawnHit,
    spawnDodge,
    spawnCounter,
    spawnExplosion,
    spawnFrost,
    spawnSlam,
    spawnLootBurst,
    spawnRevivePulse,
    spawnHeal,
    spawnFootstep,
    spawnExtractionFlare,
    update,
    dispose,
  }
}

export type RaidVfx = ReturnType<typeof createRaidVfx>
