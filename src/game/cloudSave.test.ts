import { describe, expect, it, vi } from 'vitest'
import { CloudSaveConflictError, createCloudGameStore, parseCloudMarker } from './cloudSave'
import { createGame } from './engine'
import { SAVE_KEY, serializeSave } from './persistence'

function raw(day: number) {
  return serializeSave({ ...createGame(false), started: true, day })
}

function cloudStorage(initial: Record<string, string> = {}) {
  const items: Record<string, string> = { ...initial }
  const sdk = {
    getCloudStorage: vi.fn(async (keys?: string[]) => keys?.length
      ? Object.fromEntries(Object.entries(items).filter(([name]) => keys.includes(name)))
      : { ...items }),
    setCloudStorage: vi.fn(async (update: Record<string, string>) => { Object.assign(items, update) }),
  }
  return { items, sdk }
}

// A slot written by a game that predates the marker tail.
function legacyItems(text: string) {
  const bytes = new TextEncoder().encode(text)
  const count = Math.ceil(bytes.length / 768)
  const items: Record<string, string> = { [SAVE_KEY]: `json:${count}` }
  for (let index = 0; index < count; index++) {
    items[`${SAVE_KEY}-${index + 1}`] = btoa(String.fromCharCode(...bytes.subarray(index * 768, (index + 1) * 768)))
  }
  return items
}

describe('cloud save marker', () => {
  it('reads markers with and without metadata', () => {
    expect(parseCloudMarker('gzip:5')).toEqual({ format: 'gzip', count: 5, meta: {} })
    expect(parseCloudMarker('json:12;r=abc-123;t=1796480000000')).toEqual({
      format: 'json', count: 12, meta: { r: 'abc-123', t: '1796480000000' },
    })
    expect(parseCloudMarker('gzip:3;l=Zm9vLmJhcg==;v2=1')).toEqual({
      format: 'gzip', count: 3, meta: { l: 'Zm9vLmJhcg==', v2: '1' },
    })
  })

  it.each([
    'gzip:0', 'gzip:64', 'gzip:5;', 'gzip:5;r=', 'gzip:5;R=1', 'gzip:5;=a', 'gzip:5;1r=a',
    `gzip:5;r=${'x'.repeat(129)}`, 'gzip:5:1', 'deflate:5', 5, null,
  ])('rejects a marker it cannot read (%j)', value => {
    expect(parseCloudMarker(value)).toBeNull()
  })

  it('reads a marker with metadata keys it does not know', async () => {
    const items = legacyItems(raw(9))
    items[SAVE_KEY] = `${items[SAVE_KEY]};t=1796480000000;l=Zm9vLmJhcg==`
    expect(await createCloudGameStore(cloudStorage(items).sdk, false).load()).toMatchObject({ day: 9 })
  })
})

