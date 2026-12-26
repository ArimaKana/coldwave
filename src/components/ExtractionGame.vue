<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import GameIcon from './GameIcon.vue'
import RaidJoystick from './RaidJoystick.vue'
import RaidPauseMenu from './RaidPauseMenu.vue'
import {
  abandonRaid, atExtraction, canReviveCompanion, createRaid, EXTRACT_DURATION, EXTRACTION_POINT, nearbySearchTarget,
  BOSS_NAME, COUNTER_DURATION, COUNTER_MULTIPLIER, DODGE_COST, DODGE_COOLDOWN,
  RAID_WORLD_SIZE, raidResult, REVIVE_DURATION, screenVectorToWorld, stepRaid, type RaidLootItem,
} from '../game/raid'
import { DRONE_VISION_RADIUS, exploredRatio, isPointExplored, isPointVisible } from '../game/raidFog'
import { SURFACE_LOCATIONS, meleeWeapon, weaponName, type RaidResult, type RaidWeapon } from '../game/extraction'
import { AMMO_DEFS, FIREARMS, isFirearm } from '../game/firearms'
import { hasReadRaidGuide, markRaidGuideRead } from '../game/tutorial'
import type { Raid3D, RaidFeedbackEvent } from '../scene/raid3D'
import { GUNFIRE } from '../scene/raidGunfire'
import { loadRaidAimAssist, saveRaidAimAssist, type GraphicsQuality } from '../game/settings'
import {
  isControlId, loadRaidControlLayout, normalizeRaidControlCenter, placeRaidControl, saveRaidControlLayout,
  type RaidControlId, type RaidControlLayout,
} from '../game/raidLayout'
import type { CharacterAppearance, Survivor } from '../game/types'

interface LootToast extends RaidLootItem {
  key: number
}

const props = defineProps<{ session: Parameters<typeof createRaid>[0]; companion?: Survivor; playerAppearance: CharacterAppearance; quality: GraphicsQuality; mobile: boolean; suspended: boolean }>()
const emit = defineEmits<{ complete: [result: RaidResult]; companionDefeated: [canRescue: boolean]; companionRevived: [] }>()
const state = createRaid(props.session, props.companion)
const bossCache = state.containers.find(c => c.bossCache)
const exitDistance = (p: { x: number; z: number }) => Math.hypot(p.x - EXTRACTION_POINT.x, p.z - EXTRACTION_POINT.z)
const firstSupply = state.containers.filter(c => !c.rare).sort((a, b) => exitDistance(a) - exitDistance(b))[0]
const mapArea = ref<HTMLElement>()
const minimapCanvas = ref<HTMLCanvasElement>()
const coarse = computed(() => props.mobile)
const pauseScreen = ref<'guide' | 'menu' | null>(hasReadRaidGuide() ? null : 'guide')
const sceneReady = ref(false)
const sceneError = ref('')
const soundOn = ref(true)
const aimAssistEnabled = ref(loadRaidAimAssist())
const controlLayout = ref<RaidControlLayout>(loadRaidControlLayout())
const draftLayout = ref<RaidControlLayout>({})
const layoutEditing = ref(false)
const draggingControl = ref<RaidControlId | null>(null)
const layoutEditor = ref<HTMLElement>()
const controlPanel = ref<HTMLElement>()
const panelSize = ref({ width: 0, height: 0 })
const controlSizes = ref<Partial<Record<RaidControlId, { width: number; height: number }>>>({})
const activeLayout = computed(() => layoutEditing.value ? draftLayout.value : controlLayout.value)
const hasCustomDraft = computed(() => Object.keys(draftLayout.value).length > 0)
const attackPulse = ref<'' | 'shot' | 'melee'>('')
const hurtPulse = ref(false)
const hitmarker = ref<'' | 'hit' | 'crit' | 'kill'>('')
const hitLabel = computed(() => hitmarker.value === 'kill' ? '击倒' : hitmarker.value === 'crit' ? '重击' : '命中')
const mouseInside = ref(false)
const crosshair = ref({ x: 0, y: 0 })
const lootFeed = ref<LootToast[]>([])
const hud = ref({
  remaining: state.session.duration,
  hp: state.player.hp,
  maxHp: state.player.maxHp,
  companionHp: state.companion?.hp ?? 0,
  companionAmmo: state.companion?.ammo ?? 0,
  wheelbotHp: state.wheelbot?.hp ?? 0,
  wheelbotMaxHp: state.wheelbot?.maxHp ?? 0,
  stamina: state.stamina,
  staminaExhausted: false,
  ammo: state.ammo,
  magAmmo: state.magAmmo,
  magSize: state.magSize,
  reserveAmmo: Math.max(0, state.ammo - state.magAmmo),
  reloading: state.reloadTimer > 0,
  reloadProgress: 0,
  firstAid: state.firstAid,
  defibrillatorReady: state.defibrillatorReady,
  canRevive: false,
  activeWeapon: state.activeWeapon as RaidWeapon,
  kills: 0,
  combo: 0,
  bag: 0,
  searched: 0,
  totalContainers: state.containers.length,
  nearby: false,
  nearbyKind: null as 'container' | 'corpse' | null,
  atExit: true,
  searchProgress: 0,
  extractionProgress: 0,
  reviveProgress: 0,
  dodgeReady: true,
  dodgeCharge: 1,
  counter: 0,
  bossHp: 0,
  bossMax: 1,
  bossRage: false,
  bossAction: '',
  objective: '',
  bossNearby: false,
  bountyNearby: false,
  spread: 0,
  notice: state.notice.text,
  noticeVisible: true,
  zoneName: state.currentZoneName,
  distanceToExit: 0,
  exploredPercent: Math.round(exploredRatio(state.fog) * 100),
})

const meleeSlot = meleeWeapon(state.session.loadout)
const carriedWeapon = state.session.loadout.weapon === 'melee' ? meleeSlot : state.session.loadout.weapon
const carriedGun = isFirearm(carriedWeapon) ? FIREARMS[carriedWeapon] : null
const gunFeedback = isFirearm(carriedWeapon) ? GUNFIRE[carriedWeapon] : null
const shotBloom = `${Math.round((gunFeedback?.kick ?? 0) * 30)}px`
const carriedAmmo = carriedGun ? AMMO_DEFS[carriedGun.ammo] : null
const gunAvailable = computed(() => isFirearm(hud.value.activeWeapon) && hud.value.ammo > 0)
const canReload = computed(() => gunAvailable.value && !hud.value.reloading && hud.value.magSize > 0 && hud.value.magAmmo < hud.value.magSize && hud.value.reserveAmmo > 0)
const location = state.location
const locationIndex = String(SURFACE_LOCATIONS.findIndex(item => item.id === location.id) + 1).padStart(2, '0')
const remainingLabel = computed(() => {
  const seconds = Math.ceil(hud.value.remaining)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
})
const healthPercent = computed(() => Math.max(0, hud.value.hp / hud.value.maxHp * 100))
const staminaPercent = computed(() => Math.max(0, Math.min(100, hud.value.stamina)))

const keys = new Set<string>()
const leftStick = { x: 0, y: 0 }
const fireButtonPointer = ref<number | null>(null)
const aimDial = ref<number | null>(null)
let stickAim: number | undefined
let fireStartX = 0
let fireStartY = 0
let raidView: Raid3D | undefined
let mouseFire = false
let firePulse = false
let fireButtonPulse = false
let meleeHeld = false
let meleePulse = false
let bufferedAttack: { kind: 'fire' | 'melee'; until: number } | null = null
let dodgePulse = false
let switchPulse = false
let reloadPulse = false
let searchHeld = false
let extractHeld = false
let healPulse = false
let reviveHeld = false
let revivePointer: number | null = null
let revivePointerCaptured = false
let dragPointer: number | null = null
let dragOffsetX = 0
let dragOffsetY = 0
let layoutFrame = 0
let panelObserver: ResizeObserver | undefined
let frame = 0
let lastTime = 0
let lastHudUpdate = 0
let finished = false
let ending = false
let toastKey = 0
let observer: ResizeObserver | undefined
let shotTimer: ReturnType<typeof setTimeout> | undefined
let hurtTimer: ReturnType<typeof setTimeout> | undefined
let hitTimer: ReturnType<typeof setTimeout> | undefined
let completionTimer: ReturnType<typeof setTimeout> | undefined
const lootTimers = new Set<ReturnType<typeof setTimeout>>()

