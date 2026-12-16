import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { hasHostMenu, mobileDevice, observeToyContainer, requestLandscape, requiresLandscape, type ToyContainerState } from './toy'

export function useLandscape() {
  const container = shallowRef<ToyContainerState>()
  const size = () => ({ width: window.innerWidth, height: window.innerHeight })
  const viewport = shallowRef(size())
  const mobile = computed(() => mobileDevice(container.value))
  const blocked = computed(() => requiresLandscape(container.value, viewport.value.width, viewport.value.height))
  const hostMenu = computed(() => hasHostMenu(container.value))
  const insets = computed(() => {
    const area = container.value?.safeArea
    if (!mobile.value || !area) return
    return {
      '--toy-top': `${area.top}px`, '--toy-bottom': `${area.bottom}px`,
      '--toy-left': `${area.left}px`, '--toy-right': `${area.right}px`,
    }
  })
  const switching = ref(false)
  const manual = ref(false)
  let observer: ReturnType<typeof observeToyContainer> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  function resize() {
    viewport.value = size()
    clearTimeout(timer)
    timer = setTimeout(() => { void observer?.refresh() }, 200)
  }
  async function rotate() {
    if (switching.value) return
    switching.value = true
    manual.value = false
    try {
      await requestLandscape()
      await observer?.refresh()
    } catch { /* Keep the prompt available for manual rotation and retries. */ }
    finally {
      viewport.value = size()
      manual.value = blocked.value
      switching.value = false
    }
  }
  onMounted(() => {
    observer = observeToyContainer(state => {
      container.value = state
      viewport.value = size()
    })
    window.addEventListener('resize', resize)
    window.screen?.orientation?.addEventListener('change', resize)
  })
  onBeforeUnmount(() => {
    observer?.dispose()
    clearTimeout(timer)
    window.removeEventListener('resize', resize)
    window.screen?.orientation?.removeEventListener('change', resize)
  })
  return { mobile, blocked, hostMenu, insets, switching, manual, rotate }
}
