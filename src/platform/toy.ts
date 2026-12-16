// Official API: https://www.bilibili.com/toy/publish/sdk
// Load on demand so standalone players can start without the SDK.
export const TOY_SDK_URL = 'https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js'
const TIMEOUT_MS = 12_000
// The official SDK waits up to 10s for the parent handshake and another 10s for
// the request itself. A shorter cap abandons a read that would still succeed.
const CLOUD_READ_TIMEOUT_MS = 25_000

interface AuthorRelationResponse {
  status: string
  data?: { isFollowing: boolean }
}

export interface ToyCloudStorage {
  getCloudStorage(keys?: string[]): Promise<Record<string, string>>
  setCloudStorage(items: Record<string, string>): Promise<void>
}

export interface ToyContainerState {
  deviceType: 'phone' | 'tablet' | 'desktop' | 'unknown'
  orientation?: 'portrait' | 'landscape'
  viewport?: { width: number; height: number }
  safeArea?: { top: number; right: number; bottom: number; left: number }
}

interface ToySdk extends Partial<ToyCloudStorage> {
  getAuthorRelation?(): Promise<AuthorRelationResponse>
  getContainerState?(): Promise<ToyContainerState>
  onContainerChange?(listener: (state: ToyContainerState) => void): () => void
  setContainerMode?(options: { orientation: 'landscape'; immersive: boolean }): Promise<void>
}

declare global {
  interface Window { toy?: ToySdk }
}

export class ToyFollowError extends Error {}
class ToySdkLoadError extends Error {}

let loading: Promise<ToySdk> | undefined

function loadToySdk(): Promise<ToySdk> {
  if (window.toy) return Promise.resolve(window.toy)
  if (loading) return loading
  loading = new Promise<ToySdk>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TOY_SDK_URL
    script.async = true
    const finish = (error?: ToySdkLoadError) => {
      clearTimeout(timer)
      script.onload = script.onerror = null
      if (error) { script.remove(); reject(error) }
      else resolve(window.toy!)
    }
    const timer = setTimeout(() => finish(new ToySdkLoadError('加载超时，请稍后重试。')), TIMEOUT_MS)
    script.onload = () => finish(window.toy ? undefined : new ToySdkLoadError('暂不可用，请稍后重试。'))
    script.onerror = () => finish(new ToySdkLoadError('加载失败，请检查网络后重试。'))
    document.head.appendChild(script)
  }).catch(error => { loading = undefined; throw error })
  return loading
}

function withTimeout<T>(request: Promise<T>, error: Error, timeoutMs = TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(error), timeoutMs)
  })
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer))
}

async function getHostedToySdk(): Promise<ToySdk | undefined> {
  if (window.toy) return window.toy
  if (/(^|\.)(bilibili\.com|bilibilitoy\.com|bebox\.net)$/i.test(window.location?.hostname ?? '')) return loadToySdk()
}

export async function readToyContainer(): Promise<ToyContainerState | undefined> {
  try {
    return await withTimeout(
      getHostedToySdk().then(sdk => sdk?.getContainerState?.()),
      new Error('设备检测超时。'), 1500,
    )
  } catch { /* Standalone browsers and older Toy hosts can use the browser signals below. */ }
}

export async function isPhoneDevice(): Promise<boolean> {
  const state = await readToyContainer()
  if (state?.deviceType === 'phone') return true
  if (state?.deviceType === 'desktop' || state?.deviceType === 'tablet') return false
  return browserPhone()
}

function browserPhone() {
  const { userAgent, userAgentData } = navigator as Navigator & { userAgentData?: { mobile: boolean } }
  if (/\b(iPad|Tablet)\b/i.test(userAgent)) return false
  return userAgentData?.mobile === true || /\b(iPhone|iPod|Windows Phone)\b|(?:Android|HarmonyOS|OpenHarmony).*\bMobile\b/i.test(userAgent)
}

export function mobileDevice(state?: ToyContainerState) {
  if (state && state.deviceType !== 'unknown') return state.deviceType === 'phone' || state.deviceType === 'tablet'
  return browserPhone() || /iPad|Android|Tablet|HarmonyOS/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) ||
    window.matchMedia('(pointer: coarse)').matches
}

export function requiresLandscape(state: ToyContainerState | undefined, width: number, height: number) {
  if (!mobileDevice(state)) return false
  // A mode request can resolve before the webview has finished rotating.
  if (width <= height) return true
  if (state?.orientation) return state.orientation === 'portrait'
  const viewport = state?.viewport
  return !!viewport && viewport.width > 0 && viewport.width <= viewport.height
}

