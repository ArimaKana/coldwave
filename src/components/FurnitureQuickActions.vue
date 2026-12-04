<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { positionFurnitureActions, type ScreenRect } from '../ui/furnitureActions'
import GameIcon from './GameIcon.vue'

const props = defineProps<{ anchor: ScreenRect; label: string; placement?: { canRotate: boolean; canConfirm: boolean } }>()
const emit = defineEmits<{ close: []; move: []; rotate: []; confirm: [] }>()
const panel = ref<HTMLElement>()
const size = ref(props.placement ? { width: 202, height: 54 } : { width: 240, height: 130 })
const viewport = ref<ScreenRect>({ left: 8, top: 8, right: window.innerWidth - 8, bottom: window.innerHeight - 8 })
const obstacles = ref<ScreenRect[]>([])
const position = computed(() => positionFurnitureActions(props.anchor, size.value, viewport.value, obstacles.value))
const tail = computed(() => {
  const p = position.value
  if (!p || !props.placement) return
  if (p.top + size.value.height <= props.anchor.top) return 'above'
  if (p.top >= props.anchor.bottom) return 'below'
})
const tailX = computed(() => Math.max(12, Math.min(size.value.width - 12, (props.anchor.left + props.anchor.right) / 2 - (position.value?.left ?? 0))))
const obstaclesSelector = props.placement ? '.scene-actions button, .build-tray, .build-placement' : '.scene-actions button'
let observer: ResizeObserver | undefined
function measure() {
  const hud = document.querySelector('.hud-top')?.getBoundingClientRect()
  const dock = document.querySelector('.game-dock')?.getBoundingClientRect()
  viewport.value = { left: 8, top: (hud?.bottom ?? 0) + 8, right: window.innerWidth - 8, bottom: (dock?.top ?? window.innerHeight) - 8 }
  obstacles.value = [...document.querySelectorAll(obstaclesSelector)].map(element => element.getBoundingClientRect())
  if (panel.value) size.value = { width: panel.value.offsetWidth, height: panel.value.offsetHeight }
}
onMounted(() => {
  observer = new ResizeObserver(measure)
  if (panel.value) observer.observe(panel.value)
  for (const element of document.querySelectorAll('.hud-top, .game-dock, .build-tray, .build-placement')) observer.observe(element)
  window.addEventListener('resize', measure)
  measure()
})
onBeforeUnmount(() => { observer?.disconnect(); window.removeEventListener('resize', measure) })

// A button must receive its own press. A release which reveals the bubble cannot
// confirm the preview, even when a browser retargets the subsequent click.
let press: { id: number; button: HTMLButtonElement; x: number; y: number } | null = null
function startAction(event: PointerEvent) {
  const button = (event.target as Element).closest('button')
  if (!button || button.disabled || !event.isPrimary || event.button !== 0) return
  press = { id: event.pointerId, button, x: event.clientX, y: event.clientY }
  button.setPointerCapture(event.pointerId)
}
function trackAction(event: PointerEvent) {
  if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 7) press = null
}
function activate(button: HTMLButtonElement) {
  if (button.disabled) return
  switch (button.dataset.action) {
    case 'move': emit('move'); break
    case 'rotate': emit('rotate'); break
    case 'confirm': emit('confirm'); break
    case 'cancel': emit('close')
  }
}
function endAction(event: PointerEvent) {
  trackAction(event)
  if (press?.id !== event.pointerId) return
  const { button } = press
  press = null
  if (button.contains(document.elementFromPoint(event.clientX, event.clientY))) activate(button)
}
function keyboardAction(event: MouseEvent) {
  const button = (event.target as Element).closest('button')
  if (button && event.detail === 0 && !(event as PointerEvent).pointerType) activate(button)
}
</script>

<template>
  <section ref="panel" class="furniture-quick-actions" :class="{ 'placement-bubble': placement }" role="group" :aria-label="label + (placement ? '试摆操作' : '快捷操作')" :data-tail="tail" :style="{ left: `${position?.left ?? 0}px`, top: `${position?.top ?? 0}px`, '--tail-x': tailX + 'px', maxHeight: `${Math.max(44, viewport.bottom - viewport.top)}px`, visibility: position ? 'visible' : 'hidden' }" @pointerdown.stop @pointerup.stop @click.stop @wheel.stop>
    <div v-if="placement" class="placement-commands" @pointerdown="startAction" @pointermove="trackAction" @pointerup="endAction" @pointercancel="press = null" @lostpointercapture="press = null" @click="keyboardAction">
      <button data-action="move">移动</button>
      <button data-action="rotate" :disabled="!placement.canRotate" :title="placement.canRotate ? '旋转 90°' : '壁挂家具自动朝向室内'">旋转</button>
      <button data-action="confirm" :disabled="!placement.canConfirm">确认</button>
      <button data-action="cancel">取消</button>
    </div>
    <template v-else>
      <header><strong>{{ label }}</strong><button class="icon-button" aria-label="关闭家具操作" @click="$emit('close')"><GameIcon name="close" :size="16" /></button></header>
      <slot />
    </template>
  </section>
</template>