function pushLootFeed(items: RaidLootItem[]) {
  for (const item of items.slice(0, 5)) {
    const key = ++toastKey
    lootFeed.value.push({ ...item, key })
    if (lootFeed.value.length > 5) lootFeed.value.shift()
    const timer = setTimeout(() => {
      lootFeed.value = lootFeed.value.filter(entry => entry.key !== key)
      lootTimers.delete(timer)
    }, 2800)
    lootTimers.add(timer)
  }
}

function feedback(ev: RaidFeedbackEvent) {
  if (ev.kind === 'hurt') {
    hurtPulse.value = false
    requestAnimationFrame(() => { hurtPulse.value = true })
    clearTimeout(hurtTimer)
    hurtTimer = setTimeout(() => { hurtPulse.value = false }, 260)
  } else if (ev.kind === 'shot' || ev.kind === 'melee') {
    attackPulse.value = ev.kind
    clearTimeout(shotTimer)
    const duration = ev.kind === 'shot' && gunFeedback ? gunFeedback.flashLife * 1000 : 95
    shotTimer = setTimeout(() => { attackPulse.value = '' }, duration)
  } else if (ev.kind === 'hit' || ev.kind === 'crit' || ev.kind === 'kill') {
    hitmarker.value = ev.kind
    clearTimeout(hitTimer)
    hitTimer = setTimeout(() => { hitmarker.value = '' }, ev.kind === 'kill' ? 430 : 300)
  } else if (ev.kind === 'loot' && ev.items?.length) {
    pushLootFeed(ev.items)
  }
}

let fogMinimapCanvas: HTMLCanvasElement | undefined
let fogMinimapCtx: CanvasRenderingContext2D | null = null
let fogMinimapImage: ImageData | undefined
let lastMinimapFogVersion = -1
let staticMinimapCanvas: HTMLCanvasElement | undefined
let staticMinimapSize = 0
let mapBounds = { left: 0, top: 0 }

function refreshMapBounds() {
  if (!mapArea.value) return
  const rect = mapArea.value.getBoundingClientRect()
  mapBounds = { left: rect.left, top: rect.top }
}

