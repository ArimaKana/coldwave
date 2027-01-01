import { onBeforeUnmount, onUpdated, ref, shallowRef, useTemplateRef, watch, type Ref } from 'vue'
import {
  isControlId, loadRaidControlLayout, placeRaidControl,
  type RaidControlId, type RaidControlLayout, type RaidLayoutSize,
} from '../game/raidLayout'

// Keep the same layout across loadout and combat even if the host blocks storage.
export const raidControlLayout = shallowRef(loadRaidControlLayout())

export function useRaidControls(layout: Ref<RaidControlLayout>) {
  const controlPanel = useTemplateRef<HTMLElement>('controlPanel')
  const panelSize = ref({ width: 0, height: 0 })
  const controlSizes = ref<Partial<Record<RaidControlId, RaidLayoutSize>>>({})
  let layoutFrame = 0
  let panelObserver: ResizeObserver | undefined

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

  function refreshLayoutMetrics() {
    const panel = controlPanel.value
    if (!panel) return
    const rect = panel.getBoundingClientRect()
    if (rect.width !== panelSize.value.width || rect.height !== panelSize.value.height) {
      panelSize.value = { width: rect.width, height: rect.height }
    }
    const next: Partial<Record<RaidControlId, RaidLayoutSize>> = {}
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
      refreshLayoutMetrics()
    })
  }

  function controlStyle(id: RaidControlId) {
    const point = layout.value[id]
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
    }
  }

  // Contextual buttons (e.g. reload and rescue) appear without resizing the panel.
  onUpdated(() => {
    if (controlPanel.value && Object.keys(layout.value).length) scheduleLayoutMetrics()
  })
  onBeforeUnmount(() => {
    cancelAnimationFrame(layoutFrame)
    panelObserver?.disconnect()
  })

  return { controlPanel, controlStyle }
}
