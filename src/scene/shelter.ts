import * as Model from './model'
import { mergeGeometries } from './model/geometry'
import { FogMode, ShadowResolution, ShadowType } from '@galacean/engine-core'
import { createViewport } from './galacean/viewport'
import { OrthoView, PanControls, Picker, type DragMode } from './view'
import { createMapMarkers } from './mapMarkers'
import { BUILDINGS, GRID_DEPTH, GRID_WIDTH } from '../game/catalog'
import { canPlace, expansionCost, footprint, indoorTemp, isWinter } from '../game/engine'
import { powerStatus } from '../game/power'
import type { Building, BuildingKind, Direction, FurnitureRotation, GameState, Position, Room } from '../game/types'
import { rotationState } from '../game/rotation'
import { GRAPHICS_PRESETS, type GraphicsQuality } from '../game/settings'
import { isPhoneDevice } from '../platform/toy'
import { disposeGroup, disposeSharedMaterials } from './models'
import { Aquarium } from './aquarium'
import { createResidents } from './residents'
import { pickResidentLine } from '../game/residentDialogue'
import { createShelterPets } from './pets'
import { PET_DEFS } from '../game/pets'

import { buildHouseSteps, buildFloorGrid } from './house'
import { outerWallVisible } from './cabin'
import { buildingsOnFloor, floorOf, hasRoom, neighbor, OFFSETS, removedWallsOnFloor, roomAt, roomsOnFloor, withFloor } from '../game/layout'
import type { RoomDecorationSelection } from '../game/roomFinishes'
import { weatherForDay, type Weather } from '../game/weather'
import { PointerGesture } from './pointerGesture'
import { TouchPlacement, type PlacementPhase } from './touchPlacement'
import { createPlacementPreview } from './placementPreview'
import { FurnitureModels } from './furnitureModels'
import { hitExpansionMarker } from './expansionHit'
import { buildLandscape, createLandscape, WORLD_CENTER, WORLD_DIAGONAL, type SceneLayer } from './landscape'
import { TiltShift } from './tiltShift'
import { createBlizzard } from './blizzard'
import { createLightPools } from './lightPools'
import { createFurnitureHighlight } from './furnitureHighlight'
import { afterPaint, buildInSlices, finishBuild, throwIfAborted } from './loading'
import type { ScreenRect } from '../ui/furnitureActions'
import type { SurfaceLocationId, SurfaceRegionAction, SurfaceRegionMarker } from '../game/extraction'
import { SURFACE_Y } from './community'

const PET_FOCUS_DURATION = .36
const PET_FOCUS_VIEW_SIZE = 3.2
const RESIDENT_SPEECH_MS = 4000

export interface ResidentSpeech { name: string; line: string; x: number; y: number }

export function surfacePrecipitation(layer: SceneLayer, communityWinter: boolean, winter: boolean, weather: Weather): 'blizzard' | 'typhoon' | null {
  if (layer !== 'surface' || !communityWinter) return null
  if (weather === 'typhoon') return 'typhoon'
  if (weather === 'blizzard' || !winter) return 'blizzard'
  return null
}

/** Match the lit soil top face in each atmosphere so the underground void blends into the earth. */
export function sceneBackdrop(layer: SceneLayer, winter: boolean, weather: Weather) {
  const storm = weather === 'blizzard' || weather === 'typhoon'
  if (layer === 'basement') return winter ? (storm ? '#0e0b0a' : '#141110') : '#26190f'
  return winter ? (weather === 'blizzard' ? '#24374a' : storm ? '#1b2b3a' : '#2e4457') : '#b8ddf0'
}

interface Callbacks {
  hover: (position: Position | null, valid: boolean) => void
  place: (position: Position) => void
  playerMove: (position: Position) => void
  inspect: (uid: string | null) => void
  inspectPet?: (petId: string | null) => void
  furnitureAnchor?: (anchor: ScreenRect | null) => void
  petAnchor?: (anchor: ScreenRect | null) => void
  residentSpeech?: (speech: ResidentSpeech | null) => void
  placementPhase?: (phase: PlacementPhase) => void
  expand: (room: Room) => void
  selectDecorationTarget?: (room: Room, side?: Direction) => void
  regions: () => SurfaceRegionAction[]
  selectRegion: (id: SurfaceLocationId) => void
  regionMarkers?: (markers: SurfaceRegionMarker[]) => void
  error: (message: string) => void
  recovering?: (lost: boolean) => void
  progress?: (message: string) => void
}

