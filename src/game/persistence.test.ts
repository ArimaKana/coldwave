import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGame, endDay, expandShelter, placeBuilding, removeRoomWall, resolveEvent } from './engine'
import { plotVisibility, roomWallKey } from './layout'
import { CHEAT_SAVE_KEY, createGameSaver, loadGame, parseSave, SAVE_KEY, saveGame, serializeSave } from './persistence'
import { loadTutorialProgress, saveTutorialProgress } from './tutorial'

describe('saved shared walls', () => {
  it('loads legacy layouts with doors and round-trips removed walls and furniture across the old seam', () => {
    const state = createGame(true)
    const origin = state.rooms[0]!
    expect(expandShelter(state, 'east').ok).toBe(true)
    expect(parseSave(JSON.stringify({ ...state, removedWalls: undefined }))).toEqual(state)

    expect(endDay(state).ok).toBe(true)
    expect(resolveEvent(state, 1).ok).toBe(true)
    expect(removeRoomWall(state, origin, 'east').ok).toBe(true)
    expect(placeBuilding(state, 'table', { x: 7, z: 3 }, 0).ok).toBe(true)
    expect(parseSave(serializeSave(state))).toMatchObject({
      removedWalls: state.removedWalls, buildings: state.buildings, previousDay: { removedWalls: [] },
    })
    expect(endDay(state).ok).toBe(true)
    expect(parseSave(serializeSave(state))).toMatchObject({ previousDay: { removedWalls: state.removedWalls, buildings: state.buildings } })
  })

  it('rejects removed-wall keys for exterior walls, nonexistent floors or duplicates', () => {
    const state = createGame(true)
    const origin = state.rooms[0]!
    expect(expandShelter(state, 'east').ok).toBe(true)
    for (const removedWalls of [
      [roomWallKey(origin, 'south')],
      [roomWallKey({ ...origin, floor: 2 }, 'east')],
      [roomWallKey(origin, 'east'), roomWallKey({ x: 1, z: 0 }, 'west')],
    ]) {
      expect(parseSave(JSON.stringify({ ...state, removedWalls }))).toBeNull()
    }
  })
})