// The Bilibili app floats its 32px share/close menu at the top right and reports
// the whole strip behind it as the top inset. A landscape notch or status bar is
// always shorter than that menu.
const HOST_MENU_HEIGHT = 32

export function hasHostMenu(state: ToyContainerState | undefined) {
  return mobileDevice(state) && (state?.safeArea?.top ?? 0) > HOST_MENU_HEIGHT
}

export async function requestLandscape() {
  const sdk = window.toy ?? await getHostedToySdk().catch(() => undefined)
  if (sdk?.setContainerMode) {
    try {
      await withTimeout(sdk.setContainerMode({ orientation: 'landscape', immersive: true }), new Error('切换超时'), 4000)
      return
    } catch { /* The web version of the SDK reports unsupported. */ }
  }
  const orientation = window.screen?.orientation as (ScreenOrientation & { lock?(mode: 'landscape'): Promise<void> }) | undefined
  if (!orientation?.lock) throw new Error('请手动旋转屏幕')
  if (!document.fullscreenElement && document.fullscreenEnabled) await document.documentElement.requestFullscreen()
  await orientation.lock('landscape')
}

export function observeToyContainer(changed: (state: ToyContainerState) => void) {
  let disposed = false
  let unsubscribe: (() => void) | undefined
  let revision = 0
  const apply = (state: ToyContainerState) => {
    if (disposed) return
    revision++
    changed(state)
  }
  async function refresh() {
    const started = ++revision
    const state = await readToyContainer()
    if (state && started === revision) apply(state)
  }
  void getHostedToySdk().then(sdk => {
    if (disposed || !sdk) return
    try { unsubscribe = sdk.onContainerChange?.(apply) } catch { /* Older web hosts only support polling. */ }
    void refresh()
  }).catch(() => { /* No SDK. Browser orientation events remain active. */ })
  return { refresh, dispose() { disposed = true; unsubscribe?.() } }
}

export async function getToyCloudStorage(): Promise<ToyCloudStorage | undefined> {
  // The official script uses the parent Toy container for storage. Standalone
  // pages can use an injected SDK without fetching a script they cannot use.
  const location = window.location
  if (location && /^\/toy\/preview(?:\/|$)/.test(location.pathname)) return
  if (!window.toy && window.parent === window) return
  const sdk = await getHostedToySdk()
  const { getCloudStorage, setCloudStorage } = sdk ?? {}
  if (typeof getCloudStorage !== 'function' || typeof setCloudStorage !== 'function') return
  return {
    getCloudStorage: keys => withTimeout(getCloudStorage.call(sdk, keys), new Error('云存档读取超时。'), CLOUD_READ_TIMEOUT_MS),
    setCloudStorage: items => setCloudStorage.call(sdk, items),
  }
}

function statusMessage(status: unknown): string {
  switch (status) {
    case 'unauthorized': return '请先登录 B 站，再检测关注状态。'
    case 'denied':
    case 'user_denied': return '未能获得关注状态，请允许查询后重试。'
    case 'unsupported': return '当前环境不支持关注检测，请在 B 站 App 中打开本游戏后重试。'
    case 'toy_context_unavailable': return '请从 B 站 Toy 页面打开本游戏后重试。'
    case 'timeout': return '关注状态检测超时，请稍后重试。'
    default: return '关注状态检测失败，请稍后重试。'
  }
}

/** Each call queries the host again; a failed request is never treated as "not following". */
export async function isFollowingToyAuthor(): Promise<boolean> {
  try {
    const toy = await loadToySdk()
    if (typeof toy.getAuthorRelation !== 'function') throw new ToySdkLoadError('暂不可用，请稍后重试。')
    const response = await withTimeout(toy.getAuthorRelation(), new ToyFollowError(statusMessage('timeout')))
    if (response?.status !== 'ok') throw new ToyFollowError(statusMessage(response?.status))
    if (typeof response.data?.isFollowing !== 'boolean') throw new ToyFollowError(statusMessage('unavailable'))
    return response.data.isFollowing
  } catch (error) {
    if (error instanceof ToyFollowError) throw error
    if (error instanceof ToySdkLoadError) throw new ToyFollowError(`关注服务${error.message}`)
    const sdkError = error as { type?: unknown; code?: unknown } | null
    if (sdkError?.code === 307044) throw new ToyFollowError('检测过于频繁，请稍后再试。')
    throw new ToyFollowError(statusMessage(sdkError?.type))
  }
}