export async function createShelter(container: HTMLElement, state: GameState, callbacks: Callbacks, initialQuality: GraphicsQuality = 'high', signal?: AbortSignal, initialFloor = 1) {
  let disposed = false
  let suspended = false
  const cleanup: (() => void)[] = []
  function dispose() {
    if (disposed) return
    disposed = true
    for (const release of cleanup.reverse()) release()
  }
  try {
    throwIfAborted(signal)
    const phoneDevice = isPhoneDevice()
    let quality = initialQuality
    let qualitySettings = GRAPHICS_PRESETS[quality]
    let current = state
    let power = powerStatus(state)
    const runningRotors: Model.Node[] = []
    const aquariums: Aquarium[] = []
    let selection: { kind: BuildingKind; rotation: FurnitureRotation; movingUid?: string } | null = null
    let decoration: RoomDecorationSelection | null = null
    let showGrid = false
    let winter = isWinter(state)
    let weather = weatherForDay(state.day)
    let sceneLayer: SceneLayer = 'basement'
    let activeFloor = Math.max(1, Math.min(state.floors, Math.floor(initialFloor)))
    let communityWinter = winter
    const displayWinter = () => sceneLayer === 'surface' ? communityWinter : winter
    const displayPrecipitation = () => surfacePrecipitation(sceneLayer, communityWinter, winter, weather)
    const displayWeather = (): Weather => {
      if (sceneLayer === 'surface') return displayPrecipitation() ?? (communityWinter ? 'overcast' : 'sunny')
      return weather
    }
    const syncPrecipitation = () => {
      const precip = displayPrecipitation()
      blizzard.root.visible = precip === 'blizzard'
      rain.visible = precip === 'typhoon'
    }
    let hoverTile: Position | null = null
    const placement = new TouchPlacement()
    let reportedPhase: PlacementPhase = 'none'
    let hoveredUid: string | null = null
    let selectedUid: string | null = null
    let hoveredPetId: string | null = null
    let hoveredResidentId: string | null = null
    let selectedPetId: string | null = null
    let lastPetAnchor = ''
    const petBounds = new Model.Bounds()
    callbacks.progress?.('正在准备 WebGL 2 画面…')
    const renderer = await createViewport()
    cleanup.push(() => renderer.dispose())
    throwIfAborted(signal)
    const scene = renderer.root
    const canvas = renderer.canvas
    const overlayScene = new Model.Group()
    const markers = createMapMarkers(container)
    cleanup.push(() => {
      markers.dispose()
      disposeGroup(overlayScene, true)
      disposeGroup(scene, true)
      disposeSharedMaterials()
    })
    const camera = new OrthoView(-30, 30, 24, -24, .1, 260)
    function framing() {
      const width = container.clientWidth, height = Math.max(1, container.clientHeight), aspect = width / height
      if (width < height) return { mode: 'portrait', target: new Model.Vector3(0, 0, -6), height: 34 / aspect }
      if (height <= 500 && width <= 1000) return { mode: 'compact', target: new Model.Vector3(12, 0, -6), height: 26 }
      return { mode: 'wide', target: WORLD_CENTER.clone(), height: Math.max(48, 62 / aspect) }
    }
    let cameraMode = framing().mode
    const defaultTarget = framing().target
    const defaultCamera = new Model.Vector3(46, Math.sqrt(46 * 46 * 2), 46)
    camera.position.copyFrom(defaultCamera).add(defaultTarget)
    camera.lookAt(defaultTarget)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, qualitySettings.maxPixelRatio))
    const tiltShift = new TiltShift(renderer.engine)
    cleanup.push(() => tiltShift.destroy())
    const applyQuality = () => {
      renderer.scene.castShadows = qualitySettings.shadows
      renderer.camera.enablePostProcess = tiltShift.isActive = qualitySettings.tiltShift
      renderer.camera.msaaSamples = qualitySettings.shadows ? 2 : 1
    }
    applyQuality()
    renderer.engine.on('devicelost', () => callbacks.recovering?.(true))
    renderer.engine.on('devicerestored', () => { if (!disposed) callbacks.recovering?.(false) })
    canvas.setAttribute('aria-label', '避难所三维场景。点击人物可查看对白，点击家具可管理，点击小动物可拉近镜头并互动。拖动平移，右键拖动或双指旋转视角，滚轮或双指缩放。触屏建造时轻点地板试摆，拖动家具调整，点确认放置。鼠标点击地面放置。')
    canvas.setAttribute('role', 'img')
    container.prepend(canvas)
    const controls = new PanControls(camera, canvas)
    cleanup.push(() => controls.dispose())
    function updateOverview() {
      const width = (camera.right - camera.left) / camera.zoom, height = (camera.top - camera.bottom) / camera.zoom
      container.classList.toggle('map-overview', width >= WORLD_DIAGONAL * .9 && height >= WORLD_DIAGONAL * Math.SQRT1_2 * .9)
    }
    controls.addEventListener('change', updateOverview)
    cleanup.push(() => controls.removeEventListener('change', updateOverview))
    let regionRevision = -1
    let lastRegions: SurfaceRegionAction[] | undefined
    const noRegions: SurfaceRegionAction[] = []
    function updateRegionMarkers() {
      const regions = sceneLayer === 'surface' ? callbacks.regions() : noRegions
      if (regions === lastRegions && (!regions.length || regionRevision === camera.revision)) return
      lastRegions = regions
      regionRevision = camera.revision
      const width = container.clientWidth, height = container.clientHeight
      const markers = regions.map(region => {
        const { world } = region.location
        const projected = camera.project(new Model.Vector3(world.x, SURFACE_Y + world.labelHeight, world.z))
        const x = (projected.x + 1) * width / 2, y = (1 - projected.y) * height / 2
        return { ...region, x, y, visible: Math.abs(projected.z) <= 1 && x > 35 && x < width - 35 && y > 80 && y < height - 65 }
      })
      callbacks.regionMarkers?.(markers)
    }
    controls.target.copyFrom(defaultTarget)
    // Apply the same cabin framing as the home button before the first rendered frame.
    let focusedRoom: Room | null = { x: 0, z: 0 }
    let communityFocused = false
    let petFocus: { startTarget: Model.Vector3; target: Model.Vector3; offset: Model.Vector3; startZoom: number; elapsed: number } | null = null
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const clearCameraFocus = () => { focusedRoom = null; communityFocused = false; petFocus = null }
    controls.addEventListener('start', clearCameraFocus)
    cleanup.push(() => controls.removeEventListener('start', clearCameraFocus))

    function focusRoom(room: Room) {
      clearCameraFocus()
      const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight)
      const aspect = width / height, compact = framing().mode === 'compact'
      const viewHeight = compact ? 22 : Math.max(20, 16 / aspect)
      const target = new Model.Vector3(room.x * GRID_WIDTH, .7, room.z * GRID_DEPTH)
      if (compact) {
        // Keep the cabin below the top HUD and left of the landscape controls.
        target.addScaledVector(new Model.Vector3(Math.SQRT1_2, 0, -Math.SQRT1_2), viewHeight * aspect * .24)
        target.addScaledVector(new Model.Vector3(-.5, Math.SQRT1_2, -.5), -viewHeight * .04)
      }
      // Clear any remaining pan or rotation inertia before applying the cabin framing.
      const damping = controls.enableDamping
      controls.enableDamping = false
      controls.clearInertia()
      controls.update()
      controls.target.copyFrom(target)
      camera.position.copyFrom(defaultCamera).add(target)
      camera.zoom = Model.clamp((camera.top - camera.bottom) / viewHeight, controls.minZoom, controls.maxZoom)
      camera.updateProjectionMatrix()
      controls.update()
      controls.enableDamping = damping
      focusedRoom = room
    }

    function focusCommunity() {
      clearCameraFocus()
      const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight)
      const aspect = width / height, compact = framing().mode === 'compact'
      const viewHeight = compact ? 66 : Math.max(88, 96 / aspect)
      const target = WORLD_CENTER.clone()
      const shift = aspect >= 1 ? 3.2 : 1.5
      target.set(target.x - shift, aspect >= 1 ? 6.0 : 5.2, target.z - shift)
      const damping = controls.enableDamping
      controls.enableDamping = false
      controls.clearInertia()
      controls.update()
      controls.target.copyFrom(target)
      camera.position.copyFrom(defaultCamera).add(target)
      camera.zoom = Model.clamp((camera.top - camera.bottom) / viewHeight, controls.minZoom, controls.maxZoom)
      camera.updateProjectionMatrix()
      controls.update()
      controls.enableDamping = damping
      communityFocused = true
    }

    const sun = renderer.sunlight(WORLD_CENTER.clone().add(new Model.Vector3(-20,50,24)), WORLD_CENTER, new Model.Tint('#ffedc5'), 2.8)
    sun.shadowType = ShadowType.SoftLow
    const fixtureLights = Array.from({ length: 8 }, () => renderer.pointLight())
    const fireColor = new Model.Tint('#ff843d'), lampColor = new Model.Tint('#ffb486')
    fireColor.toLinear(fireColor)
    lampColor.toLinear(lampColor)
    const lightPools = createLightPools()
    scene.add(lightPools.mesh)
    let lightSources: { kind: BuildingKind; position: Model.Vector3; intensity: number; range: number }[] = []
    function buildingPowered(b: Building) {
      if (b.kind === 'stove') return !winter || power.heating.ratio > 0
      if (b.kind === 'generator') return power.generators.some(g => g.uid === b.uid && g.used > 0)
      return power.appliances[b.uid]?.powered ?? true
    }
    function updateFixtureLights(flicker = 1) {
      lightSources.sort((a, b) => Model.Vector3.distanceSquared(a.position, controls.target) - Model.Vector3.distanceSquared(b.position, controls.target))
      fixtureLights.forEach((light, index) => {
        const source = index < (quality === 'high' ? 8 : 4) ? lightSources[index] : undefined
        light.enabled = sceneLayer === 'basement' && !!source
        if (source) {
          light.entity.transform.position = source.position
          light.distance = source.range
          const tint = source.kind === 'stove' ? fireColor : lampColor
          const strength = source.intensity / Math.PI * (winter ? 1 : .55) * (source.kind === 'stove' ? flicker * (winter ? power.heating.ratio : 1) : 1)
          light.color.set(tint.r*strength,tint.g*strength,tint.b*strength,1)
        }
      })
    }
    const house = new Model.Group()
    scene.add(house)
    const landscape = new Model.Group()
    scene.add(landscape)
    const furniture = new FurnitureModels()
    scene.add(furniture)
    const preview = createPlacementPreview()
    scene.add(preview.root)
    cleanup.push(() => preview.dispose())
    const furnitureBounds = new Model.Bounds()
    const anchorPoint = new Model.Vector3()
    let anchorModel: Model.Node | null = null
    let hiddenOriginal: Model.Node | null = null
    let lastAnchor = ''
    const hoverHighlight = createFurnitureHighlight('#8fdbff', .14)
    const selectionHighlight = createFurnitureHighlight('#ffd080', .22)
    scene.add(hoverHighlight.root, selectionHighlight.root)
    cleanup.push(() => { hoverHighlight.dispose(); selectionHighlight.dispose() })
    function updateWallDecorVisibility(offsetX: number, offsetZ: number) {
      for (const building of current.buildings) {
        const model = furniture.modelFor(building.uid)
        const side = model?.userData.wallSide as Direction | null | undefined
        if (!model || !side || model === hiddenOriginal) continue
        const isOuter = !hasRoom(current, neighbor(roomAt(building), side))
        const visible = !isOuter || outerWallVisible(side, 'full', offsetX, offsetZ) || building.uid === selectedUid
        if (visible !== model.visible) model.visible = visible
      }
    }
    function refreshFurnitureHighlights(placementUpdated = false) {
      const activeUid = selection?.movingUid ?? selectedUid
      const active = furniture.modelFor(activeUid)
      const original = placement.tile && selection?.movingUid ? active : null
      if (original !== hiddenOriginal) {
        if (hiddenOriginal) hiddenOriginal.visible = true
        if (original) original.visible = false
        hiddenOriginal = original
      }
      updateWallDecorVisibility(camera.position.x - controls.target.x, camera.position.z - controls.target.z)
      selectionHighlight.setTarget(active?.visible ? active : null, placementUpdated)
      hoverHighlight.setTarget(!selection && hoveredUid !== activeUid ? furniture.modelFor(hoveredUid) : null, placementUpdated)
      const selectedModel = furniture.modelFor(selectedUid)
      if (selectedModel !== anchorModel) {
        anchorModel = selectedModel
        lastAnchor = ''
        placementUpdated = true
      }
      if (anchorModel && placementUpdated) furnitureBounds.setFromObject(anchorModel)
    }
    function updateFurnitureAnchor() {
      let anchor: ScreenRect | null = null
      const bounds = sceneLayer === 'surface' ? null : placement.phase === 'review' ? preview.bounds : anchorModel ? furnitureBounds : null
      if (bounds && !bounds.isEmpty()) {
        const rect = canvas.getBoundingClientRect()
        let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, inDepth = false
        for (let i = 0; i < 8; i++) {
          camera.project(anchorPoint.set(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z))
          const x = (anchorPoint.x + 1) * rect.width / 2, y = (1 - anchorPoint.y) * rect.height / 2
          left = Math.min(left, x); right = Math.max(right, x)
          top = Math.min(top, y); bottom = Math.max(bottom, y)
          inDepth ||= anchorPoint.z >= -1 && anchorPoint.z <= 1
        }
        if (inDepth && right > 0 && bottom > 0 && left < rect.width && top < rect.height) {
          anchor = { left: Math.round(left + rect.left), top: Math.round(top + rect.top), right: Math.round(right + rect.left), bottom: Math.round(bottom + rect.top) }
        }
      }
      const key = JSON.stringify(anchor)
      if (key !== lastAnchor) { lastAnchor = key; callbacks.furnitureAnchor?.(anchor) }
    }
    callbacks.progress?.('正在布置避难所…')
    await afterPaint(signal)
    const residents = createResidents(state, callbacks.playerMove, true)
    scene.add(residents.root)
    await buildInSlices(residents.syncSteps(state), signal)
    const previousLines = new Map<string, string>()
    const speechPoint = new Model.Vector3()
    let speaker: { id: string; name: string; line: string; until: number } | undefined
    let lastSpeech: ResidentSpeech | null = null
    function publishSpeech(speech: ResidentSpeech | null) {
      lastSpeech = speech
      callbacks.residentSpeech?.(speech)
    }
    function clearSpeech() {
      speaker = undefined
      if (lastSpeech) publishSpeech(null)
    }
    function updateResidentSpeech() {
      if (!speaker) return
      if (performance.now() >= speaker.until || !residents.headPosition(speaker.id, speechPoint)) {
        clearSpeech()
        return
      }
      speechPoint.y += .3
      camera.project(speechPoint)
      if (Math.abs(speechPoint.x) > 1 || Math.abs(speechPoint.y) > 1 || Math.abs(speechPoint.z) > 1) {
        if (lastSpeech) publishSpeech(null)
        return
      }
      const x = Math.round((speechPoint.x + 1) * container.clientWidth / 2)
      const y = Math.round((1 - speechPoint.y) * container.clientHeight / 2)
      if (lastSpeech?.x !== x || lastSpeech.y !== y || lastSpeech.line !== speaker.line || lastSpeech.name !== speaker.name) {
        publishSpeech({ name: speaker.name, line: speaker.line, x, y })
      }
    }
    function speak(id: string) {
      const survivor = current.survivors.find(person => person.id === id)
      const line = pickResidentLine(survivor?.profession ?? 'player', winter, previousLines.get(id))
      previousLines.set(id, line)
      speaker = { id, name: survivor?.name ?? '你', line, until: performance.now() + RESIDENT_SPEECH_MS }
      updateResidentSpeech()
    }
    const pets = createShelterPets(state, activeFloor)
    scene.add(pets.root)

    function focusPet(petId: string) {
      if (sceneLayer !== 'basement' || !pets.bodyBounds(petId, petBounds)) return
      const target = new Model.Vector3()
      petBounds.getCenter(target)
      clearCameraFocus()
      controls.clearInertia()
      petFocus = {
        startTarget: controls.target.clone(),
        target,
        offset: camera.position.clone().subtract(controls.target),
        startZoom: camera.zoom,
        elapsed: 0,
      }
      if (reducedMotion.matches) {
        updatePetFocus(PET_FOCUS_DURATION)
        controls.update()
      }
    }

    function updatePetFocus(dt: number) {
      if (!petFocus) return
      petFocus.elapsed = Math.min(petFocus.elapsed + dt, PET_FOCUS_DURATION)
      const progress = Model.smoothstep(petFocus.elapsed, 0, PET_FOCUS_DURATION)
      controls.target.copyFrom(petFocus.startTarget).lerp(petFocus.target, progress)
      camera.position.copyFrom(controls.target).add(petFocus.offset)
      camera.zoom = Model.lerp(Math.min(petFocus.startZoom, controls.maxZoom), controls.maxZoom, progress)
    }

    function updatePetAnchor() {
      let anchor: ScreenRect | null = null
      if (sceneLayer === 'basement' && pets.bodyBounds(selectedPetId, petBounds)) {
        const rect = canvas.getBoundingClientRect()
        let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, inDepth = false
        for (let i = 0; i < 8; i++) {
          camera.project(anchorPoint.set(i & 1 ? petBounds.max.x : petBounds.min.x, i & 2 ? petBounds.max.y : petBounds.min.y, i & 4 ? petBounds.max.z : petBounds.min.z))
          const x = (anchorPoint.x + 1) * rect.width / 2, y = (1 - anchorPoint.y) * rect.height / 2
          left = Math.min(left, x); right = Math.max(right, x)
          top = Math.min(top, y); bottom = Math.max(bottom, y)
          inDepth ||= anchorPoint.z >= -1 && anchorPoint.z <= 1
        }
        if (inDepth && right > 0 && bottom > 0 && left < rect.width && top < rect.height) {
          anchor = { left: Math.round(left + rect.left), top: Math.round(top + rect.top), right: Math.round(right + rect.left), bottom: Math.round(bottom + rect.top) }
        }
      }
      const key = JSON.stringify(anchor)
      if (key !== lastPetAnchor) { lastPetAnchor = key; callbacks.petAnchor?.(anchor) }
    }

    let builtSize = JSON.stringify([activeFloor, roomsOnFloor(state, activeFloor)])
    let builtWalls = JSON.stringify(removedWallsOnFloor(state, activeFloor))
    let cabinFinishes = await buildInSlices(buildHouseSteps(house, state, activeFloor), signal)
    const grid = new Model.Group()
    grid.add(buildFloorGrid(state, activeFloor))
    grid.visible = false
    scene.add(grid)
    const ghostMaterial = new Model.Unlit({ color: '#79ccf4', transparent: true, opacity: 0.27, depthWrite: false })
    const ghost = new Model.Mesh(Model.box(1, 0.12, 1), ghostMaterial)
    ghost.visible = false
    scene.add(ghost)

    const outlineWidth = GRID_WIDTH - .32, outlineDepth = GRID_DEPTH - .32, outlineThickness = .08
    const outlineGeometry = mergeGeometries([-1, 1].flatMap(sign => [
      Model.plane(outlineWidth, outlineThickness).rotateX(-Math.PI / 2).translate(0, 0, sign * (outlineDepth - outlineThickness) / 2),
      Model.plane(outlineThickness, outlineDepth - 2 * outlineThickness).rotateX(-Math.PI / 2).translate(sign * (outlineWidth - outlineThickness) / 2, 0, 0),
    ]))!
    const decorationOutline = new Model.Mesh(outlineGeometry, new Model.Unlit({ color: '#9fe4ff', fog: false, depthWrite: false }))
    decorationOutline.visible = false
    decorationOutline.renderOrder = 5
    scene.add(decorationOutline)
    function updateDecorationOutline() {
      const room = decoration?.room
      decorationOutline.visible = !!room && sceneLayer === 'basement' && floorOf(room) === activeFloor
      if (room) decorationOutline.position.set(room.x * GRID_WIDTH, .515, room.z * GRID_DEPTH)
    }

    let environment: ReturnType<typeof createLandscape>
    function syncExpansionMarkers() {
      disposeGroup(overlayScene, true)
      overlayScene.clear()
      if (environment.expansionMarkers.length) overlayScene.add(...environment.expansionMarkers)
      markers.set(environment.expansionMarkers)
    }
    function* landscapeSteps() {
      disposeGroup(overlayScene, true)
      overlayScene.clear()
      disposeGroup(landscape)
      landscape.clear()
      environment = yield* buildLandscape(landscape, current, winter, activeFloor)
      environment.setLayer(sceneLayer)
      environment.setViewDirection(camera.position.x - controls.target.x, camera.position.z - controls.target.z)
      syncExpansionMarkers()
    }
    function* basementLandscapeSteps() {
      yield* environment.basementSteps(current, winter, activeFloor)
      environment.setLayer(sceneLayer)
      environment.setViewDirection(camera.position.x - controls.target.x, camera.position.z - controls.target.z)
      syncExpansionMarkers()
    }
    function updateAtmosphere() {
      const currentWeather = displayWeather()
      const storm = currentWeather === 'blizzard' || currentWeather === 'typhoon'
      const eraWinter = displayWinter()
      const surface = sceneLayer === 'surface'
      const sky = sceneBackdrop(sceneLayer, eraWinter, currentWeather)
      renderer.scene.fogMode = FogMode.None
      new Model.Tint(sky).toLinear(renderer.scene.background.solidColor)
      if (surface) {
        renderer.hemisphere(
          new Model.Tint(eraWinter ? '#b6d2eb' : '#eef7fc'),
          new Model.Tint(eraWinter ? '#4a5c70' : '#6c6455'),
          eraWinter ? 1.55 : 1.42,
        )
        renderer.scene.shaderData.setFloat('scene_Exposure', eraWinter ? 1.06 : 1.1)
        const sunlight = eraWinter ? 2.15 : 3.2
        new Model.Tint(eraWinter ? '#b6d5f2' : '#ffe4b3').toLinear(sun.color).scale(sunlight / Math.PI)
        return
      }
      renderer.hemisphere(new Model.Tint(eraWinter ? '#a8bad0' : '#e3edf0'), new Model.Tint(eraWinter ? '#44454b' : '#55483e'), eraWinter ? (storm ? 1.15 : 1.7) : 1.35)
      renderer.scene.shaderData.setFloat('scene_Exposure', eraWinter ? 1.08 : 1.06)
      const sunlight = eraWinter ? (storm ? 1.35 : 2.15) : 3
      new Model.Tint(eraWinter ? '#c0d1e4' : '#ffe0ae').toLinear(sun.color).scale(sunlight / Math.PI)
    }
    callbacks.progress?.('正在铺设黑土与地下社区…')
    await buildInSlices(landscapeSteps(), signal)
    updateAtmosphere()

    const blizzard = createBlizzard(quality)
    scene.add(blizzard.root)
    const rainCount = GRAPHICS_PRESETS.high.weatherParticles
    const rainData = Array.from({ length: rainCount }, (_, i) => ({ x: (Math.sin(i * 126.7) + 1) / 2, y: 4.05 + (i * 1.37) % 18, z: Math.cos(i * 69.3), speed: 0.7 + i % 7 * 0.1 }))
    const dummy = new Model.Node()
    const rain = new Model.Instances(Model.cylinder(0.009, 0.009, 0.95, 3), new Model.Unlit({ color: '#8db9df', transparent: true, opacity: 0.42 }), rainCount)
    rain.dynamic = true
    rain.alwaysVisible = true
    scene.add(rain)
    rain.count = qualitySettings.weatherParticles

    function applyLayer() {
      clearSpeech()
      const basement = sceneLayer === 'basement'
      environment.setLayer(sceneLayer)
      house.visible = basement
      furniture.visible = basement
      residents.root.visible = basement && activeFloor === floorOf(current.player)
      pets.root.visible = basement
      lightPools.mesh.visible = basement && !!lightPools.mesh.userData.litLamps
      preview.root.visible = basement
      hoverHighlight.root.visible = basement && hoverHighlight.active
      selectionHighlight.root.visible = basement && selectionHighlight.active
      updateDecorationOutline()
      if (!basement) {
        grid.visible = false
        ghost.visible = false
        preview.clear()
        callbacks.hover(null, false)
        callbacks.furnitureAnchor?.(null)
        callbacks.petAnchor?.(null)
      } else refreshGhost()
      canvas.setAttribute('aria-label', basement
        ? '地下室三维场景。点击人物可查看对白，点击家具可管理，点击小动物可拉近镜头并互动。拖动平移，右键拖动或双指旋转视角，滚轮或双指缩放。'
        : '地面社区。点击标记与地点互动，拖动平移，右键拖动或双指旋转视角，滚轮或双指缩放。')
      updateFixtureLights()
      updateAtmosphere()
      syncPrecipitation()
    }

    function sync(next: GameState) { finishBuild(syncSteps(next)) }
    function* syncSteps(next: GameState) {
      current = next
      activeFloor = Math.max(1, Math.min(next.floors, activeFloor))
      power = powerStatus(next)
      const floorRooms = roomsOnFloor(next, activeFloor)
      const floorBuildings = buildingsOnFloor(next, activeFloor)
      const nextSize = JSON.stringify([activeFloor, floorRooms])
      const nextWalls = JSON.stringify(removedWallsOnFloor(next, activeFloor))
      const nextWinter = isWinter(next)
      const nextWeather = weatherForDay(next.day)
      const rebuild = builtSize !== nextSize || winter !== nextWinter
      const atmosphereChanged = winter !== nextWinter || weather !== nextWeather
      winter = nextWinter
      weather = nextWeather
      if (rebuild || builtWalls !== nextWalls) {
        builtWalls = nextWalls
        disposeGroup(house)
        house.clear()
        cabinFinishes = yield* buildHouseSteps(house, next, activeFloor)
      }
      if (rebuild) {
        builtSize = nextSize
        disposeGroup(grid, true)
        grid.clear()
        grid.add(buildFloorGrid(next, activeFloor))
        yield* basementLandscapeSteps()
      }
      if (atmosphereChanged) updateAtmosphere()
      const modelsChanged = yield* furniture.syncSteps(floorBuildings, buildingPowered, next)
      if (modelsChanged) {
        runningRotors.length = 0
        aquariums.length = 0
        for (const model of furniture.children) {
          if (model instanceof Aquarium) aquariums.push(model)
          if (model.userData.kind === 'generator' && model.userData.powered) {
            model.traverse(o => { if (o.userData.generatorRotor) runningRotors.push(o) })
          }
        }
      }
      refreshFurnitureHighlights(true)
      syncPrecipitation()
      lightSources = floorBuildings.filter(b => buildingPowered(b) && (b.kind === 'stove' || BUILDINGS.find(def => def.id === b.kind)?.light)).map(b => {
        const size = footprint(b)
        const isWallLight = b.kind === 'walllamp' || b.kind === 'neonlamp'
        const position = new Model.Vector3(b.x - 4 + size.width / 2, b.kind === 'stove' ? 1.2 : isWallLight ? 2.2 : 2.9, b.z - 4 + size.depth / 2)
        return { kind: b.kind, position, intensity: b.kind === 'stove' ? 18 : b.kind === 'walllamp' ? 9 : b.kind === 'neonlamp' ? 14 : b.kind === 'chandelier' ? 60 : 40, range: b.kind === 'stove' ? 4.5 : b.kind === 'walllamp' ? 5.5 : b.kind === 'neonlamp' ? 6.5 : 9 }
      })
      updateFixtureLights()
      lightPools.update(lightSources, winter)
      renderer.refresh(lightPools.mesh.material)
      residents.sync(next)
      residents.root.visible = sceneLayer === 'basement' && activeFloor === floorOf(next.player)
      pets.sync(next, activeFloor)
      refreshGhost()
    }

    function refreshGhost() {
      grid.visible = sceneLayer === 'basement' && (showGrid || !!selection)
      const rawTile = placement.tile ?? hoverTile
      const tile = rawTile ? withFloor({ x: rawTile.x, z: rawTile.z }, activeFloor) : null
      ghost.visible = sceneLayer === 'basement' && !!selection && !!tile
      if (selection && tile) {
        const size = footprint({ kind: selection.kind, ...rotationState(selection.rotation) })
        ghost.scale.set(size.width, 1, size.depth)
        ghost.position.set(tile.x - GRID_WIDTH / 2 + size.width / 2, 0.55, tile.z - GRID_DEPTH / 2 + size.depth / 2)
        const valid = canPlace(current, selection.kind, tile, selection.rotation, selection.movingUid).ok
        ghostMaterial.color.setHex(valid ? '#91d9ff' : '#f07e81')
        ghostMaterial.depthTest = !placement.tile || valid
        renderer.refresh(ghostMaterial)
        ghost.renderOrder = placement.tile ? 7 : 0
        if (placement.tile) { preview.show(selection.kind, tile, selection.rotation, valid, current); renderer.refresh(preview.tint) }
        callbacks.hover(tile, valid)
      } else {
        callbacks.hover(null, false)
      }
      if (!placement.tile) preview.clear()
      if (reportedPhase !== placement.phase) {
        reportedPhase = placement.phase
        refreshFurnitureHighlights()
        callbacks.placementPhase?.(reportedPhase)
      }
      updateFurnitureAnchor()
    }

    const raycaster = new Picker()
    const pointer = new Model.Vector2()
    const plane = new Model.Plane(new Model.Vector3(0, 1, 0), -0.49)
    const surfacePlane = new Model.Plane(new Model.Vector3(0, 1, 0), -SURFACE_Y)
    const intersection = new Model.Vector3()
    const gesture = new PointerGesture()
    function floorPoint(event: Pick<MouseEvent, 'clientX' | 'clientY'>): Position | null {
      const rect = canvas.getBoundingClientRect()
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      const distance = raycaster.ray.intersectPlane(plane)
      if (distance < 0) return null
      raycaster.ray.getPoint(distance, intersection)
      return { x: intersection.x + GRID_WIDTH / 2, z: intersection.z + GRID_DEPTH / 2 }
    }
    function roomTile(floor: Position | null) {
      if (!floor) return null
      const p = withFloor({ x: Math.floor(floor.x), z: Math.floor(floor.z) }, activeFloor)
      return hasRoom(current, roomAt(p)) ? p : null
    }
    function decorationHit(tile: Position | null): { room: Room; side?: Direction } | undefined {
      if (!decoration) return undefined
      if (decoration.mode !== 'floor') {
        const wall = cabinFinishes.pickWall(raycaster)
        if (wall) {
          if (decoration.mode === 'partitions') return wall.shared ? { room: wall.room, side: wall.side } : undefined
          const { x, z } = raycaster.ray.direction
          const offset = OFFSETS[wall.side]
          // A shared wall carries each room's wallpaper on its own face.
          const facingNeighbor = wall.shared && x * offset.x + z * offset.z < 0
          return { room: facingNeighbor ? neighbor(wall.room, wall.side) : wall.room }
        }
      }
      if (tile) return { room: roomAt(tile) }
    }
    function updateDecorationCursor(tile: Position | null) {
      const target = controls.enabled && !gesture.active ? decorationHit(tile) : undefined
      canvas.style.cursor = gesture.active ? 'grabbing' : target ? 'pointer' : 'grab'
      canvas.title = target?.side ? '点击选择隔墙' : target ? '点击选择装修房间' : ''
    }
    function surfaceRegionHit() {
      if (sceneLayer !== 'surface') return undefined
      const distance = raycaster.ray.intersectPlane(surfacePlane)
      if (distance < 0) return undefined
      raycaster.ray.getPoint(distance, intersection)
      return callbacks.regions().find(({ location: { world } }) =>
        Math.abs(intersection.x - world.x) <= world.width / 2 && Math.abs(intersection.z - world.z) <= world.depth / 2)
    }
    function pointerMove(event: PointerEvent) {
      if (placement.tracks(event.pointerId)) {
        const oldTile = placement.tile, oldPhase = placement.phase
        if (placement.move(event.pointerId, event.clientX, event.clientY, floorPoint(event))) event.stopImmediatePropagation()
        if (placement.tile !== oldTile || placement.phase !== oldPhase) refreshGhost()
        return
      }
      gesture.move(event.pointerId, event.clientX, event.clientY)
      if (event.pointerType === 'touch' || placement.tile) return
      const tile = roomTile(floorPoint(event))
      if (decoration && sceneLayer === 'basement') {
        updateDecorationCursor(tile)
        return
      }
      hoverTile = tile
      const expansion = !selection && expansionHit()
      const surfaceRegion = surfaceRegionHit()
      refreshSceneHover(event, !!expansion)
      const hoveredPet = hoveredPetId ? current.pets.find(item => item.id === hoveredPetId) : undefined
      canvas.style.cursor = gesture.active ? 'grabbing' : selection ? 'crosshair' : hoveredPetId || hoveredUid || hoveredResidentId || expansion || surfaceRegion ? 'pointer' : 'grab'
      const cost = expansionCost(current)
      canvas.title = surfaceRegion
        ? `${surfaceRegion.location.name} · ${surfaceRegion.label}`
        : expansion
          ? `挖掘地下${activeFloor}层 64㎡ · ${cost.credits} 回响 · ${cost.materials} 建材 · ${cost.actions} 行动`
          : hoveredPet
            ? `${hoveredPet.name}（${PET_DEFS[hoveredPet.species].speciesName}）· 点击拉近并互动`
            : hoveredResidentId ? '点击查看对白' : ''
      refreshGhost()
    }
    function pointerDown(event: PointerEvent) {
      if (!controls.enabled) return
      if (selection && event.button === 0 && (event.pointerType === 'touch' || placement.tile)) {
        gesture.reset()
        const floor = floorPoint(event), tile = placement.tile
        const size = footprint({ kind: selection.kind, ...rotationState(selection.rotation) })
        const hit = !!tile && ((!!floor && floor.x >= tile.x && floor.z >= tile.z && floor.x < tile.x + size.width && floor.z < tile.z + size.depth)
          || (raycaster.ray.intersectBox(preview.bounds) >= 0 && raycaster.intersectObject(preview.root, true).length > 0))
        placement.start(event.pointerId, event.clientX, event.clientY, floor, !!roomTile(floor), hit)
        if (hoverTile) { hoverTile = null; refreshGhost() }
      } else gesture.start(event.pointerId, event.clientX, event.clientY)
      clearSceneHover()
      canvas.title = ''
      canvas.style.cursor = 'grabbing'
    }
    function pointerUp(event: PointerEvent) {
      if (placement.tracks(event.pointerId)) {
        const floor = floorPoint(event)
        const inside = !!roomTile(floor) && document.elementFromPoint(event.clientX, event.clientY) === canvas
        placement.end(event.pointerId, event.clientX, event.clientY, floor, inside)
        refreshGhost()
        canvas.style.cursor = 'grab'
        return
      }
      gesture.end(event.pointerId, event.clientX, event.clientY)
      const floor = floorPoint(event)
      if (decoration && sceneLayer === 'basement') {
        if (event.pointerType !== 'touch') updateDecorationCursor(roomTile(floor))
        else canvas.style.cursor = 'grab'
        return
      }
      refreshSceneHover(event, !!expansionHit())
      canvas.title = ''
      canvas.style.cursor = gesture.active ? 'grabbing' : selection ? 'crosshair' : hoveredPetId || hoveredUid || hoveredResidentId || surfaceRegionHit() ? 'pointer' : 'grab'
    }
    function click(event: MouseEvent) {
      // Opening UI on pointerup lets the same touch's synthetic click close it
      // again or activate a newly exposed button. Finish the click first.
      const tapped = gesture.consumeTap()
      if (!tapped || !controls.enabled || event.button !== 0 || current.event || current.gameOver || !current.started) return
      if (document.elementFromPoint(event.clientX, event.clientY) !== canvas) return
      if (sceneLayer === 'surface') {
        floorPoint(event)
        const region = surfaceRegionHit()
        if (region) callbacks.selectRegion(region.location.id)
        return
      }
      const p = roomTile(floorPoint(event))
      if (decoration) {
        const target = decorationHit(p)
        if (target) callbacks.selectDecorationTarget?.(target.room, target.side)
        return
      }
      if (!selection) {
        const room = expansionHit()
        if (room) { callbacks.expand(room); return }
      }
      if (selection) { if (p && !placement.tile) callbacks.place(p); return }
      const { petId, residentId, uid } = inspectableHit()
      if (!residentId) clearSpeech()
      if (petId) {
        focusPet(petId)
        callbacks.inspect(null)
        callbacks.inspectPet?.(petId)
        return
      }
      callbacks.inspectPet?.(null)
      callbacks.inspect(uid)
      if (residentId) speak(residentId)
    }
    function expansionHit(): Room | undefined {
      if (sceneLayer === 'surface') return undefined
      return hitExpansionMarker(environment.expansionMarkers, camera, pointer, container.clientWidth, container.clientHeight)
    }
    function furnitureHit() {
      for (const hit of raycaster.intersectObjects(furniture.pickCandidates(raycaster.ray))) {
        let target: Model.Node | null = hit.object
        while (target?.visible && target.parent !== furniture) target = target.parent
        if (target?.visible && target.parent === furniture && target.userData.uid) return { uid: target.userData.uid as string, distance: hit.distance }
      }
      return null
    }
    function inspectableHit() {
      const petId = pets.pickPet(raycaster.ray)
      if (petId) return { petId, residentId: null, uid: null }
      const fixture = furnitureHit()
      const resident = residents.pick(raycaster)
      if (resident && resident.distance < (fixture?.distance ?? Infinity) && !cabinFinishes.pickWall(raycaster, resident.distance)) {
        return { petId: null, residentId: resident.id, uid: null }
      }
      return { petId: null, residentId: null, uid: fixture?.uid ?? null }
    }
    function refreshSceneHover(event: PointerEvent, expansion: boolean) {
      const canHover = sceneLayer === 'basement' && !selection && !gesture.active && !expansion && event.pointerType !== 'touch' && current.started && !current.event && !current.gameOver
      if (!canHover) { clearSceneHover(); return }
      const { petId, residentId, uid } = inspectableHit()
      hoveredPetId = petId
      hoveredResidentId = residentId
      hoveredUid = uid
      refreshFurnitureHighlights()
    }
    function clearSceneHover() { hoveredPetId = null; hoveredResidentId = null; hoveredUid = null; refreshFurnitureHighlights() }
    function pointerLeave() {
      hoverTile = null; clearSceneHover(); canvas.title = ''
      if (!placement.tile) refreshGhost()
    }
    function pointerCancel(event: PointerEvent) {
      gesture.cancel(event.pointerId)
      if (placement.tracks(event.pointerId)) { placement.interrupt(); refreshGhost() }
      pointerLeave()
    }
    function lostCapture(event: PointerEvent) {
      if (placement.tracks(event.pointerId) || gesture.tracks(event.pointerId)) pointerCancel(event)
    }
    function interruptInput() {
      gesture.reset()
      placement.interrupt()
      hoverTile = null
      clearSceneHover()
      clearSpeech()
      refreshGhost()
    }
    // PanControls tracks contacts normally for pinching and cleanup. Intercept only
    // the movements owned by a tap or furniture drag before they reach the camera.
    canvas.addEventListener('pointermove', pointerMove, true)
    canvas.addEventListener('pointerdown', pointerDown)
    canvas.addEventListener('pointerup', pointerUp)
    canvas.addEventListener('click', click)
    canvas.addEventListener('pointerleave', pointerLeave)
    canvas.addEventListener('pointercancel', pointerCancel)
    canvas.addEventListener('lostpointercapture', lostCapture)
    window.addEventListener('blur', interruptInput)
    controls.addEventListener('change', clearSceneHover)
    cleanup.push(() => {
      controls.removeEventListener('change', clearSceneHover)
      canvas.removeEventListener('pointermove', pointerMove, true)
      canvas.removeEventListener('pointerdown', pointerDown)
      canvas.removeEventListener('pointerup', pointerUp)
      canvas.removeEventListener('click', click)
      canvas.removeEventListener('pointerleave', pointerLeave)
      canvas.removeEventListener('pointercancel', pointerCancel)
      canvas.removeEventListener('lostpointercapture', lostCapture)
      window.removeEventListener('blur', interruptInput)
    })
    const resize = () => {
      const width = container.clientWidth, height = container.clientHeight
      if (!width || !height) return
      const aspect = width / height
      const frame = framing()
      if (frame.mode !== cameraMode) {
        cameraMode = frame.mode
        defaultTarget.copyFrom(frame.target)
        if (!focusedRoom && !petFocus) {
          const offset = camera.position.clone().subtract(controls.target)
          controls.target.copyFrom(defaultTarget)
          camera.position.copyFrom(defaultTarget).add(offset)
        }
      }
      // Keep projection and focused framing in sync with the current viewport.
      const viewHeight = frame.height
      controls.minZoom = Math.min(.45, viewHeight / (WORLD_DIAGONAL * Math.SQRT1_2 + 4), viewHeight * aspect / WORLD_DIAGONAL)
      // Limit the shorter side of the close-up to the same span in either orientation.
      controls.maxZoom = Math.min(viewHeight, viewHeight * aspect) / PET_FOCUS_VIEW_SIZE
      camera.zoom = Math.min(camera.zoom, controls.maxZoom)
      camera.left = -viewHeight * aspect / 2
      camera.right = viewHeight * aspect / 2
      camera.top = viewHeight / 2
      camera.bottom = -viewHeight / 2
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
      tiltShift.resize(width, height, frame.mode === 'compact' ? .35 : .5, renderer.getPixelRatio())
      if (communityFocused) focusCommunity()
      else if (focusedRoom) focusRoom(focusedRoom)
      else if (petFocus) {
        updatePetFocus(0)
        controls.update()
      }
      updateOverview()
    }
    const observer = new ResizeObserver(resize)
    cleanup.push(() => observer.disconnect())
    observer.observe(container)
    resize()
    await buildInSlices(syncSteps(state), signal)
    let time = 0
    updateScene(0)
    callbacks.progress?.('正在点亮灯光…')
    await afterPaint(signal)
    // Device detection overlaps scene construction. Set the size before the first shadow target is allocated.
    const phone = await phoneDevice
    throwIfAborted(signal)
    renderer.scene.shadowResolution = phone ? ShadowResolution.Medium : ShadowResolution.High
    await buildInSlices(renderer.prepare(), signal)
    throwIfAborted(signal)
    renderer.render(camera, time)
    await afterPaint(signal)
    renderer.render(camera, time)
    await afterPaint(signal)
    let lastTime = performance.now()
    let renderError = false
    function updateScene(dt: number) {
      time += dt
      if (placement.phase !== 'dragging') {
        if (petFocus && petFocus.elapsed < PET_FOCUS_DURATION) updatePetFocus(dt)
        controls.update()
      }
      updateFurnitureAnchor()
      updateFixtureLights(1 + Math.sin(time * 7) * .045 + Math.sin(time * 11.3) * .02)
      for (const rotor of runningRotors) rotor.rotation.z -= dt * 4
      for (const aquarium of aquariums) aquarium.swim(time)
      hoverHighlight.update()
      selectionHighlight.update()
      residents.update(dt)
      updateResidentSpeech()
      pets.update(dt)
      updatePetAnchor()
      environment.update(dt, time)
      if (blizzard.root.visible) {
        blizzard.update(dt, time, camera, controls.target, container.clientHeight)
        renderer.refresh(blizzard.veils.material)
      }
      if (rain.visible) {
        const span = Math.max(28, (camera.right - camera.left) / camera.zoom * 1.15, (camera.top - camera.bottom) / camera.zoom * 1.15)
        const baseY = 4.05
        const topY = baseY + 18
        for (let i = 0; i < rain.count; i++) {
          const p = rainData[i]!
          p.y -= dt * p.speed * 15
          p.x += dt * .23
          if (p.y < baseY) p.y = topY
          if (p.x > 1) p.x -= 1
          dummy.position.set(controls.target.x + (p.x - 0.5) * span, p.y, controls.target.z + p.z * span / 2)
          dummy.rotation.set(.2, 0, .65)
          dummy.updateMatrix()
          rain.setMatrixAt(i, dummy.matrix)
        }
        rain.version++
      }
      const offsetX = camera.position.x - controls.target.x
      const offsetZ = camera.position.z - controls.target.z
      environment.setViewDirection(offsetX, offsetZ)
      markers.update(camera, container.clientWidth, container.clientHeight)
      updateRegionMarkers()
      house.children.forEach(wall => {
        if (!wall.userData.wallSide || wall.userData.shared) return
        const visible = outerWallVisible(wall.userData.wallSide as Direction, wall.userData.wallForm === 'full' ? 'full' : 'stub', offsetX, offsetZ)
        if (visible !== wall.visible) {
          wall.visible = visible
        }
      })
      updateWallDecorVisibility(offsetX, offsetZ)
    }
    let frame = 0
    const animate = (now: number) => {
      if (disposed || renderError) return
      frame = requestAnimationFrame(animate)
      if (document.hidden || renderer.lost || suspended) { lastTime = now; return }
      // On phones throttle the whole frame, including shadows, simulation and submissions.
      if (phone && now - lastTime < 1000 / 30 - 1) return
      const dt = Math.min((now - lastTime) / 1000, .05)
      lastTime = now
      try {
        updateScene(dt)
        renderer.render(camera, time)
      } catch (error) {
        renderError = true
        callbacks.error(error instanceof Error ? error.message : '场景渲染失败')
      }
    }
    frame = requestAnimationFrame(animate)
    cleanup.push(() => cancelAnimationFrame(frame))

    return {
      sync,
      updateState(next: GameState) {
        current = next
        residents.updateState(next)
        // Placement validity follows the player's tile without rebuilding the scene.
        refreshGhost()
      },
      setInteractive(value: boolean) {
        controls.enabled = value
        if (!value) interruptInput()
      },
      setQuality(value: GraphicsQuality) {
        if (disposed || quality === value) return
        quality = value
        qualitySettings = GRAPHICS_PRESETS[quality]
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, qualitySettings.maxPixelRatio))
        applyQuality()
        blizzard.setQuality(quality)
        rain.count = qualitySettings.weatherParticles
        resize()
      },
      setSelection(kind: BuildingKind | null, rotation: FurnitureRotation = 0, movingUid?: string) {
        if (kind !== selection?.kind || movingUid !== selection?.movingUid) {
          placement.clear()
          gesture.reset()
          hoverTile = null
        }
        selection = kind ? { kind, rotation, movingUid } : null
        if (selection) clearSpeech()
        hoveredUid = null
        refreshFurnitureHighlights()
        refreshGhost()
      },
      setDecoration(value: RoomDecorationSelection | null) {
        const modeChanged = decoration?.mode !== value?.mode
        decoration = value
        if (modeChanged) {
          interruptInput()
          canvas.title = ''
          canvas.style.cursor = 'grab'
        }
        updateDecorationOutline()
      },
      movePreview() { if (controls.enabled) { placement.arm(); refreshGhost() } },
      confirmPreview() {
        const rawTile = placement.tile
        const tile = rawTile ? withFloor({ x: rawTile.x, z: rawTile.z }, activeFloor) : null
        if (controls.enabled && selection && tile && placement.phase === 'review' && canPlace(current, selection.kind, tile, selection.rotation, selection.movingUid).ok) callbacks.place(tile)
      },
      setSelectedFurniture(uid: string | null) { selectedUid = uid; refreshFurnitureHighlights() },
      setSelectedPet(petId: string | null) { selectedPetId = petId; lastPetAnchor = ''; updatePetAnchor() },
      interactPet: pets.triggerInteract,
      focusPet,
      toggleGrid(value: boolean) { showGrid = value; refreshGhost() },
      zoom(amount: number) {
        petFocus = null
        camera.zoom = Model.clamp(camera.zoom + amount, controls.minZoom, controls.maxZoom)
        camera.updateProjectionMatrix()
      },
      rotate() {
        const damping = controls.enableDamping
        controls.enableDamping = false
        controls.clearInertia()
        controls.rotateBy(Math.PI / 2)
        controls.update()
        controls.enableDamping = damping
      },
      setDragMode(mode: DragMode) { controls.dragMode = mode },
      setView(value: SceneLayer, floor: number) {
        const nextFloor = Math.max(1, Math.min(current.floors, Math.floor(floor)))
        const layerChanged = sceneLayer !== value
        const floorChanged = activeFloor !== nextFloor
        if (!layerChanged && !floorChanged) return
        sceneLayer = value
        if (floorChanged) {
          activeFloor = nextFloor
          placement.clear()
          gesture.reset()
          hoverTile = null
          hoveredUid = null
          hoveredPetId = null
          sync(current)
          updatePetAnchor()
        }
        applyLayer()
        if (value === 'surface') focusCommunity()
        else focusRoom(withFloor({ x: 0, z: 0 }, activeFloor))
      },
      setLayer(value: SceneLayer) {
        if (sceneLayer === value) return
        sceneLayer = value
        applyLayer()
        if (value === 'surface') focusCommunity()
        else focusRoom(withFloor({ x: 0, z: 0 }, activeFloor))
      },
      setFloor(floor: number) {
        const nextFloor = Math.max(1, Math.min(current.floors, Math.floor(floor)))
        if (activeFloor === nextFloor) return
        activeFloor = nextFloor
        placement.clear()
        gesture.reset()
        hoverTile = null
        hoveredUid = null
        sync(current)
        applyLayer()
        if (sceneLayer === 'basement') focusRoom(withFloor({ x: 0, z: 0 }, activeFloor))
      },
      setSuspended(value: boolean) { suspended = value; if (value) clearSpeech() },
      setCommunityWinter(value: boolean) {
        if (communityWinter === value) return
        communityWinter = value
        finishBuild(environment.communitySteps(value))
        updateAtmosphere()
        syncPrecipitation()
      },
      focusRoom,
      focusCommunity,
      focusHome: () => focusRoom(withFloor({ x: 0, z: 0 }, activeFloor)),
      setRoomFinishes: (finishes: GameState['roomFinishes']) => cabinFinishes.apply(finishes),
      dispose,
      getTemperature: () => indoorTemp(current),
      getBuildingName: (kind: BuildingKind) => BUILDINGS.find(b => b.id === kind)?.name,
    }
  } catch (error) {
    dispose()
    throw error
  }
}

export type Shelter = Awaited<ReturnType<typeof createShelter>>
