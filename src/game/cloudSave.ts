import type { ToyCloudStorage } from '../platform/toy'
import { parseSave, saveKey } from './persistence'

// Reserve 64 keys per game mode, including one format and chunk count marker.
// Each 768-byte chunk becomes at most 1024 ASCII bytes in Base64.
const MAX_CHUNKS = 63
const CHUNK_BYTES = 768

export class CloudSaveSizeError extends Error {}

export type CloudSaveOperation = 'autosave' | 'load'

export interface CloudSaveFailure {
  at: string
  operation: CloudSaveOperation
  errorName: string
  errorMessage: string
  errorType?: string
  errorCode?: string | number
  // Read failures only know these once the marker or payload has been decoded.
  format: 'gzip' | 'json' | null
  rawBytes: number | null
  payloadBytes: number | null
  chunks: number | null
}

export type CloudSaveFailureReporter = (failure: CloudSaveFailure, error: unknown) => void

export function describeCloudSaveError(error: unknown) {
  const fields = error && typeof error === 'object' ? error as Record<string, unknown> : {}
  let message: string
  if (error instanceof Error) message = error.message
  else if (typeof fields.message === 'string') message = fields.message
  else if (typeof fields.msg === 'string') message = fields.msg
  else if (typeof error === 'string') message = error
  else {
    try { message = JSON.stringify(error) ?? String(error) } catch { message = String(error) }
  }
  const code = fields.code
  return {
    errorName: error instanceof CloudSaveSizeError ? 'CloudSaveSizeError'
      : typeof fields.name === 'string' ? fields.name
        : error instanceof Error ? error.name : 'Error',
    errorMessage: message,
    ...(typeof fields.type === 'string' ? { errorType: fields.type } : {}),
    ...(typeof code === 'string' || typeof code === 'number' ? { errorCode: code } : {}),
  }
}

export function formatCloudSaveFailure(failure: CloudSaveFailure): string {
  return [
    `时间：${failure.at}`,
    `操作：${failure.operation === 'load' ? '云存档读取' : '云存档自动同步'}`,
    `错误：${failure.errorName}: ${failure.errorMessage}`,
    ...(failure.errorType !== undefined ? [`SDK type：${failure.errorType}`] : []),
    ...(failure.errorCode !== undefined ? [`SDK code：${failure.errorCode}`] : []),
    `编码格式：${failure.format ?? '未知'}`,
    `JSON 字节数：${failure.rawBytes ?? '未知'}`,
    `编码字节数：${failure.payloadBytes ?? '未知'}`,
    `分片数：${failure.chunks ?? '未知'}`,
  ].join('\n')
}

export function createCloudGameStore(storage: ToyCloudStorage, cheatMode: boolean, reportFailure?: CloudSaveFailureReporter) {
  const key = saveKey(cheatMode)
  const chunkKey = (index: number) => `${key}-${index + 1}`

  async function load() {
    let format: 'gzip' | 'json' | null = null
    let count: number | null = null
    let rawBytes: number | null = null
    try {
      const items = await storage.getCloudStorage()
      if (!items || typeof items !== 'object' || Array.isArray(items)) throw new Error('云存档响应无效。')
      if (items[key] === undefined && items[chunkKey(0)] === undefined) return null
      const marker = items[key]?.match(/^(gzip|json):([1-9]\d?)$/)
      if (!marker) throw new Error('云存档格式无效。')
      format = marker[1] as 'gzip' | 'json'
      count = Number(marker[2])
      if (count > MAX_CHUNKS) throw new Error('云存档格式无效。')

      const parts = Array.from({ length: count }, (_, index) => items[chunkKey(index)])
      if (parts.some(part => typeof part !== 'string' || !part.length || part.length > 1024)) {
        throw new Error('云存档数据不完整。')
      }
      const bytes = Uint8Array.from(atob(parts.join('')), byte => byte.charCodeAt(0))
      const raw = format === 'gzip'
        ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
        : new TextDecoder().decode(bytes)
      rawBytes = new TextEncoder().encode(raw).byteLength
      const state = parseSave(raw)
      if (!state || state.cheatMode !== cheatMode) throw new Error('云存档无法读取。')
      return state
    } catch (error) {
      reportFailure?.({
        at: new Date().toISOString(),
        operation: 'load',
        ...describeCloudSaveError(error),
        format,
        rawBytes,
        payloadBytes: null,
        chunks: count,
      }, error)
      throw error
    }
  }

  async function save(raw: string) {
    const compressed = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'
    const rawData = new TextEncoder().encode(raw)
    let bytes: Uint8Array | undefined
    let count: number | undefined
    try {
      bytes = compressed
        ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
        : rawData
      count = Math.ceil(bytes.length / CHUNK_BYTES)
      if (count > MAX_CHUNKS) throw new CloudSaveSizeError('存档超过云端容量，无法同步到云端。')

      // Use one batch for the marker and chunks. Leftover keys from longer saves
      // stay within the same quota and are ignored based on the new marker.
      const items: Record<string, string> = { [key]: `${compressed ? 'gzip' : 'json'}:${count}` }
      for (let index = 0; index < count; index++) {
        const start = index * CHUNK_BYTES
        items[chunkKey(index)] = btoa(String.fromCharCode(...bytes.subarray(start, start + CHUNK_BYTES)))
      }
      await storage.setCloudStorage(items)
    } catch (error) {
      reportFailure?.({
        at: new Date().toISOString(),
        operation: 'autosave',
        ...describeCloudSaveError(error),
        format: compressed ? 'gzip' : 'json',
        rawBytes: rawData.byteLength,
        payloadBytes: bytes?.byteLength ?? null,
        chunks: count ?? null,
      }, error)
      throw error
    }
  }

  return { load, save }
}
