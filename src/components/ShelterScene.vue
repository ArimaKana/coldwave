<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import type { BuildingKind, Direction, FurnitureRotation, GameState, PetInteraction, Position, Room } from '../game/types'
import type { RoomDecorationSelection } from '../game/roomFinishes'
import type { GraphicsQuality } from '../game/settings'
import type { ResidentSpeech, Shelter } from '../scene/shelter'
import type { SceneLayer } from '../scene/landscape'
import type { DragMode } from '../scene/view'
import type { PlacementPhase } from '../scene/touchPlacement'
import type { ScreenRect } from '../ui/furnitureActions'
import type { SurfaceLocationId, SurfaceRegionAction, SurfaceRegionMarker } from '../game/extraction'
import { withFloor } from '../game/layout'
import GameIcon from './GameIcon.vue'
import { watchSceneState } from './sceneStateSync'

const props = defineProps<{ game: GameState; selection: BuildingKind | null; decoration: RoomDecorationSelection | null; selectedUid?: string | null; selectedPetId?: string | null; movingUid?: string; rotation: FurnitureRotation; grid: boolean; quality: GraphicsQuality; interactive: boolean; suspended: boolean; layer: SceneLayer; floor: number; communityWinter: boolean; regions: SurfaceRegionAction[]; dragMode?: DragMode }>()
const emit = defineEmits<{
  hover: [position: Position | null, valid: boolean]
  place: [position: Position]
  playerMove: [position: Position]
  inspect: [uid: string | null]
  inspectPet: [petId: string | null]
  furnitureAnchor: [anchor: ScreenRect | null]
  petAnchor: [anchor: ScreenRect | null]
  placementPhase: [phase: PlacementPhase]
  expand: [room: Room]
  selectDecorationTarget: [room: Room, side?: Direction]
  selectRegion: [id: SurfaceLocationId]
  regionMarkers: [markers: SurfaceRegionMarker[]]
}>()
const host = ref<HTMLElement>()
const loading = ref(true)
const loadingMessage = ref('正在载入小世界…')
const error = ref('')
const residentSpeech = ref<ResidentSpeech | null>(null)
let scene: Shelter | undefined
let pendingFocus: Room | undefined
const recovering = ref(false)
let loadingController: AbortController | undefined

