<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GameIcon from './GameIcon.vue'
import RaidJoystick from './RaidJoystick.vue'
import { meleeWeapon, type RaidLoadout } from '../game/extraction'
import { FIREARMS, isFirearm } from '../game/firearms'
import { isControlId, normalizeRaidControlCenter, placeRaidControl, saveRaidControlLayout, type RaidControlId } from '../game/raidLayout'
import { raidControlLayout, useRaidControls } from '../ui/useRaidControls'

const props = defineProps<{
  weapon: RaidLoadout['weapon']
  axe?: boolean
  ammo: number
  usingMelee?: boolean
  firstAid: number
  revive: boolean
  suspended: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const carriedGun = computed(() => isFirearm(props.weapon) ? FIREARMS[props.weapon] : null)
const gunAvailable = computed(() => carriedGun.value && props.ammo > 0 && !props.usingMelee)
const meleeSlot = computed(() => meleeWeapon(props))
const layoutEditor = ref<HTMLDialogElement>()
const draftLayout = ref({ ...raidControlLayout.value })
const hasCustomDraft = computed(() => Object.keys(draftLayout.value).length > 0)
const { controlPanel, controlStyle } = useRaidControls(draftLayout)
const draggingControl = ref<RaidControlId | null>(null)
let dragPointer: number | null = null
let dragOffsetX = 0
let dragOffsetY = 0

function dragClass(id: RaidControlId) {
  return draggingControl.value === id ? 'layout-dragging' : undefined
}

function startControlDrag(event: PointerEvent) {
  if (event.button !== 0 || dragPointer !== null) return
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

function resetDraftLayout() {
  endControlDrag()
  draftLayout.value = {}
}

function save() {
  raidControlLayout.value = saveRaidControlLayout(draftLayout.value)
  emit('close')
}

// Release the modal while the landscape prompt is visible, keeping the draft.
function syncDialog() {
  endControlDrag()
  if (props.suspended) layoutEditor.value?.close()
  else layoutEditor.value?.showModal()
}
watch(() => props.suspended, syncDialog, { flush: 'post' })
function stopDragging() { endControlDrag() }
onMounted(() => {
  syncDialog()
  window.addEventListener('blur', stopDragging)
  document.addEventListener('visibilitychange', stopDragging)
})
onBeforeUnmount(() => {
  endControlDrag()
  layoutEditor.value?.close()
  window.removeEventListener('blur', stopDragging)
  document.removeEventListener('visibilitychange', stopDragging)
})
</script>

<template>
  <dialog
    ref="layoutEditor"
    class="raid-layout-editor raid-mobile"
    aria-label="自定义键位"
    @keydown.esc.prevent.stop="emit('close')"
    @keydown.tab.stop
    @cancel.prevent="emit('close')"
  >
    <header class="layout-editor-bar">
      <span class="layout-editor-title"><GameIcon name="move" :size="16" /><strong>自定义键位</strong><small>拖动按钮调整位置</small></span>
      <div class="layout-editor-actions">
        <button type="button" class="layout-editor-cancel" @click="emit('close')">取消</button>
        <button type="button" class="layout-editor-reset" :disabled="!hasCustomDraft" @click="resetDraftLayout">恢复默认</button>
        <button type="button" class="layout-editor-done" @click="save"><GameIcon name="check" :size="14" />完成</button>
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
          <button type="button" class="raid-aid-button" data-layout-control="aid" :class="dragClass('aid')" :style="controlStyle('aid')"><GameIcon name="firstAid" :size="17" /><small>{{ firstAid }}</small></button>
        </div>
        <button v-if="carriedGun" type="button" class="raid-switch-button reload" data-layout-control="reload" :class="dragClass('reload')" :style="controlStyle('reload')"><GameIcon :name="carriedGun.ammo" :size="14" /><span>换弹</span></button>
        <button v-if="carriedGun && ammo > 0" type="button" class="raid-switch-button" data-layout-control="switch" :class="dragClass('switch')" :style="controlStyle('switch')"><GameIcon :name="gunAvailable ? meleeSlot : weapon" :size="14" /><span>{{ gunAvailable ? '近战' : '切枪' }}</span></button>
        <button v-if="revive" type="button" class="raid-context-button revive" data-layout-control="revive" :class="dragClass('revive')" :style="controlStyle('revive')"><GameIcon name="defibrillator" :size="18" /><span>按住救援</span></button>
        <button type="button" class="raid-context-button search" data-layout-control="search" :class="dragClass('search')" :style="controlStyle('search')"><GameIcon name="search" :size="18" /><span>按住搜刮</span></button>
        <button type="button" class="raid-context-button extract" data-layout-control="extract" :class="dragClass('extract')" :style="controlStyle('extract')"><GameIcon name="extract" :size="18" /><span>按住撤离</span></button>
      </div>
      <button v-if="gunAvailable" type="button" class="raid-attack-button" data-layout-control="attack" :class="dragClass('attack')" :style="controlStyle('attack')"><GameIcon name="weapon" :size="25" /><span>开火</span></button>
      <button v-else type="button" class="raid-attack-button melee" data-layout-control="attack" :class="dragClass('attack')" :style="controlStyle('attack')"><GameIcon :name="meleeSlot" :size="30" /><span>{{ meleeSlot === 'axe' ? '挥斧' : '出拳' }}</span></button>
    </section>
  </dialog>
</template>