function drawMinimap() {
  const canvas = minimapCanvas.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  const pad = 6
  const scale = (size - pad * 2) / RAID_WORLD_SIZE
  const mapX = (wx: number) => pad + wx * scale
  const mapZ = (wz: number) => pad + wz * scale

  // Pre-render static non-square floor zones, doorways & architectural walls once offscreen.
  if (!staticMinimapCanvas || staticMinimapSize !== size) {
    staticMinimapSize = size
    staticMinimapCanvas = document.createElement('canvas')
    staticMinimapCanvas.width = staticMinimapCanvas.height = size
    const sctx = staticMinimapCanvas.getContext('2d')
    if (sctx) {
      // Deep void backdrop so carved-out map silhouettes clearly stand out from walkable zones
      sctx.fillStyle = 'rgba(8, 19, 30, 0.96)'
      sctx.fillRect(pad, pad, size - pad * 2, size - pad * 2)
      const zoneColor = (surface: string, indoor?: boolean) => {
        if (surface === 'ice') return 'rgba(72, 148, 178, 0.56)'
        if (surface === 'court') return 'rgba(138, 112, 98, 0.52)'
        if (surface === 'wood') return indoor ? 'rgba(116, 102, 86, 0.64)' : 'rgba(128, 108, 86, 0.66)'
        if (surface === 'tile') return 'rgba(56, 98, 116, 0.72)'
        if (surface === 'concrete' || surface === 'metal') return indoor ? 'rgba(52, 86, 104, 0.76)' : 'rgba(42, 74, 92, 0.74)'
        if (surface === 'asphalt') return 'rgba(32, 58, 76, 0.86)'
        return 'rgba(36, 70, 90, 0.8)'
      }
      for (const zItem of state.zones) {
        sctx.fillStyle = zoneColor(zItem.surface, zItem.indoor)
        sctx.fillRect(mapX(zItem.x - zItem.w / 2), mapZ(zItem.z - zItem.d / 2), zItem.w * scale, zItem.d * scale)
      }
      for (const obs of state.obstacles) {
        if (obs.kind === 'ruin' || obs.kind === 'cliff') {
          sctx.fillStyle = 'rgba(7, 16, 26, 0.98)'
        } else if (obs.kind === 'pond') {
          sctx.fillStyle = 'rgba(74, 152, 182, 0.62)'
        } else if (obs.kind === 'wall' || obs.kind === 'building' || obs.kind === 'tower') {
          sctx.fillStyle = 'rgba(182, 212, 226, 0.78)'
        } else if (obs.kind === 'fence' || obs.kind === 'hedge') {
          sctx.fillStyle = 'rgba(126, 166, 160, 0.54)'
        } else {
          sctx.fillStyle = obs.h >= .75 ? 'rgba(140, 172, 188, 0.48)' : 'rgba(118, 146, 160, 0.28)'
        }
        sctx.fillRect(mapX(obs.x - obs.w / 2), mapZ(obs.z - obs.d / 2), obs.w * scale, obs.d * scale)
      }
      // Subtle doorway highlights so passages are easy to read while navigating rooms
      sctx.fillStyle = 'rgba(226, 206, 152, 0.34)'
      for (const door of state.doorways) {
        sctx.fillRect(mapX(door.x - door.w / 2), mapZ(door.z - door.d / 2), Math.max(1.5, door.w * scale), Math.max(1.5, door.d * scale))
      }
    }
  }

  // Only rebuild the Fog of War pixel buffer when state.fog.version actually changed.
  const fogSize = state.fog.size
  if (!fogMinimapCanvas) {
    fogMinimapCanvas = document.createElement('canvas')
    fogMinimapCanvas.width = fogMinimapCanvas.height = fogSize
    fogMinimapCtx = fogMinimapCanvas.getContext('2d')
    fogMinimapImage = fogMinimapCtx?.createImageData(fogSize, fogSize)
    lastMinimapFogVersion = -1
  }
  if (fogMinimapCtx && fogMinimapImage && lastMinimapFogVersion !== state.fog.version) {
    lastMinimapFogVersion = state.fog.version
    const data = fogMinimapImage.data
    const { visible, explored } = state.fog
    for (let i = 0; i < visible.length; i++) {
      const o = i * 4
      if (visible[i]) {
        data[o] = 0; data[o + 1] = 0; data[o + 2] = 0; data[o + 3] = 0
      } else if (explored[i]) {
        data[o] = 9; data[o + 1] = 22; data[o + 2] = 35; data[o + 3] = 152
      } else {
        data[o] = 6; data[o + 1] = 14; data[o + 2] = 24; data[o + 3] = 242
      }
    }
    fogMinimapCtx.putImageData(fogMinimapImage, 0, 0)
  }

  ctx.clearRect(0, 0, size, size)
  // Rotate minimap +45° to match the isometric screen axes!
  ctx.save()
  ctx.translate(size / 2, size / 2)
  ctx.rotate(Math.PI / 4)
  ctx.scale(.72, .72)
  ctx.translate(-size / 2, -size / 2)

  // Cached terrain + obstacles
  if (staticMinimapCanvas) ctx.drawImage(staticMinimapCanvas, 0, 0)

  // Fog of war shroud over terrain & obstacles
  if (fogMinimapCanvas) {
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(fogMinimapCanvas, pad, pad, size - pad * 2, size - pad * 2)
  }

  ctx.strokeStyle = 'rgba(145, 198, 218, 0.35)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2)

  // Extraction zone beacon (always pinned on tactical radar)
  const ex = mapX(EXTRACTION_POINT.x), ez = mapZ(EXTRACTION_POINT.z)
  ctx.fillStyle = 'rgba(105, 240, 172, 0.28)'
  ctx.beginPath(); ctx.arc(ex, ez, 9, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = '#79f2b4'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.arc(ex, ez, 6.5, 0, Math.PI * 2); ctx.stroke()

  // Explored explosive barrels (dimmed when outside active vision)
  for (const barrel of state.barrels) {
    if (barrel.exploded || !isPointExplored(state.fog, barrel.x, barrel.z)) continue
    ctx.globalAlpha = isPointVisible(state.fog, barrel.x, barrel.z) ? 1 : .45
    ctx.fillStyle = '#ff6a4f'
    ctx.beginPath(); ctx.arc(mapX(barrel.x), mapZ(barrel.z), 2.5, 0, Math.PI * 2); ctx.fill()
  }
  ctx.globalAlpha = 1

  // Explored unopened loot crates (remembered once discovered)
  for (const c of state.containers) {
    if (c.opened || !isPointExplored(state.fog, c.x, c.z)) continue
    ctx.globalAlpha = isPointVisible(state.fog, c.x, c.z) ? 1 : .5
    ctx.fillStyle = c.rare || c.kind === 'safe' ? '#ffd56b' : c.kind === 'medical' ? '#7cf0b5' : c.kind === 'military' ? '#f5b665' : '#96e4f2'
    const s = c.rare || c.kind === 'safe' ? 5.2 : 3.8
    ctx.fillRect(mapX(c.x) - s / 2, mapZ(c.z) - s / 2, s, s)
  }
  ctx.globalAlpha = 1

  // Unlooted downed enemies (remembered once discovered, cleared after searching)
  for (const e of state.enemies) {
    if (e.hp > 0 || e.looted || !isPointExplored(state.fog, e.x, e.z)) continue
    const cx = mapX(e.x), cz = mapZ(e.z)
    ctx.globalAlpha = isPointVisible(state.fog, e.x, e.z) ? 1 : .55
    ctx.strokeStyle = e.elite || e.kind === 'bear' ? '#ffd56b' : '#f4b566'
    ctx.lineWidth = 1.6
    const r = e.elite || e.kind === 'bear' ? 3.2 : 2.6
    ctx.beginPath()
    ctx.moveTo(cx - r, cz - r); ctx.lineTo(cx + r, cz + r)
    ctx.moveTo(cx + r, cz - r); ctx.lineTo(cx - r, cz + r)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  // Only these two beacons are public. They never uncover terrain or hostiles.
  const beacon = (x: number, z: number, color: string) => {
    const cx = mapX(x), cz = mapZ(z)
    ctx.fillStyle = '#081926'
    ctx.fillRect(cx - 6, cz - 6, 12, 12)
    ctx.lineWidth = 2
    ctx.strokeStyle = ctx.fillStyle = color
    ctx.strokeRect(cx - 6, cz - 6, 12, 12)
    ctx.fillRect(cx - 2.5, cz - 2.5, 5, 5)
  }
  if (!state.searched && firstSupply) beacon(firstSupply.x, firstSupply.z, '#99efff')
  if (bossCache && !bossCache.opened) beacon(bossCache.x, bossCache.z, '#ffca55')

  // Enemies (only shown inside active vision — concealed by war fog!)
  for (const e of state.enemies) {
    if (e.hp <= 0 || !isPointVisible(state.fog, e.x, e.z)) continue
    const ex2 = mapX(e.x), ez2 = mapZ(e.z)
    ctx.fillStyle = e.aiState === 'telegraph' ? '#ffe066' : e.elite ? '#ff3d54' : e.kind === 'bear' ? '#ff5447' : '#ff7b6b'
    const rad = e.elite ? 4.8 : e.kind === 'bear' ? 4.4 : 3.2
    ctx.beginPath(); ctx.arc(ex2, ez2, rad, 0, Math.PI * 2); ctx.fill()
    if (e.elite) {
      ctx.strokeStyle = '#ffd55a'; ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.arc(ex2, ez2, rad + 1.5, 0, Math.PI * 2); ctx.stroke()
    }
  }

  // Companion
  if (state.companion && (state.companion.hp > 0 || state.defibrillatorReady)) {
    ctx.fillStyle = state.companion.hp > 0 ? '#7cf0b5' : '#ff786e'
    ctx.beginPath(); ctx.arc(mapX(state.companion.x), mapZ(state.companion.z), 3.4, 0, Math.PI * 2); ctx.fill()
  }

  // Wheeled-legged robot
  if (state.wheelbot && state.wheelbot.hp > 0) {
    const bx = mapX(state.wheelbot.x), bz = mapZ(state.wheelbot.z)
    ctx.fillStyle = '#f5be64'
    ctx.fillRect(bx - 3.2, bz - 3.2, 6.4, 6.4)
    ctx.strokeStyle = '#ffe7ad'; ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(bx, bz)
    ctx.lineTo(bx + Math.cos(state.wheelbot.turretAngle) * 7.5, bz + Math.sin(state.wheelbot.turretAngle) * 7.5)
    ctx.stroke()
  }

  // Aerial Recon Drone + cover-piercing scan circle
  if (state.drone) {
    const dx = mapX(state.drone.x), dz = mapZ(state.drone.z)
    ctx.save()
    ctx.strokeStyle = 'rgba(95, 232, 255, 0.38)'
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath(); ctx.arc(dx, dz, DRONE_VISION_RADIUS * scale, 0, Math.PI * 2); ctx.stroke()
    ctx.restore()
    ctx.fillStyle = '#6cf0ff'
    ctx.beginPath()
    ctx.moveTo(dx, dz - 4.2)
    ctx.lineTo(dx + 4.2, dz)
    ctx.lineTo(dx, dz + 4.2)
    ctx.lineTo(dx - 4.2, dz)
    ctx.closePath()
    ctx.fill()
  }

  // Player + aim vision cone
  const px = mapX(state.player.x), pz = mapZ(state.player.z)
  const aim = state.assistedAim?.angle ?? state.player.angle
  ctx.fillStyle = 'rgba(148, 236, 255, 0.22)'
  ctx.beginPath()
  ctx.moveTo(px, pz)
  ctx.arc(px, pz, 22, aim - .48, aim + .48)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#6fe6ff'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.arc(px, pz, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
  ctx.restore()
}

function syncHud() {
  let bag = 0
  for (const amount of Object.values(state.loot.resources)) bag += amount ?? 0
  for (const amount of Object.values(state.loot.equipment)) bag += amount ?? 0
  const nearTarget = nearbySearchTarget(state)
  const h = hud.value
  h.remaining = Math.max(0, state.session.duration - state.elapsed)
  h.hp = state.player.hp
  h.maxHp = state.player.maxHp
  h.companionHp = state.companion?.hp ?? 0
  h.companionAmmo = state.companion?.ammo ?? 0
  h.wheelbotHp = state.wheelbot?.hp ?? 0
  h.wheelbotMaxHp = state.wheelbot?.maxHp ?? 0
  h.stamina = state.stamina
  h.staminaExhausted = state.staminaExhausted
  h.ammo = state.ammo
  h.magAmmo = state.magAmmo
  h.magSize = state.magSize
  h.reserveAmmo = Math.max(0, state.ammo - state.magAmmo)
  h.reloading = state.reloadTimer > 0
  h.reloadProgress = state.reloadDuration > 0 ? Math.max(0, Math.min(1, 1 - state.reloadTimer / state.reloadDuration)) : 0
  h.firstAid = state.firstAid
  h.defibrillatorReady = state.defibrillatorReady
  h.canRevive = canReviveCompanion(state)
  h.activeWeapon = state.activeWeapon
  h.kills = state.kills
  h.combo = state.combo
  h.bag = bag
  h.searched = state.searched
  h.totalContainers = state.containers.length
  h.nearby = !!nearTarget
  h.nearbyKind = nearTarget?.kind ?? null
  h.atExit = atExtraction(state)
  if (!nearTarget) searchHeld = false
  if (!h.atExit) extractHeld = false
  h.searchProgress = state.searchDuration > 0 ? state.searchProgress / state.searchDuration : 0
  h.extractionProgress = Math.min(1, state.extractionProgress / EXTRACT_DURATION)
  h.reviveProgress = Math.min(1, state.reviveProgress / REVIVE_DURATION)
  h.dodgeReady = state.dodgeCooldown <= 0 && state.stamina >= DODGE_COST && !state.staminaExhausted
  h.dodgeCharge = Math.min(1 - state.dodgeCooldown / DODGE_COOLDOWN, state.stamina / DODGE_COST)
  h.counter = state.counterTimer / COUNTER_DURATION
  const boss = state.enemies.find(e => e.boss)
  const meters = (p: { x: number; z: number }) => Math.round(Math.hypot(state.player.x - p.x, state.player.z - p.z))
  h.bossNearby = !!(nearTarget?.kind === 'container' && nearTarget.container.bossCache)
  h.bountyNearby = !!(nearTarget?.kind === 'corpse' && nearTarget.enemy.boss)
  h.bossHp = boss && meters(boss) <= 14 && !state.extractionProgress ? boss.hp : 0
  if (boss && h.bossHp > 0) {
    h.bossMax = boss.maxHp
    h.bossRage = boss.boss === 'rage'
    h.bossAction = boss.aiState === 'telegraph'
      ? boss.telegraphKind === 'frost' ? (boss.frostZones?.length === 3 ? '三重冰刺' : '冰刺') : '震地'
      : boss.aiState === 'recover' && boss.telegraphKind ? '破绽' : h.bossRage ? '狂暴' : '追猎'
  }
  h.objective = ''
  if (h.remaining > 25) {
    if (boss && boss.hp <= 0 && !boss.looted) h.objective = `搜刮兽王 · ${meters(boss)}m`
    else if (!state.searched && firstSupply && meters(firstSupply) < 22) h.objective = `补给 · ${meters(firstSupply)}m`
    else if (bossCache && !bossCache.opened) h.objective = `兽王宝箱 · ${meters(bossCache)}m`
  }
  h.spread = state.spread
  h.notice = state.notice.text
  h.noticeVisible = state.notice.ttl > 0 && state.status === 'playing' && !state.extractionProgress
  h.zoneName = state.currentZoneName
  h.distanceToExit = exitDistance(state.player)
  h.exploredPercent = Math.round(exploredRatio(state.fog) * 100)
  if (!gunAvailable.value) mouseFire = false
  drawMinimap()
}

function updateMouseAim(event: PointerEvent) {
  if (event.pointerType === 'touch' || pauseScreen.value || !mapArea.value) return
  crosshair.value.x = event.clientX - mapBounds.left
  crosshair.value.y = event.clientY - mapBounds.top
  mouseInside.value = true
  raidView?.setPointer(event.clientX, event.clientY)
}
function pointerLeave() {
  mouseInside.value = false
  raidView?.clearPointer()
}
function pointerDown(event: PointerEvent) {
  if (event.pointerType === 'touch' || pauseScreen.value || ending || !raidView) return
  if ((event.target as HTMLElement).closest('button')) return
  updateMouseAim(event)
  if (event.button === 2) {
    dodgePulse = true
    event.preventDefault()
    return
  }
  if (event.button !== 0) return
  if (gunAvailable.value) { mouseFire = true; firePulse = true }
  else { meleeHeld = true; meleePulse = true }
  mapArea.value?.setPointerCapture(event.pointerId)
  event.preventDefault()
}
function pointerUp(event: PointerEvent) {
  endReviveHold(event)
  if (event.pointerType === 'touch') return
  if (event.button === 0) { mouseFire = false; meleeHeld = false }
}
function onWheel(event: WheelEvent) {
  if (pauseScreen.value || ending || !carriedGun) return
  if (Math.abs(event.deltaY) > 4) {
    event.preventDefault()
    switchPulse = true
  }
}
function selectWeapon(weapon: RaidWeapon) {
  if (pauseScreen.value || ending || !carriedGun) return
  if (isFirearm(weapon) && state.ammo <= 0) return
  if (state.activeWeapon !== weapon) switchPulse = true
}
function keydown(event: KeyboardEvent) {
  if (props.suspended || pauseScreen.value || ending || !sceneReady.value) return
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement).tagName)) return
  if (event.key === 'Escape') {
    event.preventDefault()
    if (!event.repeat) pause()
    return
  }
  const key = event.key.toLowerCase()
  if (event.repeat && !keys.has(key)) return
  if (['w', 'a', 's', 'd', 'e', 'f', 'q', 'v', 'r', 'c', ' ', 'tab', '1', '2'].includes(key)) event.preventDefault()
  keys.add(key)
  if (key === 'q' && !event.repeat) healPulse = true
  if (key === 'r' && !event.repeat) reloadPulse = true
  if (key === 'c' && !event.repeat) dodgePulse = true
  if (key === ' ' && !event.repeat) meleePulse = true
  if (key === 'tab' && !event.repeat) switchPulse = true
  if (key === '1' && !event.repeat) selectWeapon(carriedWeapon)
  if (key === '2' && !event.repeat) selectWeapon(meleeSlot)
}
function keyup(event: KeyboardEvent) { keys.delete(event.key.toLowerCase()) }
function startFireButton(event: PointerEvent) {
  if (event.button !== 0 || fireButtonPointer.value !== null || !sceneReady.value || pauseScreen.value || ending) return
  const button = event.currentTarget as HTMLButtonElement
  button.setPointerCapture(event.pointerId)
  fireButtonPointer.value = event.pointerId
  fireStartX = event.clientX
  fireStartY = event.clientY
  fireButtonPulse = true
}
function aimFireButton(event: PointerEvent) {
  if (event.pointerId !== fireButtonPointer.value) return
  const x = event.clientX - fireStartX, y = event.clientY - fireStartY
  if (Math.hypot(x, y) < 9) return
  // Undo the vertical shortening of the isometric view before rotating to world axes.
  const direction = screenVectorToWorld(x, y * Math.SQRT2)
  stickAim = Math.atan2(direction.z, direction.x)
  aimDial.value = Math.atan2(y, x)
}
function endFireButton(event: PointerEvent) {
  if (event.pointerId !== fireButtonPointer.value) return
  fireButtonPointer.value = null
  stickAim = undefined
  aimDial.value = null
  if (event.type !== 'pointerup') fireButtonPulse = false
}
function clickFireButton(event: MouseEvent) {
  // Pointer presses already fire on pointerdown.
  if (event.detail === 0 && !(event as PointerEvent).pointerType) fireButtonPulse = true
}
function clearFireButton() {
  stickAim = undefined
  aimDial.value = null
  fireButtonPointer.value = null
  fireButtonPulse = false
}
function startReviveHold(event: PointerEvent) {
  if (event.button !== 0 || revivePointer !== null || !sceneReady.value || pauseScreen.value || ending || !hud.value.canRevive) return
  const button = event.currentTarget as HTMLButtonElement
  revivePointerCaptured = false
  try {
    button.setPointerCapture?.(event.pointerId)
    revivePointerCaptured = true
  } catch {
    revivePointerCaptured = false
  }
  revivePointer = event.pointerId
  reviveHeld = true
}
function endReviveHold(event: PointerEvent) {
  if (event.pointerId !== revivePointer) return
  clearReviveHold()
}
function leaveReviveHold(event: PointerEvent) {
  if (!revivePointerCaptured && event.pointerId === revivePointer) clearReviveHold()
}
function clearReviveHold() {
  revivePointer = null
  revivePointerCaptured = false
  reviveHeld = false
}
function clearInput() {
  endControlDrag()
  keys.clear()
  bufferedAttack = null
  clearReviveHold()
  clearFireButton()
  mouseFire = false; firePulse = false; meleeHeld = false; meleePulse = false
  dodgePulse = false; switchPulse = false; reloadPulse = false; searchHeld = false; extractHeld = false; healPulse = false
  leftStick.x = 0; leftStick.y = 0
}
function finish(result: RaidResult, delay: number) {
  if (ending) return
  ending = true
  clearInput()
  completionTimer = setTimeout(() => {
    finished = true
    cancelAnimationFrame(frame)
    emit('complete', result)
  }, delay)
}

