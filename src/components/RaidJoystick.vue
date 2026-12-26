<script setup lang="ts">
import { ref } from 'vue'

const props = withDefaults(defineProps<{ label: string; disabled?: boolean }>(), { disabled: false })
const emit = defineEmits<{ change: [value: { x: number; y: number }] }>()
const dialRef = ref<HTMLElement>()
const active = ref(false)
const knobX = ref(0)
const knobY = ref(0)
let pointerId: number | null = null
let centerX = 0
let centerY = 0
let maxDistance = 42

function update(event: PointerEvent) {
  let dx = event.clientX - centerX, dy = event.clientY - centerY
  const length = Math.hypot(dx, dy)
  if (length > maxDistance) { dx = dx / length * maxDistance; dy = dy / length * maxDistance }
  knobX.value = dx; knobY.value = dy
  emit('change', { x: dx / maxDistance, y: dy / maxDistance })
}
function start(event: PointerEvent) {
  if (props.disabled || pointerId !== null) return
  event.preventDefault()
  pointerId = event.pointerId
  const host = event.currentTarget as HTMLElement
  const dial = dialRef.value ?? host
  const bounds = dial.getBoundingClientRect()
  centerX = bounds.left + bounds.width / 2
  centerY = bounds.top + bounds.height / 2
  maxDistance = Math.max(30, bounds.width * .36)
  host.setPointerCapture(event.pointerId)
  active.value = true
  update(event)
}
function move(event: PointerEvent) {
  if (event.pointerId !== pointerId) return
  event.preventDefault()
  update(event)
}
function end(event: PointerEvent) {
  if (event.pointerId !== pointerId) return
  pointerId = null; active.value = false
  knobX.value = 0; knobY.value = 0
  emit('change', { x: 0, y: 0 })
}
</script>

<template>
  <div class="raid-joystick" :class="{ active }" role="group" :aria-label="label" @pointerdown="start" @pointermove="move" @pointerup="end" @pointercancel="end" @lostpointercapture="end">
    <div ref="dialRef" class="joystick-dial">
      <div class="joystick-ticks"></div>
      <div class="joystick-base"><i class="joystick-cross"></i><div class="joystick-knob" :style="{ transform: `translate(${knobX}px, ${knobY}px)` }"></div></div>
    </div>
    <span class="joystick-label">{{ label }}</span>
  </div>
</template>
