<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { version as gameVersion } from '../package.json'
import { announcementsByVersion } from './game/announcements'
import GameIcon from './components/GameIcon.vue'
import ShelterScene from './components/ShelterScene.vue'
import FurnitureQuickActions from './components/FurnitureQuickActions.vue'
import PowerPlantProgress from './components/PowerPlantProgress.vue'
import ExpeditionLobby from './components/ExpeditionLobby.vue'
import EquipmentBuyButton from './components/EquipmentBuyButton.vue'
import SurfaceWork from './components/SurfaceWork.vue'
import ExtractionGame from './components/ExtractionGame.vue'
import ResourceRecycling from './components/ResourceRecycling.vue'
import RoomFinishes from './components/RoomFinishes.vue'
import type { ScreenRect } from './ui/furnitureActions'
import { petPortrait } from './ui/petPortrait'
import { roomName } from './ui/roomName'
import type { PlacementPhase } from './scene/touchPlacement'
import type { SceneLayer } from './scene/landscape'
import type { DragMode } from './scene/view'
import TutorialGuide from './components/TutorialGuide.vue'
import { appearanceFor } from './game/appearance'
import { BUILDINGS, FLOOR_HEATING, EQUIPMENT_DEFS, FURNITURE_CATEGORIES, GRID_DEPTH, GRID_WIDTH, MAX_BASEMENT_FLOORS, WORLD_ROOM_CAPACITY, PROFESSIONS, RESOURCE_DEFS } from './game/catalog'
import { BASE_DAILY_ACTIONS, RESIDENTS_PER_ACTION, toggleAppliance, moveBuilding, rotateBuilding, recycleBuilding, recyclingIssue, recyclingValue, recycleResource, buyEquipment, buyResource, canPlace, capacity, changeFurnitureMaterial, changeRoomFinish, changeRoomFinishColor, choiceDisabled, countBuilding, createGame, dailyActions, dailyFood, dailyWater, digFloor, endDay, expansionCost, expansionDoorCheck, expandShelter, floorDigCost, freshSeed, fuelNeed, heal, indoorTemp, insulationCost, floorHeatingCost, installFloorHeating, isWinter, itemPrice, outdoorTemp, placeBuilding, population, previewDay, removeRoomWall, resolveEvent, rest, roomWallRemovalCheck, storageCapacity, storageUsed, upgradeInsulation, winterDay, workShift } from './game/engine'
import type { RoomDecorationMode, RoomDecorationSelection, RoomSurface } from './game/roomFinishes'
import { DEFAULT_FURNITURE_MATERIAL, furnitureMaterialsFor } from './game/furnitureMaterials'
import { availableActions, availableCredits, availableResource, constructionCost, isCheatEntry } from './game/cheats'
import { useGameSave } from './game/useGameSave'
import { parseSave, serializeSave } from './game/persistence'
import { formatCloudSaveFailure } from './game/cloudSave'
import { cloudFailureNoticeDue } from './game/cloudDiagnostics'
import { claimPhoneQualityPrompt, loadGraphicsQuality, saveGraphicsQuality, shouldCheckPhoneQuality } from './game/settings'
import { isPhoneDevice } from './platform/toy'
import { useLandscape } from './platform/useLandscape'
import { Smartphone, RotateCw } from '@lucide/vue'
import { loadTutorialProgress, saveTutorialProgress, type TutorialProgress } from './game/tutorial'
import { createAudio } from './game/audio'
import { FOLLOW_REWARD_CREDITS, useFollowReward } from './game/followReward'
import { expansionPlots, floorOf, neighbor, roomAt, roomsOnFloor, sameRoom, withFloor } from './game/layout'
import { WEATHER, weatherForDay } from './game/weather'
import { GENERATOR_WATTS, POWER_REASON, powerStatus } from './game/power'
import { FINAL_UNLOCK_DAY, FURNITURE_MILESTONES, furnitureUnlockNote, isFurnitureUnlocked, nextFurnitureMilestone, survivedWinterDays, type BuildCatalogId } from './game/progression'
import type { ActionResult, BuildingKind, Direction, FurnitureCategory, FurnitureRotation, GameState, InventoryItem, Pet, PetInteraction, Position, Room, Tab } from './game/types'
import { buyPetTerrarium, findAutoPlacement, interactWithPet, PET_DEFS, petFacilityDef, petFacilityStatus, petFloor } from './game/pets'
import { furnitureRotation, nextRotation } from './game/rotation'
import { autoExplore, beginManualExpedition, DEFAULT_SURFACE_LOCATION, EXTRACTION_DURATION, MAX_CARRIED_MAGAZINES, downRaidCompanion, restartPowerPlant, settleManualExpedition, surfaceLocation, SURFACE_LOCATIONS, type AutoExploreReport, type ManualExpeditionSession, type RaidLoadout, type RaidResult, type RaidSettlement, type SurfaceLocationId, type SurfaceRegionAction, type SurfaceRegionMarker } from './game/extraction'
import { SURFACE_JOBS, type SurfaceJob } from './game/surfaceJobs'

const { game, mode: saveMode, restored, recovered, degraded, conflict, cloudSaveFailure, clearCloudSaveFailure, initialize, reconcile, save, saveManually } =
  useGameSave(isCheatEntry(window.location.search))
const { checking: checkingFollowReward, saving: savingFollowReward, check: checkFollowReward, cancel: cancelFollowReward } = useFollowReward(game, save)
const rewindError = ref('')
const checkingSave = computed(() => saveMode.value === 'checking')
// Newest first: a release without its own entry keeps the previous announcement and its read state.
const announcementVersion = Object.keys(announcementsByVersion)[0]
const currentAnnouncement = announcementsByVersion[announcementVersion]
const cloudSaveDiagnostic = computed(() => cloudSaveFailure.value
  ? [`游戏版本：${gameVersion}`, formatCloudSaveFailure(cloudSaveFailure.value)].join('\n') : '')
const saveLocationLabel = computed(() => {
  if (saveMode.value === 'cloud') return '云端 · 自动同步'
  if (saveMode.value !== 'local') return '检测中'
  if (conflict.value) return '本地 · 云存档已被其他页面更新'
  if (!degraded.value) return '本地'
  return cloudSaveFailure.value?.operation === 'autosave' ? '本地 · 云存档同步失败' : '本地 · 云存档读取失败'
})
const searchReport = ref<AutoExploreReport | null>(null)
const searchLocationId = ref<SurfaceLocationId>(DEFAULT_SURFACE_LOCATION.id)
const activeRaid = ref<ManualExpeditionSession | null>(null)
const completedRaid = ref<RaidResult | null>(null)
const raidSettlement = ref<RaidSettlement | null>(null)
const regionMarkers = ref<SurfaceRegionMarker[]>([])
const workLocationId = ref<SurfaceLocationId | null>(null)
const paidJob = ref<SurfaceJob | null>(null)
const raidCompanion = computed(() => game.survivors.find(person => person.id === activeRaid.value?.loadout.companionId))
const tutorialProgress = ref<TutorialProgress>(null)
const graphicsQuality = ref(loadGraphicsQuality())
type PetDiscoveryReturn = 'expedition' | 'raidReport'
type Dialog = Exclude<Tab, 'build'> | 'actions' | 'work' | PetDiscoveryReturn | 'petDiscovery' | 'settings' | 'importSave' | 'advance' | 'expand' | 'digFloor' | 'removeWall' | 'restart' | 'report' | 'recycle' | 'resourceRecycle' | 'milestones' | 'followReward' | 'qualityCheck' | 'qualityPrompt' | 'announcement'
const dialog = ref<Dialog | null>(shouldCheckPhoneQuality(graphicsQuality.value) ? 'qualityCheck' : null)
const discoveringPet = computed(() => dialog.value === 'petDiscovery')
const shopTabs = [
  { id: 'supplies', label: '生活物资', icon: 'stock' },
  { id: 'equipment', label: '装备', icon: 'weapon' },
] as const
const shopTab = ref<(typeof shopTabs)[number]['id']>('supplies')
const waitingForQuality = computed(() => dialog.value === 'qualityCheck' || dialog.value === 'qualityPrompt')
const recyclingResource = ref<InventoryItem | null>(null)
const tutorialOpen = computed(() => !checkingSave.value && !savingFollowReward.value && !activeRaid.value && tutorialProgress.value !== null && game.started && !game.event && !game.gameOver && !dialog.value)
const portraits = ref<Record<string, string>>({})
const residents = computed(() => [{ id: 'player', name: '你', role: '重生者', effect: '', appearance: appearanceFor(game, 'player') },
  ...game.survivors.map(p => ({ id: p.id, name: p.name, role: PROFESSIONS[p.profession].name, effect: PROFESSIONS[p.profession].effect, appearance: appearanceFor(game, p.id) }))])
const expansionTarget = ref<Room | null>(null)
const wallTarget = ref<{ room: Room; side: Direction } | null>(null)
const wallRemoval = computed(() => wallTarget.value ? roomWallRemovalCheck(game, wallTarget.value.room, wallTarget.value.side) : undefined)
const buildCatalogOpen = ref(false)
const buildTabs = [
  { id: 'furniture', label: '家具', icon: 'bed' },
  { id: 'finishes', label: '装修', icon: 'grid' },
] as const
type BuildTab = (typeof buildTabs)[number]['id']
const buildTab = ref<BuildTab>('furniture')
const decorating = computed(() => buildCatalogOpen.value && buildTab.value === 'finishes')
const buildOpen = computed(() => buildCatalogOpen.value || !!selection.value)
const sceneRef = ref<InstanceType<typeof ShelterScene>>()
const sceneVersion = ref(0)
const sceneLayer = ref<SceneLayer>('basement')
const activeFloor = ref(1)
const finishMode = ref<RoomDecorationMode>('floor')
const selectedFinishRoom = shallowRef<Room>()
const finishRoom = computed(() => {
  const room = selectedFinishRoom.value
  return room && floorOf(room) === activeFloor.value ? room : withFloor({ x: 0, z: 0 }, activeFloor.value)
})
const decorationSelection = computed<RoomDecorationSelection | null>(() => decorating.value ? { room: finishRoom.value, mode: finishMode.value } : null)
const cameraDragMode = ref<DragMode>('pan')
const selection = ref<BuildingKind | null>(null)
const movingUid = ref<string>()
const buildCategory = ref<FurnitureCategory>('survival')
const previews = ref<Record<string, string>>({})
const previewFailed = ref(false)
const visibleBuildings = computed(() => BUILDINGS
  .filter(b => (b.category ?? 'survival') === buildCategory.value)
  .sort((a, b) => (a.unlockAfterDays ?? 0) - (b.unlockAfterDays ?? 0))
  .map(b => ({ ...b, sizeLabel: `${b.width}×${b.depth}`, cost: constructionCost(game, b.price, b.materials) })))
const rotation = ref<FurnitureRotation>(0)
const grid = ref(false)
const hover = ref<Position | null>(null)
const hoverValid = ref(false)
const placementPhase = ref<PlacementPhase>('none')
const touchInput = ref(window.matchMedia('(pointer: coarse)').matches)
const { mobile, blocked: portraitBlocked, hostMenu, insets, switching, manual, rotate } = useLandscape()
const touchPlacing = computed(() => !!selection.value && (touchInput.value || placementPhase.value !== 'none'))
const soundOn = ref(false)
const audio = createAudio()
const toasts = ref<{ id: number; text: string; ok: boolean }[]>([])
const selectedInspection = ref<string | null>(null)
const furnitureAnchor = ref<ScreenRect | null>(null)
const selectedPetId = ref<string | null>(null)
const petAnchor = ref<ScreenRect | null>(null)
const petReaction = ref('')
const petPrompt = ref<{ pet: Pet; returnTo: PetDiscoveryReturn } | null>(null)
const modalRef = ref<HTMLElement>()
const cloudSaveDiagnosticRef = ref<HTMLTextAreaElement>()
const saveFileInput = ref<HTMLInputElement>()
const importCandidate = shallowRef<GameState | null>(null)
const saveTask = ref<'read' | 'write' | null>(null)
let saveTimer: ReturnType<typeof setTimeout> | undefined
let cloudSaveFailed = false
let lastCloudFailureNotice = 0
let conflictNoticed = false
let cloudRetryTimer: ReturnType<typeof setInterval> | undefined
let mounted = false
let lastFocused: HTMLElement | null = null
let backdropPressed = false
const timers = new Set<ReturnType<typeof setTimeout>>()
const cold = computed(() => isWinter(game))
const surfaceRegions = computed<SurfaceRegionAction[]>(() => cold.value
  ? SURFACE_LOCATIONS.map(location => ({ location, label: '探索' }))
  : SURFACE_JOBS.map(job => ({ location: surfaceLocation(job.locationId), label: `招工 +${job.wage.toLocaleString()}` })))