function animate(now: number) {
  if (finished) return
  frame = requestAnimationFrame(animate)
  const dt = lastTime ? Math.min(.05, (now - lastTime) / 1000) : 0
  lastTime = now
  if (!props.suspended && !pauseScreen.value && !document.hidden && raidView) {
    let urgentHud = false
    if (!ending && dt > 0) {
      const horizontal = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0) + leftStick.x
      const vertical = (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0) + leftStick.y
      const movement = screenVectorToWorld(horizontal, vertical)
      const aimAngle = coarse.value ? stickAim : raidView.aim()
      // Only queue a fresh tap in the last 140 ms of recovery. Holding and
      // releasing an attack must never leave a second attack in the queue.
      if (firePulse || fireButtonPulse || meleePulse) {
        bufferedAttack = { kind: meleePulse ? 'melee' : 'fire', until: state.elapsed + .14 }
      }
      if (switchPulse || dodgePulse || reloadPulse || (bufferedAttack && state.elapsed > bufferedAttack.until)) bufferedAttack = null
      if (switchPulse || !isFirearm(state.activeWeapon) || state.ammo <= 0) clearFireButton()
      if (!state.defibrillatorReady || !state.companion || state.companion.hp > 0) clearReviveHold()
      stepRaid(state, {
        moveX: movement.x,
        moveZ: movement.z,
        aimAngle,
        aimAssist: aimAssistEnabled.value && (coarse.value || aimAngle !== undefined)
          ? { mode: coarse.value ? 'touch' : 'mouse', canTarget: raidView.canAssistTarget }
          : undefined,
        fire: mouseFire || bufferedAttack?.kind === 'fire' || fireButtonPointer.value !== null,
        attack: meleeHeld || bufferedAttack?.kind === 'melee' || keys.has(' '),
        search: searchHeld || keys.has('e'),
        extract: extractHeld || keys.has('f'),
        heal: healPulse,
        revive: reviveHeld || keys.has('v'),
        dodge: dodgePulse,
        sprint: keys.has('shift') || (coarse.value && Math.hypot(leftStick.x, leftStick.y) > .94),
        switchWeapon: switchPulse,
        reload: reloadPulse,
      }, dt)
      if (bufferedAttack && state.events.some(ev => (ev.type === 'shot' || ev.type === 'melee') && ev.actorId === state.player.id)) bufferedAttack = null
      if (state.companion?.hp === 0 && state.events.some(event => event.type === 'hit' && event.target === 'companion' && event.killed)) {
        emit('companionDefeated', state.defibrillatorReady)
      }
      if (state.events.some(event => event.type === 'heal' && event.target === 'companion')) {
        clearReviveHold()
        emit('companionRevived')
      }
      urgentHud = state.events.some(event =>
        event.type === 'loot' || event.type === 'heal' || event.type === 'weaponSwitch' || event.type === 'reloadComplete'
        || event.type === 'perfectDodge' || event.type === 'counter' || event.type === 'dodge',
      )
      healPulse = false
      firePulse = false
      fireButtonPulse = false
      meleePulse = false
      dodgePulse = false
      switchPulse = false
      reloadPulse = false
      if (state.status !== 'playing') finish(raidResult(state), state.status === 'extracted' ? 850 : 350)
    }
    raidView.update(dt)
    if (urgentHud || now - lastHudUpdate > 66) { syncHud(); lastHudUpdate = now }
  }
}

