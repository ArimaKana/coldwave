<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CSSProperties } from 'vue'
import { TUTORIAL_STEPS } from '../game/tutorial'
import GameIcon from './GameIcon.vue'

const props = defineProps<{ step: number; cheatMode: boolean }>()
const emit = defineEmits<{ change: [step: number]; close: [] }>()
const current = computed(() => TUTORIAL_STEPS[props.step]!)
const last = computed(() => props.step === TUTORIAL_STEPS.length - 1)
const overlay = ref<HTMLElement>()
const card = ref<HTMLElement>()
const body = ref<HTMLElement>()
const cardStyle = ref<CSSProperties>({ visibility: 'hidden' })
const spotlightStyle = ref<CSSProperties>()
let observer: ResizeObserver | undefined
let target: HTMLElement | null = null
let previousFocus: HTMLElement | null = null
let frame = 0

function position() {
  if (!overlay.value || !card.value) return
  const nextTarget = document.querySelector<HTMLElement>(`[data-tutorial="${current.value.target}"]`)
  if (nextTarget !== target) {
    if (target) observer?.unobserve(target)
    target = nextTarget
    if (target) observer?.observe(target)
  }
  const padding = getComputedStyle(overlay.value)
  const left = parseFloat(padding.paddingLeft), top = parseFloat(padding.paddingTop)
  const right = window.innerWidth - parseFloat(padding.paddingRight)
  const bottom = window.innerHeight - parseFloat(padding.paddingBottom)
  const width = Math.min(400, right - left)
  let maxHeight = bottom - top
  const contentHeight = card.value.scrollHeight + (body.value ? body.value.scrollHeight - body.value.clientHeight : 0) + 2
  const height = Math.min(contentHeight, maxHeight)
  const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
  let x = (left + right - width) / 2, y = (top + bottom - height) / 2
  const rect = target?.getBoundingClientRect()
  if (rect && rect.width && rect.height) {
    const gap = 18
    spotlightStyle.value = { left: `${rect.left - 5}px`, top: `${rect.top - 5}px`, width: `${rect.width + 10}px`, height: `${rect.height + 10}px` }
    x = clamp(rect.left + (rect.width - width) / 2, left, right - width)
    if (rect.top - gap - height >= top) y = rect.top - gap - height
    else if (rect.bottom + gap + height <= bottom) y = rect.bottom + gap
    else if (rect.left - gap - width >= left) { x = rect.left - gap - width; y = clamp(rect.top, top, bottom - height) }
    else if (rect.right + gap + width <= right) { x = rect.right + gap; y = clamp(rect.top, top, bottom - height) }
    else {
      // Short screens keep the target visible and scroll only the guide body.
      const above = rect.top - gap - top, below = bottom - rect.bottom - gap
      maxHeight = Math.max(above, below, 160)
      y = above >= below ? top : rect.bottom + gap
    }
  } else spotlightStyle.value = undefined
  cardStyle.value = { left: `${x}px`, top: `${y}px`, width: `${width}px`, maxHeight: `${maxHeight}px` }
}
function schedulePosition() { cancelAnimationFrame(frame); frame = requestAnimationFrame(position) }
function next() { if (last.value) emit('close'); else emit('change', props.step + 1) }
function keydown(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); emit('close') }
  if (event.key !== 'Tab' || !card.value) return
  const buttons = Array.from(card.value.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
  const first = buttons[0], lastButton = buttons[buttons.length - 1]
  if (event.shiftKey && (document.activeElement === first || document.activeElement === card.value)) { event.preventDefault(); lastButton?.focus() }
  else if (!event.shiftKey && (document.activeElement === lastButton || document.activeElement === card.value)) { event.preventDefault(); first?.focus() }
}
watch(() => props.step, async () => {
  await nextTick()
  if (body.value) body.value.scrollTop = 0
  position()
  card.value?.focus({ preventScroll: true })
})
onMounted(async () => {
  previousFocus = document.activeElement as HTMLElement
  observer = new ResizeObserver(schedulePosition)
  if (overlay.value) observer.observe(overlay.value)
  if (card.value) observer.observe(card.value)
  window.addEventListener('resize', schedulePosition)
  await nextTick()
  position()
  await nextTick()
  card.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
  window.removeEventListener('resize', schedulePosition)
  void nextTick(() => {
    const fallback = document.querySelector<HTMLElement>('[data-tutorial="shop"]')
    const restore = previousFocus?.isConnected && previousFocus !== document.body ? previousFocus : fallback
    restore?.focus({ preventScroll: true })
  })
})
</script>