const weather = computed(() => WEATHER[weatherForDay(game.day)])
const people = computed(() => population(game))
const actionLimit = computed(() => dailyActions(game))
const actions = computed(() => availableActions(game))
const actionSummary = computed(() => game.cheatMode ? '∞（作弊模式）' : `${game.actions} / ${actionLimit.value}`)
const inside = computed(() => indoorTemp(game))
const outside = computed(() => outdoorTemp(game))
const stockUsed = computed(() => storageUsed(game))
const stockCap = computed(() => storageCapacity(game))
const credits = computed(() => availableCredits(game))
const materials = computed(() => availableResource(game, 'materials'))
const floorHeatingCosts = computed(() => floorHeatingCost(game))
const floorHeatingUnlocked = computed(() => isFurnitureUnlocked(game, FLOOR_HEATING.id))
const insulationCosts = computed(() => insulationCost(game))
const buildDef = computed(() => BUILDINGS.find(b => b.id === selection.value))
const placementIssue = computed(() => {
  const def = buildDef.value
  if (!def || !hover.value) return ''
  if (!hoverValid.value) {
    const fit = canPlace(game, def.id, hover.value, rotation.value, movingUid.value)
    if (!fit.ok) return fit.message
  }
  if (!movingUid.value) {
    const cost = constructionCost(game, def.price, def.materials)
    if (actions.value < cost.actions) return '今天的行动力已用完。'
    if (credits.value < cost.credits || materials.value < cost.materials) return '建造所需的回响或建材不足。'
  }
  return ''
})
const placementHint = computed(() => {
  if (!selection.value) return '左右滑动选择家具'
  if (placementPhase.value === 'armed') return '拖动调整家具位置，松手显示操作'
  if (placementIssue.value) return placementIssue.value
  if (placementPhase.value === 'dragging') return '松手后可旋转或确认'
  if (placementPhase.value === 'review') return movingUid.value ? '点确认免费移动' : '点确认建造'
  if (touchPlacing.value) return '轻点地板试摆，拖动地板平移镜头'
  if (hover.value) return '点击放置'
  return movingUid.value ? '点击新位置放下 · 免费移动' : '已选中 · 点击空地放置'
})
const inspectedBuilding = computed(() => game.buildings.find(b => b.uid === selectedInspection.value))
const inspectDef = computed(() => BUILDINGS.find(b => b.id === inspectedBuilding.value?.kind))
const inspectMaterials = computed(() => inspectedBuilding.value ? furnitureMaterialsFor(inspectedBuilding.value.kind) : [])
const currentInspectMaterial = computed(() => inspectedBuilding.value?.material ?? DEFAULT_FURNITURE_MATERIAL)
const refund = computed(() => inspectedBuilding.value ? recyclingValue(inspectedBuilding.value) : { credits: 0, materials: 0 })
const recycleIssue = computed(() => selectedInspection.value ? recyclingIssue(game, selectedInspection.value) : '')
const power = computed(() => powerStatus(game))
const inspectedPet = computed(() => game.pets.find(p => p.id === selectedPetId.value) ?? null)
const inspectedPetDef = computed(() => inspectedPet.value ? PET_DEFS[inspectedPet.value.species] : null)
const inspectedPetStatus = computed(() => inspectedPet.value ? petFacilityStatus(game, inspectedPet.value, power.value) : null)
const promptPet = computed(() => petPrompt.value?.pet ?? null)
const promptPetDef = computed(() => promptPet.value ? PET_DEFS[promptPet.value.species] : null)
const promptFacilityDef = computed(() => {
  const pet = promptPet.value
  return pet && PET_DEFS[pet.species].requiresTerrarium && !game.pets.some(item => item.id === pet.id)
    ? petFacilityDef(pet.species) : null
})
const promptFacilityCost = computed(() => promptFacilityDef.value ? constructionCost(game, promptFacilityDef.value.price, promptFacilityDef.value.materials) : { credits: 0, materials: 0, actions: 0 })
const promptPlacementSpot = computed(() => promptFacilityDef.value ? findAutoPlacement(game, promptFacilityDef.value.id) : null)
const promptTerrariumIssue = computed(() => {
  if (!promptFacilityDef.value) return ''
  const missingCredits = promptFacilityCost.value.credits - credits.value
  const missingMaterials = promptFacilityCost.value.materials - materials.value
  const shortages: string[] = []
  if (missingCredits > 0) shortages.push(`${compactCount(missingCredits)} 回响`)
  if (missingMaterials > 0) shortages.push(`${compactCount(missingMaterials)} 份建材`)
  const budgetIssue = shortages.length ? `预算不足，还缺 ${shortages.join('、')}。` : ''
  const placementIssue = promptPlacementSpot.value ? '' : '避难所暂无可摆放温室的空地。'
  return budgetIssue + placementIssue
})
const completedWinterDays = computed(() => survivedWinterDays(game))
const nextMilestone = computed(() => nextFurnitureMilestone(game))
const unlockedFurnitureCount = computed(() => BUILDINGS.filter(b => isFurnitureUnlocked(game, b.id)).length + Number(floorHeatingUnlocked.value))
const milestoneHint = computed(() => game.cheatMode ? '全部家具已解锁 · 行动无限，免费建造' : nextMilestone.value
  ? `再坚持 ${nextMilestone.value.day - completedWinterDays.value} 天 · ${nextMilestone.value.items.map(b => b.name).join('、')}`
  : '全部家具已解锁 · 打造理想的家')
const inspectPower = computed(() => {
  const item = inspectedBuilding.value
  if (!item) return ''
  if (item.kind === 'generator') {
    const generator = power.value.generators.find(g => g.uid === item.uid)!
    if (generator.status === 'off') return '已关闭，不消耗燃料'
    if (power.value.gridSource) return `${POWER_REASON[power.value.gridSource]}期间待机，不消耗燃料`
    if (generator.status === 'fuel') return '燃料不足；供暖优先，请补充燃料'
    return generator.used ? `正在输出 ${generator.used} / ${GENERATOR_WATTS}W · 每天 ${generator.fuel} 燃料` : '待机，没有分配到负载，不消耗燃料'
  }
  const load = power.value.appliances[item.uid]
  return load ? `${POWER_REASON[load.reason]} · ${load.watts}W${load.sources.length ? ` · ${load.sources.length} 台发电机供应` : ''}` : ''
})
const expansionOption = computed(() => {
  const target = expansionTarget.value
  return target ? expansionPlots(game, floorOf(target)).find(option => sameRoom(option.room, target)) : undefined
})
const expansionDoors = computed(() => expansionOption.value ? expansionDoorCheck(game, expansionOption.value.room) : undefined)
const expansionCosts = computed(() => {
  const cost = expansionCost(game)
  return [
    { name: '回响', icon: 'credits', amount: cost.credits, available: credits.value },
    { name: '建材', icon: 'materials', amount: cost.materials, available: materials.value },
    { name: '行动', icon: 'action', amount: cost.actions, available: actions.value },
  ]
})
const expansionIssue = computed(() => {
  const floor = expansionTarget.value ? floorOf(expansionTarget.value) : activeFloor.value
  if (roomsOnFloor(game, floor).length >= WORLD_ROOM_CAPACITY) return `地下${floor}层的 ${WORLD_ROOM_CAPACITY} 间房间已全部建成。`
  if (!expansionOption.value) return '这个位置已无法挖掘，请重新选择。'
  if (expansionDoors.value?.message) return expansionDoors.value.message
  if (!actions.value) return '今日行动已用完，明天再来挖掘。'
  const missing = expansionCosts.value.filter(cost => cost.available < cost.amount)
  return missing.length ? `还缺 ${missing.map(cost => `${cost.amount - cost.available} ${cost.name}`).join('、')}。` : ''
})
const basementFloors = computed(() => Array.from({ length: game.floors }, (_, i) => i + 1))
const atDigFloorLimit = computed(() => game.floors >= MAX_BASEMENT_FLOORS)
const digFloorCosts = computed(() => {
  const cost = floorDigCost(game)
  return [
    { name: '回响', icon: 'credits', amount: cost.credits, available: credits.value },
    { name: '材料', icon: 'materials', amount: cost.materials, available: materials.value },
    { name: '行动', icon: 'action', amount: cost.actions, available: actions.value },
  ]
})
const digFloorIssue = computed(() => {
  if (atDigFloorLimit.value) return `挖掘上限为地下${MAX_BASEMENT_FLOORS}层。`
  const missing = digFloorCosts.value.filter(cost => cost.available < cost.amount)
  return missing.length ? `还缺 ${missing.map(cost => `${cost.amount - cost.available} ${cost.name}`).join('、')}。` : ''
})
const nav = [
  { id: 'shelter' as const, label: '地下室', icon: 'shelter' },
  { id: 'shop' as const, label: '商店', icon: 'shop' },
  { id: 'build' as const, label: '建造', icon: 'build' },
  { id: 'stock' as const, label: '仓库', icon: 'stock' },
  { id: 'people' as const, label: '幸存者', icon: 'people' },
  { id: 'journal' as const, label: '日志', icon: 'journal' },
]
const modalOpen = computed(() => checkingSave.value || savingFollowReward.value || !game.started || !!game.event || !!game.gameOver || !!dialog.value)
const currentTitle = computed(() => nav.find(n => n.id === dialog.value)?.label)
const isPanel = computed(() => nav.some(n => n.id === dialog.value))
const nextConsumption = computed(() => game.cheatMode ? '行动次数无限 · 回响与建材无限' : cold.value ? `口粮 −${dailyFood(game)} · 饮水 −${dailyWater(game)} · 燃料 −${fuelNeed(game)}` : `备灾补助 +100 回响 · 行动力恢复至 ${actionLimit.value}`)
const dayForecast = computed(() => previewDay(game))

function compactCount(value: number) { return value === Infinity ? '∞' : value >= 10000 ? `${(value / 10000).toFixed(1)}万` : value.toLocaleString() }
function signedChange(value: number) { return value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '不变' }

