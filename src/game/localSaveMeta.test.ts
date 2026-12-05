import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readLocalSaveMeta, writeLocalSaveMeta, type LocalSaveMeta } from './localSaveMeta'
import { CHEAT_SAVE_KEY, SAVE_KEY } from './persistence'

const KEY = `${SAVE_KEY}-meta`
const meta: LocalSaveMeta = { savedAt: 1_796_480_000_000, pending: true, base: 'gzip:3;r=abc;t=1796480000000' }

describe('local save metadata', () => {
  let local: Map<string, string>
  beforeEach(() => {
    local = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => { local.set(key, value) },
      removeItem: (key: string) => { local.delete(key) },
    })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('keeps metadata beside the raw save and separates game modes', () => {
    expect(readLocalSaveMeta(false)).toBeNull()
    writeLocalSaveMeta(false, meta)
    expect(local.get(KEY)).toBe(JSON.stringify(meta))
    expect(readLocalSaveMeta(false)).toEqual(meta)
    expect(readLocalSaveMeta(true)).toBeNull()
    writeLocalSaveMeta(true, { ...meta, pending: false, base: null })
    expect(local.get(`${CHEAT_SAVE_KEY}-meta`)).toBeTruthy()
    expect(readLocalSaveMeta(false)).toEqual(meta)
    writeLocalSaveMeta(false, null)
    expect(readLocalSaveMeta(false)).toBeNull()
  })

  it.each([
    '{broken',
    JSON.stringify([meta]),
    JSON.stringify({ ...meta, savedAt: '1' }),
    JSON.stringify({ ...meta, savedAt: null }),
    JSON.stringify({ ...meta, pending: 1 }),
    JSON.stringify({ ...meta, base: 5 }),
    JSON.stringify({ ...meta, base: '' }),
    JSON.stringify({ ...meta, base: 'x'.repeat(257) }),
  ])('ignores a stored value that is not metadata (%s)', value => {
    local.set(KEY, value)
    expect(readLocalSaveMeta(false)).toBeNull()
  })

  it('survives unavailable storage', () => {
    const denied = () => { throw new Error('denied') }
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied, removeItem: denied })
    expect(readLocalSaveMeta(false)).toBeNull()
    expect(() => writeLocalSaveMeta(false, meta)).not.toThrow()
    expect(() => writeLocalSaveMeta(false, null)).not.toThrow()
  })
})