<template>
  <div ref="overlay" class="tutorial-overlay" :class="{ 'without-target': !spotlightStyle }" @keydown.stop="keydown">
    <div v-if="spotlightStyle" class="tutorial-spotlight" :style="spotlightStyle" aria-hidden="true"></div>
    <section ref="card" class="modal-card tutorial-card" :style="cardStyle" role="dialog" aria-modal="true" aria-labelledby="tutorial-title" aria-describedby="tutorial-description" tabindex="-1">
      <header class="tutorial-header">
        <span><GameIcon name="compass" :size="15" />操作指引 <small>{{ step + 1 }} / {{ TUTORIAL_STEPS.length }}</small></span>
        <button class="text-button" @click="emit('close')">跳过指引<GameIcon name="close" :size="14" /></button>
      </header>
      <div class="tutorial-progress" aria-hidden="true"><i v-for="(_, index) in TUTORIAL_STEPS" :key="index" :class="{ done: index <= step }"></i></div>
      <div ref="body" class="tutorial-body">
        <div class="tutorial-heading"><GameIcon :name="current.icon" :size="23" /><h2 id="tutorial-title">{{ current.title }}</h2></div>
        <p id="tutorial-description">{{ current.description }}</p>
        <ul class="tutorial-items"><li v-for="item in current.items" :key="item.title"><GameIcon :name="item.icon" :size="17" /><div><strong>{{ item.title }}</strong><p>{{ item.text }}</p></div></li></ul>
        <p class="tutorial-hint">{{ current.hint }}<template v-if="cheatMode && current.target === 'actions'"> 当前为作弊模式，行动次数无限，所有操作都不消耗行动。</template></p>
      </div>
      <footer class="tutorial-footer">
        <div><button class="secondary-button" :disabled="step === 0" @click="emit('change', step - 1)"><GameIcon name="back" :size="15" />上一步</button><button class="primary-button" @click="next">{{ last ? '开始准备' : '下一步' }}<GameIcon :name="last ? 'check' : 'right'" :size="16" /></button></div>
        <small>随时可在「设置 → 操作指引」重新查看</small>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.tutorial-overlay { position: fixed; inset: 0; z-index: 40; padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
.tutorial-overlay.without-target { background: #10203380; }
.tutorial-spotlight { position: absolute; border: 2px solid var(--accent); border-radius: 17px; box-shadow: 0 0 0 100vmax #10203380, 0 0 22px #92d5fb45; pointer-events: none; }
.tutorial-card { position: absolute; display: flex; flex-direction: column; width: min(400px, calc(100% - 32px)); padding: 0; overflow: hidden; border-radius: 22px; border: 1px solid var(--line); }
.tutorial-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 20px 6px; flex-shrink: 0; }
.tutorial-header > span { display: flex; align-items: center; gap: 7px; color: var(--accent); font-size: 11px; white-space: nowrap; }
.tutorial-header small { margin-left: 4px; color: var(--muted); font-size: 10px; }
.tutorial-header .text-button { min-height: 36px; font-size: 11px; gap: 4px; margin: 0; }
.tutorial-progress { display: flex; gap: 5px; padding: 0 20px; flex-shrink: 0; }
.tutorial-progress i { height: 3px; flex: 1; background: var(--line); border-radius: 4px; }
.tutorial-progress .done { background: var(--accent); }
.tutorial-body { padding: 20px; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.tutorial-heading { display: flex; align-items: center; gap: 10px; color: var(--accent); margin-bottom: 12px; }
.tutorial-heading > svg { flex-shrink: 0; }
.tutorial-heading h2 { font-size: 20px; margin: 0; letter-spacing: 0; line-height: 1.5; }
.tutorial-body p { color: var(--muted); font-size: 12px; line-height: 1.8; }
.tutorial-items { display: grid; gap: 15px; margin: 20px 0; padding: 0; list-style: none; }
.tutorial-items li { display: flex; align-items: flex-start; gap: 10px; }
.tutorial-items svg { color: var(--accent); flex-shrink: 0; margin-top: 2px; }
.tutorial-items strong { display: block; color: var(--text); font-size: 12px; margin-bottom: 3px; }
.tutorial-body .tutorial-hint { border-left: 2px solid var(--accent); padding-left: 11px; font-size: 11px; }
.tutorial-footer { flex-shrink: 0; border-top: 1px solid var(--line); padding: 14px 20px; }
.tutorial-footer > div { display: flex; justify-content: space-between; gap: 10px; }
.tutorial-footer > small { display: block; margin-top: 12px; text-align: center; color: var(--muted); font-size: 10px; }
@media (max-width: 600px) {
  .tutorial-heading h2 { font-size: 19px; }
  .tutorial-body { padding: 16px; }
  .tutorial-items { gap: 12px; margin: 16px 0; }
  .tutorial-header, .tutorial-footer { padding-inline: 16px; }
  .tutorial-progress { padding-inline: 16px; }
}
@media (max-height: 550px) {
  .tutorial-header { padding-block: 4px; }
  .tutorial-body { padding-block: 12px; }
  .tutorial-footer { padding-block: 8px; }
  .tutorial-footer > small { margin-top: 7px; }
}
</style>
