<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { floorOf, isWallRemoved, roomKey, sharedWallSides, withFloor } from '../game/layout'
import { DEFAULT_FINISHES, finishColorKey, ROOM_FINISH_COLORS, ROOM_STYLES, styleDefaultColor, type FinishesByRoom, type RoomStyleId, type RoomSurface } from '../game/roomFinishes'
import type { Direction, Room } from '../game/types'
import { finishTile } from '../scene/finishPatterns'
import GameIcon from './GameIcon.vue'

const props = defineProps<{ rooms: Room[]; finishes: FinishesByRoom; removedWalls: string[]; floors?: number; activeFloor?: number }>()
const emit = defineEmits<{
  apply: [room: Room, style: RoomStyleId]
  applyColor: [room: Room, surface: RoomSurface, color: string | null, silent?: boolean]
  focus: [room: Room]
  removeWall: [room: Room, side: Direction]
  back: []
  close: []
}>()
const selectedKey = ref(roomKey(withFloor({ x: 0, z: 0 }, props.activeFloor ?? 1)))
const room = computed(() => props.rooms.find(item => roomKey(item) === selectedKey.value) ?? props.rooms[0])
const panels = [{ id: 'floor', name: '地板' }, { id: 'wallpaper', name: '墙纸' }, { id: 'partitions', name: '隔墙' }] as const
const panel = ref<(typeof panels)[number]['id']>('floor')
const surface = computed<RoomSurface>(() => panel.value === 'partitions' ? 'floor' : panel.value)
const partitionNames = { north: '北侧', east: '东侧', south: '南侧', west: '西侧' }
const partitions = computed(() => sharedWallSides(props, room.value).map(side => ({
  side, name: partitionNames[side], removed: isWallRemoved(props, room.value, side),
})))
const installed = computed(() => props.finishes[roomKey(room.value)] ?? DEFAULT_FINISHES)
const activeColor = computed(() => installed.value[finishColorKey(surface.value)])
const colorPresets = computed(() => ROOM_FINISH_COLORS[surface.value])
const isCustomColor = computed(() => !!activeColor.value && !colorPresets.value.some(c => c.hex === activeColor.value))
const pickerValue = computed(() => activeColor.value ?? styleDefaultColor(installed.value[surface.value]))
const swatches = computed(() => ROOM_STYLES.filter(item => item.surface === surface.value))
const sampleImages = new Map<string, string>()
let colorInputTimer: ReturnType<typeof setTimeout> | undefined

function sampleImage(id: RoomStyleId, color?: string) {
  const key = color ? `${id}:${color}` : id
  if (!sampleImages.has(key)) {
    if (color && sampleImages.size > 48) {
      for (const existing of sampleImages.keys()) {
        if (existing.includes(':')) { sampleImages.delete(existing); break }
      }
    }
    sampleImages.set(key, finishTile(id, color).toDataURL())
  }
  return sampleImages.get(key)
}

function selectColor(color: string | null) {
  clearTimeout(colorInputTimer)
  if ((activeColor.value ?? null) === color) return
  emit('applyColor', room.value, surface.value, color, false)
}

function onCustomColorInput(event: Event) {
  const value = (event.target as HTMLInputElement).value.toLowerCase()
  const targetRoom = room.value
  const targetSurface = surface.value
  clearTimeout(colorInputTimer)
  colorInputTimer = setTimeout(() => {
    emit('applyColor', targetRoom, targetSurface, value, true)
  }, 60)
}

function onCustomColorChange(event: Event) {
  clearTimeout(colorInputTimer)
  const value = (event.target as HTMLInputElement).value.toLowerCase()
  emit('applyColor', room.value, surface.value, value, false)
}

function roomName(item: Room) {
  const floor = floorOf(item)
  const label = !item.x && !item.z
    ? ((props.floors ?? 1) > 1 ? '主室' : '地下主室')
    : [item.z && `${item.z < 0 ? '北' : '南'} ${Math.abs(item.z)}`, item.x && `${item.x < 0 ? '西' : '东'} ${Math.abs(item.x)}`].filter(Boolean).join(' · ')
  return (props.floors ?? 1) > 1 ? `地下${floor}层 · ${label}` : label
}

