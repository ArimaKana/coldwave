import { reactive, ref } from 'vue'
import { getToyCloudStorage } from '../platform/toy'
import { createCloudGameStore, type CloudSaveFailure } from './cloudSave'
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
  const cloudSaveFailure = ref<CloudSaveFailure | null>(null)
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
    try {
      const sdk = await openCloud()
      if (!sdk) { useLocal(); return true }
      const store = createCloudGameStore(sdk, cheatMode, (failure, error) => {
        cloudSaveFailure.value = failure
        console.error('[coldwave] 云存档写入失败', failure, error)
      })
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
    } catch {
      useLocal()
      return false
    }
  }

  function saveCloud(store: ReturnType<typeof createCloudGameStore>): Promise<boolean> {
    const progress = gameProgress(game)
    if (progress === savedProgress) return Promise.resolve(true)
    writing = store.save(serializeSave(game)).then(() => {
      savedProgress = progress
      return true
    }, () => false).finally(() => { writing = undefined })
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

  return { game, mode, restored, recovered, cloudSaveFailure, initialize, save }
}