async function loadScene() {
  loadingController?.abort()
  scene?.dispose()
  scene = undefined
  const controller = new AbortController()
  loadingController = controller
  error.value = ''
  residentSpeech.value = null
  recovering.value = false
  loading.value = true
  loadingMessage.value = '正在载入小世界…'
  try {
    const { createShelter } = await import('../scene/shelter')
    if (controller.signal.aborted || !host.value) return
    // Loading yields to input; build from a consistent snapshot, then catch up.
    const next = await createShelter(host.value, structuredClone(toRaw(props.game)), {
      hover: (p, valid) => emit('hover', p, valid),
      place: p => emit('place', p),
      playerMove: p => emit('playerMove', p),
      inspect: kind => emit('inspect', kind),
      inspectPet: petId => emit('inspectPet', petId),
      furnitureAnchor: anchor => emit('furnitureAnchor', anchor),
      petAnchor: anchor => emit('petAnchor', anchor),
      residentSpeech: speech => { residentSpeech.value = speech },
      placementPhase: phase => emit('placementPhase', phase),
      expand: direction => emit('expand', direction),
      selectDecorationTarget: (room, side) => emit('selectDecorationTarget', room, side),
      regions: () => props.regions,
      selectRegion: id => emit('selectRegion', id),
      regionMarkers: markers => emit('regionMarkers', markers),
      error: message => { if (!controller.signal.aborted) error.value = message },
      recovering: lost => { if (!controller.signal.aborted) recovering.value = lost },
      progress: message => { if (!controller.signal.aborted) loadingMessage.value = message },
    }, props.quality, controller.signal, props.floor)
    if (controller.signal.aborted) { next.dispose(); return }
    scene = next
    scene.sync(toRaw(props.game))
    scene.setRoomFinishes(toRaw(props.game.roomFinishes))
    scene.setQuality(props.quality)
    scene.setCommunityWinter(props.communityWinter)
    scene.setView(props.layer, props.floor)
    scene.setSelection(props.selection, props.rotation, props.movingUid)
    scene.setDecoration(props.decoration)
    scene.setSelectedFurniture(props.selectedUid ?? null)
    scene.setSelectedPet(props.selectedPetId ?? null)
    scene.toggleGrid(props.grid)
    scene.setDragMode(props.dragMode ?? 'pan')
    scene.setInteractive(props.interactive)
    scene.setSuspended(props.suspended)
    if (pendingFocus) scene.focusRoom(pendingFocus)
  } catch (e) { if (!controller.signal.aborted) error.value = e instanceof Error ? e.message : '场景加载失败。' }
  finally { if (!controller.signal.aborted) loading.value = false }
}
onMounted(loadScene)
watchSceneState(() => props.game, () => scene)
watch(() => [props.selection, props.rotation, props.movingUid] as const, ([kind, rotation, movingUid]) => scene?.setSelection(kind, rotation, movingUid))
watch(() => props.decoration, decoration => scene?.setDecoration(decoration))
watch(() => props.selectedUid, uid => scene?.setSelectedFurniture(uid ?? null))
watch(() => props.selectedPetId, petId => scene?.setSelectedPet(petId ?? null))
watch(() => props.grid, value => scene?.toggleGrid(value))
watch(() => props.dragMode, value => scene?.setDragMode(value ?? 'pan'))
watch(() => props.quality, value => scene?.setQuality(value))
watch(() => [props.layer, props.floor] as const, ([layer, floor]) => scene?.setView(layer, floor))
watch(() => props.communityWinter, value => scene?.setCommunityWinter(value))
watch(() => props.interactive, value => scene?.setInteractive(value), { flush: 'sync' })
watch(() => props.suspended, value => scene?.setSuspended(value), { flush: 'sync' })
onBeforeUnmount(() => { loadingController?.abort(); scene?.dispose() })
function focusRoom(room: Room) {
  if (scene) scene.focusRoom(room)
  else pendingFocus = room
}
defineExpose({
  zoom: (n: number) => scene?.zoom(n), rotate: () => scene?.rotate(), focusHome: () => focusRoom(withFloor({ x: 0, z: 0 }, props.floor)), focusRoom,
  focusPet: (petId: string) => scene?.focusPet(petId), interactPet: (petId: string, action: PetInteraction) => scene?.interactPet(petId, action),
  movePreview: () => scene?.movePreview(), confirmPreview: () => scene?.confirmPreview(),
})
</script>

<template>
  <div ref="host" class="scene-canvas">
    <div role="status">
      <p v-if="residentSpeech && !loading && !recovering && !error" class="resident-speech"
        :data-below="residentSpeech.y < 144 || undefined" :style="{ '--speech-x': `${residentSpeech.x}px`, '--speech-y': `${residentSpeech.y}px` }">
        <strong>{{ residentSpeech.name }}</strong>{{ residentSpeech.line }}
      </p>
    </div>
    <div v-if="recovering" class="scene-state" role="status"><GameIcon name="snow" :size="32" /><span>图形上下文已中断，正在恢复画面…</span><button type="button" @click="loadScene">重新加载画面</button></div>
    <div v-else-if="loading" class="scene-state" role="status"><GameIcon name="snow" :size="32" /><span>{{ loadingMessage }}</span><small>构建你的末日小世界</small></div>
    <div v-else-if="error" class="scene-state scene-error" role="alert"><GameIcon name="warning" :size="28" /><strong>三维场景暂不可用</strong><p>{{ error }}</p><button type="button" @click="loadScene">重试加载</button><small>你仍可使用商店、墙体加固和每日行动。</small></div>
  </div>
</template>
