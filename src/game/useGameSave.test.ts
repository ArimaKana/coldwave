import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCloudGameStore, formatCloudSaveFailure, parseCloudMarker } from './cloudSave'
import { readLocalSaveMeta, writeLocalSaveMeta } from './localSaveMeta'
import { createGame, endDay } from './engine'
import { useFollowReward } from './followReward'
import { CHEAT_SAVE_KEY, loadGame, parseSave, SAVE_KEY, serializeSave } from './persistence'
import { useGameSave } from './useGameSave'

function gameAt(day: number, cheatMode = false) {
  return { ...createGame(cheatMode), started: true, day }
}

function bulky(day: number) {
  const game = gameAt(day)
  game.logs[0]!.text = Array.from({ length: 3000 }, (_, i) => String.fromCharCode(0x4e00 + (i * 7919) % 2000)).join('')
  return game
}

function cloudStorage() {
  const items: Record<string, string> = {}
  const sdk = {
    getCloudStorage: vi.fn(async () => ({ ...items })),
    setCloudStorage: vi.fn(async (update: Record<string, string>) => { Object.assign(items, update) }),
  }
  return { items, sdk, open: async () => sdk, store: createCloudGameStore(sdk, false) }
}

describe('Toy game saves', () => {
  let local: Map<string, string>
  beforeEach(() => {
    local = new Map()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => local.set(key, value),
      removeItem: (key: string) => local.delete(key),
    })
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('prioritizes existing cloud saves over local saves and mirrors its own cloud writes locally', async () => {
    const { sdk, open, store } = cloudStorage()
    await store.save(serializeSave(gameAt(10)))
    sdk.setCloudStorage.mockClear()
    const localCopy = JSON.stringify(gameAt(3))
    local.set(SAVE_KEY, localCopy)
    local.set(CHEAT_SAVE_KEY, JSON.stringify(gameAt(5, true)))

    const session = useGameSave(false, open)
    expect(session.mode.value).toBe('checking')
    expect(session.save()).toBe(false)
    expect(await session.initialize()).toBe(true)
    expect(session.mode.value).toBe('cloud')
    expect(session.restored.value).toBe(true)
    expect(session.recovered.value).toBe(false)
    expect(session.game.day).toBe(10)
    expect(local.get(SAVE_KEY)).toBe(localCopy)

    session.game.day = 11
    expect(await session.save()).toBe(true)
    expect(await store.load()).toMatchObject({ day: 11 })
    expect(local.get(SAVE_KEY)).not.toBe(localCopy)
    expect(JSON.parse(local.get(SAVE_KEY)!)).toMatchObject({ day: 11 })
    expect(local.has(CHEAT_SAVE_KEY)).toBe(true)
  })

  it('starts a clean cloud session even if a local save exists when the cloud slot is empty', async () => {
    const { sdk, open, store } = cloudStorage()
    const localCopy = JSON.stringify(gameAt(6))
    local.set(SAVE_KEY, localCopy)

    const session = useGameSave(false, open)
    expect(await session.initialize()).toBe(true)
    expect(session.mode.value).toBe('cloud')
    expect(session.restored.value).toBe(false)
    expect(session.game.started).toBe(false)
    expect(session.game.day).toBe(1)
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()
    expect(local.get(SAVE_KEY)).toBe(localCopy)

    session.game.started = true
    session.game.day = 2
    expect(await session.save()).toBe(true)
    expect(await store.load()).toMatchObject({ day: 2, started: true })
    expect(JSON.parse(local.get(SAVE_KEY)!)).toMatchObject({ day: 2, started: true })
  })

  it('saves the ending and checkpoint in cloud and can retry a failed cloud rewind after reload', async () => {
    const { open, sdk, store } = cloudStorage()
    const game = gameAt(7)
    endDay(game)
    game.gameOver = '旅程结束'
    await store.save(serializeSave(game))

    const session = useGameSave(false, open)
    await session.initialize()
    expect(session.mode.value).toBe('cloud')
    const recovery = useFollowReward(session.game, session.save, async () => true)
    sdk.setCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    expect(await recovery.check('rewind')).toMatchObject({ status: 'error' })
    expect(session.game).toMatchObject({ day: 8, gameOver: '旅程结束', previousDay: { day: 7 } })
    expect(await store.load()).toEqual(session.game)
    expect(await recovery.check('rewind')).toMatchObject({ status: 'rewound' })
    expect(await store.load()).toEqual(gameAt(7))
  })

  it('fits a long journal and its checkpoint in the uncompressed cloud slot', async () => {
    vi.stubGlobal('CompressionStream', undefined)
    const { store } = cloudStorage()
    const game = gameAt(7)
    game.logs = Array.from({ length: 100 }, (_, index) => ({
      id: 100 - index, day: 7, text: `第 ${index} 条 ${'避难所日记'.repeat(22)}`, type: 'info',
    }))
    endDay(game)
    expect(new TextEncoder().encode(JSON.stringify(game)).byteLength).toBeGreaterThan(63 * 768)
    await store.save(serializeSave(game))
    expect((await store.load())?.previousDay).toEqual(game.previousDay)
  })

  it.each([
    { label: 'no SDK', openCloud: async () => undefined, expectedReady: true },
    { label: 'SDK open fails', openCloud: async () => { throw new Error('SDK load failed') }, expectedReady: false },
  ])('falls back to local saves when cloud storage is unavailable ($label)', async ({ openCloud, expectedReady }) => {
    local.set(SAVE_KEY, JSON.stringify(gameAt(3)))
    const session = useGameSave(false, openCloud)
    expect(await session.initialize()).toBe(expectedReady)
    expect(session.mode.value).toBe('local')
    expect(session.restored.value).toBe(true)
    expect(session.game.day).toBe(3)
    session.game.day = 4
    expect(session.save()).toBe(true)
    expect(loadGame().state.day).toBe(4)
  })

  it('falls back to local saves when getCloudStorage rejects', async () => {
    const { sdk, open } = cloudStorage()
    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Not logged in'))
    local.set(SAVE_KEY, JSON.stringify(gameAt(3)))
    const session = useGameSave(false, open)
    expect(await session.initialize()).toBe(false)
    expect(session.mode.value).toBe('local')
    expect(session.restored.value).toBe(true)
    expect(session.game.day).toBe(3)
    session.game.day = 4
    expect(session.save()).toBe(true)
    expect(loadGame().state.day).toBe(4)
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()
  })

  it('records a read failure in the diagnostics when the cloud read rejects', async () => {
    const { sdk, open } = cloudStorage()
    const cause = Object.assign(new Error('Not logged in'), { type: 'unauthorized', code: 401 })
    sdk.getCloudStorage.mockRejectedValueOnce(cause)
    const session = useGameSave(false, open)
    expect(await session.initialize()).toBe(false)
    expect(session.mode.value).toBe('local')
    const failure = session.cloudSaveFailure.value
    expect(failure).toMatchObject({
      operation: 'load', errorName: 'Error', errorMessage: 'Not logged in',
      errorType: 'unauthorized', errorCode: 401, format: null, rawBytes: null, payloadBytes: null, chunks: null,
    })
    expect(formatCloudSaveFailure(failure!)).toContain('云存档读取')
    expect(console.error).toHaveBeenCalledWith('[coldwave] 云存档读取失败', failure, cause)
  })

  it('records a read failure when the SDK never opens', async () => {
    const session = useGameSave(false, async () => { throw new Error('SDK load failed') })
    expect(await session.initialize()).toBe(false)
    expect(session.mode.value).toBe('local')
    expect(session.cloudSaveFailure.value).toMatchObject({
      operation: 'load', errorName: 'Error', errorMessage: 'SDK load failed', format: null, chunks: null,
    })
  })

  it('records the stored format and chunk count when the cloud data is incomplete', async () => {
    const { open, items, store } = cloudStorage()
    await store.save(serializeSave(bulky(3)))
    expect(Object.keys(items).length).toBeGreaterThan(2)
    delete items[`${SAVE_KEY}-2`]
    const session = useGameSave(false, open)
    expect(await session.initialize()).toBe(false)
    expect(session.cloudSaveFailure.value).toMatchObject({
      operation: 'load', errorMessage: '云存档数据不完整。', format: 'gzip', rawBytes: null,
      chunks: parseCloudMarker(items[SAVE_KEY]!)!.count,
    })
  })

  it('keeps the latest cloud failure across sessions until it is cleared', async () => {
    const { sdk, open } = cloudStorage()
    const first = useGameSave(false, open)
    await first.initialize()
    sdk.setCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    first.game.started = true
    expect(await first.save()).toBe(false)
    const failure = first.cloudSaveFailure.value
    expect(failure).toMatchObject({ operation: 'autosave', errorMessage: 'Offline' })

    const second = useGameSave(false, open)
    expect(second.cloudSaveFailure.value).toEqual(failure)
    second.clearCloudSaveFailure()
    expect(second.cloudSaveFailure.value).toBeNull()
    expect(useGameSave(false, open).cloudSaveFailure.value).toBeNull()
  })

  it('marks only a session that fell back after a failed cloud read as degraded', async () => {
    const { sdk, open } = cloudStorage()
    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Not logged in'))
    const failed = useGameSave(false, open)
    expect(failed.degraded.value).toBe(false)
    expect(await failed.initialize()).toBe(false)
    expect(failed.degraded.value).toBe(true)

    const standalone = useGameSave(false, async () => undefined)
    expect(await standalone.initialize()).toBe(true)
    expect(standalone.degraded.value).toBe(false)
  })

  it('saves an empty cloud slot only after game progress changes and coalesces changes during a write', async () => {
    const { sdk, open, items, store } = cloudStorage()
    const session = useGameSave(false, open)
    await session.initialize()
    session.game.player = { x: 4, z: 6 }
    expect(await session.save()).toBe(true)
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()

    let finishWrite!: () => void
    sdk.setCloudStorage.mockImplementationOnce(update => new Promise(resolve => {
      finishWrite = () => { Object.assign(items, update); resolve() }
    }))
    session.game.started = true
    const first = session.save()
    await vi.waitFor(() => expect(sdk.setCloudStorage).toHaveBeenCalledTimes(1))
    session.game.day = 2
    const queued = session.save()
    session.game.day = 3
    expect(session.save()).toBe(queued)
    expect(sdk.setCloudStorage).toHaveBeenCalledTimes(1)
    finishWrite()
    expect(await first).toBe(true)
    expect(await queued).toBe(true)
    expect(sdk.setCloudStorage).toHaveBeenCalledTimes(2)
    expect(await store.load()).toMatchObject({ day: 3, started: true })
    expect(JSON.parse(local.get(SAVE_KEY)!)).toMatchObject({ day: 3, started: true })
  })

  it('manually writes the current position even when cloud autosave would skip it', async () => {
    const { sdk, open, store } = cloudStorage()
    const session = useGameSave(false, open)
    await session.initialize()
    session.game.player = { x: 4, z: 6 }
    expect(await session.save()).toBe(true)
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()

    expect(await session.saveManually()).toBe(true)
    expect((await store.load())?.player).toEqual({ x: 4, z: 6 })
  })

  it('recreates a deleted local slot on manual save and resumes autosave', async () => {
    local.set(SAVE_KEY, serializeSave(gameAt(3)))
    const session = useGameSave(false, async () => undefined)
    await session.initialize()
    local.delete(SAVE_KEY)
    expect(session.save()).toBe(false)
    expect(await session.saveManually()).toBe(true)
    expect(loadGame().state.day).toBe(3)

    session.game.day = 4
    expect(session.save()).toBe(true)
    expect(loadGame().state.day).toBe(4)
  })

  it('persists and applies an import after queued cloud saves finish', async () => {
    const { open, sdk, items, store } = cloudStorage()
    const session = useGameSave(false, open)
    await session.initialize()
    let finishWrite!: () => void
    sdk.setCloudStorage.mockImplementationOnce(update => new Promise(resolve => {
      finishWrite = () => { Object.assign(items, update); resolve() }
    }))
    session.game.started = true
    const first = session.save()
    await vi.waitFor(() => expect(sdk.setCloudStorage).toHaveBeenCalledTimes(1))
    session.game.day = 2
    const queued = session.save()

    const backup = gameAt(4)
    endDay(backup)
    const imported = session.saveManually(parseSave(serializeSave(backup))!)
    expect(session.game.day).toBe(2)
    finishWrite()
    expect(await first).toBe(true)
    expect(await queued).toBe(true)
    expect(await imported).toBe(true)
    const restored = { day: 5, previousDay: { day: 4 } }
    expect(session.game).toMatchObject(restored)
    expect(await store.load()).toMatchObject(restored)
    expect(loadGame().state).toMatchObject(restored)
  })

  it('retains current progress after a failed cloud import and lets the player retry', async () => {
    const { open, sdk, store } = cloudStorage()
    await store.save(serializeSave(gameAt(2)))
    const session = useGameSave(false, open)
    await session.initialize()
    sdk.setCloudStorage.mockRejectedValueOnce(new Error('Offline'))

    expect(await session.saveManually(gameAt(8))).toBe(false)
    expect(session.game.day).toBe(2)
    expect((await store.load())?.day).toBe(2)
    expect(await session.saveManually(gameAt(8))).toBe(true)
    expect(session.game.day).toBe(8)
    expect((await store.load())?.day).toBe(8)
  })

  it('keeps an import local when another page has since written to the cloud', async () => {
    const { open, store } = cloudStorage()
    await store.save(serializeSave(gameAt(2)))
    const session = useGameSave(false, open)
    await session.initialize()
    await store.save(serializeSave(gameAt(4)))

    expect(await session.saveManually(gameAt(8))).toBe(true)
    expect(session.conflict.value).toBe(true)
    expect(session.mode.value).toBe('local')
    expect(session.game.day).toBe(8)
    expect(loadGame().state.day).toBe(8)
    expect((await store.load())?.day).toBe(4)
  })

  it('syncs an explicitly imported intro save if the cloud is empty', async () => {
    const { open, sdk, store } = cloudStorage()
    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const session = useGameSave(false, open)
    expect(await session.initialize()).toBe(false)
    const backup = { ...createGame(), seed: 123 }

    expect(await session.saveManually(backup)).toBe(true)
    expect(loadGame().state).toMatchObject({ started: false, seed: 123 })
    expect(await session.reconcile()).toBe('uploaded')
    expect(await store.load()).toMatchObject({ started: false, seed: 123 })
  })

  it('retains the original SDK error and payload diagnostics after a cloud write recovers', async () => {
    const { sdk, open } = cloudStorage()
    const session = useGameSave(false, open)
    await session.initialize()
    const cause = Object.assign(new Error('Not logged in'), { type: 'unauthorized', code: 401 })
    sdk.setCloudStorage.mockRejectedValueOnce(cause)
    session.game.started = true
    expect(await session.save()).toBe(false)

    const failure = session.cloudSaveFailure.value
    expect(failure).toMatchObject({
      operation: 'autosave', errorName: 'Error', errorMessage: 'Not logged in',
      errorType: 'unauthorized', errorCode: 401, format: 'gzip',
      rawBytes: new TextEncoder().encode(JSON.stringify(session.game)).byteLength,
    })
    expect(failure?.payloadBytes).toBeGreaterThan(0)
    expect(failure?.chunks).toBeGreaterThan(0)
    expect(failure?.at).toEqual(expect.any(String))
    expect(formatCloudSaveFailure(failure!)).toContain('SDK code：401')
    expect(formatCloudSaveFailure(failure!)).toContain('云存档自动同步')
    expect(console.error).toHaveBeenCalledWith('[coldwave] 云存档写入失败', failure, cause)

    session.game.day = 2
    expect(await session.save()).toBe(true)
    expect(session.cloudSaveFailure.value).toBe(failure)
  })

  it('splits UTF-8 saves within Toy limits and rejects missing chunks by falling back to local save', async () => {
    // Exercise the uncompressed format too, including a multibyte character crossing a chunk boundary.
    vi.stubGlobal('CompressionStream', undefined)
    const { open, items, store, sdk } = cloudStorage()
    const state = gameAt(3)
    state.logs[0]!.text = '寒潮营地🌨️'.repeat(300)
    await store.save(JSON.stringify(state))
    expect(Object.keys(items).length).toBeGreaterThan(2)
    for (const [name, value] of Object.entries(items)) {
      expect(name).toMatch(/^[a-zA-Z0-9_-]{1,128}$/)
      expect(new TextEncoder().encode(value).length).toBeLessThanOrEqual(1024)
    }
    expect((await store.load())?.logs[0]?.text).toBe(state.logs[0]?.text)

    delete items[`${SAVE_KEY}-2`]
    local.set(SAVE_KEY, JSON.stringify(gameAt(5)))
    const session = useGameSave(false, open)
    sdk.setCloudStorage.mockClear()
    expect(await session.initialize()).toBe(false)
    expect(session.mode.value).toBe('local')
    expect(session.game.day).toBe(5)
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()
  })

  it('reports CloudSaveSizeError diagnostics when an autosave exceeds Toy cloud storage limits', async () => {
    vi.stubGlobal('CompressionStream', undefined)
    const { open, sdk } = cloudStorage()
    const session = useGameSave(false, open)
    await session.initialize()
    session.game.started = true
    session.game.logs[0]!.text = '寒潮'.repeat(10_000)
    expect(await session.save()).toBe(false)
    expect(session.cloudSaveFailure.value).toMatchObject({ operation: 'autosave', errorName: 'CloudSaveSizeError', format: 'json' })
    expect(session.cloudSaveFailure.value?.chunks).toBeGreaterThan(63)
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()
  })

  it('keeps its progress locally and leaves the cloud alone when another page saved in the meantime', async () => {
    const { open, items, store } = cloudStorage()
    await store.save(serializeSave(gameAt(10)))
    const stale = useGameSave(false, open)
    await stale.initialize()
    expect(stale.mode.value).toBe('cloud')
    expect(stale.conflict.value).toBe(false)

    await store.save(serializeSave(gameAt(12)))
    const marker = items[SAVE_KEY]
    stale.game.day = 11
    expect(await stale.save()).toBe(false)
    expect(stale.conflict.value).toBe(true)
    expect(stale.mode.value).toBe('local')
    expect(stale.cloudSaveFailure.value).toMatchObject({ operation: 'autosave', errorName: 'CloudSaveConflictError' })
    expect(items[SAVE_KEY]).toBe(marker)
    expect((await store.load())?.day).toBe(12)
    expect(loadGame().state.day).toBe(11)

    stale.game.day = 13
    expect(stale.save()).toBe(true)
    expect(loadGame().state.day).toBe(13)
    expect((await store.load())?.day).toBe(12)
  })

  it('does not report a conflict while only this session writes to the cloud', async () => {
    const { open, store } = cloudStorage()
    const session = useGameSave(false, open)
    await session.initialize()
    session.game.started = true
    expect(await session.save()).toBe(true)
    session.game.day = 2
    expect(await session.save()).toBe(true)
    expect(session.conflict.value).toBe(false)
    expect(session.mode.value).toBe('cloud')
    expect((await store.load())?.day).toBe(2)
  })

  it('mirrors every cloud write into the local slot with its marker', async () => {
    const { open, items, store } = cloudStorage()
    const session = useGameSave(false, open)
    await session.initialize()
    expect(local.has(SAVE_KEY)).toBe(false)
    session.game.started = true
    expect(await session.save()).toBe(true)
    const marker = items[SAVE_KEY]!
    expect(marker).toMatch(/;t=\d+$/)
    expect(JSON.parse(local.get(SAVE_KEY)!)).toMatchObject({ day: 1, started: true })
    expect(readLocalSaveMeta(false)).toEqual({ savedAt: Number(parseCloudMarker(marker)!.meta.t), pending: false, base: marker })
    session.game.day = 2
    expect(await session.save()).toBe(true)
    expect(items[SAVE_KEY]).not.toBe(marker)
    expect(JSON.parse(local.get(SAVE_KEY)!)).toMatchObject({ day: 2 })
    expect(readLocalSaveMeta(false)?.base).toBe(items[SAVE_KEY])
    expect((await store.load())?.day).toBe(2)
  })

  it('stops mirroring once the mirrored save has been deleted elsewhere', async () => {
    const { open } = cloudStorage()
    const session = useGameSave(false, open)
    await session.initialize()
    session.game.started = true
    expect(await session.save()).toBe(true)
    expect(local.has(SAVE_KEY)).toBe(true)
    local.delete(SAVE_KEY)
    session.game.day = 2
    expect(await session.save()).toBe(true)
    expect(local.has(SAVE_KEY)).toBe(false)
  })

  it('uploads the progress of a degraded session when the cloud answers again', async () => {
    const { open, sdk, items, store } = cloudStorage()
    const first = useGameSave(false, open)
    await first.initialize()
    first.game.started = true
    first.game.day = 11
    expect(await first.save()).toBe(true)
    const base = items[SAVE_KEY]

    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const degraded = useGameSave(false, open)
    expect(await degraded.initialize()).toBe(false)
    expect(degraded.degraded.value).toBe(true)
    expect(degraded.game.day).toBe(11)
    degraded.game.day = 12
    expect(degraded.save()).toBe(true)
    expect(readLocalSaveMeta(false)).toMatchObject({ pending: true, base })

    expect(await degraded.reconcile()).toBe('uploaded')
    expect(degraded.mode.value).toBe('cloud')
    expect(degraded.degraded.value).toBe(false)
    expect((await store.load())?.day).toBe(12)
    expect(JSON.parse(local.get(SAVE_KEY)!).day).toBe(12)
    expect(readLocalSaveMeta(false)).toMatchObject({ pending: false })
    degraded.game.day = 13
    expect(await degraded.save()).toBe(true)
    expect((await store.load())?.day).toBe(13)
  })

  it('stays local while the cloud read keeps failing and reports the failure once', async () => {
    const { open, sdk } = cloudStorage()
    sdk.getCloudStorage.mockRejectedValue(new Error('Offline'))
    const session = useGameSave(false, open)
    expect(await session.initialize()).toBe(false)
    session.game.started = true
    expect(session.save()).toBe(true)
    expect(await session.reconcile()).toBe('failed')
    expect(await session.reconcile()).toBe('failed')
    expect(session.mode.value).toBe('local')
    expect(session.degraded.value).toBe(true)
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalledTimes(2)
  })

  it('adopts the cloud save without writing when a degraded session made no progress', async () => {
    const { open, sdk } = cloudStorage()
    const first = useGameSave(false, open)
    await first.initialize()
    first.game.started = true
    expect(await first.save()).toBe(true)
    sdk.setCloudStorage.mockClear()

    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const degraded = useGameSave(false, open)
    expect(await degraded.initialize()).toBe(false)
    expect(await degraded.reconcile()).toBe('adopted')
    expect(degraded.mode.value).toBe('cloud')
    expect(degraded.degraded.value).toBe(false)
    expect(degraded.game.started).toBe(true)
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()
  })

  it('refuses to upload over a save another page wrote after the degraded session started', async () => {
    const { open, sdk, items, store } = cloudStorage()
    const first = useGameSave(false, open)
    await first.initialize()
    first.game.started = true
    expect(await first.save()).toBe(true)

    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const degraded = useGameSave(false, open)
    expect(await degraded.initialize()).toBe(false)
    degraded.game.day = 3
    expect(degraded.save()).toBe(true)

    const other = createCloudGameStore(sdk, false)
    await other.load()
    await other.save(serializeSave(gameAt(20)))
    const marker = items[SAVE_KEY]

    expect(await degraded.reconcile()).toBe('conflict')
    expect(degraded.conflict.value).toBe(true)
    expect(degraded.mode.value).toBe('local')
    expect(items[SAVE_KEY]).toBe(marker)
    expect((await store.load())?.day).toBe(20)
    expect(loadGame().state.day).toBe(3)
    expect(readLocalSaveMeta(false)).toMatchObject({ pending: false })
    expect(await degraded.reconcile()).toBe('skipped')
  })

  it('uploads a legacy local save only when the degraded session is newer than the cloud', async () => {
    const { open, sdk, items, store } = cloudStorage()
    await store.save(serializeSave(gameAt(10)))
    const marker = items[SAVE_KEY]!
    const session = async (cloudTime: string) => {
      items[SAVE_KEY] = marker.replace(/;t=\d+/, `;t=${cloudTime}`)
      local.set(SAVE_KEY, JSON.stringify(gameAt(5)))
      local.delete(`${SAVE_KEY}-meta`)
      sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
      const degraded = useGameSave(false, open)
      expect(await degraded.initialize()).toBe(false)
      degraded.game.day = 6
      expect(degraded.save()).toBe(true)
      return degraded
    }

    const behind = await session(String(Date.now() + 60_000))
    expect(await behind.reconcile()).toBe('adopted')
    expect(behind.game.day).toBe(10)
    expect((await store.load())?.day).toBe(10)

    const ahead = await session('1')
    expect(await ahead.reconcile()).toBe('uploaded')
    expect((await store.load())?.day).toBe(6)
  })

  it('uploads into an empty cloud slot only after the degraded session made progress', async () => {
    const { open, sdk, store } = cloudStorage()
    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const idle = useGameSave(false, open)
    expect(await idle.initialize()).toBe(false)
    expect(await idle.reconcile()).toBe('adopted')
    expect(idle.mode.value).toBe('cloud')
    expect(idle.restored.value).toBe(false)
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()

    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const played = useGameSave(false, open)
    expect(await played.initialize()).toBe(false)
    played.game.started = true
    played.game.day = 2
    expect(played.save()).toBe(true)
    expect(await played.reconcile()).toBe('uploaded')
    expect((await store.load())?.day).toBe(2)
  })

  it('continues a pending local save in the next session and uploads it', async () => {
    const { open, sdk, store } = cloudStorage()
    const first = useGameSave(false, open)
    await first.initialize()
    first.game.started = true
    first.game.day = 5
    expect(await first.save()).toBe(true)

    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const degraded = useGameSave(false, open)
    expect(await degraded.initialize()).toBe(false)
    degraded.game.day = 6
    expect(degraded.save()).toBe(true)
    expect(readLocalSaveMeta(false)).toMatchObject({ pending: true })

    const next = useGameSave(false, open)
    expect(await next.initialize()).toBe(true)
    expect(next.mode.value).toBe('cloud')
    expect(next.degraded.value).toBe(false)
    expect(next.game.day).toBe(6)
    expect((await store.load())?.day).toBe(6)
    expect(readLocalSaveMeta(false)).toMatchObject({ pending: false })
  })

  it('adopts the cloud save when another page wrote after the pending local save', async () => {
    const { open, sdk, store } = cloudStorage()
    const first = useGameSave(false, open)
    await first.initialize()
    first.game.started = true
    expect(await first.save()).toBe(true)

    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const degraded = useGameSave(false, open)
    expect(await degraded.initialize()).toBe(false)
    degraded.game.day = 7
    expect(degraded.save()).toBe(true)

    const other = createCloudGameStore(sdk, false)
    await other.load()
    await other.save(serializeSave(gameAt(20)))

    const next = useGameSave(false, open)
    expect(await next.initialize()).toBe(true)
    expect(next.mode.value).toBe('cloud')
    expect(next.game.day).toBe(20)
    expect((await store.load())?.day).toBe(20)
  })

  it('never uploads a local save that no degraded session wrote', async () => {
    const { open, sdk } = cloudStorage()
    local.set(SAVE_KEY, JSON.stringify(gameAt(9)))
    writeLocalSaveMeta(false, { savedAt: Date.now(), pending: false, base: null })
    const session = useGameSave(false, open)
    expect(await session.initialize()).toBe(true)
    expect(session.mode.value).toBe('cloud')
    expect(session.game.day).toBe(1)
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()
    expect(await session.reconcile()).toBe('skipped')
  })

  it('runs one cloud retry at a time', async () => {
    const { sdk } = cloudStorage()
    let opens = 0
    const open = async () => { opens++; return sdk }
    sdk.getCloudStorage.mockRejectedValue(new Error('Offline'))
    const session = useGameSave(false, open)
    expect(await session.initialize()).toBe(false)
    const [first, second] = await Promise.all([session.reconcile(), session.reconcile()])
    expect(first).toBe('failed')
    expect(second).toBe('failed')
    expect(opens).toBe(2)
  })

  it('keeps its progress local when another page writes while the retry is uploading', async () => {
    const { open, sdk, items, store } = cloudStorage()
    const first = useGameSave(false, open)
    await first.initialize()
    first.game.started = true
    expect(await first.save()).toBe(true)

    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const degraded = useGameSave(false, open)
    expect(await degraded.initialize()).toBe(false)
    degraded.game.day = 4
    expect(degraded.save()).toBe(true)

    // The retry reads the slot, then another page writes before the upload.
    const read = sdk.getCloudStorage.getMockImplementation()!
    sdk.getCloudStorage.mockImplementationOnce(read)
      .mockImplementationOnce(async () => ({ ...items, [SAVE_KEY]: `${items[SAVE_KEY]};x=1` }))
    expect(await degraded.reconcile()).toBe('conflict')
    expect(degraded.conflict.value).toBe(true)
    expect(degraded.mode.value).toBe('local')
    expect((await store.load())?.day).toBe(1)
    expect(loadGame().state.day).toBe(4)
  })

  it('writes progress made while the retry was uploading', async () => {
    const { open, sdk, items, store } = cloudStorage()
    const first = useGameSave(false, open)
    await first.initialize()
    first.game.started = true
    expect(await first.save()).toBe(true)

    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const degraded = useGameSave(false, open)
    expect(await degraded.initialize()).toBe(false)
    degraded.game.day = 4
    expect(degraded.save()).toBe(true)

    let finishUpload!: () => void
    sdk.setCloudStorage.mockImplementationOnce(update => new Promise<void>(resolve => {
      finishUpload = () => { Object.assign(items, update); resolve() }
    }))
    const retry = degraded.reconcile()
    await vi.waitFor(() => expect(sdk.setCloudStorage).toHaveBeenCalledTimes(2))
    degraded.game.day = 5
    expect(degraded.save()).toBe(true)
    finishUpload()
    expect(await retry).toBe('uploaded')
    await vi.waitFor(() => expect(sdk.setCloudStorage).toHaveBeenCalledTimes(3))
    expect((await store.load())?.day).toBe(5)
  })

  it('refuses to upload after an older game rewrote the marker without a stamp', async () => {
    const { open, sdk, items } = cloudStorage()
    const first = useGameSave(false, open)
    await first.initialize()
    first.game.started = true
    expect(await first.save()).toBe(true)

    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
    const degraded = useGameSave(false, open)
    expect(await degraded.initialize()).toBe(false)
    degraded.game.day = 3
    expect(degraded.save()).toBe(true)

    // An older build rewrites the slot with a marker that carries no stamp.
    items[SAVE_KEY] = items[SAVE_KEY]!.replace(/;.*$/, '')
    const marker = items[SAVE_KEY]
    expect(await degraded.reconcile()).toBe('conflict')
    expect(degraded.conflict.value).toBe(true)
    expect(degraded.mode.value).toBe('local')
    expect(items[SAVE_KEY]).toBe(marker)
  })

  it('trusts the device clock when a legacy local save has no cloud origin', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      vi.setSystemTime(new Date('2026-12-05T12:00:00.000Z'))
      const { open, sdk, store } = cloudStorage()
      await store.save(serializeSave(gameAt(10)))
      local.set(SAVE_KEY, JSON.stringify(gameAt(5)))
      sdk.getCloudStorage.mockRejectedValueOnce(new Error('Offline'))
      const degraded = useGameSave(false, open)
      expect(await degraded.initialize()).toBe(false)
      // This device's clock runs an hour fast, so its local save looks newer
      // than a cloud save another device wrote at the same moment.
      vi.setSystemTime(new Date('2026-12-05T13:00:00.000Z'))
      degraded.game.day = 6
      expect(degraded.save()).toBe(true)
      expect(await degraded.reconcile()).toBe('uploaded')
      expect((await store.load())?.day).toBe(6)
    } finally {
      vi.useRealTimers()
    }
  })
})