function resize() { refreshMapBounds(); raidView?.resize(); scheduleLayoutMetrics() }
function visibilityChange() { lastTime = 0; clearInput() }
watch(() => props.suspended, suspended => {
  visibilityChange()
  pointerLeave()
  if (!suspended) void nextTick(resize)
}, { flush: 'sync' })
watch(controlPanel, panel => {
  panelObserver?.disconnect()
  panelObserver = undefined
  panelSize.value = { width: 0, height: 0 }
  controlSizes.value = {}
  if (!panel) return
  panelObserver = new ResizeObserver(refreshLayoutMetrics)
  panelObserver.observe(panel)
  refreshLayoutMetrics()
  scheduleLayoutMetrics()
}, { flush: 'post' })
function pause() {
  if (ending || !sceneReady.value) return
  pauseScreen.value = 'menu'
  clearInput()
  pointerLeave()
}
function resume() {
  if (pauseScreen.value === 'guide') markRaidGuideRead()
  lastTime = 0
  clearInput()
  pauseScreen.value = null
  void nextTick(() => mapArea.value?.focus({ preventScroll: true }))
}
function abandon() { finish(abandonRaid(state), 100) }
function hold(action: 'search' | 'extract', value: boolean) {
  if (action === 'search') searchHeld = value
  else extractHeld = value
}
function triggerDodge() { if (!pauseScreen.value && !ending) dodgePulse = true }
function triggerReload() { if (!pauseScreen.value && !ending && canReload.value) reloadPulse = true }
function triggerHeal() { if (!pauseScreen.value && !ending && hud.value.firstAid > 0 && hud.value.hp < hud.value.maxHp) healPulse = true }
function toggleSound() { if (raidView) soundOn.value = raidView.toggleSound() }
function toggleAimAssist() {
  aimAssistEnabled.value = !aimAssistEnabled.value
  saveRaidAimAssist(aimAssistEnabled.value)
}

function refreshLayoutMetrics() {
  const panel = controlPanel.value
  if (!panel) {
    if (panelSize.value.width || panelSize.value.height) panelSize.value = { width: 0, height: 0 }
    if (Object.keys(controlSizes.value).length) controlSizes.value = {}
    return
  }
  const rect = panel.getBoundingClientRect()
  if (rect.width !== panelSize.value.width || rect.height !== panelSize.value.height) {
    panelSize.value = { width: rect.width, height: rect.height }
  }
  const next: Partial<Record<RaidControlId, { width: number; height: number }>> = {}
  let changed = false
  for (const el of panel.querySelectorAll<HTMLElement>('[data-layout-control]')) {
    const id = el.dataset.layoutControl
    if (!id || !isControlId(id)) continue
    const size = { width: el.offsetWidth, height: el.offsetHeight }
    next[id] = size
    const previous = controlSizes.value[id]
    if (!previous || previous.width !== size.width || previous.height !== size.height) changed = true
  }
  if (Object.keys(next).length !== Object.keys(controlSizes.value).length) changed = true
  if (changed) controlSizes.value = next
}

function scheduleLayoutMetrics() {
  if (layoutFrame) return
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = 0
    if (layoutEditing.value || Object.keys(controlLayout.value).length) refreshLayoutMetrics()
  })
}

function controlStyle(id: RaidControlId) {
  const point = activeLayout.value[id]
  if (!point) return
  const panel = panelSize.value
  if (!(panel.width > 0) || !(panel.height > 0)) return
  const placed = placeRaidControl(point, panel, controlSizes.value[id] ?? { width: 0, height: 0 })
  return {
    left: `${placed.x}px`,
    top: `${placed.y}px`,
    right: 'auto',
    bottom: 'auto',
    transform: 'translate(-50%, -50%)',
    zIndex: draggingControl.value === id ? 40 : undefined,
  }
}

function dragClass(id: RaidControlId) {
  return draggingControl.value === id ? 'layout-dragging' : undefined
}

function startControlDrag(event: PointerEvent) {
  if (!layoutEditing.value || event.button !== 0 || dragPointer !== null) return
  const source = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-layout-control]') : null
  const id = source?.dataset.layoutControl
  const panel = controlPanel.value
  if (!source || !panel || !id || !isControlId(id)) return
  const rect = panel.getBoundingClientRect()
  if (!(rect.width > 0) || !(rect.height > 0)) return
  event.preventDefault()
  event.stopPropagation()
  const box = source.getBoundingClientRect()
  const centerX = box.left + box.width / 2
  const centerY = box.top + box.height / 2
  const point = normalizeRaidControlCenter(centerX - rect.left, centerY - rect.top, rect)
  if (!point) return
  draftLayout.value = { ...draftLayout.value, [id]: point }
  dragPointer = event.pointerId
  dragOffsetX = event.clientX - centerX
  dragOffsetY = event.clientY - centerY
  draggingControl.value = id
  try { panel.setPointerCapture(event.pointerId) } catch { /* Synthetic pointers may not capture. */ }
  scheduleLayoutMetrics()
}

function moveControlDrag(event: PointerEvent) {
  const id = draggingControl.value
  if (id === null || dragPointer !== event.pointerId) return
  const panel = controlPanel.value
  const source = panel?.querySelector<HTMLElement>(`[data-layout-control="${id}"]`)
  if (!panel || !source) return
  const rect = panel.getBoundingClientRect()
  if (!(rect.width > 0) || !(rect.height > 0)) return
  event.preventDefault()
  const rawX = event.clientX - dragOffsetX - rect.left
  const rawY = event.clientY - dragOffsetY - rect.top
  const placed = placeRaidControl(
    { x: rawX / rect.width, y: rawY / rect.height }, rect,
    { width: source.offsetWidth, height: source.offsetHeight },
  )
  const point = normalizeRaidControlCenter(placed.x, placed.y, rect)
  if (!point) return
  const current = draftLayout.value[id]
  if (current && current.x === point.x && current.y === point.y) return
  draftLayout.value = { ...draftLayout.value, [id]: point }
}

function endControlDrag(event?: PointerEvent) {
  if (event && dragPointer !== null && event.pointerId !== dragPointer) return
  const pointer = dragPointer
  const id = draggingControl.value
  dragPointer = null
  draggingControl.value = null
  if (id !== null && pointer !== null) {
    const panel = controlPanel.value
    try { if (panel?.hasPointerCapture(pointer)) panel.releasePointerCapture(pointer) } catch { /* Capture may already be gone. */ }
  }
}

function openLayoutEditor() {
  if (!coarse.value || ending) return
  endControlDrag()
  draftLayout.value = { ...controlLayout.value }
  layoutEditing.value = true
  clearInput()
  pointerLeave()
  void nextTick(() => {
    refreshLayoutMetrics()
    layoutEditor.value?.focus({ preventScroll: true })
  })
}

function resetDraftLayout() {
  endControlDrag()
  draftLayout.value = {}
}

function finishLayoutEditor(save: boolean) {
  endControlDrag()
  if (save) controlLayout.value = saveRaidControlLayout(draftLayout.value)
  draftLayout.value = {}
  layoutEditing.value = false
  void nextTick(() => { refreshLayoutMetrics() })
}

