import { Layer } from '@galacean/engine-core'
import * as Model from './model'
import type { Viewport } from './galacean/viewport'
import type { RaidPalette } from './raidModels'
import type { RaidEvent, RaidLootItem, RaidState } from '../game/raid'
import { EXTRACTION_POINT, MELEE_ATTACKS, RAID_MUZZLE_OFFSET, RAID_SHOT_HEIGHT, raiderShotRange, raiderWeapon, shotPathDistance, slamRadius } from '../game/raid'
import { isPointVisible } from '../game/raidFog'
import { FIREARMS, isFirearm } from '../game/firearms'
import { GUNFIRE } from './raidGunfire'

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

function makeSpriteTexture(kind: 'glow' | 'smoke' | 'ring' | 'slash' | 'cross' | 'footprint' | 'danger' | 'dash' | 'fracture') {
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
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, 62, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    for (let i = 0; i < 32; i++) {
      ctx.rotate(Math.PI / 16)
      ctx.fillStyle = i % 4 ? '#ffffff99' : '#fff'
      ctx.fillRect(58, -1, i % 4 ? 2 : 4, 2)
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

export function createRaidVfx(effectsRoot: Model.Group, palette: RaidPalette, renderer: Viewport) {
  const textures = {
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
  const mTracerPlayer = unlit({ color: '#ffda8e', transparent: true, opacity: .82 })
  const mTracerPistol = unlit({ color: '#f7dfad', transparent: true, opacity: .76 })
  const mTracerRifle = unlit({ color: '#fff0c4', transparent: true, opacity: .85 })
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
  const mGunSmoke = unlit({ map: textures.smoke, color: '#586673', transparent: true, opacity: .44, doubleSided: true })
  const mSmokeDark = unlit({ map: textures.smoke, color: '#28333b', transparent: true, opacity: .62, doubleSided: true })
  const mFireGlow = unlit({ map: textures.glow, color: '#ff8a36', transparent: true, opacity: .72, doubleSided: true })
  const mFireCore = unlit({ map: textures.glow, color: '#ffe7a6', transparent: true, opacity: .86, additive: true, doubleSided: true })
  const mRingAmber = unlit({ map: textures.ring, color: '#f5a64a', transparent: true, opacity: .75, doubleSided: true })
  const mRingRed = unlit({ map: textures.ring, color: '#eb4d3d', transparent: true, opacity: .78, doubleSided: true })
  const mRingCyan = unlit({ map: textures.ring, color: '#58cce8', transparent: true, opacity: .7, doubleSided: true })
  const mFracture = unlit({ map: textures.fracture, transparent: true, additive: true, opacity: .86, doubleSided: true })
  const mRingGreen = unlit({ map: textures.ring, color: '#2ce08e', transparent: true, opacity: .85, doubleSided: true })
  const mSlash = unlit({ map: textures.slash, color: '#20c8ff', transparent: true, opacity: .94, doubleSided: true })
  const mSlashHot = unlit({ map: textures.slash, color: '#ffffff', transparent: true, opacity: .96, additive: true, doubleSided: true })
  const mHealCross = unlit({ map: textures.cross, color: '#2fe68e', transparent: true, opacity: .95, doubleSided: true })
  const mFootprint = unlit({ map: textures.footprint, color: '#ffffff', transparent: true, opacity: .78, doubleSided: true })
  const mScorch = unlit({ map: textures.glow, color: '#1a2026', transparent: true, opacity: .72, doubleSided: true })
  const mLootGold = unlit({ color: '#ffc233', transparent: true, opacity: .98 })
  const mLootMint = unlit({ color: '#3ae598', transparent: true, opacity: .96 })
  const mLootCyan = unlit({ color: '#39ccf0', transparent: true, opacity: .95 })

  // Shared geometries
  const gPlane = Model.plane(1, 1)
  const gSpark = Model.octahedron(.034)
  const gShard = Model.box(.044, .044, .09)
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
    new Model.Mesh(gTracer, mTracerPlayer),
    new Model.Mesh(gTracer, mTracerPistol),
    new Model.Mesh(gTracer, mTracerRifle),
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
    ...[mFireCore, mFireGlow, mSmokeLight, mGunSmoke, mSmokeDark, mRingAmber, mRingRed, mScorch].map(mat => new Model.Mesh(gPlane, mat)),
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
    if (!p.elongated) p.node.scale.fill(p.startScale)
    particles.push(p)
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

  function spawnImpact(x: number, z: number, angle: number, kind: 'obstacle' | 'barrel') {
    const dx = Math.cos(angle), dz = Math.sin(angle)
    if (kind === 'obstacle') {
      spawnSparks(x, RAID_SHOT_HEIGHT, z, 3, mSparkGold, 2.2, -dx, -dz, .55)
      spawnSmoke(x, RAID_SHOT_HEIGHT, z, -dx * .4, .32, -dz * .4, .14, .44, .28, 'gun')
    } else {
      spawnSparks(x, .72, z, 5, mSparkGold, 2.8, -dx, -dz, .45)
    }
  }

  function spawnShot(shot: Extract<RaidEvent, { type: 'shot' }>, source: 'player' | 'ally' | 'enemy', gun?: Model.Group | null) {
    const { x, z, angle, weapon, pellets } = shot
    const dx = Math.cos(angle), dz = Math.sin(angle)
    const playerShot = source === 'player'
    const profile = GUNFIRE[weapon]
    const flashSize = profile.flashScale * (playerShot ? 1 : .4)
    const flashLife = playerShot ? profile.flashLife : .052
    _vMuzzle.set(x + dx * RAID_MUZZLE_OFFSET, RAID_SHOT_HEIGHT, z + dz * RAID_MUZZLE_OFFSET)
    _vDir.set(dx, 0, dz)
    if (gun?.userData.muzzle) {
      gun.updateWorldMatrix(true, false)
      _vMuzzle.copyFrom(gun.userData.muzzle).transformCoordinate(gun.matrixWorld)
      _vDir.set(0, 0, 1).transformNormal(gun.matrixWorld).normalize()
    }
    const { x: mx, y: my, z: mz } = _vMuzzle

    // Compact, snappy kinetic muzzle flash
    const flash = acquireMesh(gFlashCone, mMuzzleOrange)
    flash.position.copyFrom(_vMuzzle).addScaledVector(_vDir, .11 * flashSize)
    flash.useQuaternion = true
    Model.rotateBetween(_vUp, _vDir, flash.orientation)
    addParticle({
      node: flash, poolKeyGeom: gFlashCone, poolKeyMat: mMuzzleOrange, vx: dx * .8, vy: 0, vz: dz * .8, life: flashLife, maxLife: flashLife,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
      startScale: flashSize, endScale: .14,
    })
    const core = acquireMesh(gPlane, mFireCore)
    core.position.set(mx, my, mz)
    core.rotation.set(-Math.PI / 3, Math.PI / 4, Math.random() * Math.PI)
    addParticle({
      node: core, poolKeyGeom: gPlane, poolKeyMat: mFireCore, vx: 0, vy: 0, vz: 0, life: flashLife * .8, maxLife: flashLife * .8,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
      startScale: flashSize * .42, endScale: .06,
    })
    if (playerShot) {
      const tongue = acquireMesh(gBolt, mMuzzleWhite)
      tongue.position.copyFrom(_vMuzzle).addScaledVector(_vDir, .085 * flashSize)
      tongue.setOrientation(flash.orientation)
      tongue.renderOrder = 4
      const life = flashLife * .65
      addParticle({
        node: tongue, poolKeyGeom: gBolt, poolKeyMat: mMuzzleWhite, vx: dx * .8, vy: 0, vz: dz * .8, life, maxLife: life,
        gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
        startScale: flashSize * .78, endScale: .04,
      })
    }

    // Gunpowder smoke puffs + subtle muzzle sparks
    if (weapon === 'shotgun') {
      for (let i = 0; i < 3; i++) {
        spawnSmoke(mx + dx * i * .1, my + (Math.random() - .4) * .08, mz + dz * i * .1, dx * (.9 + i * .35) + (Math.random() - .5) * .45, .28 + i * .08, dz * (.9 + i * .35) + (Math.random() - .5) * .45, .18, .62, .38 + i * .06, 'gun')
      }
      spawnSparks(mx, my, mz, 3, mSparkGold, 2.4, dx, dz, .7)
    } else {
      spawnSmoke(mx, my, mz, dx * .7, .22, dz * .7, .14, .42, .28, 'gun')
    }

    // Bouncing brass shell / red 12G shotgun hull — scaled by caliber!
    const shellMat = weapon === 'shotgun' ? palette.crimson : weapon === 'rifle' ? palette.gold : palette.brass
    const shell = acquireMesh(gShell, shellMat)
    const shellScale = weapon === 'pistol' ? .76 : weapon === 'rifle' ? 1.14 : 1.04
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

    // Crisp kinetic bullet streaks + obstacle ricochet sparks
    const tracerMat = source === 'player'
      ? (weapon === 'pistol' ? mTracerPistol : weapon === 'rifle' ? mTracerRifle : mTracerPlayer)
      : source === 'ally' ? mTracerAlly : mTracerEnemy
    const width = profile.tracerWidth * (playerShot ? 1 : .5)
    const maxStreak = weapon === 'rifle' ? 1.9 : weapon === 'shotgun' ? 1.15 : 1.35
    for (const pellet of pellets) {
      if ((pellet.endX - mx) * dx + (pellet.endZ - mz) * dz > 0) {
        spawnTracer(mx, my, mz, pellet.endX, RAID_SHOT_HEIGHT, pellet.endZ, tracerMat, maxStreak, width)
      }
      if (pellet.hitKind === 'obstacle' || pellet.hitKind === 'barrel') {
        spawnImpact(pellet.endX, pellet.endZ, angle, pellet.hitKind)
      }
    }

    muzzleLightLife = flashLife
    muzzleLight.cullingMask = Layer.Everything
    const brightness = playerShot ? 1 + profile.kick : 1
    muzzleLight.color.set(1.85 * brightness, brightness, .38 * brightness, 1)
    _vLight.set(mx, my + .15, mz)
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
      life: .21, maxLife: .21, gravity: 0, drag: 2, bounce: false,
      spinX: 0, spinY: 0, spinZ: 0, startScale: 2.35, endScale: 3.05,
      sweepStart: -angle - .95, sweepEnd: -angle + .8,
    })
    const inner = acquireMesh(gPlane, mSlashHot)
    inner.position.set(x + Math.cos(angle) * .45, .86, z + Math.sin(angle) * .45)
    inner.rotation.set(-Math.PI / 2, 0, -angle - .7)
    inner.scale.fill(1.95)
    inner.renderOrder = 3
    addParticle({
      node: inner, poolKeyGeom: gPlane, poolKeyMat: mSlashHot, vx: Math.cos(angle) * .9, vy: 0, vz: Math.sin(angle) * .9,
      life: .16, maxLife: .16, gravity: 0, drag: 2, bounce: false,
      spinX: 0, spinY: 0, spinZ: 0, startScale: 1.85, endScale: 2.45,
      sweepStart: -angle - .75, sweepEnd: -angle + .9,
    })
    if (hitCount > 0) {
      const ix = x + Math.cos(angle) * 1.15, iz = z + Math.sin(angle) * 1.15
      spawnRing(ix, .15, iz, mRingCyan, .2, 1.5, .2)
      spawnSparks(ix, .85, iz, 10, mSparkCrit, 3.6, Math.cos(angle), Math.sin(angle), .45)
    }
  }

  function spawnHit(x: number, z: number, dirX: number, dirZ: number, crit: boolean, killed: boolean, target: Extract<RaidEvent, { type: 'hit' }>['target']) {
    // Crisp, grounded ballistic hit impact
    const flash = acquireMesh(gPlane, mFireCore)
    flash.position.set(x, RAID_SHOT_HEIGHT, z)
    flash.rotation.set(-Math.PI / 3, Math.PI / 4, Math.random() * Math.PI)
    addParticle({
      node: flash, poolKeyGeom: gPlane, poolKeyMat: mFireCore, vx: 0, vy: 0, vz: 0, life: .075, maxLife: .075,
      gravity: 0, drag: 0, bounce: false, spinX: 0, spinY: 0, spinZ: 0,
      startScale: killed ? .62 : crit ? .48 : .34, endScale: .06,
    })
    const mat = target !== 'enemy' ? mSparkRed : crit ? mSparkCrit : mSparkGold
    const count = killed ? 9 : crit ? 6 : 4
    spawnSparks(x, .78, z, count, mat, killed ? 3.2 : crit ? 2.8 : 2.3, dirX, dirZ, .48)
    if (crit || killed) {
      spawnRing(x, .08, z, crit && target === 'enemy' ? mRingAmber : mRingRed, .18, killed ? 1.05 : .82, .2)
    }
    if (killed) {
      spawnSmoke(x, .5, z, 0, .42, 0, .28, .85, .42)
    }
  }

  function spawnDodge(x: number, z: number, angle: number) {
    const dx = Math.cos(angle), dz = Math.sin(angle)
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
    spawnRing(x, .08, z, mRingCyan, .45, strike ? 3.6 : 2.45, .33)
    spawnSparks(x, .72, z, strike ? 17 : 9, mSparkIce, strike ? 5.5 : 3.2)
    if (!strike) return
    for (let i = 0; i < 7; i++) {
      const angle = i * Math.PI * 2 / 7
      const dx = Math.cos(angle), dz = Math.sin(angle)
      const shard = acquireMesh(gTracer, mTracerDrone)
      shard.position.set(x + dx * .22, .68, z + dz * .22)
      shard.scale.set(2, .62, 2)
      shard.useQuaternion = true
      Model.rotateBetween(_vUp, _vDir.set(dx, .55, dz).normalize(), shard.orientation)
      addParticle({
        node: shard, poolKeyGeom: gTracer, poolKeyMat: mTracerDrone,
        vx: dx * 6, vy: 3, vz: dz * 6, gravity: 7, drag: 3, bounce: false,
        spinX: 0, spinY: 0, spinZ: 0, life: .19, maxLife: .19, startScale: 2, endScale: .02, elongated: true,
      })
    }
  }

  function spawnExplosion(x: number, z: number, radius: number) {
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
      const fireMat = i < 2 ? mFireCore : mFireGlow
      const node = acquireMesh(gPlane, fireMat)
      node.position.set(x + Math.cos(a) * .35, .4 + Math.random() * .45, z + Math.sin(a) * .35)
      node.rotation.set(-Math.PI / 3, Math.PI / 4, Math.random() * Math.PI)
      addParticle({
        node, poolKeyGeom: gPlane, poolKeyMat: fireMat, vx: Math.cos(a) * 1.8, vy: 1.4 + Math.random() * 1.2, vz: Math.sin(a) * 1.8,
        life: .34 + Math.random() * .16, maxLife: .5, gravity: -.4, drag: 3.5, bounce: false,
        spinX: 0, spinY: 0, spinZ: (Math.random() - .5) * 4,
        startScale: 1.1, endScale: 2.9,
      })
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2
      const r = .3 + Math.random() * 1.1
      spawnSmoke(x + Math.cos(a) * r, .35 + Math.random() * .4, z + Math.sin(a) * r, Math.cos(a) * 1.3, 1.3 + Math.random() * 1.1, Math.sin(a) * 1.3, .55, 2.1, .85 + Math.random() * .35, 'dark')
    }
    spawnSparks(x, .65, z, 20, mSparkGold, 6.2)
    spawnSparks(x, .5, z, 10, mSparkRed, 5.2)
    blastLightLife = .36
    _vLight.set(x, 1.5, z)
    blastLight.entity.transform.position = _vLight
  }

  function spawnFrost(x: number, z: number, radius: number, shatter = false) {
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
    spawnRing(x, .08, z, mRingRed, .4, radius * 2.1, .38)
    spawnRing(x, .11, z, mRingAmber, .25, radius * 1.65, .28)
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2
      spawnSmoke(x + Math.cos(a) * .6, .18, z + Math.sin(a) * .6, Math.cos(a) * 3.1, .75, Math.sin(a) * 3.1, .35, 1.15, .48)
    }
    spawnSparks(x, .25, z, 14, mSparkIce, 4.4)
  }

  function spawnLootBurst(x: number, z: number, rare: boolean, items: RaidLootItem[]) {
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
    for (let i = 0; i < 12; i++) {
      const dx = Math.cos(i * Math.PI / 6), dz = Math.sin(i * Math.PI / 6)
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
          const halo = new Model.Mesh(gPlane, mFireGlow)
          halo.rotation.set(-Math.PI / 3, Math.PI / 4, 0)
          halo.scale.fill(.18)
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

  function update(dt: number, elapsed: number, state: RaidState) {
    if (muzzleLightLife > 0) {
      const remaining = Math.max(0, muzzleLightLife - dt)
      muzzleLight.color.scale(remaining / muzzleLightLife)
      muzzleLightLife = remaining
      if (remaining === 0) muzzleLight.cullingMask = Layer.Nothing
    }
    blastLightLife = Math.max(0, blastLightLife - dt)
    blastLight.cullingMask = blastLightLife > 0 ? Layer.Everything : Layer.Nothing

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
        p.node.scale.fill(Math.max(.02, scale))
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
  }

  function dispose() {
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