watch(room, value => emit('focus', value), { immediate: true })
onBeforeUnmount(() => clearTimeout(colorInputTimer))
</script>

<template>
  <section id="build-catalog" class="build-tray finishes-tray" aria-label="房间装修" @pointerdown.stop @pointerup.stop @click.stop>
    <header class="build-tray-head">
      <div><strong>房间装修</strong><small>{{ panel === 'partitions' ? '免费打通隔墙' : '免费更换与改色' }}</small></div>
      <button class="build-clear" @click="emit('back')">返回家具</button>
      <button class="icon-button" aria-label="关闭装修" @click="emit('close')"><GameIcon name="close" :size="18" /></button>
    </header>
    <div class="finish-controls">
      <div class="room-picker">
        <GameIcon name="shelter" :size="15" />
        <select v-if="rooms.length > 1" v-model="selectedKey" aria-label="装修房间">
          <option v-for="item in rooms" :key="roomKey(item)" :value="roomKey(item)">{{ roomName(item) }}</option>
        </select>
        <span v-else>{{ roomName(room) }}</span>
      </div>
      <div class="surface-switch" role="group" aria-label="装修部位">
        <button v-for="item in panels" :key="item.id" :aria-pressed="panel === item.id" @click="panel = item.id">{{ item.name }}</button>
      </div>
    </div>
    <div v-if="panel === 'partitions'" class="partitions" role="group" aria-label="相邻隔墙">
      <button v-for="wall in partitions" :key="wall.side" type="button" :disabled="wall.removed" :aria-haspopup="wall.removed ? undefined : 'dialog'" @click="emit('removeWall', room, wall.side)">
        {{ wall.removed ? `${wall.name}已打通` : `打通${wall.name}隔墙` }}
      </button>
      <p v-if="!partitions.length">这个房间暂无相邻房间。</p>
    </div>
    <div v-else class="swatches" role="group" :aria-label="surface === 'floor' ? '地板款式' : '墙纸款式'">
      <button v-for="item in swatches" :key="item.id" :aria-pressed="installed[surface] === item.id" @click="installed[surface] !== item.id && emit('apply', room, item.id)">
        <span class="swatch-tile" :style="{ backgroundImage: `url(${sampleImage(item.id, activeColor)})` }">
          <i v-if="installed[surface] === item.id"><GameIcon name="check" :size="13" :stroke="2.5" /></i>
        </span>
        <span>{{ item.name }}</span>
      </button>
    </div>
    <div v-if="panel !== 'partitions'" class="finish-colors" role="group" :aria-label="surface === 'floor' ? '地板颜色' : '墙纸颜色'">
      <span class="finish-colors-label">配色</span>
      <div class="color-chips">
        <button type="button" class="color-reset" :aria-pressed="!activeColor" title="恢复款式默认原色" @click="selectColor(null)">原色</button>
        <button v-for="preset in colorPresets" :key="preset.id" type="button" class="color-dot" :class="{ active: activeColor === preset.hex }"
          :aria-pressed="activeColor === preset.hex" :aria-label="`${preset.name}`" :title="preset.name"
          :style="{ background: preset.hex }" @click="selectColor(preset.hex)">
          <GameIcon v-if="activeColor === preset.hex" name="check" :size="11" :stroke="2.8" />
        </button>
        <label class="color-custom" :class="{ active: isCustomColor }" title="自定义任意颜色">
          <span class="color-custom-ring" :style="isCustomColor ? { background: activeColor } : undefined"></span>
          <span>自定义</span>
          <input type="color" :value="pickerValue" :aria-label="surface === 'floor' ? '自定义地板颜色' : '自定义墙纸颜色'" @input="onCustomColorInput" @change="onCustomColorChange" />
        </label>
      </div>
    </div>
  </section>
