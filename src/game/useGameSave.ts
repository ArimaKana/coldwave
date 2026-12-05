import { reactive, ref } from 'vue'
import { getToyCloudStorage } from '../platform/toy'
import { CloudSaveConflictError, createCloudGameStore, describeCloudSaveError, type CloudSaveFailure, type CloudSaveFailureReporter } from './cloudSave'
import { readCloudSaveFailure, writeCloudSaveFailure } from './cloudDiagnostics'
import { createGame } from './engine'
import { createGameSaver, loadGame, readLocalSave, serializeSave } from './persistence'
import type { GameState } from './types'

type SaveMode = 'checking' | 'local' | 'cloud'

function gameProgress(game: GameState): string {
  const { player: _position, ...progress } = game
  return JSON.stringify(progress)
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
  let cloud: ReturnType<typeof createCloudGameStore> | undefined
  let saveLocal: (() => boolean) | undefined
  let savedProgress = ''
  let writing: Promise<boolean> | undefined
  let nextWrite: Promise<boolean> | undefined

  function useLocal() {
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
    saveLocal = createGameSaver(game)
    mode.value = 'local'
  }

  async function initialize(): Promise<boolean> {
    const report: CloudSaveFailureReporter = (failure, error) => {
      cloudSaveFailure.value = failure
      writeCloudSaveFailure(failure)
      console.error(`[coldwave] 云存档${failure.operation === 'load' ? '读取' : '写入'}失败`, failure, error)
    }
    let store: ReturnType<typeof createCloudGameStore> | undefined
    try {
      const sdk = await openCloud()
      if (!sdk) { useLocal(); return true }
      store = createCloudGameStore(sdk, cheatMode, report)
      const cloudSave = await store.load()
      cloud = store
      if (cloudSave) {
        Object.assign(game, { playerAppearance: undefined }, cloudSave)
        restored.value = true
        recovered.value = false
      } else {
        restored.value = false
        recovered.value = false
      }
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

  function clearCloudSaveFailure() {
    cloudSaveFailure.value = null
    writeCloudSaveFailure(null)
  }

  function saveCloud(store: ReturnType<typeof createCloudGameStore>): Promise<boolean> {
    if (mode.value !== 'cloud') return Promise.resolve(saveLocal?.() ?? false)
    const progress = gameProgress(game)
    if (progress === savedProgress) return Promise.resolve(true)
    writing = store.save(serializeSave(game)).then(() => {
      savedProgress = progress
      return true
    }, error => {
      if (error instanceof CloudSaveConflictError) {
        // Another page owns the cloud slot now. Keep this page's progress in
        // local storage instead of overwriting the newer save.
        conflict.value = true
        const keep = createGameSaver(game)
        saveLocal = keep
        mode.value = 'local'
        keep()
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

  return { game, mode, restored, recovered, degraded, conflict, cloudSaveFailure, clearCloudSaveFailure, initialize, save }
}
