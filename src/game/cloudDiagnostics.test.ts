import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOUD_FAILURE_NOTICE_INTERVAL_MS, cloudFailureNoticeDue, readCloudSaveFailure, writeCloudSaveFailure } from './cloudDiagnostics'
import type { CloudSaveFailure } from './cloudSave'

const KEY = 'coldwave-cloud-save-failure-v1'
const failure: CloudSaveFailure = {
  at: '2026-12-05T14:00:00.000Z', operation: 'load', errorName: 'Error', errorMessage: 'Not logged in',
  errorType: 'unauthorized', errorCode: 401, format: null, rawBytes: null, payloadBytes: null, chunks: null,
}

describe('cloud save diagnostics', () => {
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

  it('keeps the latest failure across sessions until it is cleared', () => {
    expect(readCloudSaveFailure()).toBeNull()
    writeCloudSaveFailure(failure)
    expect(readCloudSaveFailure()).toEqual(failure)
    writeCloudSaveFailure(null)
    expect(readCloudSaveFailure()).toBeNull()
  })

  it('ignores stored values that are not a failure report', () => {
    local.set(KEY, '{broken')
    expect(readCloudSaveFailure()).toBeNull()
    local.set(KEY, JSON.stringify({ ...failure, at: 1 }))
    expect(readCloudSaveFailure()).toBeNull()
    local.set(KEY, JSON.stringify({ ...failure, operation: 'migrate' }))
    expect(readCloudSaveFailure()).toBeNull()
    local.set(KEY, JSON.stringify([failure]))
    expect(readCloudSaveFailure()).toBeNull()
  })

  it('survives unavailable storage', () => {
    const denied = () => { throw new Error('denied') }
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied, removeItem: denied })
    expect(readCloudSaveFailure()).toBeNull()
    expect(() => writeCloudSaveFailure(failure)).not.toThrow()
    expect(() => writeCloudSaveFailure(null)).not.toThrow()
  })

  it('repeats the failure notice on an interval', () => {
    expect(cloudFailureNoticeDue(0, 1_000)).toBe(true)
    expect(cloudFailureNoticeDue(1_000, 1_000 + CLOUD_FAILURE_NOTICE_INTERVAL_MS - 1)).toBe(false)
    expect(cloudFailureNoticeDue(1_000, 1_000 + CLOUD_FAILURE_NOTICE_INTERVAL_MS)).toBe(true)
  })
})
