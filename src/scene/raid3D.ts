import * as Model from './model'
import { BloomDownScaleMode, BloomEffect, PostProcess, ShadowResolution, ShadowType, Texture2D, TextureFilterMode, TextureFormat, TextureWrapMode } from '@galacean/engine-core'
import { createViewport } from './galacean/viewport'
import { Restore } from './galacean/meshes'
import { OrthoView, Picker } from './view'
import { flattenStaticMeshes } from './batch'
import { createBlizzard } from './blizzard'
import { createCharacter, releaseCharacterInstances } from './characters'
import { generateAppearance } from '../game/appearance'
import { box, disposeGroup } from './models'
import {
  attachTacticalGear, createActorMarker, createArenaPerimeter, createBeast, createDroneModel,
  createExplosiveBarrel, createLootCrate, createObstacleModel, createRaidPalette, createWeapon, createWheelbotModel,
} from './raidModels'
import {
  mountCombatWeapon, updateArticulatedBeast, updateCombatHumanoid, updateDroneAnim, updateWheelbotAnim,
  type BeastAnimState, type DroneAnimState, type HumanoidAnimState, type WheelbotAnimState,
} from './raidAnimation'
import { createRaidVfx } from './raidVfx'
import { addRaidLighting, paintRaidDetails } from './raidEnvironment'
import { paintDistricts, surfaceWear, weatherSurface } from './raidSurface'
import { installMachinery } from './raidMachinery'
import { GUNFIRE, sampleGunRecoil } from './raidGunfire'
import { createRaidAudio } from '../game/raidAudio'
import { isFirearm } from '../game/firearms'
import { meleeWeapon, weaponName, type RaidWeapon } from '../game/extraction'
import { canReviveCompanion, DODGE_DURATION, EXTRACT_DURATION, EXTRACTION_POINT, nearbySearchTarget, RAID_SHOT_HEIGHT, RAID_WORLD_SIZE, raiderWeapon, REVIVE_DURATION, type RaidEnemy, type RaidEvent, type RaidLootItem, type RaidState } from '../game/raid'
import { isPointExplored, isPointVisible } from '../game/raidFog'
import type { CharacterAppearance } from '../game/types'
import type { GraphicsQuality } from '../game/settings'

export interface RaidFeedbackEvent {
  kind: 'shot' | 'melee' | 'hurt' | 'hit' | 'crit' | 'kill' | 'explosion' | 'dodge' | 'heal' | 'loot'
  items?: RaidLootItem[]
  rare?: boolean
}

interface HumanoidView {
  root: Model.Group
  marker: Model.Group
  anim: HumanoidAnimState
  weaponKind: RaidWeapon
  previous: Model.Vector3
  stepDist: number
}

interface EnemyView {
  root: Model.Group
  marker: Model.Group
  lootGlow: Model.Group
  lootRing: Model.Mesh
  lootBeacon: Model.Mesh
  beast: boolean
  humanAnim?: HumanoidAnimState
  beastAnim?: BeastAnimState
  axeModel?: Model.Group
  gunModel?: Model.Group
  weaponLabel?: HTMLElement
  previous: Model.Vector3
  tag: HTMLElement
  bar: HTMLElement
  badge: HTMLElement
  tagVisible: boolean
  lastHpWidth: string
  badgeVisible: boolean
  badgeDanger: boolean
}

interface Floater {
  element: HTMLElement
  world: Model.Vector3
  offset: number
  life: number
  maxLife: number
}

interface Options {
  playerAppearance: CharacterAppearance
  companionAppearance?: CharacterAppearance
  quality: GraphicsQuality
  touch?: boolean
  feedback: (event: RaidFeedbackEvent) => void
}

function raidGroundTexture(state: RaidState, wear: HTMLCanvasElement) {
  const size = 1536
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const scale = size / RAID_WORLD_SIZE
  const px = (wx: number) => wx * scale
  const pz = (wz: number) => wz * scale

  // Base arctic snow exterior
  ctx.fillStyle = '#cfdde3'
  ctx.fillRect(0, 0, size, size)

  let seed = state.location.id.length * 1103 + 17
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }

  // Soft snowdrift variation across exterior ground
  for (let i = 0; i < 64; i++) {
    const x = random() * size, y = random() * size, r = 28 + random() * 88
    const g = ctx.createRadialGradient(x, y, 4, x, y, r)
    g.addColorStop(0, random() > .45 ? 'rgba(245,251,255,0.22)' : 'rgba(128,150,164,0.14)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
  }

  // Paint each named floor zone with surface-authentic Duckov tactical materials (1:1 world aligned!)
  const surfacePalette: Record<string, { fill: string; line: string; step: number }> = {
    snow: { fill: '#d6e3e8', line: 'rgba(140,164,178,0.14)', step: 0 },
    asphalt: { fill: '#6c7780', line: 'rgba(218,228,234,0.14)', step: 0 },
    concrete: { fill: '#aeb8be', line: 'rgba(72,90,100,0.22)', step: 2.5 },
    tile: { fill: '#c8d5d9', line: 'rgba(82,110,120,0.22)', step: 1.5 },
    wood: { fill: '#b59a7b', line: 'rgba(88,62,38,0.24)', step: 1.0 },
    metal: { fill: '#8697a0', line: 'rgba(42,58,68,0.26)', step: 2.0 },
    court: { fill: '#9f8679', line: 'rgba(240,236,228,0.45)', step: 0 },
    ice: { fill: '#79b2c6', line: 'rgba(225,246,255,0.34)', step: 0 },
    grass: { fill: '#8ea896', line: 'rgba(65,90,74,0.16)', step: 0 },
  }

  for (const zItem of state.zones) {
    const x0 = px(zItem.x - zItem.w * .5)
    const y0 = pz(zItem.z - zItem.d * .5)
    const w = zItem.w * scale
    const d = zItem.d * scale
    const spec = surfacePalette[zItem.surface] ?? surfacePalette.concrete!

    ctx.save()
    ctx.beginPath()
    ctx.rect(x0, y0, w, d)
    ctx.clip()

    ctx.fillStyle = spec.fill
    ctx.fillRect(x0, y0, w, d)

    // Subtle interior ambient edge border so rooms read crisply from 45° isometric view
    if (zItem.indoor) {
      ctx.strokeStyle = 'rgba(35, 52, 64, 0.28)'
      ctx.lineWidth = 6
      ctx.strokeRect(x0 + 3, y0 + 3, w - 6, d - 6)
    }

    if (zItem.surface === 'tile') {
      const tilePx = spec.step * scale
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      for (let gx = x0, col = 0; gx < x0 + w; gx += tilePx, col++) {
        for (let gy = y0, row = 0; gy < y0 + d; gy += tilePx, row++) {
          if ((col + row) % 2 === 0) ctx.fillRect(gx, gy, tilePx, tilePx)
        }
      }
      ctx.strokeStyle = spec.line
      ctx.lineWidth = 1.2
      for (let gx = x0; gx <= x0 + w; gx += tilePx) { ctx.beginPath(); ctx.moveTo(gx, y0); ctx.lineTo(gx, y0 + d); ctx.stroke() }
      for (let gy = y0; gy <= y0 + d; gy += tilePx) { ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x0 + w, gy); ctx.stroke() }
      // Hospital clinical triage floor stripe or supermarket aisle accent line
      if (state.location.id === 'hospital' && (zItem.id === 'corridor' || zItem.id === 'triage')) {
        ctx.fillStyle = 'rgba(72, 168, 174, 0.42)'
        ctx.fillRect(x0, y0 + d * .48, w, 6)
        ctx.fillStyle = 'rgba(218, 108, 98, 0.34)'
        ctx.fillRect(x0, y0 + d * .53, w, 4)
      }
    } else if (zItem.surface === 'wood') {
      const plank = scale * .85
      ctx.strokeStyle = spec.line
      ctx.lineWidth = 1.2
      for (let gy = y0; gy <= y0 + d; gy += plank) {
        ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x0 + w, gy); ctx.stroke()
      }
    } else if (zItem.surface === 'concrete' || zItem.surface === 'metal') {
      const step = spec.step * scale
      ctx.strokeStyle = spec.line
      ctx.lineWidth = 1.4
      for (let gx = x0; gx <= x0 + w; gx += step) { ctx.beginPath(); ctx.moveTo(gx, y0); ctx.lineTo(gx, y0 + d); ctx.stroke() }
      for (let gy = y0; gy <= y0 + d; gy += step) { ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x0 + w, gy); ctx.stroke() }
      // Industrial / fire-station hazard stripe band near bay entrances
      if (state.location.id === 'powerPlant' || state.location.id === 'fireStation') {
        ctx.fillStyle = 'rgba(224, 185, 73, 0.42)'
        ctx.fillRect(x0 + 4, y0 + d * .5 - 4, w - 8, 8)
      }
    } else if (zItem.surface === 'asphalt') {
      // Dashed road centerline / parking bay markings
      ctx.fillStyle = 'rgba(232, 238, 240, 0.35)'
      const midY = y0 + d * .5
      for (let gx = x0 + 10; gx < x0 + w - 16; gx += 28) ctx.fillRect(gx, midY - 2, 16, 4)
      if (state.location.id === 'supermarket' && zItem.id === 'parking') {
        ctx.strokeStyle = 'rgba(235, 242, 246, 0.38)'
        ctx.lineWidth = 2
        for (let gy = y0 + 26; gy < y0 + d - 20; gy += 36) {
          ctx.beginPath(); ctx.moveTo(x0 + 20, gy); ctx.lineTo(x0 + w * .68, gy); ctx.stroke()
        }
      }
    } else if (zItem.surface === 'ice') {
      ctx.strokeStyle = 'rgba(232, 248, 255, 0.44)'
      ctx.lineWidth = 1.5
      for (let i = 0; i < 12; i++) {
        const ix = x0 + random() * w, iy = y0 + random() * d
        ctx.beginPath()
        ctx.moveTo(ix, iy)
        ctx.lineTo(ix + (random() - .5) * 80, iy + (random() - .5) * 80)
        ctx.stroke()
      }
    } else if (zItem.surface === 'court') {
      ctx.strokeStyle = 'rgba(244, 240, 232, 0.58)'
      ctx.lineWidth = 2.6
      ctx.strokeRect(x0 + 18, y0 + 18, w - 36, d - 36)
      ctx.beginPath(); ctx.moveTo(x0 + 18, y0 + d * .5); ctx.lineTo(x0 + w - 18, y0 + d * .5); ctx.stroke()
      ctx.beginPath(); ctx.arc(x0 + w * .5, y0 + d * .5, Math.min(w, d) * .16, 0, Math.PI * 2); ctx.stroke()
    }
    ctx.restore()
  }

  // Paint crisp doorway thresholds so room entrances read immediately!
  for (const door of state.doorways) {
    const x0 = px(door.x - door.w * .5)
    const y0 = pz(door.z - door.d * .5)
    const dw = door.w * scale
    const dd = door.d * scale
    ctx.fillStyle = 'rgba(228, 198, 132, 0.24)'
    ctx.fillRect(x0, y0, dw, dd)
    ctx.strokeStyle = 'rgba(72, 96, 108, 0.45)'
    ctx.lineWidth = 1.4
    ctx.strokeRect(x0, y0, dw, dd)
  }

  paintDistricts(ctx, state, scale, random)
  paintRaidDetails(ctx, state, scale, random)
  weatherSurface(ctx, wear, false)

  // Fine surface snow/concrete grain across entire map
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = random() > .5 ? `rgba(255,255,255,${random() * .11})` : `rgba(20,34,42,${random() * .07})`
    const s = .8 + random() * 2.2
    ctx.fillRect(random() * size, random() * size, s, s)
  }

  const texture = Model.canvasTexture(canvas)
  texture.repeatWrap = false
  texture.repeat.set(1, 1)
  texture.anisotropy = 4
  return texture
}