describe('autosave after clearing browser storage', () => {
  let storage: Map<string, string>
  beforeEach(() => {
    storage = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    })
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it.each([false, true])('shows first-play guidance for a fresh game (cheat=%s)', cheatMode => {
    const loaded = loadGame(cheatMode)
    expect(loaded.restored).toBe(false)
    expect(loadTutorialProgress(loaded.restored && loaded.state.started)).toBe(0)
  })

  it.each([false, true])('keeps announcement history in the selected save, including legacy saves (cheat=%s)', cheatMode => {
    const state = { ...createGame(cheatMode), started: true, day: 5 }
    storage.set(cheatMode ? CHEAT_SAVE_KEY : SAVE_KEY, JSON.stringify({ ...state, readAnnouncementVersions: undefined }))
    const loaded = loadGame(cheatMode)
    expect(loaded).toEqual({ state, restored: true, recovered: false })
    loaded.state.readAnnouncementVersions.push('0.2.0', '0.3.0')
    expect(saveGame(loaded.state)).toBe(true)
    expect(loadGame(cheatMode).state.readAnnouncementVersions).toEqual(['0.2.0', '0.3.0'])
    expect(loadGame(!cheatMode).state.readAnnouncementVersions).toEqual([])
  })

  it.each([false, true])('loads a full 5×5 save in place and continues south (cheat=%s)', cheatMode => {
    const state = createGame(cheatMode)
    state.started = true
    state.day = 20
    state.credits = 15000
    state.resources.materials = 300
    state.survivors.push({ id: 'resident', name: '林岚', profession: 'engineer', joined: 12 })
    for (let z = -4; z <= 0; z++) for (let x = -2; x <= 2; x++) {
      if (x || z) state.rooms.push({ x, z })
    }
    state.expansion = 24
    state.roomFinishes['-2,-4'] = { floor: 'oak', wallpaper: 'sage' }
    state.player = { x: -14, z: -30 }
    state.buildings.push({ uid: 'northern-purifier', kind: 'purifier', x: -15, z: -31, rotated: false })
    storage.set(cheatMode ? CHEAT_SAVE_KEY : SAVE_KEY, JSON.stringify({ ...state, worldVersion: 1 }))
    const loaded = loadGame(cheatMode)
    expect(loaded).toEqual({ state, recovered: false, restored: true })
    const map = plotVisibility(loaded.state)
    expect(map.at(-3, -4)).toBe('clearing')
    expect(map.at(-3, 1)).toBe('clearing')
    expect(map.at(-4, -4)).toBe('hidden')
    expect(map.at(-3, -5)).toBe('hidden')
    expect(expandShelter(loaded.state, 'south').ok).toBe(true)
    expect(saveGame(loaded.state)).toBe(true)
    const reloaded = loadGame(cheatMode)
    expect(reloaded).toEqual(loaded)
    expect(plotVisibility(reloaded.state).at(1, 2)).toBe('clearing')
  })

  it.each([false, true])('does not restore a cleared save during unload (cheat=%s)', cheatMode => {
    const state = createGame(cheatMode)
    const flushSave = createGameSaver(state)
    expect(flushSave()).toBe(true)
    state.started = true
    state.day = 4
    expect(flushSave()).toBe(true)
    saveTutorialProgress(null)

    storage.clear()
    expect(flushSave()).toBe(false)
    expect(storage.size).toBe(0)
    const reloaded = loadGame(cheatMode)
    expect(reloaded.restored).toBe(false)
    expect(reloaded.state.day).toBe(1)
    expect(loadTutorialProgress(reloaded.restored && reloaded.state.started)).toBe(0)
  })

  it('does not let a pending autosave recreate deleted progress', () => {
    vi.useFakeTimers()
    const state = createGame()
    const flushSave = createGameSaver(state)
    flushSave()
    state.started = true
    setTimeout(flushSave, 250)
    storage.clear()
    vi.advanceTimersByTime(300)
    expect(storage.size).toBe(0)
    expect(flushSave()).toBe(false)
  })

  it('keeps normal autosave, refresh and restart working', () => {
    const state = createGame()
    const flushSave = createGameSaver(state)
    expect(flushSave()).toBe(true)
    state.started = true
    state.day = 4
    expect(flushSave()).toBe(true)
    const loaded = loadGame()
    expect(loaded).toMatchObject({ restored: true, state: { started: true, day: 4 } })
    expect(loadTutorialProgress(loaded.restored && loaded.state.started)).toBeNull()
    Object.assign(state, createGame())
    expect(flushSave()).toBe(true)
    expect(loadGame().state).toMatchObject({ started: false, day: 1 })
  })

  it('respects deletion of an existing save before its first autosave', () => {
    saveGame(createGame())
    const flushSave = createGameSaver(loadGame().state)
    storage.delete(SAVE_KEY)
    expect(flushSave()).toBe(false)
    expect(storage.has(SAVE_KEY)).toBe(false)
  })

  it('does not overwrite a new session after detecting deletion', () => {
    const oldState = createGame()
    oldState.started = true; oldState.day = 4
    const flushOldSave = createGameSaver(oldState)
    flushOldSave()
    storage.clear()
    expect(flushOldSave()).toBe(false)
    saveGame(createGame())
    expect(flushOldSave()).toBe(false)
    expect(loadGame().state.day).toBe(1)
  })

  it('keeps normal and cheat save deletion independent', () => {
    const normal = createGame(), cheat = createGame(true)
    const flushNormal = createGameSaver(normal), flushCheat = createGameSaver(cheat)
    flushNormal(); flushCheat()
    storage.delete(CHEAT_SAVE_KEY)
    normal.day = 4
    expect(flushNormal()).toBe(true)
    expect(flushCheat()).toBe(false)
    expect(loadGame().state.day).toBe(4)
    expect(storage.has(CHEAT_SAVE_KEY)).toBe(false)
  })

  it('treats a corrupt save as a fresh game and replaces it on save', () => {
    storage.set(CHEAT_SAVE_KEY, '{broken')
    const loaded = loadGame(true)
    expect(loaded).toMatchObject({ restored: false, recovered: true })
    expect(loadTutorialProgress(loaded.restored && loaded.state.started)).toBe(0)
    expect(createGameSaver(loaded.state)()).toBe(true)
    expect(loadGame(true).restored).toBe(true)
  })

  it('keeps running when browser storage is unavailable', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('Storage is unavailable') },
      setItem: () => { throw new Error('Storage is unavailable') },
    })
    const loaded = loadGame(true)
    expect(loaded.restored).toBe(false)
    expect(loadTutorialProgress(loaded.restored && loaded.state.started)).toBe(0)
    expect(createGameSaver(loaded.state)()).toBe(false)
  })
})