</template>

<style scoped>
.finishes-tray { max-width: 590px; }
.finish-controls, .room-picker, .surface-switch { display: flex; align-items: center; }
.finish-controls { gap: 8px; justify-content: space-between; margin: 0 4px 8px; }
.room-picker { min-width: 0; gap: 6px; font-size: 12px; color: var(--text); }
.room-picker > svg { flex-shrink: 0; color: var(--muted); }
.room-picker select { min-width: 0; min-height: 34px; font: inherit; color: inherit; background: transparent; border: 0; cursor: pointer; }
.room-picker option { background: var(--panel); color: var(--text); }
.surface-switch { flex-shrink: 0; gap: 2px; padding: 2px; border: 1px solid var(--line); border-radius: 10px; }
.surface-switch button { min-height: 34px; padding: 0 11px; border-radius: 7px; font-size: 12px; color: var(--muted); background: transparent; }
.surface-switch button[aria-pressed="true"] { color: var(--text); background: #78add632; }
.partitions { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 4px 6px; }
.partitions button { min-height: 38px; padding: 0 10px; border: 1px solid var(--line); border-radius: 10px; background: transparent; color: var(--text); font-size: 12px; }
.partitions button:hover:not(:disabled) { border-color: var(--accent); background: #78add628; }
.partitions button:disabled { color: var(--muted); opacity: 1; }
.partitions p { margin: 8px 0; color: var(--muted); font-size: 12px; }
.swatches { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; padding: 0 2px 6px; }
.swatches button { min-width: 0; padding: 3px 3px 6px; border: 1px solid var(--line); border-radius: 10px; background: transparent; color: var(--text); font-size: 11px; text-align: left; }
.swatches button:hover, .swatches button[aria-pressed="true"] { border-color: var(--accent); }
.swatches button[aria-pressed="true"] { background: #78add61c; }
.swatches button > span:last-child { display: block; padding: 5px 3px 0; }
.swatch-tile { position: relative; display: block; height: clamp(30px, 6vh, 57px); border-radius: 6px; background-size: 64px 64px; }
.swatch-tile i { position: absolute; right: 4px; top: 4px; display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: #203844; color: white; }
.finish-colors { display: flex; align-items: center; gap: 8px; padding: 6px 4px 2px; border-top: 1px solid var(--line); }
.finish-colors-label { flex-shrink: 0; font-size: 11px; color: var(--muted); }
.color-chips { display: flex; align-items: center; gap: 6px; overflow-x: auto; padding: 2px 0; scrollbar-width: thin; }
.color-reset { flex-shrink: 0; min-height: 26px; padding: 0 9px; border: 1px solid var(--line); border-radius: 999px; background: transparent; color: var(--muted); font-size: 11px; }
.color-reset:hover, .color-reset[aria-pressed="true"] { border-color: var(--accent); color: var(--text); background: #78add628; }
.color-dot { flex-shrink: 0; display: grid; place-items: center; width: 24px; height: 24px; padding: 0; border-radius: 50%; border: 2px solid #ffffff55; box-shadow: inset 0 0 0 1px #00000028; color: #ffffff; text-shadow: 0 1px 2px #00000099; }
.color-dot:hover { transform: scale(1.08); }
.color-dot.active { border-color: var(--accent); box-shadow: 0 0 0 2px #78add655, inset 0 0 0 1px #00000033; }
.color-custom { position: relative; flex-shrink: 0; display: inline-flex; align-items: center; gap: 5px; min-height: 26px; padding: 0 9px 0 5px; border: 1px solid var(--line); border-radius: 999px; color: var(--text); font-size: 11px; cursor: pointer; }
.color-custom:hover, .color-custom.active { border-color: var(--accent); background: #78add624; }
.color-custom-ring { width: 16px; height: 16px; border-radius: 50%; border: 1px solid #ffffff66; background: conic-gradient(#d85a62, #e0a94c, #69a87a, #4f8bc2, #986dc4, #d85a62); }
.color-custom input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
</style>