function notify(text: string, success = true) {
  const id = Date.now() + Math.random()
  toasts.value.push({ id, text, ok: success })
  if (toasts.value.length > 3) toasts.value.shift()
  const timer = setTimeout(() => { toasts.value = toasts.value.filter(t => t.id !== id); timers.delete(timer) }, 4500)
  timers.add(timer)
}
function act(result: ActionResult) { notify(result.message, result.ok); audio.click(result.ok) }
async function copyCloudSaveDiagnostic() {
  if (!cloudSaveDiagnostic.value) return
  try {
    if (typeof navigator.clipboard?.writeText !== 'function') throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(cloudSaveDiagnostic.value)
    notify('存档诊断信息已复制，可发送给开发者。')
  } catch {
    cloudSaveDiagnosticRef.value?.focus()
    cloudSaveDiagnosticRef.value?.select()
    notify('请长按或复制已选中的诊断信息。', false)
  }
}
function openPetDiscovery(pet: Pet, returnTo: PetDiscoveryReturn) {
  petPrompt.value = { pet, returnTo }
  dialog.value = 'petDiscovery'
  if (promptFacilityDef.value) void loadPreviews()
}
function dismissPetPrompt() {
  dialog.value = petPrompt.value?.returnTo ?? null
  petPrompt.value = null
}
function confirmBuyTerrarium() {
  const pet = promptPet.value
  if (!pet || !promptFacilityDef.value || promptTerrariumIssue.value) return
  const result = buyPetTerrarium(game, pet)
  act(result)
  if (!result.ok || !result.building) return
  dismissPetPrompt()
  focusRoom(roomAt(result.building))
  void nextTick(() => {
    selectedPetId.value = pet.id
    petReaction.value = `${PET_DEFS[pet.species].speciesName}已经住进暖烘烘的新温室啦！点击温室可随时移动位置。`
    sceneRef.value?.interactPet(pet.id, 'pet')
  })
}
function searchOutside() {
  const result = autoExplore(game, searchLocationId.value)
  if (!result.report) { act(result); return }
  searchReport.value = result.report
  if (result.report.discoveredPet) {
    audio.click(true)
    openPetDiscovery(result.report.discoveredPet, 'expedition')
    return
  }
  act({ ok: true, message: result.report.encounter
    ? `${result.report.encounter.name} · 健康 −${result.report.healthLost}`
    : '自动探索归来 · 一路平安' })
}
function openWork(id: SurfaceLocationId | null = null) {
  if (cold.value) return
  showSceneLayer('surface')
  workLocationId.value = id
  paidJob.value = null
  dialog.value = 'work'
}
function takeShift(job: SurfaceJob) {
  if (dialog.value !== 'work' || paidJob.value) return
  const result = workShift(game, job.locationId)
  if (!result.ok) { act(result); return }
  paidJob.value = job
  audio.click(true)
}
function openSurfaceRegion(id: SurfaceLocationId) {
  if (activeRaid.value) return
  if (!cold.value) { openWork(id); return }
  closeBuild()
  selectedInspection.value = null
  searchReport.value = null
  searchLocationId.value = id
  dialog.value = 'expedition'
}
function startManualExpedition(payload: { locationId: SurfaceLocationId; loadout: RaidLoadout }) {
  const result = beginManualExpedition(game, payload.locationId, payload.loadout)
  if (!result.session) { act(result); return }
  restoreDownedCompanion = undefined
  activeRaid.value = result.session
  completedRaid.value = null
  raidSettlement.value = null
  searchReport.value = null
  dialog.value = null
}
function completeRaid(result: RaidResult) {
  const session = activeRaid.value
  if (!session) return
  const settlement = settleManualExpedition(game, session, result)
  activeRaid.value = null
  restoreDownedCompanion = undefined
  completedRaid.value = result
  raidSettlement.value = settlement
  sceneLayer.value = 'basement'
  flushAutosave()
  if (game.gameOver) return
  if (settlement.discoveredPet) openPetDiscovery(settlement.discoveredPet, 'raidReport')
  else dialog.value = 'raidReport'
}
let restoreDownedCompanion: (() => void) | undefined
function saveRaidCompanionDeath(canRescue: boolean) {
  if (!activeRaid.value) return
  restoreDownedCompanion = downRaidCompanion(game, activeRaid.value, canRescue)
  flushAutosave()
}
function saveRaidCompanionRevival() {
  restoreDownedCompanion?.()
  restoreDownedCompanion = undefined
  flushAutosave()
}
function lootName(id: string) {
  return RESOURCE_DEFS.find(resource => resource.id === id)?.name ?? EQUIPMENT_DEFS.find(item => item.id === id)?.name ?? id
}
function cancelPlacement() {
  selection.value = null; movingUid.value = undefined
  placementPhase.value = 'none'; hover.value = null
}
function closeBuild() { buildCatalogOpen.value = false; cancelPlacement() }
function beginBackdropClick(event: PointerEvent) { backdropPressed = event.target === event.currentTarget }
function dismissDialog() {
  if (dialog.value === 'qualityCheck' || saveTask.value) return
  if (dialog.value === 'petDiscovery') { dismissPetPrompt(); return }
  if (dialog.value === 'importSave') { cancelImport(); return }
  dialog.value = dialog.value === 'resourceRecycle' ? 'stock' : null
}
function dismissBackdrop(event: MouseEvent) {
  const dismiss = backdropPressed && event.target === event.currentTarget
  backdropPressed = false
  if (discoveringPet.value && promptFacilityDef.value) return
  if (dismiss && dialog.value && !savingFollowReward.value) dismissDialog()
}
function openActions() {
  closeBuild()
  selectedInspection.value = null
  dialog.value = 'actions'
}
function setTab(value: Tab) {
  cancelPlacement()
  selectedInspection.value = null
  if (value === 'build') {
    buildCatalogOpen.value = !buildCatalogOpen.value
    if (buildCatalogOpen.value && sceneLayer.value === 'surface') sceneLayer.value = 'basement'
    dialog.value = null
  } else {
    closeBuild()
    if (value === 'shop') shopTab.value = 'supplies'
    dialog.value = value
  }
}
function navigateTabs(event: KeyboardEvent) {
  const tablist = event.currentTarget as HTMLElement
  const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
  const index = tabs.findIndex(tab => tab === event.target)
  if (index < 0) return
  const count = tabs.length
  let next: number
  switch (event.key) {
    case 'ArrowLeft': next = (index + count - 1) % count; break
    case 'ArrowRight': next = (index + 1) % count; break
    case 'Home': next = 0; break
    case 'End': next = count - 1; break
    default: return
  }
  event.preventDefault()
  tabs[next].click()
  tabs[next].focus()
}
function start() {
  if (game.day === 1) game.seed = freshSeed()
  game.started = true
  if (tutorialProgress.value === null) notify('方舟系统已连接。先为你的家准备一些物资。')
}
function eventIcon(id: string) {
  if (id === 'cataclysm') return 'snow'
  if (id.startsWith('knock')) return 'people'
  if (id.startsWith('pipe') || id.startsWith('frost')) return 'build'
  if (id.startsWith('medic')) return 'medicine'
  if (id.startsWith('convoy') || id.startsWith('airdrop')) return 'compass'
  return 'radio'
}
function openTutorial() {
  closeBuild()
  selectedInspection.value = null
  dialog.value = null
  tutorialProgress.value = 0
}
let portraitRequest = 0
watch(() => dialog.value === 'people' ? residents.value.map(p => ({ id: p.id, appearance: p.appearance })) : null, async people => {
  const request = ++portraitRequest
  if (!people) return
  try {
    const { characterPortraits } = await import('./scene/characterPreview')
    const images = await characterPortraits(people)
    if (request === portraitRequest) portraits.value = images
  } catch { /* Keep the resident's name visible if this browser cannot render portraits. */ }
}, { deep: true })
function takeRest() {
  const result = rest(game); act(result)
  if (result.ok) dialog.value = null
}
function selectBuild(kind: BuildingKind) {
  const def = BUILDINGS.find(b => b.id === kind)!
  const cost = constructionCost(game, def.price, def.materials)
  if (!isFurnitureUnlocked(game, kind)) { notify(furnitureUnlockNote(game, kind), false); return }
  if (actions.value < cost.actions) { notify('今天的行动力已用完。', false); return }
  if (credits.value < cost.credits || materials.value < cost.materials) { notify('回响或建材不足，可先去系统商店补充。', false); return }
  movingUid.value = undefined
  selection.value = selection.value === kind ? null : kind
  rotation.value = 0
  selectedInspection.value = null
  dialog.value = null
}
function place(position: Position) {
  if (!selection.value || modalOpen.value || tutorialOpen.value) return
  const result = movingUid.value ? moveBuilding(game, movingUid.value, position, rotation.value) : placeBuilding(game, selection.value, position, rotation.value)
  act(result)
  if (result.ok) cancelPlacement()
}
function syncPlayerPosition(position: Position) {
  if (!checkingSave.value && !savingFollowReward.value && saveTask.value !== 'write') game.player = position
}
function onHover(position: Position | null, valid: boolean) { hover.value = position; hoverValid.value = valid }
function expandAt(room: Room) {
  if (modalOpen.value || tutorialOpen.value) return
  const option = expansionPlots(game, floorOf(room)).find(o => sameRoom(o.room, room))
  if (!option) return
  selectedInspection.value = null
  expansionTarget.value = { ...option.room }
  dialog.value = 'expand'
}
function moveExpansionBlocker() {
  const building = expansionDoors.value?.blocker
  if (!building) return
  selectedInspection.value = building.uid
  focusRoom(roomAt(building))
  beginMove()
}
function confirmExpansion() {
  if (dialog.value !== 'expand' || expansionIssue.value) return
  const option = expansionOption.value
  if (!option) return
  dialog.value = null
  expansionTarget.value = null
  const result = expandShelter(game, option.direction, option.from)
  act(result)
}
function inspect(uid: string | null) {
  if (modalOpen.value || tutorialOpen.value || selection.value) return
  closeBuild()
  if (uid) selectedPetId.value = null
  selectedInspection.value = uid
}
function inspectPet(petId: string | null) {
  if (modalOpen.value || tutorialOpen.value || selection.value) return
  closeBuild()
  selectedInspection.value = null
  selectedPetId.value = petId
  if (!petId) { petReaction.value = ''; return }
  doPetInteraction(petId, 'pet')
}
function doPetInteraction(petId: string, action: PetInteraction) {
  const result = interactWithPet(game, petId, action)
  if (!result.ok) { act(result); return }
  petReaction.value = result.reaction ?? result.message
  sceneRef.value?.interactPet(petId, action)
  audio.click(true)
  if (result.healthGain) notify(result.message, true)
}
function focusAndInspectPet(petId: string) {
  const pet = game.pets.find(item => item.id === petId)
  dialog.value = null
  closeBuild()
  selectedInspection.value = null
  if (pet) activeFloor.value = Math.max(1, Math.min(game.floors, petFloor(game, pet)))
  sceneLayer.value = 'basement'
  void nextTick(() => {
    sceneRef.value?.focusPet(petId)
    selectedPetId.value = petId
    doPetInteraction(petId, 'pet')
  })
}
function beginMoveBuilding(uid: string) {
  const building = game.buildings.find(b => b.uid === uid)
  if (!building) return
  const def = BUILDINGS.find(b => b.id === building.kind)
  activeFloor.value = Math.max(1, Math.min(game.floors, floorOf(building)))
  sceneLayer.value = 'basement'
  movingUid.value = building.uid
  selection.value = building.kind
  rotation.value = furnitureRotation(building)
  buildCategory.value = def?.category ?? 'survival'
  dialog.value = null
  selectedInspection.value = null
  selectedPetId.value = null
}
function beginMove() {
  if (inspectedBuilding.value) beginMoveBuilding(inspectedBuilding.value.uid)
}
function rotateFurniture() {
  if (selection.value) {
    if (buildDef.value?.layer !== 'wall') rotation.value = nextRotation(rotation.value)
  } else if (inspectedBuilding.value) act(rotateBuilding(game, inspectedBuilding.value.uid))
}
function confirmRecycling() {
  if (!selectedInspection.value) return
  const result = recycleBuilding(game, selectedInspection.value)
  act(result)
  if (result.ok) { selectedInspection.value = null; dialog.value = null }
}
function openResourceRecycling(id: InventoryItem) {
  recyclingResource.value = id
  dialog.value = 'resourceRecycle'
}
function confirmResourceRecycling(quantity: number) {
  if (dialog.value !== 'resourceRecycle' || !recyclingResource.value) return
  const result = recycleResource(game, recyclingResource.value, quantity)
  act(result)
  if (result.ok) dialog.value = 'stock'
}
async function loadPreviews() {
  previewFailed.value = false
  try {
    const { furniturePreviews } = await import('./scene/furniturePreviews')
    await furniturePreviews(images => { previews.value = images })
  } catch { previewFailed.value = true }
}
function selectBuildTab(tab: BuildTab) {
  if (tab === 'finishes') {
    cancelPlacement()
    selectedInspection.value = null
    selectedPetId.value = null
  }
  buildTab.value = tab
}
function focusFinishRoom(room: Room) {
  selectedFinishRoom.value = room
  focusRoom(room)
}
function selectDecorationTarget(room: Room, side?: Direction) {
  if (!decorating.value || modalOpen.value || tutorialOpen.value) return
  selectedFinishRoom.value = room
  if (side) openWallRemoval(room, side)
}
function openWallRemoval(room: Room, side: Direction) {
  wallTarget.value = { room: { ...room }, side }
  dialog.value = 'removeWall'
}
function confirmWallRemoval() {
  if (!wallTarget.value || wallRemoval.value?.message) return
  const result = removeRoomWall(game, wallTarget.value.room, wallTarget.value.side)
  act(result)
  if (result.ok) dialog.value = null
}
function moveWallBlocker() {
  const blocker = wallRemoval.value?.blocker
  if (!blocker) return
  closeBuild()
  focusRoom(roomAt(blocker))
  beginMoveBuilding(blocker.uid)
}
function applyRoomFinishColor(room: Room, surface: RoomSurface, color: string | null, silent = false) {
  const result = changeRoomFinishColor(game, room, surface, color)
  if (!silent || !result.ok) act(result)
}
watch(buildOpen, open => {
  if (open) void loadPreviews()
  else {
    buildTab.value = 'furniture'
    finishMode.value = 'floor'
    selectedFinishRoom.value = undefined
  }
})
function openMilestones() { dialog.value = 'milestones'; void loadPreviews() }
async function showFurniture(kind: BuildCatalogId) {
  buildTab.value = 'furniture'
  buildCategory.value = BUILDINGS.find(b => b.id === kind)?.category ?? 'survival'
  dialog.value = null
  buildCatalogOpen.value = true
  selectedInspection.value = null
  cancelPlacement()
  await nextTick()
  document.querySelector(`[data-building="${kind}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
}
function advance() {
  closeBuild()
  dialog.value = null
  act(endDay(game))
}
function showSceneLayer(layer: SceneLayer) {
  closeBuild()
  selectedInspection.value = null
  selectedPetId.value = null
  sceneLayer.value = layer
}
function showFloor(floor: number) {
  const nextFloor = Math.max(1, Math.min(game.floors, Math.floor(floor)))
  if (!decorating.value) closeBuild()
  else if (nextFloor !== activeFloor.value) selectedFinishRoom.value = undefined
  selectedInspection.value = null
  selectedPetId.value = null
  activeFloor.value = nextFloor
  sceneLayer.value = 'basement'
}
function openDigFloor() {
  if (modalOpen.value || tutorialOpen.value || atDigFloorLimit.value || game.gameOver) return
  closeBuild()
  selectedInspection.value = null
  dialog.value = 'digFloor'
}
function confirmDigFloor() {
  if (dialog.value !== 'digFloor' || digFloorIssue.value) return
  dialog.value = null
  const result = digFloor(game)
  act(result)
  if (result.ok) showFloor(game.floors)
}
function focusRoom(room: Room) {
  activeFloor.value = Math.max(1, Math.min(game.floors, floorOf(room)))
  sceneLayer.value = 'basement'
  void nextTick(() => sceneRef.value?.focusRoom(room))
}
function focusHome() { focusRoom(withFloor({ x: 0, z: 0 }, activeFloor.value)) }
function toggleCameraDragMode() { cameraDragMode.value = cameraDragMode.value === 'rotate' ? 'pan' : 'rotate' }
function returnToShelter() {
  rewindError.value = ''
  searchReport.value = null
  searchLocationId.value = DEFAULT_SURFACE_LOCATION.id
  activeRaid.value = null
  completedRaid.value = null
  raidSettlement.value = null
  activeFloor.value = 1
  closeBuild()
  selectedInspection.value = null
  selectedPetId.value = null
  petPrompt.value = null
  dialog.value = null
  focusHome()
}
function restartGame() {
  cancelFollowReward()
  Object.assign(game, createGame(game.cheatMode, freshSeed()), { readAnnouncementVersions: game.readAnnouncementVersions })
  returnToShelter()
  notify('你再次回到了七天前。')
}
async function rewindGame() {
  rewindError.value = ''
  const result = await checkFollowReward('rewind')
  if (!result || !mounted) return
  if (!result.ok) {
    rewindError.value = result.message
    audio.click(false)
    return
  }
  returnToShelter()
  act(result)
}
function exportSave() {
  try {
    const url = URL.createObjectURL(new Blob([serializeSave(game)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `coldwave-day-${game.day}.json`
    link.hidden = true
    document.body.append(link)
    try { link.click() } finally {
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
    }
    notify('存档已导出。')
  } catch { notify('导出存档失败，请重试。', false) }
}

async function readSaveFile(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || saveTask.value) return
  saveTask.value = 'read'
  try {
    const state = parseSave(await file.text())
    if (!mounted) return
    if (!state) { notify('存档文件无效，请选择从本游戏导出的 JSON 文件。', false); return }
    if (state.cheatMode !== game.cheatMode) {
      notify(`这份存档属于${state.cheatMode ? '作弊' : '普通'}模式，请切换到对应模式后导入。`, false)
      return
    }
    importCandidate.value = state
    dialog.value = 'importSave'
  } catch {
    if (mounted) notify('无法读取存档文件，请重新选择。', false)
  } finally {
    saveTask.value = null
  }
}

function cancelImport() {
  importCandidate.value = null
  dialog.value = 'settings'
}

async function saveFromSettings(replacement?: GameState) {
  if (saveTask.value) return
  const hadPendingSave = saveTimer !== undefined || cloudSaveFailed
  clearTimeout(saveTimer)
  saveTimer = undefined
  saveTask.value = 'write'
  let saved = false
  try {
    saved = await saveManually(replacement).catch(() => false)
    if (!mounted) return
    const destination = saveMode.value === 'cloud' ? '云端' : '本地'
    if (!saved) {
      notify(replacement ? `导入失败，未能保存到${destination}。` : `未能保存到${destination}，请重试。`, false)
      return
    }
    clearTimeout(saveTimer)
    saveTimer = undefined
    cloudSaveFailed = false
    lastCloudFailureNotice = 0
    if (replacement) {
      importCandidate.value = null
      if (replacement.started) tutorialProgress.value = null
      sceneVersion.value++
      returnToShelter()
      notify(`已导入第 ${game.day} 天的存档，并保存到${destination}。`)
    } else {
      notify(`进度已保存到${destination}。`)
    }
  } finally {
    saveTask.value = null
    if (mounted && !saved && hadPendingSave && saveTimer === undefined) scheduleSave()
  }
}
async function toggleSound() {
  try { soundOn.value = await audio.toggle() } catch { notify('此浏览器暂时无法播放环境音。', false) }
}
async function checkPhoneQualityOnLoad() {
  if (dialog.value !== 'qualityCheck') return
  const phone = await isPhoneDevice()
  if (!mounted) return
  const showPrompt = phone && await claimPhoneQualityPrompt()
  if (mounted) dialog.value = showPrompt ? 'qualityPrompt' : null
}
function switchToLowQuality() {
  graphicsQuality.value = 'low'
  dismissDialog()
}

async function claimFollowReward() {
  const result = await checkFollowReward()
  if (!result || !mounted) return
  if (result.status === 'not-following') {
    if (dialog.value === 'followReward') act(result)
    else dialog.value = 'followReward'
    return
  }
  if (result.ok && dialog.value === 'followReward') dialog.value = null
  act(result)
}
watch(dialog, cancelFollowReward, { flush: 'sync' })
watch(() => game.floors, floors => { if (activeFloor.value > floors) activeFloor.value = floors })
watch(graphicsQuality, saveGraphicsQuality)
watch(selectedInspection, () => { furnitureAnchor.value = null }, { flush: 'sync' })
watch(selectedPetId, () => { petAnchor.value = null }, { flush: 'sync' })
watch(tutorialProgress, saveTutorialProgress, { flush: 'sync' })

function flushAutosave() {
  clearTimeout(saveTimer)
  saveTimer = undefined
  if (savingFollowReward.value || saveTask.value === 'write') return
  const result = save()
  if (typeof result === 'boolean') return
  void result.then(saved => {
    if (!mounted) return
    if (conflict.value) {
      // The session already switched to local saves, so one notice is enough.
      cloudSaveFailed = false
      if (!conflictNoticed) {
        conflictNoticed = true
        notify('云存档已在其他页面更新，本页面改为本地保存。', false)
      }
      return
    }
    cloudSaveFailed = !saved
    if (saved) { lastCloudFailureNotice = 0; return }
    // Keep retrying and keep saying so: a persistent failure must not go quiet
    // after its first toast.
    if (cloudFailureNoticeDue(lastCloudFailureNotice)) {
      lastCloudFailureNotice = Date.now()
      notify('云存档同步失败，稍后会重试。', false)
    }
    saveTimer ??= setTimeout(flushAutosave, 8_000)
  })
}
function scheduleSave() {
  if (checkingSave.value || savingFollowReward.value || saveTask.value === 'write') return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(flushAutosave, saveMode.value === 'cloud' ? 1_200 : 250)
}
function flushPendingSave() {
  if (saveTimer !== undefined || cloudSaveFailed) flushAutosave()
}
function onVisibilityChange() {
  if (document.hidden || cloudSaveFailed) flushPendingSave()
  if (!document.hidden) retryCloud()
}
// A degraded session syncs as soon as the cloud answers again.
function retryCloud() {
  if (!mounted || !degraded.value || conflict.value || document.hidden) return
  void reconcile().then(result => {
    if (!mounted || result === 'failed' || result === 'skipped') return
    if (result === 'uploaded') notify('本地进度已同步到云存档。')
    else if (result === 'adopted') notify('已切换到云存档。')
    else notify('云存档已被其他页面更新，本页面改为本地保存。', false)
  })
}

// The checkpoint is immutable and rotates with the day. Walking only triggers local saves.
watch(() => (Object.keys(game) as (keyof typeof game)[]).filter(key => key !== 'player' && key !== 'previousDay').map(key => game[key]), scheduleSave, { deep: true })
watch(() => game.player, () => { if (saveMode.value === 'local') scheduleSave() })
watch(checkingSave, checking => {
  if (checking) return
  tutorialProgress.value = loadTutorialProgress(restored.value && game.started)
  saveTutorialProgress(tutorialProgress.value)
  if (recovered.value) notify('原存档无法读取，已建立新的避难所。', false)
  if (game.cheatMode) notify('作弊模式：全部家具解锁，回响、建材与行动无限。')
})
watch(() => !checkingSave.value && !waitingForQuality.value, ready => {
  if (!ready || !currentAnnouncement || game.readAnnouncementVersions.includes(announcementVersion)) return
  dialog.value = 'announcement'
  game.readAnnouncementVersions.push(announcementVersion)
  flushAutosave()
})
watch(() => [modalOpen.value, dialog.value, game.event?.id, saveMode.value, savingFollowReward.value, saveTask.value] as const, async ([open, currentDialog], previous) => {
  backdropPressed = false
  if (currentDialog !== 'expand') expansionTarget.value = null
  if (currentDialog !== 'removeWall') wallTarget.value = null
  if (currentDialog !== 'resourceRecycle') recyclingResource.value = null
  if (open) {
    if (currentDialog !== 'recycle') selectedInspection.value = null
    selectedPetId.value = null
    if (currentDialog !== 'removeWall') closeBuild()
    if (!previous?.[0]) lastFocused = document.activeElement as HTMLElement
    await nextTick()
    if (modalRef.value && (currentDialog === 'importSave' || currentDialog === 'petDiscovery' || previous?.[1] === 'petDiscovery')) modalRef.value.scrollTop = 0
    modalRef.value?.focus()
  } else if (lastFocused?.isConnected) lastFocused.focus()
})
function preventGameContextMenu(event: MouseEvent) {
  if (event.target instanceof Element && event.target.matches('input[type="number"], textarea')) return
  event.preventDefault()
}
function keydown(event: KeyboardEvent) {
  if (portraitBlocked.value || activeRaid.value || tutorialOpen.value) return
  if (event.key === 'Escape' && (dialog.value === 'qualityPrompt' || !checkingSave.value) && !savingFollowReward.value) {
    if (dialog.value) dismissDialog()
    else if (selection.value) cancelPlacement()
    else { closeBuild(); selectedInspection.value = null; selectedPetId.value = null }
  }
  if (event.key === 'Tab' && modalOpen.value && modalRef.value) {
    const elements = Array.from(modalRef.value.querySelectorAll<HTMLElement>('button:not(:disabled), input:not([tabindex="-1"]), select, [tabindex="0"]'))
      .filter(element => element.tabIndex >= 0 && !element.closest('[hidden]'))
    const first = elements[0], last = elements[elements.length - 1]
    if (event.shiftKey && (document.activeElement === first || document.activeElement === modalRef.value)) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && (document.activeElement === last || document.activeElement === modalRef.value)) { event.preventDefault(); first?.focus() }
  }
  if (event.ctrlKey || event.metaKey || event.altKey || ['INPUT', 'SELECT', 'TEXTAREA'].includes((event.target as HTMLElement).tagName)) return
  if (modalOpen.value) return
  if (event.key.toLowerCase() === 'r' && !event.repeat && (selection.value || inspectedBuilding.value)) { event.preventDefault(); rotateFurniture() }
  if (event.key.toLowerCase() === 'g') grid.value = !grid.value
  if (event.key === ' ' && event.target === document.body) { event.preventDefault(); dialog.value = 'advance' }
}
onMounted(async () => {
  mounted = true
  window.addEventListener('keydown', keydown)
  window.addEventListener('beforeunload', flushPendingSave)
  window.addEventListener('pagehide', flushPendingSave)
  window.addEventListener('online', flushPendingSave)
  window.addEventListener('online', retryCloud)
  document.addEventListener('visibilitychange', onVisibilityChange)
  void nextTick(() => modalRef.value?.focus())
  void checkPhoneQualityOnLoad()
  await initialize()
  if (!mounted) return
  // A cloud failure can clear without an event, so keep retrying while degraded.
  cloudRetryTimer = setInterval(retryCloud, 60_000)
  if (conflict.value) notify('云存档已被其他页面更新，本页面改为本地保存。', false)
  else if (degraded.value) {
    notify(cloudSaveFailure.value?.operation === 'autosave'
      ? '云存档同步失败，本次使用本地存档；稍后会自动重试。'
      : '暂时无法读取云存档，本次使用本地存档；恢复连接后会自动同步。', false)
  }
})
onBeforeUnmount(() => {
  mounted = false
  cancelFollowReward()
  flushPendingSave()
  timers.forEach(clearTimeout)
  audio.dispose()
  window.removeEventListener('keydown', keydown)
  window.removeEventListener('beforeunload', flushPendingSave)
  window.removeEventListener('pagehide', flushPendingSave)
  window.removeEventListener('online', flushPendingSave)
  window.removeEventListener('online', retryCloud)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  clearInterval(cloudRetryTimer)
})
</script>

<template>
  <div class="app-shell" :class="{ winter: cold, 'host-menu': hostMenu }" :style="insets" :inert="portraitBlocked || undefined" @contextmenu="preventGameContextMenu">
    <main class="game-layout" :class="{ 'build-mode': buildOpen, 'decoration-mode': decorating }" :inert="modalOpen || tutorialOpen || !!activeRaid || undefined" @pointerdown.capture="touchInput = $event.pointerType === 'touch'">
      <section class="world-view" aria-label="避难所场景">
        <ShelterScene v-if="!waitingForQuality && !checkingSave" :key="sceneVersion" ref="sceneRef"
          :game="game" :selection="selection" :decoration="decorationSelection" :selected-uid="selectedInspection" :selected-pet-id="selectedPetId"
          :moving-uid="movingUid" :rotation="rotation" :grid="grid" :quality="graphicsQuality" :interactive="!portraitBlocked && !modalOpen && !tutorialOpen"
          :suspended="portraitBlocked || !!activeRaid" :layer="sceneLayer" :floor="activeFloor" :community-winter="cold" :regions="surfaceRegions" :drag-mode="cameraDragMode"
          @hover="onHover" @place="place" @player-move="syncPlayerPosition" @inspect="inspect" @inspect-pet="inspectPet"
          @furniture-anchor="furnitureAnchor = $event" @pet-anchor="petAnchor = $event" @placement-phase="placementPhase = $event"
          @expand="expandAt" @select-decoration-target="selectDecorationTarget" @select-region="openSurfaceRegion" @region-markers="regionMarkers = $event" />
        <div v-if="sceneLayer === 'surface' && !modalOpen" class="surface-region-layer" :aria-label="cold ? '可探索区域' : '招工地点'">
          <button v-for="marker in regionMarkers" v-show="marker.visible" :key="marker.location.id" class="surface-region-marker"
            :style="{ left: `${marker.x}px`, top: `${marker.y}px` }" :aria-label="cold ? `探索${marker.location.name}` : `${marker.location.name}${marker.label} 回响`" @click.stop="openSurfaceRegion(marker.location.id)">
            <i v-if="cold"></i><GameIcon v-else name="credits" :size="14" />
            <span>{{ marker.location.name }}</span><small>{{ marker.label }}</small>
          </button>
        </div>
        <div v-if="sceneLayer === 'surface'" class="surface-top-banner">
          <button v-if="!cold" class="surface-job-board" @click="openWork()"><GameIcon name="journal" :size="15" />查看招工信息<GameIcon name="chevron" :size="14" /></button>
          <div v-else class="surface-explore-hint"><GameIcon name="compass" :size="14" />点击区域选择自动或手动探索 · 手动基础时限 {{ EXTRACTION_DURATION / 60 }} 分钟，可用行动点延长</div>
        </div>
        <div class="scene-vignette"></div>
        <section class="scene-mode-panel" aria-label="楼层与场景视角">
          <div class="scene-layer-switch" role="group" aria-label="场景视角">
            <button :class="{ active: sceneLayer === 'surface' }" :aria-pressed="sceneLayer === 'surface'" @click="showSceneLayer('surface')"><GameIcon name="compass" :size="15" />地面</button>
            <button v-for="floor in basementFloors" :key="floor" :class="{ active: sceneLayer === 'basement' && activeFloor === floor }" :aria-pressed="sceneLayer === 'basement' && activeFloor === floor" @click="showFloor(floor)"><GameIcon name="shelter" :size="15" />地下{{ floor }}层</button>
          </div>
          <button class="dig-floor-button" aria-haspopup="dialog" :disabled="atDigFloorLimit || !!game.gameOver" :aria-label="atDigFloorLimit ? `挖掘上限为地下${MAX_BASEMENT_FLOORS}层` : `向下挖掘地下${game.floors + 1}层`" @click="openDigFloor"><GameIcon name="dig" :size="14" /><span>{{ atDigFloorLimit ? `上限 ${MAX_BASEMENT_FLOORS} 层` : '向下挖掘' }}</span></button>
        </section>
      </section>
      <header class="hud-top" aria-label="游戏数值栏">
        <section class="command-panel" aria-label="日期天气与避难所状态">
          <div class="day-capsule">
            <div class="day-mark"><GameIcon :name="weather.icon" :size="23" /></div>
            <div>
              <strong>第 {{ String(game.day).padStart(2, '0') }} 天 <span>{{ weather.name }} {{ outside }}°</span></strong>
              <small>{{ game.cheatMode ? '作弊模式 · ' : '' }}{{ cold ? `寒潮第 ${winterDay(game)} 天` : `灾变倒计时 ${8 - game.day} 天` }}</small>
            </div>
          </div>
          <button class="status-capsule" data-tutorial="status" aria-label="查看避难所状态" @click="setTab('shelter')"><span class="status-caption"><i :class="{ warning: inside < 8 || game.health < 35 || power.used < power.demand || power.darkRooms.length > 0 }"></i>{{ power.gridSource ? POWER_REASON[power.gridSource] : `供电 ${power.used} / ${power.demand}W` }}</span><span class="status-values"><span :class="{ danger: game.health < 35 }"><GameIcon name="health" :size="14" />{{ game.health }}</span><span :class="{ danger: inside < 8 }"><GameIcon name="temperature" :size="14" />{{ inside }}°</span></span></button>
        </section>
        <div class="resource-capsule" aria-label="物资、余额与行动"><button v-for="r in RESOURCE_DEFS" :key="r.id" :aria-label="`${r.name} ${compactCount(availableResource(game, r.id))}，查看仓库`" :title="r.name" @click="setTab('stock')"><GameIcon :name="r.icon" :size="17" /><strong>{{ compactCount(availableResource(game, r.id)) }}</strong></button><span class="capsule-divider"></span><button class="credit-count" :aria-label="`${compactCount(credits)} 回响，打开商店`" title="回响" @click="setTab('shop')"><GameIcon name="credits" :size="17" /><strong>{{ compactCount(credits) }}</strong></button><button class="action-counter" :aria-label="game.cheatMode ? '行动次数无限，查看今日行动' : '查看今日行动'" aria-haspopup="dialog" :title="game.cheatMode ? '行动次数无限' : '行动力'" @click="openActions"><GameIcon name="action" :size="16" /><span>{{ compactCount(actions) }}<small v-if="!game.cheatMode"> / {{ actionLimit }}</small></span></button></div>
      </header>
      <div v-if="movingUid && selection && buildDef" class="build-placement">
        <img v-if="previews[buildDef.id]" class="placement-preview" :src="previews[buildDef.id]" alt="" />
        <div><strong>移动 · {{ buildDef.name }}<span v-if="buildDef.layer !== 'wall'"> · {{ rotation * 90 }}°</span></strong><small aria-live="polite" :class="{ danger: placementIssue }">{{ placementHint }}</small></div>
        <button v-if="!touchPlacing" class="icon-button" aria-label="旋转设施" :title="buildDef.layer === 'wall' ? '壁挂家具自动朝向室内' : '旋转 90°（R）'" :disabled="buildDef.layer === 'wall'" @click="rotateFurniture"><GameIcon name="rotate" :size="18" /></button>
        <button class="icon-button" aria-label="取消放置" title="取消放置 Esc" @click="cancelPlacement"><GameIcon name="close" :size="18" /></button>
      </div>
      <section v-if="buildCatalogOpen" id="build-catalog" class="build-tray" :class="{ placing: !!selection, 'touch-placing': touchPlacing }" aria-label="建造目录" @pointerdown.stop @pointerup.stop @click.stop>
        <header class="build-tray-head">
          <div class="build-tabs" role="tablist" aria-label="建造类型" @keydown="navigateTabs">
            <button v-for="tab in buildTabs" :id="`build-tab-${tab.id}`" :key="tab.id" type="button" role="tab"
              :aria-selected="buildTab === tab.id" :aria-controls="`build-panel-${tab.id}`" :tabindex="buildTab === tab.id ? 0 : -1"
              @click="selectBuildTab(tab.id)">
              <GameIcon :name="tab.icon" :size="16" />{{ tab.label }}
            </button>
          </div>
          <small v-if="!selection && !decorating" class="build-tray-hint">{{ placementHint }}</small>
          <button v-if="selection && !touchPlacing" class="icon-button" aria-label="旋转设施" title="旋转 90°（R）" :disabled="buildDef?.layer === 'wall'" @click="rotateFurniture"><GameIcon name="rotate" :size="18" /></button>
          <button v-if="selection" class="build-clear" aria-label="取消选中" @click="cancelPlacement">取消</button>
          <button class="icon-button build-close" aria-label="关闭建造" @click="closeBuild"><GameIcon name="close" :size="18" /></button>
        </header>
        <div id="build-panel-furniture" role="tabpanel" aria-labelledby="build-tab-furniture" :hidden="decorating">
          <div v-if="buildDef" class="build-target">
            <strong>{{ buildDef.name }}<span v-if="buildDef.layer !== 'wall'"> · {{ rotation * 90 }}°</span></strong>
            <small aria-live="polite" :class="{ danger: placementIssue }">{{ placementHint }}</small>
          </div>
          <div class="build-categories" aria-label="家具分类"><button v-for="category in FURNITURE_CATEGORIES" :key="category.id" :class="{ active: buildCategory === category.id }" :aria-pressed="buildCategory === category.id" @click="buildCategory = category.id">{{ category.name }}</button></div>
          <p v-if="previewFailed" class="preview-error">家具预览未能加载。<button @click="loadPreviews">重试</button></p>
          <div class="build-options" aria-label="可建造装置">
            <button v-for="b in visibleBuildings" :key="b.id" class="build-option" :class="{ chosen: selection === b.id, locked: !isFurnitureUnlocked(game, b.id) }" :data-building="b.id" :aria-pressed="selection === b.id" :aria-label="`选择${b.name}，占 ${b.sizeLabel} 格，${furnitureUnlockNote(game, b.id)}，${b.cost.credits} 回响、${b.cost.materials} 建材、${b.cost.actions} 行动`" :title="`${b.name} · ${b.effect} · ${b.sizeLabel} 格 · ${b.cost.actions} 行动 · ${furnitureUnlockNote(game, b.id)}`" :disabled="!isFurnitureUnlocked(game, b.id) || actions < b.cost.actions || credits < b.cost.credits || materials < b.cost.materials" @click="selectBuild(b.id)">
              <span class="build-option-top"><img v-if="previews[b.id]" :src="previews[b.id]" :alt="`${b.name}实物预览`" /><span v-else class="preview-loading">渲染中</span><span v-if="b.watts" class="watt-tag">{{ b.watts }}W</span><small>已建 {{ countBuilding(game, b.id) }}</small></span>
              <strong><GameIcon v-if="selection === b.id" name="check" :size="12" />{{ b.name }} · {{ b.sizeLabel }}</strong>
              <small class="unlock-caption">{{ game.cheatMode ? '免费建造 · 不消耗行动' : !isFurnitureUnlocked(game, b.id) ? `生存满 ${b.unlockAfterDays} 天解锁` : b.unlockAfterDays ? '已解锁' : '初始可建造' }}</small>
              <span class="build-option-cost"><span><GameIcon name="credits" :size="12" />{{ b.cost.credits }}</span><span><GameIcon name="materials" :size="12" />{{ b.cost.materials }}</span></span>
            </button>
            <button v-if="buildCategory === 'survival'" class="build-option insulation-option" :aria-label="game.insulation >= 3 ? '墙体保温已满级，不占地' : `升级墙体保温，不占地，${insulationCosts.credits} 回响、${insulationCosts.materials} 建材、${insulationCosts.actions} 行动`" :title="`墙体保温 · 每级室温 +9°C · ${insulationCosts.actions} 行动`" :disabled="game.insulation >= 3 || actions < insulationCosts.actions || credits < insulationCosts.credits || materials < insulationCosts.materials" @click="cancelPlacement(); act(upgradeInsulation(game))">
              <span class="build-option-top"><img v-if="previews.insulation" :src="previews.insulation" alt="墙体保温实物预览" /><span v-else class="preview-loading">渲染中</span><small>Lv.{{ game.insulation }}</small></span>
              <strong>墙体保温 · 0×0</strong>
              <small class="unlock-caption">初始可建造</small>
              <span v-if="game.insulation < 3" class="build-option-cost"><span><GameIcon name="credits" :size="12" />{{ insulationCosts.credits }}</span><span><GameIcon name="materials" :size="12" />{{ insulationCosts.materials }}</span></span><span v-else class="build-option-cost">已满级</span>
            </button>
            <button v-if="buildCategory === 'survival'" data-building="floorHeating" class="build-option" :class="{ locked: !floorHeatingUnlocked }"
              :disabled="!floorHeatingUnlocked || game.floorHeating || actions < floorHeatingCosts.actions || credits < floorHeatingCosts.credits || materials < floorHeatingCosts.materials"
              :title="`${FLOOR_HEATING.description} ${FLOOR_HEATING.effect} · ${floorHeatingCosts.actions} 行动`" @click="cancelPlacement(); act(installFloorHeating(game))">
              <span class="build-option-top"><img v-if="previews.floorHeating" :src="previews.floorHeating" alt="" /><GameIcon v-else name="temperature" /><small>{{ game.floorHeating ? '已安装' : '全屋升级' }}</small></span>
              <strong>全屋地暖 · {{ FLOOR_HEATING.temperature }}°C</strong>
              <small class="unlock-caption">{{ furnitureUnlockNote(game, FLOOR_HEATING.id) }}</small>
              <span v-if="!game.floorHeating" class="build-option-cost"><span><GameIcon name="credits" :size="12" />{{ floorHeatingCosts.credits }}</span><span><GameIcon name="materials" :size="12" />{{ floorHeatingCosts.materials }}</span><span><GameIcon name="action" :size="12" />{{ floorHeatingCosts.actions }}</span></span>
            </button>
          </div>
        </div>
        <div id="build-panel-finishes" role="tabpanel" aria-labelledby="build-tab-finishes" :hidden="!decorating">
          <RoomFinishes v-if="decorating" v-model:panel="finishMode" :rooms="game.rooms" :room="finishRoom" :finishes="game.roomFinishes" :removed-walls="game.removedWalls" :floors="game.floors"
            @focus="focusFinishRoom" @apply="(room, id) => act(changeRoomFinish(game, room, id))" @apply-color="applyRoomFinishColor" @remove-wall="openWallRemoval" />
        </div>
      </section>
      <FurnitureQuickActions v-if="placementPhase === 'review' && buildDef && furnitureAnchor && !modalOpen && !tutorialOpen" :anchor="furnitureAnchor" :label="buildDef.name" :placement="{ canRotate: buildDef.layer !== 'wall', canConfirm: hoverValid && !placementIssue }" @move="sceneRef?.movePreview()" @rotate="rotateFurniture" @confirm="sceneRef?.confirmPreview()" @close="cancelPlacement" />
      <FurnitureQuickActions v-if="inspectedBuilding && inspectDef && furnitureAnchor && !modalOpen && !tutorialOpen" :key="inspectedBuilding.uid" :anchor="furnitureAnchor" :label="inspectDef.name" @close="selectedInspection = null">
        <p class="furniture-effect">{{ inspectDef.effect }}</p>
        <p v-if="inspectPower" class="furniture-power" :class="{ danger: power.appliances[inspectedBuilding.uid] && !power.appliances[inspectedBuilding.uid]?.powered }">{{ inspectPower }}</p>
        <div v-if="inspectMaterials.length" class="furniture-materials" role="group" :aria-label="`${inspectDef.name}材质切换`">
          <span class="furniture-materials-label">材质 · 免费切换</span>
          <div class="furniture-material-swatches">
            <button v-for="option in inspectMaterials" :key="option.id" :class="{ active: currentInspectMaterial === option.id }" :aria-pressed="currentInspectMaterial === option.id" @click="act(changeFurnitureMaterial(game, inspectedBuilding.uid, option.id))">
              <i class="furniture-swatch-dot" :style="{ background: option.swatch }"></i>
              <span>{{ option.name }}</span>
            </button>
          </div>
        </div>
        <div class="furniture-shortcuts">
          <button @click="beginMove"><GameIcon name="move" :size="17" /><span>移动</span></button>
          <button :title="inspectDef.layer === 'wall' ? '壁挂家具自动朝向室内，移动到其他墙边即可调整' : '旋转 90°（R）'" :disabled="inspectDef.layer === 'wall'" @click="rotateFurniture"><GameIcon name="rotate" :size="17" /><span>旋转</span></button>
          <button @click="dialog = 'recycle'"><GameIcon name="stock" :size="17" /><span>回收</span></button>
          <button v-if="inspectDef.watts || inspectDef.id === 'generator'" :aria-label="`${inspectedBuilding.enabled === false ? '开启' : '关闭'}${inspectDef.name}电源`" @click="act(toggleAppliance(game, inspectedBuilding.uid))"><GameIcon :name="inspectedBuilding.enabled === false ? 'play' : 'pause'" :size="17" /><span>{{ inspectedBuilding.enabled === false ? '开启' : '关闭' }}</span></button>
        </div>
      </FurnitureQuickActions>
      <FurnitureQuickActions v-if="inspectedPet && inspectedPetDef && inspectedPetStatus && petAnchor && !modalOpen && !tutorialOpen" :key="inspectedPet.id" :anchor="petAnchor" :label="`${inspectedPet.name} · ${inspectedPetDef.speciesName}`" @close="selectedPetId = null">
        <div class="pet-popover-meta">
          <span class="pet-habitat-chip" :class="{ active: inspectedPetStatus.active, missing: !inspectedPetStatus.hasFacility }">{{ inspectedPetStatus.label }}</span>
          <span class="pet-bond-badge"><GameIcon name="health" :size="12" />亲密 {{ inspectedPet.bond }}</span>
        </div>
        <p class="pet-reaction-quote" aria-live="polite">{{ petReaction || inspectedPetDef.description }}</p>
        <div class="furniture-shortcuts">
          <button @click="doPetInteraction(inspectedPet.id, 'pet')"><GameIcon name="paw" :size="17" /><span>抚摸</span></button>
          <button :disabled="game.resources.food < 1" :title="game.resources.food < 1 ? '需要 1 份食材' : '消耗 1 份食材投喂零食'" @click="doPetInteraction(inspectedPet.id, 'feed')"><GameIcon name="food" :size="17" /><span>喂食</span></button>
          <button v-if="inspectedPetStatus.building" @click="beginMoveBuilding(inspectedPetStatus.building.uid)"><GameIcon name="move" :size="17" /><span>移设施</span></button>
          <button v-else @click="showFurniture(inspectedPetDef.facility)"><GameIcon name="build" :size="17" /><span>建小窝</span></button>
        </div>
      </FurnitureQuickActions>
      <div class="scene-tools">
        <aside class="scene-actions" aria-label="游戏操作">
          <button v-if="!game.followRewardClaimed" class="follow-reward-button" aria-haspopup="dialog" :aria-busy="checkingFollowReward" :disabled="checkingFollowReward || !!game.gameOver" @click="claimFollowReward"><GameIcon name="gift" :size="17" /><span>{{ checkingFollowReward ? '正在检测关注…' : `领取${FOLLOW_REWARD_CREDITS}回响` }}</span></button>
          <div class="utility-controls" aria-label="游戏工具">
            <button class="icon-button" aria-label="游戏设置" title="设置" @click="dialog = 'settings'"><GameIcon name="settings" :size="19" /></button>
            <button class="icon-button" :class="{ selected: cameraDragMode === 'rotate' }" :aria-pressed="cameraDragMode === 'rotate'" :aria-label="cameraDragMode === 'rotate' ? '关闭拖动旋转视角' : '开启拖动旋转视角'" :title="cameraDragMode === 'rotate' ? '拖动旋转视角（已开启，点击切回平移）' : '拖动旋转视角（也可右键拖动或双指旋转）'" @click="toggleCameraDragMode"><GameIcon name="rotate" :size="19" /></button>
            <button class="icon-button" data-tutorial="focus" aria-label="聚焦地下主室" title="聚焦地下主室" @click="focusHome()"><GameIcon name="focus" :size="19" /></button>
          </div>
          <div class="day-controls">
            <button class="action-menu-button" data-tutorial="actions" aria-haspopup="dialog" :disabled="!!game.gameOver" @click="openActions"><GameIcon name="action" :size="17" /><span>行动</span></button>
            <button class="end-day-button" data-tutorial="advance" :disabled="!!game.gameOver" @click="dialog = 'advance'"><GameIcon name="moon" :size="17" /><span>{{ !cold && game.day === 7 ? '迎接寒潮' : '结束这一天' }}</span><GameIcon name="right" :size="16" /></button>
          </div>
        </aside>
      </div>
      <nav class="game-dock" aria-label="主导航"><button v-for="item in nav" :key="item.id" :class="{ active: dialog === item.id || (item.id === 'build' && buildOpen) }" :data-tutorial="item.id" :aria-label="item.label" :aria-haspopup="item.id === 'build' ? undefined : 'dialog'" :aria-expanded="item.id === 'build' ? buildCatalogOpen : undefined" :aria-controls="item.id === 'build' ? 'build-catalog' : undefined" @click="setTab(item.id)"><GameIcon :name="item.icon" :size="23" /><span>{{ item.label }}</span><i v-if="item.id === 'people' && (game.survivors.length || game.pets.length)"></i></button></nav>
    </main>
    <ExtractionGame v-if="activeRaid" :session="activeRaid" :companion="raidCompanion" :player-appearance="appearanceFor(game, 'player')" :quality="graphicsQuality" :mobile="mobile" :suspended="portraitBlocked" @companion-defeated="saveRaidCompanionDeath" @companion-revived="saveRaidCompanionRevival" @complete="completeRaid" />
    <TutorialGuide v-if="tutorialOpen" :step="tutorialProgress ?? 0" :cheat-mode="game.cheatMode" @change="tutorialProgress = $event" @close="tutorialProgress = null" />
    <div class="toast-stack" aria-live="polite"><TransitionGroup name="toast"><div v-for="toast in toasts" :key="toast.id" class="toast" :class="{ error: !toast.ok }"><GameIcon :name="toast.ok ? 'complete' : 'warning'" :size="17" />{{ toast.text }}</div></TransitionGroup></div>
    <Transition name="modal"><div v-if="modalOpen" class="modal-backdrop" :class="{ 'pet-discovery-backdrop': discoveringPet }" @pointerdown="beginBackdropClick" @pointercancel="backdropPressed = false" @click="dismissBackdrop"><section
      ref="modalRef"
      class="modal-card"
      :class="{
        'intro-card': !game.started && !checkingSave && !dialog,
        'event-card': game.event && !checkingSave && !dialog,
        'settings-card': dialog === 'settings',
        'expansion-card': dialog === 'expand' || dialog === 'digFloor',
        'expedition-card': dialog === 'expedition',
        'pet-discovery-card': discoveringPet,
        'panel-card': isPanel,
        'people-panel': dialog === 'people',
      }"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      :aria-describedby="dialog === 'qualityPrompt' ? 'quality-prompt-note' : dialog === 'importSave' && !saveTask ? 'import-save-note' : discoveringPet ? 'pet-discovery-summary' : undefined"
      tabindex="-1"
    >
      <template v-if="dialog === 'qualityPrompt'">
        <h2 id="modal-title">切换到低画质？</h2>
        <p id="quality-prompt-note" class="modal-story">低画质会关闭阴影和景深，减少雨雪特效，让手机运行更流畅。你随时可以在设置中调整画质。</p>
        <div class="modal-actions">
          <button class="secondary-button" @click="dismissDialog">保留高画质</button>
          <button class="primary-button" @click="switchToLowQuality">切换到低画质</button>
        </div>
      </template>
      <template v-else-if="dialog === 'qualityCheck' || saveMode === 'checking'">
        <h2 id="modal-title" role="status">{{ dialog === 'qualityCheck' ? '正在检测设备…' : '正在读取存档…' }}</h2>
      </template>

      <template v-else-if="savingFollowReward || saveTask">
        <h2 id="modal-title" role="status">{{ saveTask === 'read' ? '正在读取存档…' : '正在保存进度…' }}</h2>
      </template>

      <template v-else-if="dialog === 'announcement'">
        <small>版本 {{ announcementVersion }}</small>
        <h2 id="modal-title">更新公告</h2>
        <ol class="announcement-list"><li v-for="change in currentAnnouncement" :key="change">{{ change }}</li></ol>
        <p class="modal-story">欢迎在视频评论区或 Toy 里留言，也可以私信告诉我你的游玩建议。</p>
        <button class="primary-button full" @click="dismissDialog">继续游戏</button>
      </template>

      <template v-else-if="dialog === 'settings'">
        <button class="modal-close icon-button" aria-label="关闭设置" @click="dismissDialog"><GameIcon name="close" /></button>
        <h2 id="modal-title">设置</h2>
        <p v-if="game.cheatMode" class="modal-story small">作弊模式 · 全部家具解锁，回响、建材与行动次数无限。</p>
        <div class="settings-row save-row">
          <div class="save-row-heading"><strong id="save-actions-label">游戏存档</strong><small>{{ saveLocationLabel }}</small></div>
          <div class="save-actions" role="group" aria-labelledby="save-actions-label">
            <button class="secondary-button" @click="saveFromSettings()">手动保存</button>
            <button class="secondary-button" @click="saveFileInput?.click()">导入存档</button>
            <button class="secondary-button" @click="exportSave">导出存档</button>
          </div>
          <input ref="saveFileInput" type="file" accept=".json,application/json" hidden @change="readSaveFile" />
        </div>
        <div class="settings-row quality-row">
          <strong id="quality-label">画质</strong>
          <div class="quality-switch" role="group" aria-labelledby="quality-label" aria-describedby="quality-note">
            <button :class="{ active: graphicsQuality === 'high' }" :aria-pressed="graphicsQuality === 'high'" @click="graphicsQuality = 'high'">高画质</button>
            <button :class="{ active: graphicsQuality === 'low' }" :aria-pressed="graphicsQuality === 'low'" @click="graphicsQuality = 'low'">低画质</button>
          </div>
          <small id="quality-note">{{ graphicsQuality === 'high' ? '完整光影与景深，画面更细腻。' : '减少画面特效，运行更流畅。' }}</small>
        </div>
        <div class="settings-row"><strong>环境音效</strong><button class="switch" :class="{ on: soundOn }" role="switch" :aria-checked="soundOn" aria-label="环境音效" @click="toggleSound"><i></i></button></div>
        <div v-if="game.started && !game.gameOver && !game.event" class="settings-row"><strong>操作指引</strong><button class="secondary-button" @click="openTutorial"><GameIcon name="compass" :size="16" />重新查看</button></div>
        <div v-if="cloudSaveFailure" class="settings-row diagnostic-row">
          <strong>云存档诊断</strong>
          <small>最近一次云存档读取或同步失败的信息，不包含存档内容。可截图或复制后反馈。</small>
          <textarea ref="cloudSaveDiagnosticRef" class="save-diagnostic" :value="cloudSaveDiagnostic" readonly rows="7" aria-label="云存档失败诊断信息"></textarea>
          <button class="secondary-button full" @click="copyCloudSaveDiagnostic">复制诊断信息</button>
          <button class="secondary-button full" @click="clearCloudSaveFailure">清除诊断信息</button>
        </div>
        <button v-if="game.started && !game.gameOver && !game.event" class="restart-button" @click="dialog = 'restart'"><GameIcon name="restart" :size="16" />重新开始</button>
        <small class="modal-footnote">当前版本 {{ gameVersion }}</small>
      </template>

      <template v-else-if="dialog === 'importSave' && importCandidate">
        <h2 id="modal-title">导入存档？</h2>
        <p id="import-save-note" class="modal-story">确认后，第 {{ importCandidate.day }} 天的存档将覆盖当前进度。</p>
        <div class="modal-actions">
          <button class="secondary-button" @click="cancelImport">取消</button>
          <button class="primary-button" @click="saveFromSettings(importCandidate)">确认导入</button>
        </div>
      </template>

      <template v-else-if="!game.started"><div class="intro-decoration"><GameIcon name="snow" :size="62" /></div><span class="eyebrow">A SECOND CHANCE / 末日前七天</span><h2 id="modal-title">你记得，<br />世界熄灭的那一天。</h2><p class="modal-story">你重生在灾变前七天，方舟系统随之觉醒。</p><div class="system-message"><span><GameIcon name="action" :size="16" />方舟系统已觉醒</span><p>7 天后，火山集体爆发，浓烟蔽日，地球进入永久冰河时代。<br /><br />囤积物资，掘建地下室。为自己，也为门外的人留一盏灯。</p></div><div class="intro-grant"><span>初始补助</span><strong><GameIcon name="credits" :size="17" />2,400 回响</strong><span>7 天准备时间</span></div><button class="primary-button full" @click="start">这一次，做好准备<GameIcon name="right" :size="18" /></button><button class="text-button centered" @click="dialog = 'settings'">设置</button><small class="modal-footnote">单人策略生存 · 回合推进 · 自动保存</small></template>

      <template v-else-if="game.gameOver">
        <div class="modal-emblem"><GameIcon name="moon" :size="32" /></div>
        <span class="eyebrow">THE LIGHT GOES OUT</span><h2 id="modal-title">灯火，暂时熄灭了。</h2>
        <p class="modal-story">{{ game.gameOver }}</p>
        <div class="ending-stats">
          <div><strong>{{ completedWinterDays }}</strong><span>完整寒潮生存天数</span></div>
          <div><strong>{{ game.rescued }}</strong><span>帮助过的人</span></div>
        </div>
        <p v-if="game.previousDay" class="modal-story small">在 B 站关注 UP 主后，可以回到第 {{ game.previousDay.day }} 天结束前，重新安排过夜准备。已经关注的玩家可直接验证。</p>
        <p v-else class="modal-story small">{{ game.day === 1 ? '这是旅程的第一天，还没有前一天的进度。' : '这份存档没有前一天的记录。' }}</p>
        <p v-if="rewindError" class="modal-story small danger" role="alert">{{ rewindError }}</p>
        <div class="ending-actions">
          <button v-if="game.previousDay" class="primary-button" :disabled="checkingFollowReward" :aria-busy="checkingFollowReward" @click="rewindGame">
            <GameIcon name="restart" :size="17" />{{ checkingFollowReward ? '正在检测关注…' : '验证关注，返回前一天' }}
          </button>
          <button :class="game.previousDay ? 'secondary-button' : 'primary-button'" @click="restartGame">从第 1 天重新开始</button>
        </div>
        <button class="text-button centered" @click="exportSave">导出这段旅程</button>
        <button class="text-button centered" @click="dialog = 'settings'">设置</button>
      </template>

      <template v-else-if="game.event"><span class="event-day">DAY {{ String(game.day).padStart(2, '0') }}</span><div class="modal-emblem"><GameIcon :name="eventIcon(game.event.id)" :size="31" /></div><span class="eyebrow">{{ game.event.eyebrow }}</span><h2 id="modal-title">{{ game.event.title }}</h2><p class="modal-story">{{ game.event.body }}</p><div class="event-choices"><button v-for="(choice, index) in game.event.choices" :key="choice.label" :disabled="!!choiceDisabled(game, choice)" @click="act(resolveEvent(game, index))"><span class="choice-index">0{{ index + 1 }}</span><span><strong>{{ choice.label }}</strong><small>{{ choiceDisabled(game, choice) ?? choice.description }}</small></span><GameIcon name="right" :size="17" /></button></div><p class="event-note"><GameIcon name="care" :size="13" />没有轻松的选择。系统会记住你的决定。</p><button class="text-button centered" @click="dialog = 'settings'">设置</button></template>

      <template v-else-if="dialog === 'followReward'">
        <button class="modal-close icon-button" aria-label="关闭关注奖励" @click="dialog = null"><GameIcon name="close" /></button>
        <div class="modal-emblem"><GameIcon name="gift" :size="30" /></div>
        <span class="eyebrow">感谢你的支持</span><h2 id="modal-title">关注 UP 主领取</h2>
        <p class="modal-story small">在 B 站页面点击 UP 主旁的「关注」，<br />完成后回到这里，检测关注状态即可领取。</p>
        <div class="follow-reward-grant"><GameIcon name="credits" :size="26" /><strong>+{{ FOLLOW_REWARD_CREDITS }}</strong><span>回响</span></div>
        <button class="primary-button full" :disabled="checkingFollowReward" :aria-busy="checkingFollowReward" @click="claimFollowReward"><GameIcon name="check" :size="18" />{{ checkingFollowReward ? '正在检测关注…' : '检测领取' }}</button>
        <small class="modal-footnote">本局仅可领取一次 · 已关注也可领取</small>
      </template>

      <template v-else-if="dialog === 'actions'">
        <button class="modal-close icon-button" aria-label="关闭行动选择" @click="dialog = null"><GameIcon name="close" /></button>
        <span class="eyebrow">DAILY ACTIONS</span><h2 id="modal-title">今日行动</h2>
        <div class="section-heading"><h3>选择行动</h3><span>剩余 {{ actionSummary }}</span></div>
        <p v-if="game.cheatMode" class="modal-story small">作弊模式：行动次数无限，搜寻、休息和治疗都不会消耗行动。</p>
        <p v-else class="modal-story small">基础每天 {{ BASE_DAILY_ACTIONS }} 点，每收留 {{ RESIDENTS_PER_ACTION }} 位幸存者增加 1 点，当天即可使用。</p>
        <div class="quick-actions">
          <button v-if="!cold" @click="openWork()"><GameIcon name="credits" />外出打工<small>查看地面岗位与工资</small></button>
          <button v-else @click="dialog = 'expedition'"><GameIcon name="compass" />地面探索<small>七张地图 · 自动 / 手动 · {{ game.cheatMode ? '不消耗行动' : '1 行动' }}</small></button>
          <button :disabled="!actions" @click="takeRest"><GameIcon name="moon" />休息<small>{{ game.cheatMode ? '不消耗行动' : '1 行动' }} · 健康 +5</small></button>
          <button :disabled="!actions || game.health === 100 || !game.resources.medicine" @click="act(heal(game))"><GameIcon name="medicine" />治疗<small>{{ game.cheatMode ? '不消耗行动' : '1 行动' }} · 1 药品 · 健康 +22</small></button>
        </div>
        <p v-if="!actions" class="modal-story small">今日行动已用完，结束这一天后恢复。</p>
      </template>

      <template v-else-if="dialog === 'work'">
        <SurfaceWork :game="game" :location-id="workLocationId" :paid-job="paidJob" @work="takeShift" @close="dialog = null" @shop="setTab('shop')" />
      </template>

      <template v-else-if="dialog === 'expedition'">
        <ExpeditionLobby :game="game" :location="searchLocationId" :report="searchReport" :mobile="mobile" :suspended="portraitBlocked" @update-location="searchLocationId = $event" @close="dialog = null" @auto="searchLocationId = $event; searchOutside()" @manual="startManualExpedition" @restart-plant="act(restartPowerPlant(game))" @buy="act(buyEquipment(game, $event))" />
      </template>

      <template v-else-if="dialog === 'raidReport' && completedRaid && raidSettlement">
        <div class="raid-settlement" :class="{ failed: completedRaid.outcome !== 'extracted' }">
          <div class="raid-settlement-emblem"><GameIcon :name="completedRaid.outcome === 'extracted' ? 'complete' : 'warning'" :size="29" /></div>
          <span class="eyebrow">EXTRACTION REPORT / {{ surfaceLocation(searchLocationId).name }}</span>
          <h2 id="modal-title">{{ completedRaid.outcome === 'extracted' ? (raidSettlement.fallenCompanion || raidSettlement.wheelbotDestroyed ? '你已完成撤离。' : '带着物资，平安归来。') : completedRaid.outcome === 'timeout' ? '时间耗尽，已紧急撤回基地。' : completedRaid.outcome === 'defeated' ? '重伤倒下，已紧急撤回基地。' : '探索中止，已撤回基地。' }}</h2>
          <p class="modal-story small">{{ completedRaid.outcome === 'extracted' ? '你回到了出发时的绿色信标，剩余携行装备已经归还仓库。' : completedRaid.outcome === 'timeout' ? `超过 ${completedRaid.elapsed / 60} 分钟仍未抵达撤离点，已紧急撤回避难所；携带的全部物品与背包物资已遗失，并扣除健康。` : '已紧急撤回避难所，不会导致游戏失败；携带的全部物品与背包物资已遗失，并扣除健康，请及时休整治疗。' }}</p>
          <div class="raid-settlement-stats"><div><span>探索用时</span><strong>{{ Math.floor(completedRaid.elapsed / 60) }}:{{ String(Math.floor(completedRaid.elapsed % 60)).padStart(2, '0') }}</strong></div><div><span>搜刮 / 击倒</span><strong>{{ completedRaid.searched + (completedRaid.corpsesLooted ?? 0) }} / {{ completedRaid.kills }}</strong></div><div><span>健康损失</span><strong class="danger">−{{ raidSettlement.healthLost }}</strong></div></div>
          <p v-if="raidSettlement.fallenCompanion" class="modal-story small danger">{{ raidSettlement.fallenCompanion }}在探索中阵亡，已离开避难所名单。</p>
          <p v-if="raidSettlement.wheelbotDestroyed" class="modal-story small danger">随行的轮足机器人在探索中损毁报废，未能带回，需重新购买。</p>
          <div class="raid-settlement-loot"><span v-for="(amount, id) in raidSettlement.stored.resources" :key="id">+{{ amount }} {{ lootName(id) }}</span><span v-for="(amount, id) in raidSettlement.stored.equipment" :key="id">+{{ amount }} {{ lootName(id) }}</span><span v-if="raidSettlement.stored.credits">+{{ raidSettlement.stored.credits }} 回响</span><span v-if="completedRaid.outcome !== 'extracted'" class="danger">携行物品与背包物资全部没收</span></div>
          <p v-if="raidSettlement.leftBehind" class="modal-story small danger">{{ completedRaid.outcome === 'extracted' ? `仓容不足，${raidSettlement.leftBehind} 件物品未能入库。` : `背包中搜刮的 ${raidSettlement.leftBehind} 件物资已全部没收。` }}</p>
          <PowerPlantProgress v-if="searchLocationId === 'powerPlant'" :game="game" @restart="act(restartPowerPlant(game))" />
          <button class="primary-button full" @click="dialog = null">返回避难所<GameIcon name="right" :size="17" /></button>
        </div>
      </template>

      <template v-else-if="discoveringPet && promptPet && promptPetDef">
        <div class="pet-discovery-hero" :style="{ '--pet-accent': promptPetDef.accent }">
          <div class="pet-discovery-portrait"><img :src="petPortrait(promptPet)" alt="" width="180" height="180" /></div>
          <div>
            <h2 id="modal-title">发现新伙伴！</h2>
            <div id="pet-discovery-summary">
              <p class="pet-discovery-name"><strong>{{ promptPet.name }}</strong><span>{{ promptPetDef.speciesName }}</span></p>
              <p class="pet-discovery-status"><GameIcon :name="promptFacilityDef ? 'paw' : 'check'" :size="15" />{{ promptFacilityDef ? '购置温室后可收养' : '已带回避难所' }}</p>
            </div>
          </div>
        </div>
        <template v-if="promptFacilityDef">
          <p id="pet-adoption-question" class="modal-story small">{{ promptPetDef.terrariumPrompt }}</p>
          <div class="terrarium-preview-card">
            <img v-if="previews[promptFacilityDef.id]" :src="previews[promptFacilityDef.id]" :alt="`${promptFacilityDef.name}实物预览`" />
            <span v-else class="preview-loading">{{ previewFailed ? '预览暂不可用' : '渲染中' }}</span>
            <div>
              <strong>{{ promptFacilityDef.name }}</strong>
              <p>{{ promptFacilityDef.description }}</p>
              <small>{{ promptFacilityDef.effect }}</small>
            </div>
          </div>
          <div class="expansion-costs" aria-label="温室购置费用">
            <div><span><GameIcon name="credits" :size="15" />回响</span><strong :class="{ danger: credits < promptFacilityCost.credits }">{{ promptFacilityCost.credits }}</strong><small>现有 {{ compactCount(credits) }}</small></div>
            <div><span><GameIcon name="materials" :size="15" />建材</span><strong :class="{ danger: materials < promptFacilityCost.materials }">{{ promptFacilityCost.materials }}</strong><small>现有 {{ compactCount(materials) }}</small></div>
            <div><span><GameIcon name="action" :size="15" />行动</span><strong>0</strong><small>自动摆放空地</small></div>
          </div>
          <div class="pet-adoption-choice" role="group" aria-labelledby="pet-adoption-question" aria-describedby="pet-adoption-note">
            <p id="pet-adoption-note" class="expansion-note" :class="{ danger: !!promptTerrariumIssue }">{{ promptTerrariumIssue || '摆好后可点击温室，移动或旋转位置。' }}</p>
            <div class="modal-actions">
              <button class="secondary-button" @click="dismissPetPrompt">暂不收养</button>
              <button class="primary-button" :disabled="!!promptTerrariumIssue" @click="confirmBuyTerrarium">购买温室并收养<GameIcon name="check" :size="17" /></button>
            </div>
          </div>
        </template>
        <div v-else class="modal-actions">
          <button class="primary-button full" @click="dismissPetPrompt">查看探索结算<GameIcon name="right" :size="17" /></button>
        </div>
      </template>

      <template v-else-if="isPanel">
        <div class="panel-head"><div><span class="eyebrow">ARK / {{ String(game.day).padStart(2, '0') }}</span><h2 id="modal-title">{{ currentTitle }}</h2></div><button class="icon-button" aria-label="关闭面板" @click="dialog = null"><GameIcon name="close" /></button></div>
        <div v-if="dialog !== 'shelter' || !cold" class="panel-meta"><span v-if="dialog === 'shop'"><GameIcon name="credits" :size="16" />{{ compactCount(credits) }} 回响<span v-if="cold"> · 灾后价格 ×1.5</span></span><span v-else-if="dialog === 'stock'">仓储 {{ stockUsed }} / {{ stockCap }}</span><span v-else-if="dialog === 'people'">床位 {{ people }} / {{ capacity(game) }} · 已帮助 {{ game.rescued }} 人</span><span v-else-if="dialog === 'shelter'">距离灾变还有 {{ 8 - game.day }} 天</span><span v-else>第 {{ game.day }} 天</span></div>

        <template v-if="dialog === 'shelter'">
          <div class="shelter-status">
            <section class="condition-section">
              <div class="temperature-row"><GameIcon name="temperature" :size="28" /><div><span>室内温度</span><strong :class="{ danger: inside < 8 }">{{ inside }}<small>°C</small></strong></div><span class="level-tag">{{ game.floorHeating ? '全屋地暖' : `保温 Lv.${game.insulation}` }}</span></div>
              <p v-if="cold && power.heating.required && power.heating.ratio < 1" class="modal-story small danger">供暖燃料还缺 {{ power.heating.required - power.heating.fuel }} 份，当前保留约 {{ Math.round(power.heating.ratio * 100) }}% 热量。可到商店补充燃料。</p>
              <div class="vital-row"><div><GameIcon name="health" :size="16" /><span>健康</span><strong>{{ game.health }}<small> / 100</small></strong></div><div class="meter"><i :class="{ low: game.health < 35 }" :style="{ width: `${game.health}%` }"></i></div></div>
              <div class="bed-occupancy" aria-label="床位使用情况"><span><GameIcon name="bed" :size="16" />床位</span><strong>{{ people }}<small> / {{ capacity(game) }} 已入住</small></strong></div>
              <div class="bed-occupancy" aria-label="库存容量使用情况"><span><GameIcon name="stock" :size="16" />库存容量</span><strong :class="{ danger: stockUsed >= stockCap }">{{ stockUsed }}<small> / {{ stockCap }} 已占用</small></strong></div>
            </section>
            <section class="power-summary" aria-label="供电状态">
              <div class="power-heading"><strong>{{ power.gridSource ? POWER_REASON[power.gridSource] : '独立发电' }}</strong><span :class="{ danger: power.used < power.demand }">{{ power.used }} / {{ power.demand }}W 已供电</span></div>
              <div class="meter"><i :class="{ low: power.used < power.demand }" :style="{ width: `${power.demand ? power.used / power.demand * 100 : 100}%` }"></i></div>
            </section>
            <button class="text-button" @click="openMilestones">家具解锁进度<GameIcon name="chevron" :size="15" /></button>
            <button v-if="game.lastReport" class="secondary-button full" @click="dialog = 'report'">昨日结算<GameIcon name="chevron" :size="15" /></button>
          </div>
        </template>
        <template v-if="dialog === 'shop'">
          <div class="shop-storage"><span>仓储 {{ stockUsed }} / {{ stockCap }}</span><button class="text-button" @click="setTab('stock')">去仓库出售<GameIcon name="arrow" :size="14" /></button></div>
          <div class="shop-tabs" role="tablist" aria-label="商品分类" @keydown="navigateTabs">
            <button v-for="tab in shopTabs" :id="`shop-tab-${tab.id}`" :key="tab.id" type="button" role="tab"
              :aria-selected="shopTab === tab.id" :aria-controls="`shop-panel-${tab.id}`" :tabindex="shopTab === tab.id ? 0 : -1"
              @click="shopTab = tab.id">
              <GameIcon :name="tab.icon" :size="16" />{{ tab.label }}
            </button>
          </div>
          <section id="shop-panel-supplies" role="tabpanel" aria-labelledby="shop-tab-supplies" tabindex="0" :hidden="shopTab !== 'supplies'">
            <p class="shop-category-note">每份物资占 1 仓容</p>
            <div class="shop-grid">
              <article v-for="r in RESOURCE_DEFS" :key="r.id" class="shop-card">
                <div class="shop-card-top"><span class="shop-item-icon" :style="{ color: r.color }"><GameIcon :name="r.icon" :size="29" /></span><span class="pack-label">×{{ r.pack }}</span></div>
                <h3>{{ r.name }}</h3><p>库存 {{ compactCount(availableResource(game, r.id)) }} {{ r.unit }}</p>
                <button class="buy-button"
                  :aria-label="game.cheatMode && r.id === 'materials' ? '建材无限供应' : `购买${r.name} ×${r.pack}，${itemPrice(game, r.price)} 回响`"
                  :disabled="credits < itemPrice(game, r.price) || stockUsed + r.pack > stockCap || !!game.gameOver || (game.cheatMode && r.id === 'materials')"
                  @click="act(buyResource(game, r.id))">
                  <template v-if="game.cheatMode && r.id === 'materials'">无限供应</template>
                  <template v-else><GameIcon name="credits" :size="14" />{{ itemPrice(game, r.price) }}<GameIcon name="plus" :size="15" /></template>
                </button>
              </article>
            </div>
          </section>
          <section id="shop-panel-equipment" role="tabpanel" aria-labelledby="shop-tab-equipment" tabindex="0" :hidden="shopTab !== 'equipment'">
            <p class="shop-category-note">每件装备占 1 仓容。每种武器与战术机械最多持有 1 件。霰弹枪、手枪与步枪使用各自专用弹夹，按夹采购，手动探索最多携带 {{ MAX_CARRIED_MAGAZINES }} 夹；消防斧、侦察无人机与轮足机器人可随行支援。</p>
            <div class="shop-grid">
              <article v-for="item in EQUIPMENT_DEFS" :key="item.id" class="shop-card equipment-card">
                <div class="shop-card-top"><span class="shop-item-icon" :style="{ color: item.color }"><GameIcon :name="item.icon" :size="29" /></span><span class="pack-label">×{{ item.pack }}</span></div>
                <h3>{{ item.name }}</h3><p class="equipment-description">{{ item.description }}</p><p>库存 {{ game.equipment[item.id] }} {{ item.unit }}</p>
                <EquipmentBuyButton :game="game" :item-id="item.id" @buy="act(buyEquipment(game, $event))" />
              </article>
            </div>
          </section>
        </template>

              <div v-if="dialog === 'stock'" class="inventory-content">
                <div class="stock-summary"><span class="overline">STORAGE</span><strong>{{ stockUsed }}<small>/ {{ stockCap }}</small></strong><div class="meter"><i :style="{ width: `${Math.min(100, stockUsed / stockCap * 100)}%` }"></i></div><p>{{ game.cheatMode ? '建材无限供应，不占仓容。其余物资与外出装备照常存放，储藏架可增加仓容。' : '物资与外出装备共用仓容。储藏架增加容量，超出容量的搜寻和生产所得将无法入库。' }}可出售物资和装备，腾出仓位并获得回响。</p><button class="text-button" @click="setTab('build')">扩建仓储<GameIcon name="arrow" :size="14" /></button></div>
                <div class="inventory-table">
                  <div v-for="r in RESOURCE_DEFS" :key="r.id" class="inventory-resource"><GameIcon :name="r.icon" :size="16" /><span>{{ r.name }}</span><strong>{{ compactCount(availableResource(game, r.id)) }} {{ r.unit }}</strong><small>{{ r.id === 'food' ? `约 ${Math.floor(game.resources.food / dailyFood(game))} 天储备` : r.id === 'water' ? `约 ${Math.floor(game.resources.water / dailyWater(game))} 天储备` : r.id === 'fuel' ? cold && fuelNeed(game) ? `约 ${Math.floor(game.resources.fuel / fuelNeed(game))} 天供暖与发电` : '供暖与发电储备' : r.id === 'materials' ? '用于建造和维修' : '主动治疗，单次恢复 22 健康' }}</small><button class="secondary-button inventory-recycle" :aria-label="`出售${r.name}`" :disabled="game.resources[r.id] < 1 || (game.cheatMode && r.id === 'materials')" @click="openResourceRecycling(r.id)">出售</button></div>
                  <div v-for="item in EQUIPMENT_DEFS" :key="item.id" class="inventory-resource"><GameIcon :name="item.icon" :size="16" /><span>{{ item.name }}</span><strong>{{ game.equipment[item.id] }} {{ item.unit }}</strong><small>{{ item.description }}</small><button class="secondary-button inventory-recycle" :aria-label="`出售${item.name}`" :disabled="game.equipment[item.id] < 1" @click="openResourceRecycling(item.id)">出售</button></div>
                </div>
              </div>

        <div v-if="dialog === 'people'" class="people-grid"><article v-for="p in residents" :key="p.id" class="person-card">
          <div class="person-avatar"><img v-if="portraits[p.id]" :src="portraits[p.id]" :alt="`${p.name}的人物模型`" /><span v-else>{{ p.name.slice(-1) }}</span></div>
          <div class="person-copy"><h3>{{ p.name }}</h3><span class="person-role">{{ p.role }}</span></div>
          <p v-if="p.effect" class="person-effect">{{ p.effect }}</p>
        </article></div>
        <p v-if="dialog === 'people'" class="people-note">已收留 {{ game.survivors.length }} 位幸存者，{{ game.cheatMode ? '作弊模式下行动次数无限' : `每满 ${RESIDENTS_PER_ACTION} 人每日行动 +1，当前每天 ${actionLimit} 次` }}。<template v-if="game.survivors.length">同职业加成按人数叠加；上限为该职业全体居民的合计加成。</template></p>
        <section v-if="dialog === 'people'" class="shelter-pets-section" aria-label="避难所小动物">
          <div class="section-heading"><h3>避难所小动物</h3><span>已收养 {{ game.pets.length }} 只</span></div>
          <div v-if="game.pets.length" class="pet-roster-grid">
            <article v-for="pet in game.pets" :key="pet.id" class="pet-roster-card">
              <div class="pet-roster-head">
                <img class="pet-roster-portrait" :src="petPortrait(pet)" :alt="`${PET_DEFS[pet.species].speciesName}「${pet.name}」的模型预览`" :style="{ '--pet-accent': PET_DEFS[pet.species].accent }" width="76" height="76" />
                <div>
                  <strong>{{ pet.name }}</strong>
                  <small>{{ PET_DEFS[pet.species].speciesName }} · 亲密度 {{ pet.bond }}</small>
                </div>
              </div>
              <p class="pet-roster-status" :class="{ active: petFacilityStatus(game, pet, power).active }">{{ petFacilityStatus(game, pet, power).label }}</p>
              <div class="pet-roster-actions">
                <button class="secondary-button" @click="focusAndInspectPet(pet.id)">查看互动</button>
              </div>
            </article>
          </div>
          <p v-else class="people-note">寒潮后自动探索或手动撤离成功时，有机会发现小动物。蛇、壁虎、刺猬和仓鼠需要对应的温室才能收养。</p>
        </section>

              <div v-if="dialog === 'journal'" class="journal-list"><article v-for="entry in game.logs" :key="entry.id" :class="entry.type"><span>DAY {{ String(entry.day).padStart(2, '0') }}</span><i></i><p>{{ entry.text }}</p></article></div>
      </template>

      <template v-else-if="dialog === 'milestones'">
        <button class="modal-close icon-button" aria-label="关闭解锁进度" @click="dialog = null"><GameIcon name="close" /></button>
        <span class="eyebrow">A HOME WORTH STAYING FOR</span><h2 id="modal-title">把日子过成生活。</h2>
        <p class="modal-story">{{ game.cheatMode ? '作弊模式已解锁全部家具，建造、扩建和保温升级均免费，行动次数无限。' : '从一局棋到一场电影，每熬过几天寒潮，给家添一点期待。按完整存活的寒潮天数解锁，备灾期不计入；解锁后可在建造目录购买家具或安装全屋升级。' }}</p>
        <div class="unlock-progress"><div><span>{{ game.cheatMode ? '作弊模式 · 全部解锁' : `已坚持 ${completedWinterDays} 天寒潮` }}</span><strong>{{ unlockedFurnitureCount }} / {{ BUILDINGS.length + 1 }} <small>种已解锁</small></strong></div><div class="meter"><i :style="{ width: `${game.cheatMode ? 100 : Math.min(100, completedWinterDays / FINAL_UNLOCK_DAY * 100)}%` }"></i></div><p>{{ game.cheatMode ? milestoneHint : nextMilestone ? `下一站：${milestoneHint}` : '全部生存奖励已解锁。' }}</p></div>
        <div class="milestone-list">
          <article v-for="milestone in FURNITURE_MILESTONES" :key="milestone.day" class="milestone" :class="{ reached: game.cheatMode || completedWinterDays >= milestone.day, next: nextMilestone?.day === milestone.day }">
            <div class="milestone-heading"><strong>第 {{ milestone.day }} 天</strong><span>{{ game.cheatMode || completedWinterDays >= milestone.day ? '已解锁' : `还需 ${milestone.day - completedWinterDays} 天` }}</span></div>
            <button v-for="b in milestone.items" :key="b.id" class="milestone-item" :aria-label="`在建造目录查看${b.name}`" @click="showFurniture(b.id)">
              <img v-if="previews[b.id]" :src="previews[b.id]" alt="" /><span v-else class="milestone-image-placeholder">渲染中</span>
              <span class="milestone-copy"><strong>{{ b.name }}</strong><span>{{ b.description }}</span><small>{{ b.effect }} · {{ game.cheatMode ? '免费建造' : `${b.price} 回响 / ${b.materials} 建材` }}</small></span><GameIcon name="chevron" :size="15" />
            </button>
          </article>
        </div>
        <p v-if="previewFailed" class="preview-error">家具预览未能加载。<button @click="loadPreviews">重试</button></p>
      </template>

      <ResourceRecycling v-else-if="dialog === 'resourceRecycle' && recyclingResource" :game="game" :resource="recyclingResource" @cancel="dialog = 'stock'" @confirm="confirmResourceRecycling" />

      <template v-else-if="dialog === 'recycle' && inspectDef">
        <button class="modal-close icon-button" aria-label="取消回收" @click="dialog = null"><GameIcon name="close" /></button>
        <h2 id="modal-title">回收{{ inspectDef.name }}？</h2>
        <p class="modal-story small">返还购入回响和建材的 50%，不足整数的部分舍去。不消耗行动。</p>
        <div class="advance-summary"><div><span>返还回响</span><strong>+{{ refund.credits }}</strong></div><div><span>返还建材</span><strong>+{{ refund.materials }}</strong></div></div>
        <p v-if="recycleIssue" class="danger">{{ recycleIssue }}</p>
        <div class="modal-actions"><button class="secondary-button" @click="dialog = null">保留家具</button><button class="primary-button" :disabled="!!recycleIssue" @click="confirmRecycling">确认回收</button></div>
      </template>

      <template v-else-if="dialog === 'removeWall'">
        <button class="modal-close icon-button" aria-label="关闭打通隔墙确认" @click="dialog = null"><GameIcon name="close" /></button>
        <h2 id="modal-title">打通这面隔墙？</h2>
        <p v-if="wallTarget" class="modal-story small">{{ roomName(wallTarget.room, game.floors) }} ↔ {{ roomName(neighbor(wallTarget.room, wallTarget.side), game.floors) }}</p>
        <p id="wall-removal-note" class="modal-story small">隔墙将永久拆除。原门口可以摆放家具，家具也可以跨过原来的墙线。</p>
        <p v-if="wallRemoval?.message" class="modal-story small danger" role="alert">{{ wallRemoval.message }}</p>
        <div class="modal-actions">
          <button class="secondary-button" @click="dialog = null">取消</button>
          <button v-if="wallRemoval?.blocker" class="primary-button" @click="moveWallBlocker">移开壁挂家具</button>
          <button v-else class="primary-button" :disabled="!wallRemoval || !!wallRemoval.message" aria-describedby="wall-removal-note" @click="confirmWallRemoval">确认打通</button>
        </div>
      </template>

      <template v-else-if="dialog === 'expand'">
        <button class="modal-close icon-button" aria-label="关闭挖掘确认" @click="dialog = null"><GameIcon name="close" /></button>
        <h2 id="modal-title">确认挖掘新房间？</h2>
        <p class="modal-story small">在{{ game.floors > 1 ? `地下${floorOf(expansionTarget ?? undefined)}层` : '' }}相邻地块下新增 {{ GRID_WIDTH * GRID_DEPTH }}㎡ 地下空间，与现有房间连通。原有房间、家具和人物位置保持不变。</p>
        <div class="expansion-costs" aria-label="扩建消耗">
          <div v-for="cost in expansionCosts" :key="cost.name">
            <span><GameIcon :name="cost.icon" :size="15" />{{ cost.name }}</span>
            <strong :class="{ danger: cost.available < cost.amount }">{{ cost.amount }}</strong>
            <small>现有 {{ compactCount(cost.available) }}</small>
          </div>
        </div>
        <p id="expansion-note" class="expansion-note" :class="{ danger: expansionIssue }">{{ expansionIssue || (game.floorHeating ? '全屋地暖将自动覆盖新房间。' : '新挖房间会增加暖炉的供暖消耗。') }}</p>
        <div class="modal-actions"><button class="secondary-button" @click="dialog = null">取消</button><button v-if="expansionDoors?.blocker" class="primary-button" @click="moveExpansionBlocker">移开挡门家具</button><button v-else class="primary-button" :disabled="!!expansionIssue" aria-describedby="expansion-note" @click="confirmExpansion">确认挖掘<GameIcon name="plus" :size="17" /></button></div>
      </template>

      <template v-else-if="dialog === 'digFloor'">
        <button class="modal-close icon-button" aria-label="关闭向下挖掘确认" @click="dialog = null"><GameIcon name="close" /></button>
        <h2 id="modal-title">{{ atDigFloorLimit ? '已达挖掘上限' : `确认挖掘地下${game.floors + 1}层？` }}</h2>
        <template v-if="!atDigFloorLimit">
          <p class="modal-story small">开辟地下{{ game.floors + 1 }}层将新增 {{ GRID_WIDTH * GRID_DEPTH }}㎡ 空间。最多可挖到地下{{ MAX_BASEMENT_FLOORS }}层。</p>
          <div class="expansion-costs" aria-label="向下挖掘消耗">
            <div v-for="cost in digFloorCosts" :key="cost.name">
              <span><GameIcon :name="cost.icon" :size="15" />{{ cost.name }}</span>
              <strong :class="{ danger: cost.available < cost.amount }">{{ cost.amount }}</strong>
              <small>现有 {{ compactCount(cost.available) }}</small>
            </div>
          </div>
        </template>
        <p id="dig-floor-note" class="expansion-note" :class="{ danger: digFloorIssue }">{{ digFloorIssue || (game.floorHeating ? '全屋地暖将自动覆盖新楼层，开辟后可继续横向扩建与建造。' : '新楼层初始含 1 间主室，可继续横向扩建与建造，并会增加暖炉供暖消耗。') }}</p>
        <div class="modal-actions"><button class="secondary-button" @click="dialog = null">取消</button><button class="primary-button" :disabled="!!digFloorIssue" aria-describedby="dig-floor-note" @click="confirmDigFloor">确认挖掘<GameIcon name="dig" :size="17" /></button></div>
      </template>

      <template v-else-if="dialog === 'advance'">
        <button class="modal-close icon-button" aria-label="取消结束一天" @click="dialog = null"><GameIcon name="close" /></button>
        <div class="modal-emblem"><GameIcon name="moon" :size="30" /></div><span class="eyebrow">END OF DAY {{ String(game.day).padStart(2, '0') }}</span>
        <h2 id="modal-title">{{ game.day === 7 ? '最后一晚的灯光。' : '今天，就到这里。' }}</h2>
        <p class="modal-story">{{ game.day === 7 ? '确认准备好了吗？今夜市政电网将中断。在重启发电厂之前，灯、净水器与种植箱需要蒸汽发电机和燃料。' : cold ? '按当前供电分配生产物资，再结算供暖与发电燃料。功率或燃料不足的电器不会生产。' : '你会回到床上，暂时睡一个安稳的觉。明天，距离那个日子又近了一点。' }}</p>
        <div class="advance-summary">
          <div><span>剩余行动</span><strong>{{ actionSummary }} <small>{{ game.cheatMode ? '作弊模式 · 行动次数无限' : '未使用的行动不保留' }}</small></strong></div>
          <div><span>{{ cold ? '每日需求' : '明日补助' }}</span><strong>{{ nextConsumption }}</strong></div>
          <div v-if="dayForecast.missingFood || dayForecast.missingWater"><span>生产后仍缺</span><strong class="danger">食物 {{ dayForecast.missingFood }} · 饮水 {{ dayForecast.missingWater }}</strong></div>
          <div><span>预计健康</span><strong :class="{ danger: dayForecast.report.health < 0 }">{{ game.health }} → {{ dayForecast.health }}<small>健康 {{ signedChange(dayForecast.report.health) }}</small></strong></div>
          <div><span>房间照明</span><strong :class="{ danger: power.darkRooms.length > 0 }">{{ power.darkRooms.length ? `${power.darkRooms.length} 间未照明` : '所有房间均有照明' }}</strong></div>
          <div v-if="cold"><span>供电分配</span><strong>{{ power.used }} / {{ power.demand }}W · 发电消耗 {{ power.fuel }} 燃料</strong></div>
          <div v-if="cold"><span>当前室温</span><strong :class="{ danger: inside < 8 }">{{ inside }}°C {{ inside < 8 ? '· 低温会损失健康' : '· 适宜居住' }}</strong></div>
          <div v-if="cold && power.heating.required"><span>供暖热量</span><strong :class="{ danger: power.heating.ratio < 1 }">约 {{ Math.round(power.heating.ratio * 100) }}% · 燃料 {{ power.heating.fuel }} / {{ power.heating.required }}<small v-if="power.heating.ratio < 1">供暖还缺 {{ power.heating.required - power.heating.fuel }} 燃料，可到商店补充</small></strong></div>
        </div>
        <p v-if="dayForecast.gameOver" class="modal-story small danger" role="alert">按当前安排将无法熬过今晚。请先补充物资、改善供暖，或休息、治疗后再结束这一天。</p>
        <p v-else-if="dayForecast.missingFood || dayForecast.missingWater || (power.heating.required && power.heating.ratio < 1)" class="modal-story small">补给不足会持续损失健康。可以返回商店补充食物、饮水或燃料，再查看预计状态。</p>
        <div class="modal-actions"><button class="secondary-button" @click="dialog = null">再准备一下</button><button class="primary-button" @click="advance">{{ dayForecast.gameOver ? '仍然结束这一天' : game.day === 7 ? '迎接寒潮' : '进入下一天' }}<GameIcon name="right" :size="17" /></button></div>
      </template>


      <template v-else-if="dialog === 'restart'"><span class="eyebrow">A NEW BEGINNING</span><h2 id="modal-title">再次回到七天前？</h2><p class="modal-story">重新开始将覆盖当前进度，回到灾变前七天。</p><div class="modal-actions"><button class="secondary-button" @click="dialog = 'settings'">保留当前进度</button><button class="primary-button" @click="restartGame">确认重新开始</button></div></template>

      <template v-else-if="dialog === 'report' && game.lastReport"><button class="modal-close icon-button" aria-label="关闭结算" @click="dialog = null"><GameIcon name="close" /></button><span class="eyebrow">DAILY REPORT / DAY {{ game.lastReport.day }}</span><h2 id="modal-title">又守住了一天。</h2><div class="report-grid"><div><span>室温</span><strong>{{ game.lastReport.temperature }}°C</strong></div><div><span>存续 / 备灾补助</span><strong>+{{ game.lastReport.income }}</strong></div><div><span>口粮 / 饮水 / 燃料</span><strong>−{{ game.lastReport.food }} / −{{ game.lastReport.water }} / −{{ game.lastReport.fuel }}</strong></div><div><span>健康变化</span><strong>{{ signedChange(game.lastReport.health) }}</strong></div></div><div v-if="game.lastReport.production.length" class="production-report"><p v-for="p in game.lastReport.production" :key="p"><GameIcon name="leaf" :size="15" />{{ p }}</p></div><button class="primary-button full" @click="dialog = null">继续生活<GameIcon name="right" :size="17" /></button></template>
    </section></div></Transition>
  </div>
  <section v-if="portraitBlocked" class="landscape-gate" role="dialog" aria-modal="true" aria-labelledby="rotate-title">
    <div class="rotate-symbol" aria-hidden="true"><Smartphone :size="66" :stroke-width="1.3" /><RotateCw :size="26" /></div>
    <h1 id="rotate-title">请横屏游玩</h1>
    <p>{{ activeRaid ? '探索已暂停，切回横屏后继续。' : '极寒末世模拟器需要横向显示。' }}</p>
    <button class="primary-button" :disabled="switching" @click="rotate"><RotateCw :size="18" />{{ switching ? '正在切换…' : '切换横屏' }}</button>
    <small role="status">{{ manual ? '若未能切换，请关闭竖屏锁定，横放设备后重试。' : '也可以直接将设备横放' }}</small>
  </section>
</template>
