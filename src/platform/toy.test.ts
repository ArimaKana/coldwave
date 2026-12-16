import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('official Toy SDK follow adapter', () => {
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('uses the documented result and queries fresh status every time', async () => {
    const query = vi.fn().mockResolvedValueOnce({ status: 'ok', data: { isFollowing: false } }).mockResolvedValueOnce({ status: 'ok', data: { isFollowing: true } })
    vi.stubGlobal('window', { toy: { getAuthorRelation: query } })
    const { isFollowingToyAuthor } = await import('./toy')
    expect(await isFollowingToyAuthor()).toBe(false)
    expect(await isFollowingToyAuthor()).toBe(true)
    expect(query).toHaveBeenCalledTimes(2)
    expect(query).toHaveBeenCalledWith()
  })

  it.each([
    [{ status: 'unauthorized', data: { isFollowing: true } }, '登录'],
    [{ status: 'unsupported' }, 'B 站 App'],
    [{ status: 'toy_context_unavailable' }, 'Toy 页面'],
    [{ status: 'unavailable' }, '检测失败'],
    [{ status: 'denied' }, '允许查询'],
    [{ status: 'ok' }, '检测失败'],
    [{ status: 'ok', data: { isFollowing: 'true' } }, '检测失败'],
  ])('never grants for an unsuccessful or malformed response (%j)', async (response, message) => {
    vi.stubGlobal('window', { toy: { getAuthorRelation: vi.fn().mockResolvedValue(response) } })
    const { isFollowingToyAuthor } = await import('./toy')
    await expect(isFollowingToyAuthor()).rejects.toThrow(message)
  })

  it('releases a stalled request and ignores its late result', async () => {
    let resolve!: (value: unknown) => void
    const query = vi.fn().mockImplementationOnce(() => new Promise(done => { resolve = done })).mockResolvedValue({ status: 'ok', data: { isFollowing: false } })
    vi.stubGlobal('window', { toy: { getAuthorRelation: query } })
    const { isFollowingToyAuthor } = await import('./toy')
    const stalled = expect(isFollowingToyAuthor()).rejects.toThrow('超时')
    await vi.advanceTimersByTimeAsync(12_000)
    await stalled
    resolve({ status: 'ok', data: { isFollowing: true } })
    expect(await isFollowingToyAuthor()).toBe(false)
  })

  it('reports platform rate limits without issuing automatic retries', async () => {
    const query = vi.fn().mockRejectedValue({ type: 'http_error', code: 307044 })
    vi.stubGlobal('window', { toy: { getAuthorRelation: query } })
    const { isFollowingToyAuthor } = await import('./toy')
    await expect(isFollowingToyAuthor()).rejects.toThrow('检测过于频繁')
    expect(query).toHaveBeenCalledOnce()
  })

  it('loads only the official script, shares concurrent loads, and retries after load failure', async () => {
    const scripts: HTMLScriptElement[] = []
    vi.stubGlobal('window', {})
    vi.stubGlobal('document', {
      createElement: () => ({ remove: vi.fn() }),
      head: { appendChild: (script: HTMLScriptElement) => scripts.push(script) },
    })
    const { isFollowingToyAuthor, TOY_SDK_URL } = await import('./toy')
    const first = expect(isFollowingToyAuthor()).rejects.toThrow('加载失败')
    const second = expect(isFollowingToyAuthor()).rejects.toThrow('加载失败')
    expect(scripts).toHaveLength(1)
    expect(scripts[0]!.src).toBe(TOY_SDK_URL)
    scripts[0]!.onerror!(new Event('error'))
    await Promise.all([first, second])
    const retried = isFollowingToyAuthor()
    expect(scripts).toHaveLength(2)
    window.toy = { getAuthorRelation: vi.fn().mockResolvedValue({ status: 'ok', data: { isFollowing: true } }) }
    scripts[1]!.onload!.call(scripts[1]!, new Event('load'))
    expect(await retried).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('Toy SDK cloud storage adapter', () => {
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('shares the official script between cloud storage, follow detection, and device detection', async () => {
    const scripts: HTMLScriptElement[] = []
    vi.stubGlobal('window', { parent: {}, location: { hostname: 'www.bilibilitoy.com', pathname: '/toy/my-game/index.html' } })
    vi.stubGlobal('document', {
      createElement: () => ({ remove: vi.fn() }),
      head: { appendChild: (script: HTMLScriptElement) => scripts.push(script) },
    })
    const { getToyCloudStorage, isFollowingToyAuthor, isPhoneDevice, TOY_SDK_URL } = await import('./toy')
    const opening = getToyCloudStorage()
    const checking = isFollowingToyAuthor()
    const detecting = isPhoneDevice()
    expect(scripts.map(script => script.src)).toEqual([TOY_SDK_URL])
    const getCloudStorage = vi.fn().mockResolvedValue({ test: 'value' })
    const setCloudStorage = vi.fn().mockResolvedValue(undefined)
    window.toy = { getCloudStorage, setCloudStorage, getAuthorRelation: vi.fn().mockResolvedValue({ status: 'ok', data: { isFollowing: true } }), getContainerState: async () => ({ deviceType: 'phone' }) }
    scripts[0]!.onload!.call(scripts[0]!, new Event('load'))
    const cloud = (await opening)!
    expect(await checking).toBe(true)
    expect(await detecting).toBe(true)
    expect(await cloud.getCloudStorage(['test'])).toEqual({ test: 'value' })
    await cloud.setCloudStorage({ test: 'new value' })
    expect(getCloudStorage).toHaveBeenCalledWith(['test'])
    expect(setCloudStorage).toHaveBeenCalledWith({ test: 'new value' })
  })

  it('leaves a standalone page and the Toy preview in local mode', async () => {
    const standalone = { location: { hostname: 'localhost', pathname: '/' } }
    vi.stubGlobal('window', { ...standalone })
    const { getToyCloudStorage } = await import('./toy')
    expect(await getToyCloudStorage()).toBeUndefined()
    vi.stubGlobal('window', {
      location: { hostname: 'www.bilibilitoy.com', pathname: '/toy/preview/game/index.html' },
      toy: { getCloudStorage: vi.fn(), setCloudStorage: vi.fn() },
    })
    expect(await getToyCloudStorage()).toBeUndefined()
  })

  it('releases a stalled cloud read', async () => {
    vi.stubGlobal('window', {
      toy: { getCloudStorage: () => new Promise(() => {}), setCloudStorage: vi.fn() },
    })
    const { getToyCloudStorage } = await import('./toy')
    const cloud = (await getToyCloudStorage())!
    const stalled = expect(cloud.getCloudStorage()).rejects.toThrow('超时')
    // The SDK's own budget is a 10s handshake plus a 10s request.
    await vi.advanceTimersByTimeAsync(12_000)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(13_000)
    await stalled
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('landscape gameplay', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('gates both phones and tablets until the host and viewport have rotated', async () => {
    const { requiresLandscape } = await import('./toy')
    for (const deviceType of ['phone', 'tablet'] as const) {
      expect(requiresLandscape({ deviceType, orientation: 'portrait' }, 844, 390)).toBe(true)
      expect(requiresLandscape({ deviceType, orientation: 'landscape' }, 390, 844)).toBe(true)
      expect(requiresLandscape({ deviceType, orientation: 'landscape' }, 844, 390)).toBe(false)
      expect(requiresLandscape({ deviceType, viewport: { width: 390, height: 844 } }, 844, 390)).toBe(true)
    }
    expect(requiresLandscape({ deviceType: 'desktop', orientation: 'portrait' }, 480, 800)).toBe(false)
  })

  it('uses the browser on standalone mobile devices', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPad)' })
    const { requiresLandscape } = await import('./toy')
    expect(requiresLandscape(undefined, 768, 1024)).toBe(true)
    expect(requiresLandscape(undefined, 1024, 768)).toBe(false)
  })

  it('only treats a top inset taller than the floating menu as a host menu strip', async () => {
    const { hasHostMenu } = await import('./toy')
    const phone = (top: number) => ({ deviceType: 'phone' as const, safeArea: { top, right: 0, bottom: 0, left: 37 } })
    expect(hasHostMenu(phone(54))).toBe(true)
    expect(hasHostMenu(phone(0))).toBe(false)
    expect(hasHostMenu(phone(24))).toBe(false)
    expect(hasHostMenu({ deviceType: 'phone' })).toBe(false)
    expect(hasHostMenu({ ...phone(54), deviceType: 'desktop' })).toBe(false)
  })

  it('requests immersive landscape and ignores a stale read after a newer host event', async () => {
    let notify!: (state: { deviceType: 'phone'; orientation: 'landscape' }) => void
    let resolve!: (state: { deviceType: 'phone'; orientation: 'portrait' }) => void
    const unsubscribe = vi.fn(), changed = vi.fn(), setContainerMode = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('window', { toy: {
      setContainerMode,
      getContainerState: () => new Promise(done => { resolve = done }),
      onContainerChange: (listener: typeof notify) => { notify = listener; return unsubscribe },
    } })
    const { observeToyContainer, requestLandscape } = await import('./toy')
    const observer = observeToyContainer(changed)
    await requestLandscape()
    expect(setContainerMode).toHaveBeenCalledWith({ orientation: 'landscape', immersive: true })
    notify({ deviceType: 'phone', orientation: 'landscape' })
    resolve({ deviceType: 'phone', orientation: 'portrait' })
    await new Promise(done => setTimeout(done, 0))
    expect(changed).toHaveBeenCalledTimes(1)
    expect(changed).toHaveBeenCalledWith({ deviceType: 'phone', orientation: 'landscape' })
    observer.dispose()
    notify({ deviceType: 'phone', orientation: 'landscape' })
    expect(changed).toHaveBeenCalledTimes(1)
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('falls back to a browser lock when Toy rejects the request', async () => {
    const lock = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('document', { fullscreenEnabled: false })
    vi.stubGlobal('window', { toy: { setContainerMode: vi.fn().mockRejectedValue(new Error()) }, screen: { orientation: { lock } } })
    const { requestLandscape } = await import('./toy')
    await requestLandscape()
    expect(lock).toHaveBeenCalledWith('landscape')
  })
})

describe('phone detection at startup', () => {
  const androidPhone = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130 Mobile Safari/537.36'
  const desktop = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36'
  beforeEach(() => vi.stubGlobal('window', { location: { hostname: 'localhost' } }))
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it.each([
    ['phone', desktop, true], ['tablet', androidPhone, false], ['desktop', androidPhone, false],
  ] as const)('prefers the Toy device type %s over browser signals', async (deviceType, userAgent, expected) => {
    vi.stubGlobal('navigator', { userAgent })
    window.toy = { getContainerState: async () => ({ deviceType }) }
    const { isPhoneDevice } = await import('./toy')
    expect(await isPhoneDevice()).toBe(expected)
  })

  it.each([
    [androidPhone, undefined, true],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148', undefined, true],
    ['Mozilla/5.0 (Linux; Android 14)', true, true],
    ['Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Mobile/15E148', undefined, false],
    ['Mozilla/5.0 (Linux; Android 13; SM-X700) Chrome/130 Safari/537.36', false, false],
    [desktop, false, false],
  ] as const)('uses browser signals without the SDK (%s)', async (userAgent, mobile, expected) => {
    vi.stubGlobal('navigator', { userAgent, userAgentData: mobile === undefined ? undefined : { mobile } })
    const { isPhoneDevice } = await import('./toy')
    expect(await isPhoneDevice()).toBe(expected)
  })

  it('recognizes a phone when the Toy host cannot identify it', async () => {
    vi.stubGlobal('navigator', { userAgent: androidPhone })
    const { isPhoneDevice } = await import('./toy')
    window.toy = { getContainerState: async () => ({ deviceType: 'unknown' }) }
    expect(await isPhoneDevice()).toBe(true)
    window.toy = { getContainerState: vi.fn().mockRejectedValue({ type: 'unsupported' }) }
    expect(await isPhoneDevice()).toBe(true)
  })

  it('falls back promptly when the Toy host does not respond', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { userAgent: androidPhone })
    window.toy = { getContainerState: () => new Promise(() => {}) }
    const { isPhoneDevice } = await import('./toy')
    const detected = isPhoneDevice()
    await vi.advanceTimersByTimeAsync(1500)
    expect(await detected).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })
})