describe('cloud save writes', () => {
  it('stamps every write and still reads a marker written before stamps existed', async () => {
    const { items, sdk } = cloudStorage()
    const store = createCloudGameStore(sdk, false)
    const written = await store.save(raw(4))
    expect(items[SAVE_KEY]).toBe(written.marker)
    expect(items[SAVE_KEY]).toMatch(/^gzip:\d+;r=[a-z0-9]+;t=\d+$/)
    expect(parseCloudMarker(written.marker)?.meta.t).toBe(String(written.savedAt))
    expect(sdk.getCloudStorage).toHaveBeenCalledWith([SAVE_KEY])
    expect(await store.load()).toMatchObject({ day: 4 })

    const legacy = cloudStorage(legacyItems(raw(7)))
    const older = createCloudGameStore(legacy.sdk, false)
    expect(await older.load()).toMatchObject({ day: 7 })
    await older.save(raw(8))
    expect(parseCloudMarker(legacy.items[SAVE_KEY])?.meta.r).toEqual(expect.any(String))
    expect(await older.load()).toMatchObject({ day: 8 })
  })

  it('reports the marker it last read or wrote', async () => {
    const { sdk } = cloudStorage()
    const store = createCloudGameStore(sdk, false)
    expect(store.lastMarker()).toBeNull()
    expect(await store.load()).toBeNull()
    expect(store.lastMarker()).toBeNull()
    const written = await store.save(raw(2))
    expect(store.lastMarker()).toBe(written.marker)
    expect(await store.load()).toMatchObject({ day: 2 })
    expect(store.lastMarker()).toBe(written.marker)
  })

  it('refuses to overwrite a save another page wrote after this one loaded it', async () => {
    const { items, sdk } = cloudStorage()
    const report = vi.fn()
    const stale = createCloudGameStore(sdk, false, report)
    expect(await stale.load()).toBeNull()
    const other = createCloudGameStore(sdk, false)
    await other.save(raw(10))
    const marker = items[SAVE_KEY]

    await expect(stale.save(raw(3))).rejects.toBeInstanceOf(CloudSaveConflictError)
    expect(sdk.setCloudStorage).toHaveBeenCalledTimes(1)
    expect(items[SAVE_KEY]).toBe(marker)
    expect(await stale.load()).toMatchObject({ day: 10 })
    expect(report).toHaveBeenCalledWith(expect.objectContaining({
      operation: 'autosave', errorName: 'CloudSaveConflictError', errorMessage: '云存档已在其他页面更新。',
    }), expect.any(CloudSaveConflictError))
  })

  it('refuses to overwrite when another page saved while this one was open', async () => {
    const { sdk } = cloudStorage()
    const first = createCloudGameStore(sdk, false)
    await first.save(raw(5))
    const open = createCloudGameStore(sdk, false)
    expect(await open.load()).toMatchObject({ day: 5 })
    await first.save(raw(6))
    await expect(open.save(raw(5))).rejects.toBeInstanceOf(CloudSaveConflictError)
    expect(await first.load()).toMatchObject({ day: 6 })
  })

  it('refuses to overwrite a marker an older game wrote without a stamp', async () => {
    const { items, sdk } = cloudStorage()
    const store = createCloudGameStore(sdk, false)
    await store.save(raw(5))
    Object.assign(items, legacyItems(raw(2)))
    await expect(store.save(raw(6))).rejects.toBeInstanceOf(CloudSaveConflictError)
    expect(await store.load()).toMatchObject({ day: 2 })
  })

  it('keeps writing while the marker is still the one this store wrote', async () => {
    const { items, sdk } = cloudStorage()
    const store = createCloudGameStore(sdk, false)
    await store.save(raw(1))
    const first = items[SAVE_KEY]
    await store.save(raw(2))
    expect(items[SAVE_KEY]).not.toBe(first)
    expect(await store.load()).toMatchObject({ day: 2 })
  })

  it('continues after a write the host applied but reported as failed', async () => {
    const { items, sdk } = cloudStorage()
    const store = createCloudGameStore(sdk, false)
    sdk.setCloudStorage.mockImplementationOnce(async (update: Record<string, string>) => {
      Object.assign(items, update)
      throw new Error('timeout')
    })
    await expect(store.save(raw(1))).rejects.toThrow('timeout')
    await store.save(raw(2))
    expect(await store.load()).toMatchObject({ day: 2 })
  })

  it('does not write when the marker cannot be re-read', async () => {
    const { sdk } = cloudStorage()
    const report = vi.fn()
    const store = createCloudGameStore(sdk, false, report)
    await store.save(raw(1))
    sdk.getCloudStorage.mockRejectedValueOnce(new Error('Not logged in'))
    await expect(store.save(raw(2))).rejects.toThrow('Not logged in')
    expect(sdk.setCloudStorage).toHaveBeenCalledTimes(1)
    expect(await store.load()).toMatchObject({ day: 1 })
    expect(report).toHaveBeenLastCalledWith(
      expect.objectContaining({ operation: 'autosave', errorName: 'Error', errorMessage: 'Not logged in' }),
      expect.any(Error),
    )
  })

  it('refuses to write over a marker that is not text', async () => {
    const { sdk } = cloudStorage()
    const store = createCloudGameStore(sdk, false)
    sdk.getCloudStorage.mockResolvedValueOnce({ [SAVE_KEY]: 42 } as unknown as Record<string, string>)
    await expect(store.save(raw(1))).rejects.toThrow('云存档格式无效。')
    expect(sdk.setCloudStorage).not.toHaveBeenCalled()
  })
})
