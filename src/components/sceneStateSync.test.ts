import { afterEach, describe, expect, it, vi } from 'vitest'
import { isProxy, nextTick, reactive, shallowRef, toRaw } from 'vue'
import { createGame } from '../game/engine'
import { generateAppearance } from '../game/appearance'
import { roomWallKey } from '../game/layout'
import type { GameState } from '../game/types'
import { watchSceneState } from './sceneStateSync'

const stops: (() => void)[] = []
afterEach(() => { stops.splice(0).forEach(stop => stop()) })

function setup() {
  const game = shallowRef(reactive(createGame()))
  let current = toRaw(game.value)
  const scene = {
    sync: vi.fn((state: GameState) => { current = state }),
    updateState: vi.fn((state: GameState) => { current = state }),
    setRoomFinishes: vi.fn(),
  }
  stops.push(watchSceneState(() => game.value, () => scene))
  return { game, scene, current: () => current }
}

describe('scene state subscriptions', () => {
  it('keeps walking and nonvisual updates off the expensive scene synchronization path', async () => {
    const { game, scene, current } = setup()
    for (let step = 0; step < 4; step++) {
      game.value.player = { x: 3, z: step + 2 }
      await nextTick()
    }
    game.value.player.x = 4
    await nextTick()
    expect(scene.updateState).toHaveBeenCalledTimes(5)
    expect(scene.sync).not.toHaveBeenCalled()
    expect(isProxy(current())).toBe(false)
    expect(isProxy(current().buildings)).toBe(false)
    expect(current().player).toEqual({ x: 4, z: 5 })
    game.value.started = true; game.value.gameOver = 'test'; game.value.credits += 100
    game.value.resources.food++; game.value.insulation++; game.value.actions--
    game.value.event = { id: 'test', title: '', eyebrow: '', body: '', choices: [] }
    game.value.logs.push({ id: 99, day: 1, text: 'test', type: 'info' })
    await nextTick()
    expect(scene.sync).not.toHaveBeenCalled()
    expect(scene.updateState).toHaveBeenCalledTimes(5)
    expect(current()).toBe(toRaw(game.value))
    expect(current().started).toBe(true)
    expect(current().gameOver).toBe('test')
    expect(current().event?.id).toBe('test')
    expect(current().resources.food).toBe(game.value.resources.food)
  })

  it('still synchronizes layout, power, seasons, resident changes and nested appearances', async () => {
    const { game, scene, current } = setup()
    const changes = [
      () => { game.value.resources.fuel-- },
      () => { game.value.heating = 'eco' },
      () => { game.value.floorHeating = true },
      () => { game.value.powerPlantOnline = true },
      () => { game.value.day = 8 },
      () => { game.value.rooms.push({ x: -1, z: 0 }) },
      () => { game.value.removedWalls.push(roomWallKey({ x: -1, z: 0 }, 'east')) },
      () => { game.value.buildings[0]!.x = -3 },
      () => { game.value.buildings[0]!.rotation = 1 },
      () => { game.value.buildings[0]!.enabled = false },
      () => { game.value.survivors.push({ id: 'new', name: 'new', profession: 'engineer', joined: 8, appearance: generateAppearance('new') }) },
      () => { game.value.survivors[0]!.appearance!.color = '#112233' },
      () => { game.value.survivors[0]!.profession = 'doctor' },
      () => { game.value.playerAppearance!.color = '#223344' },
    ]
    for (const [index, change] of changes.entries()) {
      change(); await nextTick()
      expect(scene.sync).toHaveBeenCalledTimes(index + 1)
      expect(current()).toBe(toRaw(game.value))
    }
    expect(scene.updateState).not.toHaveBeenCalled()
  })

  it('updates finishes without rebuilding the shelter or interrupting residents', async () => {
    const { game, scene } = setup()
    game.value.roomFinishes['0,0'] = { floor: 'oak', wallpaper: 'sage' }
    await nextTick()
    expect(scene.setRoomFinishes).toHaveBeenCalledWith(toRaw(game.value.roomFinishes))
    game.value.roomFinishes['0,0'].wallpaper = 'stripe'
    await nextTick()
    expect(scene.setRoomFinishes).toHaveBeenCalledTimes(2)
    game.value.roomFinishes['0,0'].wallpaperColor = '#364d6b'
    game.value.roomFinishes['0,0'].floorColor = '#5f3b2e'
    await nextTick()
    expect(scene.setRoomFinishes).toHaveBeenCalledTimes(3)
    expect(scene.sync).not.toHaveBeenCalled()
    expect(scene.updateState).not.toHaveBeenCalled()
  })

  it('follows replacement saves, batches mutations and stops subscriptions', async () => {
    const { game, scene, current } = setup()
    game.value = reactive({ ...toRaw(game.value), started: true, player: { x: 3, z: 7 } })
    await nextTick()
    expect(current()).toBe(toRaw(game.value))
    expect(scene.updateState).toHaveBeenCalledOnce()
    scene.sync.mockClear()
    game.value.day = 8; game.value.resources.fuel += 10; game.value.heating = 'boost'
    await nextTick()
    expect(scene.sync).toHaveBeenCalledOnce()
    stops.pop()!()
    game.value.day++; game.value.player.x++
    await nextTick()
    expect(scene.sync).toHaveBeenCalledOnce()
    expect(scene.updateState).toHaveBeenCalledOnce()
  })
})