onMounted(() => {
  refreshMapBounds()
  observer = new ResizeObserver(resize)
  observer.observe(mapArea.value!)
  syncHud()
  window.addEventListener('keydown', keydown)
  window.addEventListener('keyup', keyup)
  window.addEventListener('blur', clearInput)
  window.addEventListener('pointerup', pointerUp)
  window.addEventListener('pointercancel', endReviveHold)
  document.addEventListener('visibilitychange', visibilityChange)
  void import('../scene/raid3D').then(({ createRaid3D }) => createRaid3D(mapArea.value!, state, {
    playerAppearance: props.playerAppearance,
    companionAppearance: props.companion?.appearance,
    quality: props.quality,
    touch: coarse.value,
    feedback,
  })).then(view => {
    if (finished) { view.dispose(); return }
    raidView = view
    sceneReady.value = true
    lastTime = 0
  }).catch(error => {
    if (!finished) sceneError.value = error instanceof Error ? error.message : '三维副本加载失败。'
  })
  frame = requestAnimationFrame(animate)
})

onUpdated(() => {
  if (layoutEditing.value || Object.keys(controlLayout.value).length) scheduleLayoutMetrics()
})

onBeforeUnmount(() => {
  finished = true
  cancelAnimationFrame(frame)
  cancelAnimationFrame(layoutFrame)
  observer?.disconnect()
  panelObserver?.disconnect()
  clearInput()
  clearTimeout(shotTimer); clearTimeout(hurtTimer); clearTimeout(hitTimer); clearTimeout(completionTimer)
  lootTimers.forEach(clearTimeout); lootTimers.clear()
  raidView?.dispose()
  window.removeEventListener('keydown', keydown)
  window.removeEventListener('keyup', keyup)
  window.removeEventListener('blur', clearInput)
  window.removeEventListener('pointerup', pointerUp)
  window.removeEventListener('pointercancel', endReviveHold)
  document.removeEventListener('visibilitychange', visibilityChange)
})
</script>

