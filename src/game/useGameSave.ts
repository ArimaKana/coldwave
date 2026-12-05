import { reactive, ref } from 'vue'
import { getToyCloudStorage } from '../platform/toy'
import { CloudSaveConflictError, createCloudGameStore, describeCloudSaveError, parseCloudMarker, type CloudSaveFailure, type CloudSaveFailureReporter } from './cloudSave'
import { readCloudSaveFailure, writeCloudSaveFailure } from './cloudDiagnostics'
import { createGame } from './engine'
import { readLocalSaveMeta, writeLocalSaveMeta, type LocalSaveMeta } from './localSaveMeta'
import { createGameSaver, loadGame, readLocalSave, saveKey, serializeSave } from './persistence'
import type { GameState } from './types'

type SaveMode = 'checking' | 'local' | 'cloud'

// What a degraded session did when the cloud became reachable again.
export type ReconcileResult = 'uploaded' | 'adopted' | 'conflict' | 'failed' | 'skipped'

// A retry that keeps failing must not rewrite the diagnostic report every minute.
const RETRY_REPORT_INTERVAL_MS = 5 * 60_000

function gameProgress(game: GameState): string {
  const { player: _position, ...progress } = game
  return JSON.stringify(progress)
}

// The write time a marker carries, or null when an older build wrote it.
function markerTime(marker: string | null): number | null {
  const time = marker === null ? undefined : parseCloudMarker(marker)?.meta.t
  return time && /^\d{1,16}$/.test(time) ? Number(time) : null
}