export async function createRaid3D(host: HTMLElement, state: RaidState, options: Options) {
  const renderer = await createViewport()
  const sceneHost = document.createElement('div')
  sceneHost.className = 'raid-3d-canvas'
  renderer.canvas.setAttribute('aria-label', '三维等距探索场景')
  sceneHost.appendChild(renderer.canvas)
  host.prepend(sceneHost)

  const worldUI = document.createElement('div')
  worldUI.className = 'raid-world-ui'
  host.appendChild(worldUI)

  const aimMarker = document.createElement('div')
  aimMarker.className = 'raid-assisted-target'
  aimMarker.hidden = true
  aimMarker.setAttribute('aria-hidden', 'true')
  worldUI.appendChild(aimMarker)

  const palette = createRaidPalette()
  const audio = createRaidAudio()
  void audio.unlock()

  const staticRoot = new Model.Group()
  const dynamicRoot = new Model.Group()
  const effectsRoot = new Model.Group()
  staticRoot.name = 'raid-static'
  dynamicRoot.name = 'raid-actors'
  effectsRoot.name = 'raid-effects'
  renderer.root.add(staticRoot, dynamicRoot, effectsRoot)

  const camera = new OrthoView(-15, 15, 8, -8, .1, 150)
  const cameraTarget = new Model.Vector3(state.player.x, .45, state.player.z)
  const cameraOffset = new Model.Vector3(14, Math.sqrt(14 * 14 * 2), 14)
  camera.position.copyFrom(cameraTarget).add(cameraOffset)
  camera.lookAt(cameraTarget)

  const picker = new Picker()
  const pointer = new Model.Vector2()
  const aimPlane = new Model.Plane(new Model.Vector3(0, 1, 0), -RAID_SHOT_HEIGHT)
  const aimPoint = new Model.Vector3()
  const lookAhead = new Model.Vector3()
  const recoilDirection = new Model.Vector3()
  const recoilOffset = new Model.Vector3()
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  renderer.scene.castShadows = options.quality === 'high'
  renderer.camera.enablePostProcess = true
  const post = renderer.scene.createRootEntity('raid-post').addComponent(PostProcess)
  post.isGlobal = true
  const bloom = post.addEffect(BloomEffect)
  bloom.downScale.value = options.quality === 'high' ? BloomDownScaleMode.Half : BloomDownScaleMode.Quarter
  bloom.threshold.value = .56
  bloom.intensity.value = .53
  bloom.scatter.value = .62
  renderer.camera.msaaSamples = options.quality === 'high' ? 2 : 1
  renderer.scene.shadowResolution = ShadowResolution.Medium
  renderer.scene.shadowDistance = 56
  new Model.Tint('#061118').toLinear(renderer.scene.background.solidColor)
  renderer.hemisphere(new Model.Tint('#91dbeb'), new Model.Tint('#c47e5a'), .64)
  renderer.scene.shaderData.setFloat('scene_Exposure', 1.1)
  const sun = renderer.sunlight(new Model.Vector3(-18, 25, 11), new Model.Vector3(10, 0, 10), new Model.Tint('#b2e6ed'), 2.1)
  sun.shadowType = options.quality === 'high' ? ShadowType.SoftLow : ShadowType.None

  // Dynamic world-space Fog of War texture (R = live visibility, G = explored memory).
  const fogSize = state.fog.size
  const fogCells = fogSize * fogSize
  const fogDisplayVis = new Float32Array(fogCells)
  const fogDisplayExp = new Float32Array(fogCells)
  const fogBlurTmpA = new Float32Array(fogCells)
  const fogBlurTmpB = new Float32Array(fogCells)
  const fogPixels = new Uint8Array(fogCells * 4)

  function uploadBlurredFog() {
    // Separable 5-tap Gaussian [1, 4, 6, 4, 1] / 16 (equivalent to two [1, 2, 1] passes in half the loops).
    const last = fogSize - 1
    for (let row = 0; row < fogSize; row++) {
      const base = row * fogSize
      for (let col = 0; col < fogSize; col++) {
        const l2 = col > 1 ? col - 2 : 0
        const l1 = col > 0 ? col - 1 : 0
        const r1 = col < last ? col + 1 : last
        const r2 = col < last - 1 ? col + 2 : last
        fogBlurTmpA[base + col] = (
          fogDisplayVis[base + l2]! +
          fogDisplayVis[base + l1]! * 4 +
          fogDisplayVis[base + col]! * 6 +
          fogDisplayVis[base + r1]! * 4 +
          fogDisplayVis[base + r2]!
        ) * .0625
        fogBlurTmpB[base + col] = (
          fogDisplayExp[base + l2]! +
          fogDisplayExp[base + l1]! * 4 +
          fogDisplayExp[base + col]! * 6 +
          fogDisplayExp[base + r1]! * 4 +
          fogDisplayExp[base + r2]!
        ) * .0625
      }
    }
    for (let row = 0; row < fogSize; row++) {
      const u2 = (row > 1 ? row - 2 : 0) * fogSize
      const u1 = (row > 0 ? row - 1 : 0) * fogSize
      const mid = row * fogSize
      const d1 = (row < last ? row + 1 : last) * fogSize
      const d2 = (row < last - 1 ? row + 2 : last) * fogSize
      for (let col = 0; col < fogSize; col++) {
        const v = (
          fogBlurTmpA[u2 + col]! +
          fogBlurTmpA[u1 + col]! * 4 +
          fogBlurTmpA[mid + col]! * 6 +
          fogBlurTmpA[d1 + col]! * 4 +
          fogBlurTmpA[d2 + col]!
        ) * .0625
        const e = (
          fogBlurTmpB[u2 + col]! +
          fogBlurTmpB[u1 + col]! * 4 +
          fogBlurTmpB[mid + col]! * 6 +
          fogBlurTmpB[d1 + col]! * 4 +
          fogBlurTmpB[d2 + col]!
        ) * .0625
        const offset = (mid + col) * 4
        fogPixels[offset] = Math.round(v * 255)
        fogPixels[offset + 1] = Math.round(e * 255)
        fogPixels[offset + 2] = 0
        fogPixels[offset + 3] = 255
      }
    }
    fogTexture.setPixelBuffer(fogPixels)
  }

  for (let i = 0; i < fogCells; i++) {
    fogDisplayVis[i] = state.fog.visible[i]!
    fogDisplayExp[i] = state.fog.explored[i]!
  }
  const fogTexture = new Texture2D(renderer.engine, fogSize, fogSize, TextureFormat.R8G8B8A8, false, false)
  fogTexture.wrapModeU = fogTexture.wrapModeV = TextureWrapMode.Clamp
  fogTexture.filterMode = TextureFilterMode.Bilinear
  uploadBlurredFog()
  let fogSettled = true
  let lastFogVersion = state.fog.version
  let fogUploadAccum = 0
  let fogNeedsUpload = false
  renderer.engine.resourceManager.addContentRestorer(new Restore(fogTexture, () => fogTexture.setPixelBuffer(fogPixels)))
  renderer.scene.shaderData.enableMacro('CW_RAID_FOW')
  renderer.scene.shaderData.setTexture('scene_RaidFogTexture', fogTexture)
  renderer.scene.shaderData.setFloat('scene_RaidFogSize', RAID_WORLD_SIZE)
  renderer.scene.shaderData.setFloat('scene_RaidFogTime', 0)
  const coverCenter = new Model.Vector2(state.player.x, state.player.z)
  renderer.scene.shaderData.setVector2('scene_RaidPlayer', coverCenter)

  const extractionLight = renderer.pointLight()
  extractionLight.distance = 7
  extractionLight.entity.transform.position = new Model.Vector3(EXTRACTION_POINT.x - .85, 1.6, EXTRACTION_POINT.z)

  const playerLight = renderer.pointLight()
  playerLight.distance = 4.2
  playerLight.color.set(2.3, 1.82, 1.24, 1)

  // Ground slab (exact 1:1 UV match to [0, RAID_WORLD_SIZE]) + dark outer skirt + obstacles + arena perimeter framing
  const wear = surfaceWear()
  const groundTexture = raidGroundTexture(state, wear)
  const machinery = installMachinery(staticRoot, dynamicRoot, state, palette)
  const floorLights = addRaidLighting(staticRoot, state, palette, machinery.lamps, wear)
  const groundMaterial = new Model.Surface({
    color: '#939aa3', map: groundTexture, bumpMap: groundTexture, bumpScale: .004, roughness: .405,
    emissiveMap: floorLights, emissive: '#ffffff', emissiveIntensity: 1.48,
  })
  const center = RAID_WORLD_SIZE / 2
  box(staticRoot, state.location.palette.ground, center, -.18, center, RAID_WORLD_SIZE, .36, RAID_WORLD_SIZE, groundMaterial)
  box(staticRoot, '#182b3a', center, -.42, center, RAID_WORLD_SIZE + 12, .22, RAID_WORLD_SIZE + 12, palette.darkMetal)
  for (const [i, obstacle] of state.obstacles.entries()) staticRoot.add(createObstacleModel(obstacle, palette, i, state.location.id))
  staticRoot.add(createArenaPerimeter(state.location, palette, RAID_WORLD_SIZE))
  flattenStaticMeshes(staticRoot)
  // Mark the merged meshes, not shared materials also used by actors and loot.
  staticRoot.traverse(node => {
    if (node instanceof Model.Mesh && node.material !== groundMaterial && !node.material.transparent) node.userData.raidCover = true
  })

  // Keep the flag off the spawn position. The inner scanner contracts while holding.
  const extraction = new Model.Group()
  extraction.position.set(EXTRACTION_POINT.x, .03, EXTRACTION_POINT.z)
  const beaconGreen = palette.unlit('beacon', { color: '#69ffc3', transparent: true, opacity: .88, depthWrite: false, additive: true })
  function beaconRing(radius: number, thickness: number) {
    const ring = new Model.Mesh(Model.torus(radius, thickness, 6, 56), beaconGreen)
    ring.rotation.x = Math.PI / 2
    extraction.add(ring)
    return ring
  }
  beaconRing(1.48, .026)
  const scanner = beaconRing(1.38, .016)
  const beams = new Model.Group()
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6
    const x = Math.cos(a) * 1.65, z = Math.sin(a) * 1.65
    const lamp = box(extraction, '', x, .035, z, .12, .07, .23, beaconGreen)
    lamp.rotation.y = -a
    lamp.castShadow = false
    const ray = new Model.Mesh(Model.cone(.052, 1, 5), beaconGreen)
    ray.position.set(x, .5, z)
    beams.add(ray)
  }
  extraction.add(beams)
  const flagPole = new Model.Mesh(Model.cylinder(.026, .038, 2.5, 8), palette.metal)
  flagPole.position.set(-1.56, 1.25, -.58)
  extraction.add(flagPole)
  const extractionFlag = box(extraction, '#79f2b4', -1.1, 2.27, -.58, .92, .44, .03, palette.glow('#79f2b4', 1.8))
  dynamicRoot.add(extraction)

  // VFX engine
  const vfx = createRaidVfx(effectsRoot, palette, renderer, reducedMotion)

  // Helper to construct articulated humanoid views
  function makeHumanoid(appearance: CharacterAppearance, role: 'player' | 'companion', weaponKind: RaidWeapon, weaponMesh: Model.Group): HumanoidView {
    const root = createCharacter(appearance)
    attachTacticalGear(root, role, palette)
    const anim: HumanoidAnimState = {
      currentAngle: 0, legAngle: 0, walkCycle: 0, runBlend: 0, prevSpeed: 0, accelLean: 0,
      recoilTime: 0, pump: 0, meleeSwing: 0, hurt: 0, deathProgress: 0, blinkTime: Math.random() * 4,
    }
    mountCombatWeapon(root, weaponMesh, anim)
    const marker = createActorMarker(role, role === 'player' ? .48 : .42, palette)
    dynamicRoot.add(root, marker)
    return { root, marker, anim, weaponKind, previous: new Model.Vector3(), stepDist: 0 }
  }

  const meleeKind = meleeWeapon(state.session.loadout)
  const meleeModel = createWeapon(meleeKind, palette)
  const primary = state.session.loadout.weapon
  const gunModel = isFirearm(primary) ? createWeapon(primary, palette) : null
  const playerGear = new Model.Group()
  playerGear.add(meleeModel)
  if (gunModel) playerGear.add(gunModel)
  const player = makeHumanoid(options.playerAppearance, 'player', state.activeWeapon, playerGear)
  syncPlayerWeapon()
  player.previous.set(state.player.x, 0, state.player.z)

  let companion: (HumanoidView & { rifle: Model.Group; axe: Model.Group }) | null = null
  if (state.companion) {
    const rifle = createWeapon('rifle', palette)
    const axe = createWeapon('axe', palette)
    const gear = new Model.Group()
    gear.add(rifle, axe)
    const view = makeHumanoid(options.companionAppearance ?? generateAppearance(state.companion.name), 'companion', 'rifle', gear)
    view.previous.set(state.companion.x, 0, state.companion.z)
    companion = { ...view, rifle, axe }
  }

  let droneView: { root: Model.Group; marker: Model.Group; anim: DroneAnimState } | null = null
  if (state.drone) {
    const root = createDroneModel(palette)
    root.position.set(state.drone.x, 2.28, state.drone.z)
    const marker = createActorMarker('drone', .34, palette)
    marker.position.set(state.drone.x, 0, state.drone.z)
    dynamicRoot.add(root, marker)
    droneView = { root, marker, anim: { currentAngle: state.drone.angle, rotorPhase: 0, pulseRecoil: 0 } }
  }

  let wheelbotView: { root: Model.Group; marker: Model.Group; anim: WheelbotAnimState; previous: Model.Vector3 } | null = null
  if (state.wheelbot) {
    const root = createWheelbotModel(palette)
    root.position.set(state.wheelbot.x, 0, state.wheelbot.z)
    const marker = createActorMarker('wheelbot', .52, palette)
    marker.position.set(state.wheelbot.x, 0, state.wheelbot.z)
    dynamicRoot.add(root, marker)
    wheelbotView = {
      root, marker,
      anim: { bodyAngle: state.wheelbot.angle, turretAngle: state.wheelbot.turretAngle, wheelSpin: 0, stridePhase: 0, recoil: 0, hurt: 0, disabledProgress: 0 },
      previous: new Model.Vector3(state.wheelbot.x, 0, state.wheelbot.z),
    }
  }

  // Enemies (supports dynamic hunter reinforcement spawns mid-raid!)
  const lootRingGeomStd = Model.torus(.52, .024, 6, 24)
  const lootRingGeomBear = Model.torus(.76, .024, 6, 24)
  const lootBeaconGeomStd = Model.cylinder(.035, .28, .92, 12, 1, true)
  const lootBeaconGeomBig = Model.cylinder(.035, .28, 1.25, 12, 1, true)
  const enemies = new Map<number, EnemyView>()
  function ensureEnemyView(enemy: RaidState['enemies'][number]): EnemyView {
    const existing = enemies.get(enemy.id)
    if (existing) return existing
    const beast = enemy.kind !== 'raider'
    const elite = !!enemy.elite
    const root = beast
      ? createBeast(enemy.kind as 'wolf' | 'bear', palette, elite, !!enemy.boss)
      : createCharacter(generateAppearance(`hostile-${state.location.id}-${enemy.id}`, { age: 'adult' }))
    const markerRadius = enemy.boss ? 1.24 : (enemy.kind === 'bear' ? .82 : .52) * (elite ? 1.15 : 1)
    const marker = createActorMarker('enemy', markerRadius, palette, elite)
    let humanAnim: HumanoidAnimState | undefined
    let beastAnim: BeastAnimState | undefined
    let axeModel: Model.Group | undefined
    let gunModel: Model.Group | undefined
    let weaponLabel: HTMLElement | undefined
    if (!beast) {
      humanAnim = {
        currentAngle: enemy.angle, legAngle: enemy.angle, walkCycle: Math.random() * 6,
        runBlend: 0, prevSpeed: 0, accelLean: 0, recoilTime: 0, pump: 0, meleeSwing: 0,
        hurt: 0, deathProgress: 0, blinkTime: Math.random() * 4,
      }
      if (enemy.loadout) {
        gunModel = createWeapon(enemy.loadout.weapon, palette)
        axeModel = createWeapon('axe', palette)
        if (elite) attachTacticalGear(root, 'raider', palette)
        const gear = new Model.Group()
        gear.add(axeModel, gunModel)
        mountCombatWeapon(root, gear, humanAnim)
      }
      weaponLabel = document.createElement('small')
      weaponLabel.className = 'raid-enemy-weapon'
    } else {
      beastAnim = { currentAngle: enemy.angle, strideCycle: Math.random() * 6, hurt: 0, deathProgress: 0, rearAmount: 0, slamSnap: 0 }
    }
    const tag = document.createElement('div')
    tag.className = `raid-enemy-tag ${enemy.kind}${elite ? ' elite' : ''}`
    tag.style.opacity = '0'
    const title = enemy.kind === 'bear' ? '极寒暴熊' : enemy.kind === 'wolf' ? '寒霜恶狼' : '敌对幸存者'
    tag.innerHTML = `<em class="raid-alert-badge">!</em><span>${elite ? `★ 精英${title}` : title}</span><i><b></b></i>`
    if (weaponLabel) tag.appendChild(weaponLabel)
    worldUI.appendChild(tag)
    const bar = tag.querySelector('b')!
    const badge = tag.querySelector('em')!
    badge.style.opacity = '0'
    root.position.set(enemy.x, 0, enemy.z)
    marker.position.set(enemy.x, 0, enemy.z)
    const highTier = elite || enemy.kind === 'bear'
    const lootColor = highTier ? '#ffd46b' : '#f4b566'
    const lootGlow = new Model.Group()
    lootGlow.position.set(enemy.x, 0, enemy.z)
    lootGlow.visible = false
    const ringMat = palette.unlit(`corpse-ring:${lootColor}`, { color: lootColor, transparent: true, opacity: .82, depthWrite: false, additive: true })
    const lootRing = new Model.Mesh(enemy.kind === 'bear' ? lootRingGeomBear : lootRingGeomStd, ringMat)
    lootRing.rotation.x = Math.PI / 2
    lootRing.position.y = .045
    lootGlow.add(lootRing)
    const beaconMat = palette.unlit(`corpse-beacon:${lootColor}:${highTier ? 1 : 0}`, { color: lootColor, transparent: true, opacity: highTier ? .2 : .13, depthWrite: false, additive: true, doubleSided: true })
    const beaconHeight = highTier ? 1.25 : .92
    const lootBeacon = new Model.Mesh(highTier ? lootBeaconGeomBig : lootBeaconGeomStd, beaconMat)
    lootBeacon.position.y = beaconHeight / 2 + .12
    lootGlow.add(lootBeacon)
    dynamicRoot.add(root, marker, lootGlow)
    const view: EnemyView = {
      root, marker, lootGlow, lootRing, lootBeacon,
      beast, humanAnim, beastAnim, axeModel, gunModel, weaponLabel,
      previous: new Model.Vector3(enemy.x, 0, enemy.z),
      tag, bar, badge,
      tagVisible: false, lastHpWidth: '', badgeVisible: false, badgeDanger: false,
    }
    enemies.set(enemy.id, view)
    return view
  }
  for (const enemy of state.enemies) ensureEnemyView(enemy)

  // Tiered loot containers
  const containers = new Map<number, { root: Model.Group; lid: Model.Group; glow: Model.Mesh; beacon: Model.Mesh }>()
  for (const container of state.containers) {
    const root = createLootCrate(container.kind ?? (container.rare ? 'safe' : 'supply'), container.rare, palette)
    root.position.set(container.x, 0, container.z)
    containers.set(container.id, { root, lid: root.userData.lid, glow: root.userData.glow, beacon: root.userData.beacon })
    dynamicRoot.add(root)
  }

  // Interactive explosive red fuel barrels
  const barrels = new Map<number, { root: Model.Group; ring: Model.Mesh }>()
  for (const barrel of state.barrels) {
    const root = createExplosiveBarrel(palette)
    root.position.set(barrel.x, 0, barrel.z)
    barrels.set(barrel.id, { root, ring: root.userData.ring })
    dynamicRoot.add(root)
  }

  // World-space diegetic prompts & circular progress ring
  const nearbyLabel = document.createElement('div')
  const cacheLabel = document.createElement('div')
  cacheLabel.className = 'raid-cache-label'
  cacheLabel.textContent = '兽王宝箱'
  cacheLabel.hidden = true
  worldUI.appendChild(cacheLabel)
  nearbyLabel.className = 'raid-world-action'
  nearbyLabel.style.opacity = '0'
  worldUI.appendChild(nearbyLabel)

  const reviveLabel = document.createElement('div')
  reviveLabel.className = 'raid-world-action revive'
  reviveLabel.style.opacity = '0'
  worldUI.appendChild(reviveLabel)

  const extractionLabel = document.createElement('div')
  extractionLabel.className = 'raid-world-extraction'
  extractionLabel.textContent = '撤 离 点'
  worldUI.appendChild(extractionLabel)

  const progressRing = document.createElement('div')
  progressRing.className = 'raid-world-ring'
  progressRing.innerHTML = `<svg viewBox="0 0 44 44"><circle class="bg" cx="22" cy="22" r="18"/><circle class="fg" cx="22" cy="22" r="18"/></svg><span></span>`
  worldUI.appendChild(progressRing)
  const progressCircle = progressRing.querySelector('.fg') as SVGCircleElement
  const progressText = progressRing.querySelector('span')!
  const RING_CIRC = 2 * Math.PI * 18

  const blizzard = createBlizzard(options.quality)
  blizzard.flakes.count = options.quality === 'high' ? 440 : 220
  blizzard.foreground.count = options.quality === 'high' ? 28 : 14
  renderer.root.add(blizzard.root)

  const floaters: Floater[] = []
  let disposed = false
  let shake = 0
  let counterFocus = 0
  let bossFraming = 0
  let hitSide = 1
  let bountyPromptAt = 0
  let hitstop = 0
  let lastEventTick = -1
  let elapsed = 0
  let departure = 0
  let searchTickTimer = 0
  let reviveTickTimer = 0
  let pointerNdcX = 0
  let pointerNdcY = 0
  let pointerActive = false
  let viewportWidth = 1
  let viewportHeight = 1
  let hostBounds = { left: 0, top: 0, width: 1, height: 1 }
  let nearbyLabelVisible = false
  let lastNearbyLabelText = ''
  let reviveLabelVisible = false
  let lastReviveLabelText = ''
  let lastReviveLabelReady = false
  let progressRingVisible = false
  let lastProgressClass = ''
  let lastProgressText = ''
  let exitLabelVisible = false

  const _projVec = new Model.Vector3()
  const _shakePos = new Model.Vector3()
  const _shakeLook = new Model.Vector3()

  function floater(text: string, world: Model.Vector3, kind = '', offset = 0) {
    const element = document.createElement('div')
    element.className = `raid-hit-number ${kind}`
    element.textContent = text
    worldUI.appendChild(element)
    const life = offset ? .68 : kind === 'extracted' ? 1.2 : .88
    floaters.push({ element, world: world.clone(), offset, life, maxLife: life })
  }

  function projectCoords(wx: number, wy: number, wz: number) {
    _projVec.set(wx, wy, wz)
    camera.project(_projVec)
    return {
      x: (_projVec.x + 1) * viewportWidth * .5,
      y: (1 - _projVec.y) * viewportHeight * .5,
      visible: Math.abs(_projVec.x) < 1.15 && Math.abs(_projVec.y) < 1.15 && Math.abs(_projVec.z) <= 1,
    }
  }

  function projectAimTarget(enemy: RaidEnemy) {
    const position = projectCoords(enemy.x, RAID_SHOT_HEIGHT, enemy.z)
    if (position.visible && position.x >= 0 && position.x <= viewportWidth && position.y >= 0 && position.y <= viewportHeight) {
      return position
    }
  }

  function processEvents() {
    if (lastEventTick === state.elapsed) return
    lastEventTick = state.elapsed
    // Hit events precede the shot and the last round can switch to melee.
    const playerShot = state.events.find((ev): ev is Extract<RaidEvent, { type: 'shot' }> =>
      ev.type === 'shot' && ev.actorId === state.player.id)
    let confirmedHit: 'hit' | 'crit' | 'kill' | undefined
    for (const ev of state.events) {
      if (ev.type === 'shot') {
        const source = ev.actorId === state.player.id ? 'player' : ev.friendly ? 'ally' : 'enemy'
        const shotVisible = source !== 'enemy' || isPointVisible(state.fog, ev.x, ev.z)
        if (source !== 'player' && shotVisible) vfx.spawnShot(ev, source)
        if (source === 'player') {
          player.anim.recoilTime = GUNFIRE[ev.weapon].recovery
          player.anim.pump = ev.weapon === 'shotgun' ? 1 : 0
          recoilDirection.set(-Math.cos(ev.angle), 0, -Math.sin(ev.angle))
          audio.shot(ev.weapon)
          options.feedback({ kind: 'shot' })
        } else if (companion && state.companion && ev.actorId === state.companion.id) {
          companion.anim.recoilTime = GUNFIRE[ev.weapon].recovery
          audio.companionShot()
        } else if (ev.actorId > 0) {
          const enemyView = enemies.get(ev.actorId)
          if (enemyView?.humanAnim) {
            enemyView.humanAnim.recoilTime = GUNFIRE[ev.weapon].recovery
            enemyView.humanAnim.pump = ev.weapon === 'shotgun' ? 1 : 0
          }
          audio.shot(ev.weapon, shotVisible ? .58 : .28)
        }
      } else if (ev.type === 'supportShot') {
        vfx.spawnSupportShot(ev.kind, ev.x, ev.z, ev.endX, ev.endZ, ev.angle)
        if (ev.kind === 'drone') {
          if (droneView) droneView.anim.pulseRecoil = 1
          audio.droneShot()
        } else {
          if (wheelbotView) wheelbotView.anim.recoil = 1
          audio.wheelbotShot()
        }
      } else if (ev.type === 'bulletImpact') {
        if (isPointVisible(state.fog, ev.x, ev.z)) vfx.spawnImpact(ev.x, ev.z, ev.angle, ev.kind)
      } else if (ev.type === 'melee') {
        const meleeVisible = ev.actorId <= 0 || isPointVisible(state.fog, ev.x, ev.z)
        if (ev.weapon === 'axe' && meleeVisible) vfx.spawnMeleeSlash(ev.x, ev.z, ev.angle, ev.hitCount)
        if (meleeVisible) audio.melee(ev.hitCount > 0)
        if (ev.actorId === state.player.id) {
          player.anim.meleeSwing = 1
          shake = Math.max(shake, ev.hitCount > 0 ? .18 : .06)
          if (ev.hitCount > 0) hitstop = Math.max(hitstop, .028)
          options.feedback({ kind: 'melee' })
        } else if (companion && ev.actorId === state.companion?.id) {
          companion.anim.meleeSwing = 1
        } else {
          const anim = enemies.get(ev.actorId)?.humanAnim
          if (anim) anim.meleeSwing = 1
        }
      } else if (ev.type === 'hit') {
        vfx.spawnHit(ev.x, ev.z, ev.dirX, ev.dirZ, ev.crit, !!ev.killed, ev.target,
          ev.source === 'player' ? playerShot?.weapon : undefined)
        if (ev.target === 'enemy') {
          const eView = ev.enemyId !== undefined ? enemies.get(ev.enemyId) : undefined
          if (eView?.humanAnim) eView.humanAnim.hurt = 1
          if (eView?.beastAnim) eView.beastAnim.hurt = 1
          const label = ev.crit ? `−${ev.damage}!` : `−${ev.damage}`
          hitSide *= -1
          const bear = ev.enemyKind === 'bear'
          floater(label, new Model.Vector3(ev.x, bear ? 2.16 : 1.58, ev.z),
            ev.killed ? 'kill' : ev.crit ? 'heavy' : '', hitSide * (bear ? 1.18 : .74))
          if (ev.killed) {
            shake = Math.max(shake, .24)
            hitstop = Math.max(hitstop, .04)
          } else if (ev.crit) {
            hitstop = Math.max(hitstop, .028)
          }
          if (ev.source === 'player' && (!confirmedHit || ev.killed || (ev.crit && confirmedHit === 'hit'))) {
            confirmedHit = ev.killed ? 'kill' : ev.crit ? 'crit' : 'hit'
          }
        } else if (ev.target === 'companion' && companion) {
          companion.anim.hurt = 1
          floater(ev.killed ? (state.defibrillatorReady ? '倒地' : '阵亡') : `−${ev.damage}`, new Model.Vector3(ev.x, 1.4, ev.z), 'player-hit')
          audio.hurt()
        } else if (ev.target === 'wheelbot' && wheelbotView) {
          wheelbotView.anim.hurt = 1
          floater(ev.killed ? '已报废' : `−${ev.damage}`, new Model.Vector3(ev.x, 1.2, ev.z), 'player-hit')
          audio.hurt()
        } else if (ev.target === 'player') {
          player.anim.hurt = 1
          shake = Math.max(shake, .32)
          floater(`−${ev.damage}`, new Model.Vector3(ev.x, 1.45, ev.z), 'player-hit')
          audio.hurt()
          options.feedback({ kind: 'hurt' })
        }
      } else if (ev.type === 'dodge') {
        vfx.spawnDodge(ev.x, ev.z, ev.angle)
        audio.dodge()
        options.feedback({ kind: 'dodge' })
      } else if (ev.type === 'perfectDodge') {
        vfx.spawnCounter(ev.x, ev.z, false)
        counterFocus = .42
        audio.perfectDodge()
      } else if (ev.type === 'counter') {
        vfx.spawnCounter(ev.x, ev.z, true)
        hitstop = Math.max(hitstop, .052)
        shake = Math.max(shake, .31)
        audio.counter()
        floater('反击', new Model.Vector3(ev.x, 2.2, ev.z), 'counter', hitSide * 1.18)
      } else if (ev.type === 'explosion') {
        vfx.spawnExplosion(ev.x, ev.z, ev.radius)
        shake = Math.max(shake, .55)
        hitstop = Math.max(hitstop, .05)
        audio.explosion()
        options.feedback({ kind: 'explosion' })
      } else if (ev.type === 'boss') {
        const down = ev.phase === 'down'
        if (down) bountyPromptAt = elapsed + .55
        audio.beast(ev.phase)
        if (isPointVisible(state.fog, ev.x, ev.z)) {
          vfx.spawnFrost(ev.x, ev.z, down ? 2.4 : 1.5, down)
          shake = Math.max(shake, down ? .46 : .27)
          if (down) hitstop = Math.max(hitstop, .085)
        }
      } else if (ev.type === 'frost') {
        const eView = enemies.get(ev.enemyId)
        if (eView?.beastAnim) eView.beastAnim.slamSnap = 1
        let visible = false
        for (const zone of ev.zones) {
          if (!isPointVisible(state.fog, zone.x, zone.z)) continue
          visible = true
          vfx.spawnFrost(zone.x, zone.z, zone.radius)
        }
        if (visible) {
          shake = Math.max(shake, .36)
          audio.frost()
        }
      } else if (ev.type === 'slam') {
        const eView = enemies.get(ev.enemyId)
        if (eView?.beastAnim) eView.beastAnim.slamSnap = 1
        if (isPointVisible(state.fog, ev.x, ev.z)) {
          vfx.spawnSlam(ev.x, ev.z, ev.radius)
          shake = Math.max(shake, .34)
          audio.slam()
        }
      } else if (ev.type === 'telegraph') {
        if (isPointVisible(state.fog, ev.x, ev.z)) audio.telegraph(ev.kind)
      } else if (ev.type === 'alert') {
        if (isPointVisible(state.fog, ev.x, ev.z)) audio.alert()
      } else if (ev.type === 'alarm') {
        audio.alarm()
        shake = Math.max(shake, .22)
        floater(ev.reason === 'safe' ? '警报触发!' : '猎杀小队来袭!', new Model.Vector3(ev.x, 1.8, ev.z), 'player-hit')
      } else if (ev.type === 'loot') {
        vfx.spawnLootBurst(ev.x, ev.z, ev.rare, ev.items)
        audio.loot(ev.rare)
        if (ev.containerId > 0 || ev.kind === 'corpse') {
          floater(ev.rare ? '稀有物资!' : ev.kind === 'corpse' ? '已搜刮' : '物资已入包', new Model.Vector3(ev.x, ev.rare ? 2.65 : 1.6, ev.z), 'loot', ev.rare ? 1.48 : .94)
        }
        options.feedback({ kind: 'loot', items: ev.items, rare: ev.rare })
      } else if (ev.type === 'heal') {
        vfx.spawnHeal(ev.x, ev.z)
        floater(ev.target === 'companion' ? `已救起 +${ev.amount}` : `+${ev.amount}`, new Model.Vector3(ev.x, 1.45, ev.z), 'heal')
        if (ev.target === 'companion') audio.revive()
        else audio.heal()
        options.feedback({ kind: 'heal' })
      } else if (ev.type === 'weaponSwitch') {
        audio.switchWeapon()
      } else if (ev.type === 'reload') {
        audio.reload()
      } else if (ev.type === 'reloadComplete') {
        audio.reloadComplete()
      } else if (ev.type === 'extract') {
        vfx.spawnExtractionFlare(EXTRACTION_POINT.x, EXTRACTION_POINT.z)
        floater('撤离成功', new Model.Vector3(ev.x, 2.3, ev.z), 'extracted')
        audio.extract()
      }
    }
    if (confirmedHit) {
      audio.hit(confirmedHit === 'crit', confirmedHit === 'kill')
      options.feedback({ kind: confirmedHit })
    }
    return playerShot
  }

  function syncPlayerWeapon() {
    // Let the last round finish recoiling before holstering. A melee strike takes priority.
    const lastShot = state.ammo === 0 && player.anim.recoilTime > 0 && isFirearm(primary)
    player.weaponKind = player.anim.meleeSwing > 0 ? meleeKind : lastShot ? primary : state.activeWeapon
    const gunHeld = isFirearm(player.weaponKind)
    meleeModel.visible = !gunHeld
    if (gunModel) gunModel.visible = gunHeld
    player.anim.weaponPump = gunHeld ? gunModel?.userData.pump : undefined
  }

  function resize() {
    viewportWidth = Math.max(1, host.clientWidth)
    viewportHeight = Math.max(1, host.clientHeight)
    const rect = host.getBoundingClientRect()
    hostBounds = { left: rect.left, top: rect.top, width: Math.max(1, rect.width), height: Math.max(1, rect.height) }
    const aspect = viewportWidth / viewportHeight
    const viewHeight = viewportWidth < 600 ? 15 : 12.4
    camera.left = -viewHeight * aspect / 2
    camera.right = viewHeight * aspect / 2
    camera.top = viewHeight / 2
    camera.bottom = -viewHeight / 2
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, options.quality === 'high' ? 1.5 : 1))
    renderer.setSize(viewportWidth, viewportHeight)
  }

  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()

  function updateCamera(dt: number) {
    const boss = state.enemies.find(enemy => enemy.boss && enemy.hp > 0)
    const inFrame = !reducedMotion.matches && boss && Math.hypot(boss.x - state.player.x, boss.z - state.player.z) <= 10 &&
      isPointVisible(state.fog, boss.x, boss.z)
    // Fit both actors and the frost warning in the playable area. Move in for
    // the close exchange, easing back out for a vertical chase or mouse aim.
    const dx = inFrame ? boss.x - state.player.x : 0
    const dz = inFrame ? boss.z - state.player.z : 0
    const span = Math.abs(dx + dz) * .5
    const zoom = inFrame ? (pointerActive ? -.06 : Model.clamp(.27 - span * .042, -.08, .18)) : 0
    bossFraming = Model.lerp(bossFraming, zoom, 1 - Math.exp(-dt * 4))
    camera.zoom = 1 + bossFraming
    if (state.status === 'extracted' && !reducedMotion.matches) {
      departure = Math.min(1, departure + dt / .8)
      camera.zoom -= .22 * departure * (2 - departure)
    } else if (counterFocus > 0) {
      counterFocus = Math.max(0, counterFocus - dt)
      if (!reducedMotion.matches) camera.zoom += Math.sin(counterFocus / .42 * Math.PI) * .045
    }
    const follow = inFrame && !pointerActive
    const targetLookX = follow ? dx * .44 - .32 : pointerActive ? (pointerNdcX - pointerNdcY) * 1.15 : Math.cos(state.player.angle) * .8
    const targetLookZ = follow ? dz * .44 - .32 : pointerActive ? (-pointerNdcX - pointerNdcY) * 1.15 : Math.sin(state.player.angle) * .8
    const lookSmooth = 1 - Math.exp(-dt * 5.2)
    const limit = follow ? 3.9 : 1.6
    lookAhead.x = Model.lerp(lookAhead.x, Model.clamp(targetLookX, -limit, limit), lookSmooth)
    lookAhead.z = Model.lerp(lookAhead.z, Model.clamp(targetLookZ, -limit, limit), lookSmooth)
    const camSmooth = 1 - Math.exp(-dt * 8.5)
    cameraTarget.x = Model.lerp(cameraTarget.x, state.player.x + lookAhead.x, camSmooth)
    cameraTarget.z = Model.lerp(cameraTarget.z, state.player.z + lookAhead.z, camSmooth)

    const kick = isFirearm(primary) && !reducedMotion.matches ? sampleGunRecoil(primary, player.anim.recoilTime) : 0
    recoilOffset.copyFrom(recoilDirection).scale(.34 * kick)
    shake = Math.max(0, shake - dt * 1.25)
    const trauma = reducedMotion.matches ? 0 : shake * shake
    const shakeX = Math.sin(elapsed * 95) * trauma * .65
    const shakeY = Math.cos(elapsed * 79) * trauma * .45
    _shakePos.set(shakeX, shakeY, -shakeX)
    _shakeLook.copyFrom(cameraTarget).add(recoilOffset)
    camera.position.copyFrom(_shakeLook).add(cameraOffset).add(_shakePos)
    _shakeLook.x += shakeX * .35
    _shakeLook.y += shakeY * .35
    camera.lookAt(_shakeLook)
  }

  function update(dt: number) {
    if (disposed) return
    const playerShot = processEvents()
    syncPlayerWeapon()

    // Visual micro-hitstop for crisp impact feel (never stalls game simulation!)
    let visualDt = dt
    if (hitstop > 0) {
      hitstop = Math.max(0, hitstop - dt)
      visualDt = dt * .15
    }
    elapsed += visualDt
    updateCamera(dt)
    coverCenter.set(state.player.x, state.player.z)
    machinery.update(reducedMotion.matches ? 0 : elapsed)
    playerLight.entity.transform.position.set(state.player.x + .62, 2.42, state.player.z + .62)

    // Update Player
    const pMoved = Math.hypot(state.player.x - player.previous.x, state.player.z - player.previous.z)
    player.root.position.set(state.player.x, 0, state.player.z)
    player.marker.position.set(state.player.x, 0, state.player.z)
    const dodgeProg = state.dodgeTimer > 0 ? 1 - state.dodgeTimer / DODGE_DURATION : 0
    const reviving = state.reviveProgress > 0 && !!state.companion && state.companion.hp === 0
    updateCombatHumanoid(player.root, player.anim, {
      dt: visualDt,
      targetAngle: reviving && state.companion
        ? Math.atan2(state.companion.z - state.player.z, state.companion.x - state.player.x)
        : (isFirearm(player.weaponKind) ? state.assistedAim?.angle : undefined) ?? state.player.angle,
      vx: dt > 0 ? (state.player.x - player.previous.x) / dt : 0,
      vz: dt > 0 ? (state.player.z - player.previous.z) / dt : 0,
      weapon: player.weaponKind,
      sprinting: state.sprinting,
      dodgeProgress: dodgeProg,
      dodgeAngle: state.dodgeAngle,
      searching: state.searchId !== null && state.searchProgress > 0,
      reviving,
      extracting: state.extractionProgress > 0,
      dead: state.player.hp <= 0,
    })
    if (pMoved > .001 && state.player.hp > 0 && state.dodgeTimer <= 0) {
      player.stepDist += pMoved
      const strideLen = state.sprinting ? .72 : .92
      if (player.stepDist >= strideLen) {
        player.stepDist = 0
        audio.step(state.sprinting)
        vfx.spawnFootstep(state.player.x, state.player.z, state.player.angle, state.sprinting)
      }
    }
    player.previous.set(state.player.x, 0, state.player.z)

    // Search & defibrillator revive audio/VFX ticks
    if (state.searchId !== null && state.searchProgress > 0) {
      searchTickTimer -= dt
      if (searchTickTimer <= 0) { searchTickTimer = .22; audio.searchTick() }
    } else searchTickTimer = 0
    if (reviving && state.companion) {
      reviveTickTimer -= dt
      if (reviveTickTimer <= 0) {
        const ratio = Math.min(1, state.reviveProgress / REVIVE_DURATION)
        reviveTickTimer = .26
        audio.reviveTick(ratio)
        vfx.spawnRevivePulse(state.companion.x, state.companion.z, ratio)
      }
    } else reviveTickTimer = 0

    // Update Companion
    if (companion && state.companion) {
      companion.root.position.set(state.companion.x, 0, state.companion.z)
      companion.marker.position.set(state.companion.x, 0, state.companion.z)
      companion.marker.visible = state.companion.hp > 0
      const gunHeld = state.companion.ammo > 0 || companion.anim.recoilTime > 0
      companion.rifle.visible = gunHeld
      companion.axe.visible = !gunHeld
      updateCombatHumanoid(companion.root, companion.anim, {
        dt: visualDt,
        targetAngle: state.companion.angle,
        vx: dt > 0 ? (state.companion.x - companion.previous.x) / dt : 0,
        vz: dt > 0 ? (state.companion.z - companion.previous.z) / dt : 0,
        weapon: gunHeld ? 'rifle' : 'axe',
        sprinting: false,
        dodgeProgress: 0,
        dodgeAngle: 0,
        searching: false,
        extracting: false,
        dead: state.companion.hp <= 0,
      })
      companion.previous.set(state.companion.x, 0, state.companion.z)
    }

    // Update Recon Drone
    if (droneView && state.drone) {
      droneView.root.position.set(state.drone.x, droneView.root.position.y, state.drone.z)
      droneView.marker.position.set(state.drone.x, 0, state.drone.z)
      const ring = droneView.marker.userData.ring as Model.Mesh | undefined
      if (ring) ring.scale.fill(1 + Math.sin(elapsed * 4.5) * .08)
      updateDroneAnim(droneView.root, droneView.anim, {
        dt: visualDt, time: elapsed, targetAngle: state.drone.angle, vx: state.drone.vx, vz: state.drone.vz,
      })
    }

    // Update Wheeled-Legged Robot
    if (wheelbotView && state.wheelbot) {
      wheelbotView.root.position.set(state.wheelbot.x, 0, state.wheelbot.z)
      wheelbotView.marker.position.set(state.wheelbot.x, 0, state.wheelbot.z)
      wheelbotView.marker.visible = state.wheelbot.hp > 0
      updateWheelbotAnim(wheelbotView.root, wheelbotView.anim, {
        dt: visualDt,
        time: elapsed,
        bodyAngle: state.wheelbot.angle,
        turretAngle: state.wheelbot.turretAngle,
        vx: dt > 0 ? (state.wheelbot.x - wheelbotView.previous.x) / dt : 0,
        vz: dt > 0 ? (state.wheelbot.z - wheelbotView.previous.z) / dt : 0,
        disabled: state.wheelbot.hp <= 0,
      })
      wheelbotView.previous.set(state.wheelbot.x, 0, state.wheelbot.z)
    }

    // Update Fog of War GPU texture with smooth fade transitions, 30Hz GPU uploads & idle fast-skip
    if (lastFogVersion !== state.fog.version) {
      lastFogVersion = state.fog.version
      fogSettled = false
    }
    if (!fogSettled) {
      const revealBlend = dt > 0 ? 1 - Math.exp(-dt * 12) : 1
      const fadeBlend = dt > 0 ? 1 - Math.exp(-dt * 5.5) : 1
      let fogDirty = false
      const visArr = state.fog.visible
      const expArr = state.fog.explored
      for (let i = 0; i < fogCells; i++) {
        const targetV = visArr[i]!
        const targetE = expArr[i]!
        const curV = fogDisplayVis[i]!
        const curE = fogDisplayExp[i]!
        if (targetV === curV && targetE === curE) continue
        const nextV = Math.abs(targetV - curV) < .006 ? targetV : curV + (targetV - curV) * (targetV > curV ? revealBlend : fadeBlend)
        const nextE = Math.abs(targetE - curE) < .006 ? targetE : curE + (targetE - curE) * revealBlend
        fogDisplayVis[i] = nextV
        fogDisplayExp[i] = nextE
        fogDirty = true
      }
      if (fogDirty) {
        fogNeedsUpload = true
      } else {
        fogSettled = true
      }
    }
    if (fogNeedsUpload) {
      fogUploadAccum += dt
      if (fogUploadAccum >= .032 || fogSettled || dt === 0) {
        uploadBlurredFog()
        fogUploadAccum = 0
        fogNeedsUpload = false
      }
    }
    renderer.scene.shaderData.setFloat('scene_RaidFogTime', elapsed)

    // Update Enemies (auto-spawning views for mid-raid hunter reinforcements)
    for (const enemy of state.enemies) {
      const view = ensureEnemyView(enemy)
      const enemyExplored = isPointExplored(state.fog, enemy.x, enemy.z)
      const enemyVisible = isPointVisible(state.fog, enemy.x, enemy.z)
      const alive = enemy.hp > 0
      const corpseSearchable = !alive && !enemy.looted
      const showRoot = alive ? enemyVisible : enemyExplored
      view.root.visible = showRoot
      view.marker.visible = alive && enemyVisible
      view.lootGlow.visible = corpseSearchable && enemyVisible
      if (showRoot) {
        if (view.root.position.x !== enemy.x || view.root.position.z !== enemy.z) {
          view.root.position.set(enemy.x, 0, enemy.z)
          view.marker.position.set(enemy.x, 0, enemy.z)
          view.lootGlow.position.set(enemy.x, 0, enemy.z)
        }
        const vx = dt > 0 ? (enemy.x - view.previous.x) / dt : 0
        const vz = dt > 0 ? (enemy.z - view.previous.z) / dt : 0
        const speed = Math.hypot(vx, vz)
        if (corpseSearchable && enemyVisible) {
          view.lootRing.scale.fill(1 + Math.sin(elapsed * 4.2 + enemy.id) * .1)
          view.lootBeacon.rotation.y = elapsed * .9
        }
        const ring = view.marker.userData.ring as Model.Mesh | undefined
        if (ring && alive && enemyVisible) {
          const pulse = enemy.aiState === 'telegraph' ? 1.15 + Math.sin(elapsed * 28) * .12 : enemy.alertLevel === 'spotted' ? 1.05 : .92
          ring.scale.fill(pulse)
        }
        const dur = Math.max(.1, enemy.telegraphDuration ?? .5)
        const teleFrac = enemy.aiState === 'telegraph' ? 1 - Math.max(0, (enemy.stateTimer ?? 0) / dur) : 0
        if (view.beast && view.beastAnim) {
          if (alive || view.beastAnim.deathProgress < 1) {
            updateArticulatedBeast(view.root, view.beastAnim, {
              dt: visualDt, time: elapsed, targetAngle: enemy.angle, speed,
              aiState: enemy.aiState ?? 'patrol', telegraphKind: enemy.telegraphKind,
              telegraphFrac: teleFrac, dead: !alive,
            })
          }
        } else if (view.humanAnim) {
          if (alive || view.humanAnim.deathProgress < 1) {
            const active = raiderWeapon(enemy)
            const packed = enemy.loadout?.weapon
            const lastShot = active === 'axe' && packed !== undefined
              && (view.humanAnim.recoilTime > 0 || view.humanAnim.pump > 0)
            const weapon = lastShot ? packed : active
            const gunHeld = isFirearm(weapon)
            if (view.axeModel) view.axeModel.visible = weapon === 'axe'
            if (view.gunModel) view.gunModel.visible = gunHeld
            view.humanAnim.weaponPump = gunHeld ? view.gunModel?.userData.pump : undefined
            const label = weaponName(weapon)
            if (view.weaponLabel && view.weaponLabel.textContent !== label) view.weaponLabel.textContent = label
            updateCombatHumanoid(view.root, view.humanAnim, {
              dt: visualDt, targetAngle: enemy.angle, vx, vz, weapon,
              sprinting: false, dodgeProgress: 0, dodgeAngle: 0, searching: false, extracting: false,
              dead: !alive, isAimingTelegraph: enemy.aiState === 'telegraph' && enemy.telegraphKind === 'aim',
            })
          }
        }
      } else {
        // Keep hidden enemy pose synced cheaply so it appears facing the right direction on reveal.
        if (view.humanAnim) view.humanAnim.currentAngle = view.humanAnim.legAngle = enemy.angle
        if (view.beastAnim) view.beastAnim.currentAngle = enemy.angle
      }
      view.previous.set(enemy.x, 0, enemy.z)

      if (alive && enemyVisible && !enemy.boss) {
        const tagPosition = projectCoords(enemy.x, enemy.kind === 'bear' ? 1.85 : 1.48, enemy.z)
        if (tagPosition.visible) {
          if (!view.tagVisible) { view.tag.style.opacity = '1'; view.tagVisible = true }
          view.tag.style.transform = `translate3d(${tagPosition.x.toFixed(1)}px,${tagPosition.y.toFixed(1)}px,0) translate(-50%,-100%)`
          const hpWidth = `${Math.max(0, Math.round(enemy.hp / enemy.maxHp * 100))}%`
          if (view.lastHpWidth !== hpWidth) { view.bar.style.width = hpWidth; view.lastHpWidth = hpWidth }
          const showAlert = (enemy.alertTimer ?? 0) > 0 || enemy.aiState === 'telegraph'
          if (view.badgeVisible !== showAlert) { view.badge.style.opacity = showAlert ? '1' : '0'; view.badgeVisible = showAlert }
          const isDanger = enemy.aiState === 'telegraph'
          if (view.badgeDanger !== isDanger) {
            view.badge.className = isDanger ? 'raid-alert-badge danger' : 'raid-alert-badge'
            view.badgeDanger = isDanger
          }
        } else if (view.tagVisible) {
          view.tag.style.opacity = '0'
          view.tagVisible = false
        }
      } else if (view.tagVisible) {
        view.tag.style.opacity = '0'
        view.tagVisible = false
        if (view.badgeVisible) { view.badge.style.opacity = '0'; view.badgeVisible = false }
      }
    }

    // Update tiered containers & explosive barrels
    for (const container of state.containers) {
      const view = containers.get(container.id)
      if (!view) continue
      const explored = isPointExplored(state.fog, container.x, container.z)
      const visible = isPointVisible(state.fog, container.x, container.z)
      view.root.visible = explored
      if (explored) {
        const targetLid = container.opened ? -1.42 : 0
        const currentLid = view.lid.rotation.x
        if (Math.abs(targetLid - currentLid) > .003) {
          const nextLid = Model.lerp(currentLid, targetLid, 1 - Math.exp(-visualDt * 9))
          view.lid.rotation.x = Math.abs(targetLid - nextLid) < .003 ? targetLid : nextLid
        }
      }
      const showBeacon = !container.opened && visible
      if (container.bossCache) {
        const pos = showBeacon && Math.hypot(state.player.x - container.x, state.player.z - container.z) > 2
          ? projectCoords(container.x, 1.72, container.z) : null
        cacheLabel.hidden = !pos?.visible
        if (pos?.visible) cacheLabel.style.transform = `translate3d(${pos.x}px,${pos.y}px,0) translate(-50%,-100%)`
      }
      view.glow.visible = showBeacon
      view.beacon.visible = showBeacon
      if (showBeacon) {
        view.glow.scale.fill(1 + Math.sin(elapsed * 3.5 + container.id) * .09)
        view.beacon.rotation.y = elapsed * .8
      }
    }
    for (const barrel of state.barrels) {
      const view = barrels.get(barrel.id)
      if (!view) continue
      const explored = isPointExplored(state.fog, barrel.x, barrel.z)
      const visible = isPointVisible(state.fog, barrel.x, barrel.z)
      view.root.visible = !barrel.exploded && explored
      view.ring.visible = !barrel.exploded && visible
      if (!barrel.exploded && explored) {
        if (visible) view.ring.scale.fill(1 + Math.sin(elapsed * 5 + barrel.id) * .1)
        if (barrel.fuse > 0) {
          view.root.scale.fill(1 + Math.sin(elapsed * 45) * .08)
        }
      }
    }

    // Diegetic world labels & circular progress ring
    const near = nearbySearchTarget(state)
    const bounty = near?.kind === 'corpse' && !!near.enemy.boss
    const showNearby = !!near && state.searchProgress <= 0 && (!bounty || elapsed >= bountyPromptAt)
    if (nearbyLabelVisible !== showNearby) {
      nearbyLabel.style.opacity = showNearby ? '1' : '0'
      nearbyLabelVisible = showNearby
    }
    if (showNearby && near) {
      const height = near.kind === 'corpse' ? (bounty ? 2.7 : .88) : (near.container.bossCache ? 2.52 : 1.22)
      const pos = projectCoords(near.x, height, near.z)
      let label: string
      if (near.kind === 'container') {
        const c = near.container
        label = c.bossCache ? '按住 E 开箱 · 唤醒兽王' : c.kind === 'safe' || c.rare ? '按住 E 开启保险箱' : c.kind === 'medical' ? '按住 E 搜刮医疗箱' : c.kind === 'military' ? '按住 E 搜刮军备箱' : '按住 E 搜刮物资'
      } else {
        const e = near.enemy
        const base = e.kind === 'bear' ? '暴熊' : e.kind === 'wolf' ? '恶狼' : '倒地敌人'
        label = e.boss ? '按住 E 领取兽王悬赏' : `按住 E 搜刮${e.elite ? `精英${base}` : base}`
      }
      if (options.touch) label = label.replace('按住 E ', '长按')
      if (lastNearbyLabelText !== label) { nearbyLabel.textContent = label; lastNearbyLabelText = label }
      nearbyLabel.style.transform = `translate3d(${pos.x.toFixed(1)}px,${pos.y.toFixed(1)}px,0) translate(-50%,-100%)`
    }

    const downedCompanion = state.defibrillatorReady && state.companion && state.companion.hp === 0 ? state.companion : null
    const revivePos = downedCompanion && !reviving ? projectCoords(downedCompanion.x, 1.08, downedCompanion.z) : null
    const showReviveLabel = !!revivePos?.visible
    if (reviveLabelVisible !== showReviveLabel) {
      reviveLabel.style.opacity = showReviveLabel ? '1' : '0'
      reviveLabelVisible = showReviveLabel
    }
    if (showReviveLabel && downedCompanion && revivePos) {
      const ready = canReviveCompanion(state)
      const label = ready
        ? (options.touch ? '按住救援按钮' : '按住 V 除颤救援')
        : `${downedCompanion.name}倒地 · 靠近救援`
      if (lastReviveLabelReady !== ready) {
        reviveLabel.className = ready ? 'raid-world-action revive ready' : 'raid-world-action revive'
        lastReviveLabelReady = ready
      }
      if (lastReviveLabelText !== label) { reviveLabel.textContent = label; lastReviveLabelText = label }
      reviveLabel.style.transform = `translate3d(${revivePos.x.toFixed(1)}px,${revivePos.y.toFixed(1)}px,0) translate(-50%,-100%)`
    }

    const searching = state.searchProgress > 0 && !!near
    const extracting = state.extractionProgress > 0 && state.status === 'playing'
    if (reviving || searching || extracting) {
      const ratio = reviving
        ? Math.min(1, state.reviveProgress / REVIVE_DURATION)
        : searching
          ? Math.min(1, state.searchProgress / Math.max(.01, near!.duration))
          : Math.min(1, state.extractionProgress / EXTRACT_DURATION)
      const pos = reviving && state.companion
        ? projectCoords(state.companion.x, 1.15, state.companion.z)
        : searching && near
          ? projectCoords(near.x, bounty ? 3 : near.kind === 'corpse' ? 1.05 : 1.35, near.z)
          : projectCoords(state.player.x, 1.7, state.player.z)
      if (!progressRingVisible) { progressRing.style.opacity = '1'; progressRingVisible = true }
      const cls = `raid-world-ring ${reviving ? 'revive' : extracting ? 'extract' : 'search'}`
      if (lastProgressClass !== cls) { progressRing.className = cls; lastProgressClass = cls }
      progressRing.style.transform = `translate3d(${pos.x.toFixed(1)}px,${pos.y.toFixed(1)}px,0) translate(-50%,-100%)`
      progressCircle.style.strokeDasharray = `${RING_CIRC}`
      progressCircle.style.strokeDashoffset = `${RING_CIRC * (1 - ratio)}`
      const pct = `${Math.round(ratio * 100)}%`
      if (lastProgressText !== pct) { progressText.textContent = pct; lastProgressText = pct }
    } else if (progressRingVisible) {
      progressRing.style.opacity = '0'
      progressRingVisible = false
    }

    const exitPosition = projectCoords(EXTRACTION_POINT.x - 1.2, 2.7, EXTRACTION_POINT.z - .58)
    const showExit = exitPosition.visible && !extracting && state.status === 'playing'
    if (exitLabelVisible !== showExit) {
      extractionLabel.style.opacity = showExit ? '1' : '0'
      exitLabelVisible = showExit
    }
    if (showExit) {
      extractionLabel.style.transform = `translate3d(${exitPosition.x.toFixed(1)}px,${exitPosition.y.toFixed(1)}px,0) translate(-50%,-100%)`
    }
    const charge = state.status === 'extracted' ? 1 : Math.min(1, state.extractionProgress / EXTRACT_DURATION)
    scanner.scale.fill(1 - .6 * charge + Math.sin(elapsed * 3) * .045)
    beams.scale.y = .18 + .09 * Math.sin(elapsed * 4) + charge * 1.75 + departure * 4
    extractionLight.color.set(.32, 1.65, 1.28, 1).scale(1 + charge * 1.5)
    extractionFlag.rotation.y = Math.sin(elapsed * 2.4) * .16

    // VFX + Floating numbers
    vfx.update(visualDt, elapsed, state, playerShot, gunModel)
    for (let i = floaters.length - 1; i >= 0; i--) {
      const item = floaters[i]!
      item.life -= dt
      if (item.life <= 0) { item.element.remove(); floaters.splice(i, 1); continue }
      const t = 1 - item.life / item.maxLife
      const position = projectCoords(item.world.x, item.world.y + (item.offset ? 1.7 : .92) * t, item.world.z)
      position.x += item.offset * (viewportHeight / camera.height() + 12 + 19 * t)
      const pop = t < .16 ? .7 + (t / .16) * .45 : 1.15 - (t - .16) * .25
      item.element.style.transform = `translate3d(${position.x.toFixed(1)}px,${position.y.toFixed(1)}px,0) translate(-50%,-50%) scale(${pop.toFixed(2)})`
      item.element.style.opacity = (item.life / item.maxLife).toFixed(2)
    }

    const aimTarget = state.status === 'playing' && state.assistedAim
      ? state.enemies.find(enemy => enemy.id === state.assistedAim?.enemyId && enemy.hp > 0 && isPointVisible(state.fog, enemy.x, enemy.z))
      : undefined
    const aimPosition = aimTarget && projectAimTarget(aimTarget)
    aimMarker.hidden = !aimPosition
    if (aimPosition) aimMarker.style.transform = `translate3d(${aimPosition.x.toFixed(1)}px,${aimPosition.y.toFixed(1)}px,0) translate(-50%,-50%)`

    blizzard.update(visualDt, elapsed, camera, cameraTarget, viewportHeight)
    renderer.render(camera, elapsed)
  }

  update(0)
  vfx.finishWarmup()

  return {
    update,
    resize,
    canAssistTarget(enemy: RaidEnemy) { return isPointVisible(state.fog, enemy.x, enemy.z) && projectAimTarget(enemy) !== undefined },
    setPointer(clientX: number, clientY: number) {
      pointerNdcX = (clientX - hostBounds.left) / hostBounds.width * 2 - 1
      pointerNdcY = -(clientY - hostBounds.top) / hostBounds.height * 2 + 1
      pointerActive = true
    },
    aim() {
      if (!pointerActive) return undefined
      pointer.set(pointerNdcX, pointerNdcY)
      picker.setFromCamera(pointer, camera)
      const distance = picker.ray.intersectPlane(aimPlane)
      if (distance < 0) return undefined
      picker.ray.getPoint(distance, aimPoint)
      // Keep the visual kick out of the next cursor aim sample.
      aimPoint.subtract(recoilOffset)
      return Math.atan2(aimPoint.z - state.player.z, aimPoint.x - state.player.x)
    },
    clearPointer() { pointerActive = false },
    toggleSound() { return audio.toggle() },
    dispose() {
      if (disposed) return
      disposed = true
      observer.disconnect()
      audio.dispose()
      vfx.dispose()
      fogTexture.destroy()
      renderer.dispose()
      releaseCharacterInstances(dynamicRoot)
      disposeGroup(renderer.root, true)
      palette.dispose()
      groundMaterial.dispose()
      groundTexture.dispose()
      machinery.dispose()
      floorLights.dispose()
      worldUI.remove()
      sceneHost.remove()
    },
  }
}

export type Raid3D = Awaited<ReturnType<typeof createRaid3D>>