<template>
  <section class="raid-screen raid-immersive" :class="{ 'raid-mobile': coarse, 'is-firing': attackPulse === 'shot', 'is-swinging': attackPulse === 'melee', 'is-hurt': hurtPulse }" :style="{ '--shot-bloom': shotBloom }" :aria-label="`${location.name}三维搜打撤探索`">
    <div ref="mapArea" class="raid-map-area" tabindex="-1" :aria-label="coarse ? `${location.name}探索地图，左摇杆移动，推到底冲刺，拖动开火键瞄准，靠近物资箱、倒地伙伴或撤离点时长按对应按钮。` : `斜45度三维等距探索地图。WASD移动，Shift冲刺，右键/C翻滚闪避，鼠标瞄准，左键攻击，${carriedGun && hud.ammo > 0 ? '滚轮/1/2切武器，' : ''}E搜刮，F撤离，Q使用急救包。${hud.defibrillatorReady ? '靠近倒地伙伴后按住V救援。' : ''}`" @pointermove="updateMouseAim" @pointerdown="pointerDown" @pointerup="pointerUp" @pointercancel="pointerUp" @pointerleave="pointerLeave" @wheel="onWheel" @contextmenu.prevent>
      <div v-if="!sceneReady && !sceneError" class="raid-scene-loading" role="status"><span></span><strong>正在进入{{ location.name }}</strong><small>构建三维战术区域与动态特效</small></div>
      <div v-if="sceneError" class="raid-scene-loading error" role="alert"><GameIcon name="warning" :size="28" /><strong>三维区域加载失败</strong><small>{{ sceneError }}</small><button class="danger-button" @click="abandon">返回避难所</button></div>
      <div class="raid-cinema-grain"></div>
      <div class="raid-damage-vignette"></div>

      <!-- Dynamic Duckov-style Crosshair with Spread Bloom & Hitmarker -->
      <div v-if="!coarse && mouseInside && !pauseScreen && sceneReady" class="raid-crosshair" :class="{ melee: !gunAvailable, [hitmarker]: !!hitmarker }" :style="{ left: `${crosshair.x}px`, top: `${crosshair.y}px`, '--spread': `${Math.round(hud.spread * 14)}px` }">
        <i></i><i></i><i></i><i></i><b></b>
        <span v-if="hitmarker" class="raid-hitmarker"></span>
      </div>

      <header class="raid-hud">
        <div class="raid-location"><span class="raid-location-icon"><GameIcon :name="location.icon" :size="20" /></span><div><small>SECTOR {{ locationIndex }} · {{ hud.zoneName }}</small><strong>{{ location.name }}</strong><em>{{ location.specialty }}</em></div></div>
        <div class="raid-clock-row">
          <div v-if="hud.bossHp > 0" class="raid-boss" :class="{ rage: hud.bossRage }" role="meter" :aria-label="BOSS_NAME" :aria-valuenow="hud.bossHp" :aria-valuemax="hud.bossMax" aria-valuemin="0">
            <div><strong>{{ BOSS_NAME }}</strong><span>{{ hud.bossAction }}</span><b>{{ Math.ceil(hud.bossHp / hud.bossMax * 100) }}%</b></div>
            <i><i :style="{ transform: `scaleX(${hud.bossHp / hud.bossMax})` }"></i></i>
          </div>
          <div class="raid-timer" :class="{ urgent: hud.remaining <= 20 }" data-testid="raid-timer"><GameIcon name="clock" :size="19" /><div><small>EXTRACTION WINDOW</small><strong>{{ remainingLabel }}</strong></div></div>
        </div>
        <div class="raid-top-buttons"><button class="raid-pause" :aria-label="soundOn ? '关闭战斗音效' : '开启战斗音效'" @click="toggleSound"><GameIcon :name="soundOn ? 'sound' : 'mute'" :size="18" /></button><button class="raid-pause" aria-label="暂停探索" aria-haspopup="dialog" @click="pause"><GameIcon name="pause" :size="19" /></button></div>
      </header>

      <!-- Tactical Minimap Radar -->
      <aside class="raid-minimap" aria-label="战术雷达">
        <canvas ref="minimapCanvas" width="132" height="132"></canvas>
        <span class="raid-minimap-meta"><em>箱 {{ hud.searched }}/{{ hud.totalContainers }}</em><em>探 {{ hud.exploredPercent }}%</em><em class="exit">{{ hud.distanceToExit.toFixed(0) }}m</em></span>
      </aside>

      <div class="raid-vitals">
        <div class="raid-health-stack">
          <div class="raid-health">
            <span><GameIcon name="health" :size="15" />生命 <strong>{{ Math.ceil(hud.hp) }}<small>/ {{ hud.maxHp }}</small></strong></span>
            <div><i :style="{ width: `${healthPercent}%` }"></i></div>
            <div class="raid-stamina-bar" :class="{ exhausted: hud.staminaExhausted }"><i :style="{ width: `${staminaPercent}%` }"></i></div>
            <div v-if="!hud.dodgeReady" class="raid-dodge-charge"><i :style="{ width: `${hud.dodgeCharge * 100}%` }"></i></div>
          </div>
          <div v-if="state.companion || state.drone || state.wheelbot" class="raid-squad-stack">
            <div v-if="state.companion" class="raid-companion" :class="{ fallen: hud.companionHp === 0 }">
              <div class="raid-companion-label"><GameIcon name="people" :size="12" /><strong>{{ state.companion.name }}</strong><span>{{ hud.companionHp }}/{{ state.companion.maxHp }}</span></div>
              <div class="raid-companion-track" role="progressbar" :aria-label="`${state.companion.name}生命`" :aria-valuenow="hud.companionHp" :aria-valuemax="state.companion.maxHp">
                <i :style="{ width: `${hud.companionHp / state.companion.maxHp * 100}%` }"></i>
              </div>
              <small v-if="hud.companionHp === 0" role="status">{{ hud.defibrillatorReady ? (hud.reviveProgress > 0 ? `救援中 ${Math.round(hud.reviveProgress * 100)}%` : '倒地 · 靠近长按救援') : '阵亡' }}</small>
              <small v-else class="raid-companion-ammo" :class="{ depleted: hud.companionAmmo === 0 }">
                <GameIcon :name="hud.companionAmmo > 0 ? 'ammo' : 'axe'" :size="11" />{{ hud.companionAmmo > 0 ? `弹药 ${hud.companionAmmo} 发` : '消防斧 · 0 发' }}
              </small>
            </div>
            <div v-if="state.drone" class="raid-support-badge drone">
              <div class="raid-companion-label"><GameIcon name="drone" :size="12" /><strong>侦察无人机</strong><span>空中巡航</span></div>
              <small class="raid-companion-ammo">无视掩体视野 · 电弧支援</small>
            </div>
            <div v-if="state.wheelbot" class="raid-support-badge wheelbot" :class="{ fallen: hud.wheelbotHp === 0 }">
              <div class="raid-companion-label"><GameIcon name="wheelbot" :size="12" /><strong>轮足机器人</strong><span>{{ hud.wheelbotHp }}/{{ hud.wheelbotMaxHp }}</span></div>
              <div class="raid-companion-track" role="progressbar" aria-label="轮足机器人护甲" :aria-valuenow="hud.wheelbotHp" :aria-valuemax="hud.wheelbotMaxHp">
                <i :style="{ width: `${hud.wheelbotMaxHp ? hud.wheelbotHp / hud.wheelbotMaxHp * 100 : 0}%` }"></i>
              </div>
              <small v-if="hud.wheelbotHp === 0" role="status">已报废 · 需重购</small>
              <small v-else class="raid-companion-ammo">双联机枪火力支援</small>
            </div>
          </div>
        </div>
        <span class="raid-weapon" :class="{ clickable: carriedGun && hud.ammo > 0, reloading: hud.reloading }" @click="selectWeapon(gunAvailable ? meleeSlot : carriedWeapon)">
          <GameIcon :name="hud.activeWeapon" :size="16" />
          <template v-if="gunAvailable && carriedGun">
            <small>{{ carriedGun.name }}<template v-if="carriedAmmo"> · {{ carriedAmmo.caliber.split(' ')[0] }}</template></small>
            <strong v-if="hud.reloading" class="raid-reloading-text">换弹 {{ Math.round(hud.reloadProgress * 100) }}%</strong>
            <strong v-else>{{ String(hud.magAmmo).padStart(2, '0') }}<em>/{{ String(hud.reserveAmmo).padStart(2, '0') }}</em></strong>
          </template>
          <template v-else><small>近战</small><strong>{{ weaponName(meleeSlot) }}</strong></template>
        </span>
        <span class="raid-bag"><GameIcon name="stock" :size="16" /><small>背包</small><strong>{{ String(hud.bag).padStart(2, '0') }}</strong></span>
        <span class="raid-kills"><GameIcon name="complete" :size="16" /><small>击倒</small><strong>{{ String(hud.kills).padStart(2, '0') }}</strong></span>
      </div>

      <div v-if="hud.counter > 0" class="raid-counter" role="status">
        <GameIcon name="wind" :size="15" />完美闪避 <strong>反击 ×{{ COUNTER_MULTIPLIER }}</strong>
        <i :style="{ transform: `scaleX(${hud.counter})` }"></i>
      </div>
      <div v-if="hud.combo >= 2" class="raid-combo-badge" aria-live="polite"><strong>{{ hud.combo }}×</strong><span>连击</span></div>

      <!-- Duckov-style Itemized Loot Popup Feed -->
      <div v-if="lootFeed.length" class="raid-loot-feed" :class="{ compact: hud.bossHp > 0 }" aria-live="polite">
        <div v-for="item in lootFeed" :key="item.key" class="raid-loot-card" :class="item.rarity">
          <span class="raid-loot-icon" :style="{ color: item.color }"><GameIcon :name="item.icon" :size="15" /></span>
          <strong>{{ item.label }}</strong>
          <em>+{{ item.amount }}</em>
          <small v-if="item.usable" class="raid-loot-usable">可用</small>
        </div>
      </div>

      <!-- Weapon Switcher Bar (Desktop) -->
      <div v-if="!coarse" class="raid-weapon-dock">
        <template v-if="carriedGun">
          <button :class="{ active: gunAvailable }" :disabled="hud.ammo <= 0" @click="selectWeapon(carriedWeapon)"><small>1</small><GameIcon :name="carriedWeapon" :size="15" /><span>{{ carriedGun.name }} {{ hud.magAmmo }}/{{ hud.reserveAmmo }}</span></button>
          <button :class="{ active: !gunAvailable }" @click="selectWeapon(meleeSlot)"><small>2</small><GameIcon :name="meleeSlot" :size="15" /><span>{{ weaponName(meleeSlot) }}</span></button>
          <button v-if="canReload || hud.reloading" class="raid-reload-pill" :disabled="hud.reloading" @click="triggerReload"><small>R</small><GameIcon :name="carriedGun.ammo" :size="14" /><span>{{ hud.reloading ? '换弹中' : '换弹' }}</span></button>
        </template>
        <button class="raid-aid-pill" :disabled="!hud.firstAid || hud.hp >= hud.maxHp" @click="triggerHeal"><small>Q</small><GameIcon name="firstAid" :size="14" /><span>急救 {{ hud.firstAid }}</span></button>
      </div>

      <div class="raid-objective" :class="{ ready: hud.atExit, urgent: hud.remaining <= 25 }">
        <span v-if="hud.objective && !hud.atExit" :class="{ gold: hud.searched || hud.bossNearby }">◇ {{ hud.objective }}</span>
        <GameIcon name="pin" :size="14" />{{ hud.atExit ? `已在撤离点 · 按住${coarse ? '' : ' F 或'}撤离键` : `撤离 ${hud.distanceToExit.toFixed(0)}m` }}
      </div>
      <div v-if="hud.noticeVisible" class="raid-notice" aria-live="polite">{{ hud.notice }}</div>
      <div v-if="!coarse" class="raid-desktop-actions">
        <button
          v-if="hud.defibrillatorReady && hud.companionHp === 0"
          type="button"
          class="raid-action-button revive"
          :class="{ active: hud.reviveProgress > 0 }"
          :disabled="!hud.canRevive"
          data-testid="revive-button"
          :style="{ '--hold-progress': `${Math.round(hud.reviveProgress * 100)}%` }"
          @pointerdown.prevent="startReviveHold"
          @pointerup="endReviveHold"
          @pointercancel="endReviveHold"
          @pointerleave="leaveReviveHold"
          @lostpointercapture="endReviveHold"
          @contextmenu.prevent
        ><GameIcon name="defibrillator" :size="18" /><span>按住救援 V<small>{{ hud.canRevive ? `${Math.round(hud.reviveProgress * 100)}%` : '靠近倒地伙伴' }}</small></span></button>
        <button v-if="hud.nearby" class="raid-action-button search" @pointerdown="hold('search', true)" @pointerup="hold('search', false)" @pointerleave="hold('search', false)"><GameIcon name="search" :size="18" /><span>{{ hud.bossNearby ? '唤醒兽王' : hud.bountyNearby ? '领取悬赏' : hud.nearbyKind === 'corpse' ? '搜刮敌人 E' : '按住搜刮 E' }}<small>{{ Math.round(hud.searchProgress * 100) }}%</small></span></button>
        <button v-if="hud.atExit" class="raid-action-button extract" @pointerdown="hold('extract', true)" @pointerup="hold('extract', false)" @pointerleave="hold('extract', false)"><GameIcon name="extract" :size="18" /><span>按住撤离 F<small>{{ Math.round(hud.extractionProgress * 100) }}%</small></span></button>
      </div>
      <div v-if="!coarse" class="raid-keyboard-hint"><span><b>WASD</b> 移动</span><span><b>Shift</b> 冲刺</span><span><b>右键/C</b> 翻滚</span><span><b>左键</b> 攻击</span><span v-if="carriedGun && hud.ammo > 0"><b>1/2</b> 切武器</span><span v-if="carriedGun && hud.ammo > 0"><b>R</b> 换弹</span><span><b>E</b> 搜刮</span><span><b>F</b> 撤离</span><span><b>Q</b> 急救</span><span v-if="hud.defibrillatorReady"><b>V</b> 长按救援</span></div>
    </div>

    <section v-if="coarse && !suspended && !pauseScreen" ref="controlPanel" class="raid-control-panel" aria-label="手机操作面板" data-testid="mobile-controls">
      <RaidJoystick label="左摇杆移动" data-layout-control="joystick" :style="controlStyle('joystick')" @change="leftStick.x = $event.x; leftStick.y = $event.y" />
      <div class="raid-mobile-actions">
        <div class="raid-mobile-row">
          <button class="raid-dodge-button" data-layout-control="dodge" :style="controlStyle('dodge')" :disabled="!hud.dodgeReady" aria-label="翻滚闪避" @pointerdown.prevent="triggerDodge"><GameIcon name="wind" :size="17" /><span>翻滚</span></button>
          <button class="raid-aid-button" data-layout-control="aid" :style="controlStyle('aid')" :disabled="!hud.firstAid || hud.hp >= hud.maxHp" aria-label="使用急救包" @click="triggerHeal"><GameIcon name="firstAid" :size="17" /><small>{{ hud.firstAid }}</small></button>
        </div>
        <button v-if="canReload && carriedGun" class="raid-switch-button reload" data-layout-control="reload" :style="controlStyle('reload')" @click="triggerReload"><GameIcon :name="carriedGun.ammo" :size="14" /><span>换弹</span></button>
        <button v-if="carriedGun && hud.ammo > 0" class="raid-switch-button" data-layout-control="switch" :style="controlStyle('switch')" @click="selectWeapon(gunAvailable ? meleeSlot : carriedWeapon)"><GameIcon :name="gunAvailable ? meleeSlot : carriedWeapon" :size="14" /><span>{{ gunAvailable ? '近战' : '切枪' }}</span></button>
        <button
          v-if="hud.defibrillatorReady && !hud.companionHp && (hud.canRevive || (!hud.nearby && !hud.atExit))"
          type="button"
          class="raid-context-button revive"
          data-layout-control="revive"
          :class="{ active: hud.reviveProgress > 0 }"
          :disabled="!hud.canRevive"
          data-testid="revive-button"
          :aria-label="hud.canRevive ? '长按用除颤仪救起伙伴' : '靠近倒地伙伴以使用除颤仪'"
          :style="[controlStyle('revive'), { '--hold-progress': `${Math.round(hud.reviveProgress * 100)}%` }]"
          @pointerdown.prevent="startReviveHold"
          @pointerup="endReviveHold"
          @pointercancel="endReviveHold"
          @pointerleave="leaveReviveHold"
          @lostpointercapture="endReviveHold"
          @contextmenu.prevent
        ><GameIcon name="defibrillator" :size="18" /><span>{{ hud.canRevive ? (hud.reviveProgress > 0 ? `救援中 ${Math.round(hud.reviveProgress * 100)}%` : '按住救援') : '靠近倒地伙伴' }}</span></button>
        <button v-if="hud.nearby" class="raid-context-button search" data-layout-control="search" :style="controlStyle('search')" data-testid="search-button" @pointerdown.prevent="hold('search', true)" @pointerup="hold('search', false)" @pointercancel="hold('search', false)" @lostpointercapture="hold('search', false)"><GameIcon name="search" :size="18" /><span>{{ hud.bossNearby ? '唤醒兽王' : hud.bountyNearby ? '领取悬赏' : hud.nearbyKind === 'corpse' ? '搜刮敌人' : '按住搜刮' }}</span></button>
        <button v-if="hud.atExit" class="raid-context-button extract" data-layout-control="extract" :style="controlStyle('extract')" data-testid="extract-button" @pointerdown.prevent="hold('extract', true)" @pointerup="hold('extract', false)" @pointercancel="hold('extract', false)" @lostpointercapture="hold('extract', false)"><GameIcon name="extract" :size="18" /><span>按住撤离</span></button>
      </div>
      <button v-if="gunAvailable" type="button" class="raid-attack-button" data-layout-control="attack" :style="controlStyle('attack')" :class="{ pressed: fireButtonPointer !== null }" :disabled="!sceneReady" data-testid="fire-button" aria-label="点按开火，按住拖动瞄准"
        @pointerdown.prevent="startFireButton" @pointermove="aimFireButton" @pointerup="endFireButton" @pointercancel="endFireButton" @lostpointercapture="endFireButton" @click="clickFireButton" @keydown.space.stop @contextmenu.prevent>
        <i v-if="aimDial !== null" class="raid-aim-dial" :style="{ transform: `rotate(${aimDial}rad)` }"></i>
        <GameIcon name="weapon" :size="25" /><span>开火</span>
        <small v-if="hitmarker" class="raid-hit-confirmation" :class="hitmarker">{{ hitLabel }}</small>
      </button>
      <button v-else class="raid-attack-button melee" data-layout-control="attack" :style="controlStyle('attack')" data-testid="melee-button" :aria-label="meleeSlot === 'axe' ? '挥斧攻击，自动锁定最近敌人' : '空手出拳，自动锁定最近敌人'" @pointerdown.prevent="meleeHeld = true; meleePulse = true" @pointerup="meleeHeld = false" @pointercancel="meleeHeld = false" @lostpointercapture="meleeHeld = false"><GameIcon :name="meleeSlot" :size="30" /><span>{{ meleeSlot === 'axe' ? '挥斧' : '出拳' }}</span><small :class="hitmarker ? ['raid-hit-confirmation', hitmarker] : ''">{{ hitmarker ? hitLabel : '自动锁定' }}</small></button>
    </section>
    <section
      v-if="coarse && layoutEditing && !suspended"
      ref="layoutEditor"
      class="raid-layout-editor"
      role="dialog"
      aria-modal="true"
      aria-label="自定义键位"
      tabindex="-1"
      @keydown.esc.prevent.stop="finishLayoutEditor(false)"
    >
      <header class="layout-editor-bar">
        <span class="layout-editor-title"><GameIcon name="move" :size="16" /><strong>自定义键位</strong><small>拖动按钮调整位置</small></span>
        <div class="layout-editor-actions">
          <button type="button" class="layout-editor-cancel" @click="finishLayoutEditor(false)">取消</button>
          <button type="button" class="layout-editor-reset" :disabled="!hasCustomDraft" @click="resetDraftLayout">恢复默认</button>
          <button type="button" class="layout-editor-done" @click="finishLayoutEditor(true)"><GameIcon name="check" :size="14" />完成</button>
        </div>
      </header>
      <section
        ref="controlPanel"
        class="raid-control-panel layout-edit-panel"
        aria-label="键位编辑区"
        data-testid="layout-editor-panel"
        @pointerdown="startControlDrag"
        @pointermove="moveControlDrag"
        @pointerup="endControlDrag"
        @pointercancel="endControlDrag"
        @lostpointercapture="endControlDrag"
        @contextmenu.prevent
      >
        <RaidJoystick label="移动摇杆" disabled data-layout-control="joystick" :class="dragClass('joystick')" :style="controlStyle('joystick')" />
        <div class="raid-mobile-actions">
          <div class="raid-mobile-row">
            <button type="button" class="raid-dodge-button" data-layout-control="dodge" :class="dragClass('dodge')" :style="controlStyle('dodge')"><GameIcon name="wind" :size="17" /><span>翻滚</span></button>
            <button type="button" class="raid-aid-button" data-layout-control="aid" :class="dragClass('aid')" :style="controlStyle('aid')"><GameIcon name="firstAid" :size="17" /><small>{{ hud.firstAid }}</small></button>
          </div>
          <button v-if="carriedGun" type="button" class="raid-switch-button reload" data-layout-control="reload" :class="dragClass('reload')" :style="controlStyle('reload')"><GameIcon :name="carriedGun.ammo" :size="14" /><span>换弹</span></button>
          <button v-if="carriedGun && hud.ammo > 0" type="button" class="raid-switch-button" data-layout-control="switch" :class="dragClass('switch')" :style="controlStyle('switch')"><GameIcon :name="gunAvailable ? meleeSlot : carriedWeapon" :size="14" /><span>{{ gunAvailable ? '近战' : '切枪' }}</span></button>
          <button v-if="state.companion && hud.defibrillatorReady" type="button" class="raid-context-button revive" data-layout-control="revive" :class="dragClass('revive')" :style="controlStyle('revive')"><GameIcon name="defibrillator" :size="18" /><span>按住救援</span></button>
          <button type="button" class="raid-context-button search" data-layout-control="search" :class="dragClass('search')" :style="controlStyle('search')"><GameIcon name="search" :size="18" /><span>按住搜刮</span></button>
          <button type="button" class="raid-context-button extract" data-layout-control="extract" :class="dragClass('extract')" :style="controlStyle('extract')"><GameIcon name="extract" :size="18" /><span>按住撤离</span></button>
        </div>
        <button v-if="gunAvailable" type="button" class="raid-attack-button" data-layout-control="attack" :class="dragClass('attack')" :style="controlStyle('attack')"><GameIcon name="weapon" :size="25" /><span>开火</span></button>
        <button v-else type="button" class="raid-attack-button melee" data-layout-control="attack" :class="dragClass('attack')" :style="controlStyle('attack')"><GameIcon :name="meleeSlot" :size="30" /><span>{{ meleeSlot === 'axe' ? '挥斧' : '出拳' }}</span></button>
      </section>
    </section>
    <RaidPauseMenu v-if="sceneReady && pauseScreen && !suspended && !layoutEditing" :initial-page="pauseScreen" :duration="state.session.duration" :touch="coarse" :weapon="gunAvailable ? hud.activeWeapon : meleeSlot" :has-firearm="!!carriedGun" :aim-assist="aimAssistEnabled" @resume="resume" @abandon="abandon" @toggle-aim-assist="toggleAimAssist" @edit-layout="openLayoutEditor" />
  </section>
</template>