export function useGameSave(cheatMode: boolean, openCloud = getToyCloudStorage) {
  const game = reactive(createGame(cheatMode))
  const restored = ref(false)
  const recovered = ref(false)
  const mode = ref<SaveMode>('checking')
  const cloudSaveFailure = ref<CloudSaveFailure | null>(readCloudSaveFailure())
  // True when this session fell back to local saves after the cloud failed to open or read.
  const degraded = ref(false)
  // True when another page updated the cloud save and this session stopped writing to it.
  const conflict = ref(false)
  const localKey = saveKey(cheatMode)
  let cloud: ReturnType<typeof createCloudGameStore> | undefined
  let saveLocal: (() => boolean) | undefined
  let savedProgress = ''
  let writing: Promise<boolean> | undefined
  let nextWrite: Promise<boolean> | undefined
  let reconciling: Promise<ReconcileResult> | undefined
  // The local slot's metadata when this session loaded it, and the progress it held.
  let baseMeta: LocalSaveMeta | null = null
  let baseProgress = ''
  let lastLocalSavedAt: number | null = null
  let retryReportedAt = 0
  let retryReportedMessage = ''
  // The mirror stops once the save it wrote has been deleted elsewhere.
  let mirrorStored = false
  let mirrorCleared = false

  const report: CloudSaveFailureReporter = (failure, error) => {
    cloudSaveFailure.value = failure
    writeCloudSaveFailure(failure)
    console.error(`[coldwave] 云存档${failure.operation === 'load' ? '读取' : '写入'}失败`, failure, error)
  }
  const reportRetry: CloudSaveFailureReporter = (failure, error) => {
    const now = Date.now()
    if (failure.errorMessage === retryReportedMessage && now - retryReportedAt < RETRY_REPORT_INTERVAL_MS) return
    retryReportedAt = now
    retryReportedMessage = failure.errorMessage
    report(failure, error)
  }

  // The cloud holds a save this session must not overwrite, so its own progress
  // stays local and is not offered for upload later.
  function keepLocalOnly() {
    conflict.value = true
    if (lastLocalSavedAt !== null) writeLocalSaveMeta(cheatMode, { savedAt: lastLocalSavedAt, pending: false, base: baseMeta?.base ?? null })
  }

  function localSaver() {
    const saver = createGameSaver(game)
    return () => {
      const saved = saver()
      if (saved) {
        lastLocalSavedAt = Date.now()
        // Only a session that fell back after a failed cloud read may upload this save later.
        writeLocalSaveMeta(cheatMode, { savedAt: lastLocalSavedAt, pending: degraded.value && !conflict.value, base: baseMeta?.base ?? null })
      }
      return saved
    }
  }

  // Keep the last cloud save locally so a later session whose cloud read fails
  // shows that save instead of an older one. The raw value is the uploaded text.
  function writeMirror(raw: string, marker: string, savedAt: number) {
    const meta: LocalSaveMeta = { savedAt, pending: false, base: marker }
    baseMeta = meta
    if (mirrorCleared) return
    try {
      if (mirrorStored && localStorage.getItem(localKey) === null) { mirrorCleared = true; return }
      localStorage.setItem(localKey, raw)
      mirrorStored = true
    } catch { /* The cloud save is authoritative; a missing mirror only costs the fallback. */ }
    writeLocalSaveMeta(cheatMode, meta)
  }

  function useLocal() {
    baseMeta = readLocalSaveMeta(cheatMode)
    const current = readLocalSave(cheatMode)
    if (current !== null) {
      const loaded = loadGame(cheatMode, current)
      Object.assign(game, { playerAppearance: undefined }, loaded.state)
      restored.value = loaded.restored
      recovered.value = loaded.recovered
    } else {
      restored.value = false
      recovered.value = false
    }
    baseProgress = gameProgress(game)
    saveLocal = localSaver()
    mode.value = 'local'
  }

  // A degraded session that ended before it could sync leaves a pending local
  // save. The next session continues it so that progress reaches the cloud.
  function continuesPendingSave(marker: string | null): boolean {
    const meta = readLocalSaveMeta(cheatMode)
    if (!meta?.pending || readLocalSave(cheatMode) === null) return false
    if (marker === null) return true
    if (meta.base !== null) return marker === meta.base
    const cloudSavedAt = markerTime(marker)
    return cloudSavedAt === null || meta.savedAt > cloudSavedAt
  }

  async function initialize(): Promise<boolean> {
    let store: ReturnType<typeof createCloudGameStore> | undefined
    try {
      const sdk = await openCloud()
      if (!sdk) { useLocal(); return true }
      store = createCloudGameStore(sdk, cheatMode, report)
      const cloudSave = await store.load()
      const marker = store.lastMarker()
      if (continuesPendingSave(marker)) {
        degraded.value = true
        useLocal()
        await reconcile()
        return true
      }
      cloud = store
      if (cloudSave) {
        Object.assign(game, { playerAppearance: undefined }, cloudSave)
        restored.value = true
        recovered.value = false
      } else {
        restored.value = false
        recovered.value = false
      }
      baseMeta = marker === null ? null : { savedAt: markerTime(marker) ?? Date.now(), pending: false, base: marker }
      savedProgress = gameProgress(game)
      mode.value = 'cloud'
      return true
    } catch (error) {
      // The store reports its own read failures; an SDK that never opened has none.
      if (!store) {
        report({
          at: new Date().toISOString(),
          operation: 'load',
          ...describeCloudSaveError(error),
          format: null,
          rawBytes: null,
          payloadBytes: null,
          chunks: null,
        }, error)
      }
      degraded.value = true
      useLocal()
      return false
    }
  }

  // A degraded session retries when the cloud becomes reachable again. Only a
  // degraded session uploads local progress, and never over a save another page
  // wrote after this session's base.
  async function reconcile(): Promise<ReconcileResult> {
    if (mode.value !== 'local' || !degraded.value || conflict.value) return 'skipped'
    if (reconciling) return reconciling
    const attempt = (async (): Promise<ReconcileResult> => {
      let store: ReturnType<typeof createCloudGameStore> | undefined
      try {
        const sdk = await openCloud()
        if (!sdk) return 'skipped'
        store = createCloudGameStore(sdk, cheatMode, reportRetry)
        const cloudSave = await store.load()
        const marker = store.lastMarker()
        const base = baseMeta?.base ?? null
        const dirty = (baseMeta?.pending ?? false) || gameProgress(game) !== baseProgress
        const localSavedAt = lastLocalSavedAt ?? baseMeta?.savedAt ?? Date.now()
        const cloudSavedAt = markerTime(marker)
        let upload: boolean
        if (cloudSave === null) upload = dirty && game.started
        else if (base === null) upload = dirty && (cloudSavedAt === null || localSavedAt > cloudSavedAt)
        else upload = marker === base && dirty
        // Someone else wrote after this session's base: the cloud holds a newer save.
        if (!upload && cloudSave !== null && base !== null && marker !== base) {
          keepLocalOnly()
          return 'conflict'
        }
        if (upload) {
          const raw = serializeSave(game)
          const progress = gameProgress(game)
          const written = await store.save(raw)
          cloud = store
          mode.value = 'cloud'
          degraded.value = false
          savedProgress = progress
          writeMirror(raw, written.marker, written.savedAt)
          // A local save that landed while the upload ran holds newer progress.
          if (gameProgress(game) !== progress) void saveCloud(store)
          return 'uploaded'
        }
        if (cloudSave !== null && marker !== null) {
          Object.assign(game, { playerAppearance: undefined }, cloudSave)
          restored.value = true
          recovered.value = false
          writeMirror(serializeSave(game), marker, cloudSavedAt ?? Date.now())
        } else {
          // An empty slot keeps the local save it did not use.
          restored.value = false
          recovered.value = false
          baseMeta = null
        }
        cloud = store
        mode.value = 'cloud'
        degraded.value = false
        savedProgress = gameProgress(game)
        baseProgress = savedProgress
        return 'adopted'
      } catch (error) {
        if (error instanceof CloudSaveConflictError) {
          keepLocalOnly()
          return 'conflict'
        }
        // The store reports its own failures; an SDK that never opened has none.
        if (!store) {
          reportRetry({
            at: new Date().toISOString(),
            operation: 'load',
            ...describeCloudSaveError(error),
            format: null,
            rawBytes: null,
            payloadBytes: null,
            chunks: null,
          }, error)
        }
        return 'failed'
      } finally {
        reconciling = undefined
      }
    })()
    reconciling = attempt
    return attempt
  }

  function clearCloudSaveFailure() {
    cloudSaveFailure.value = null
    writeCloudSaveFailure(null)
  }

  function saveCloud(store: ReturnType<typeof createCloudGameStore>): Promise<boolean> {
    if (mode.value !== 'cloud') return Promise.resolve(saveLocal?.() ?? false)
    const progress = gameProgress(game)
    if (progress === savedProgress) return Promise.resolve(true)
    const raw = serializeSave(game)
    writing = store.save(raw).then(written => {
      savedProgress = progress
      writeMirror(raw, written.marker, written.savedAt)
      return true
    }, error => {
      if (error instanceof CloudSaveConflictError) {
        // Another page owns the cloud slot now. Keep this page's progress in
        // local storage instead of overwriting the newer save.
        conflict.value = true
        saveLocal = localSaver()
        mode.value = 'local'
        saveLocal()
      }
      return false
    }).finally(() => { writing = undefined })
    return writing
  }

  function save(): boolean | Promise<boolean> {
    if (mode.value === 'local') return saveLocal?.() ?? false
    if (mode.value !== 'cloud' || !cloud) return false
    const store = cloud
    // While a write is running, one follow-up write takes the latest state.
    if (nextWrite) return nextWrite
    if (!writing) return saveCloud(store)
    nextWrite = writing.then(() => {
      nextWrite = undefined
      return saveCloud(store)
    })
    return nextWrite
  }

  return { game, mode, restored, recovered, degraded, conflict, cloudSaveFailure, clearCloudSaveFailure, initialize, reconcile, save }
}
