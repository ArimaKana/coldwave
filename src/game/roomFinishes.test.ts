import { describe, expect, it } from 'vitest'
import { changeRoomFinish, changeRoomFinishColor, createGame, expandShelter } from './engine'
import { loadGame, parseSave } from './persistence'
import { DEFAULT_FINISHES } from './roomFinishes'

const home = { x: 0, z: 0 }, west = { x: -1, z: 0 }

describe('room finishes', () => {
  it('changes either surface in one owned room even with no supplies or actions', () => {
    const game = createGame()
    game.started = true
    expect(expandShelter(game, 'west').ok).toBe(true)
    game.credits = game.resources.materials = game.actions = 0
    const before = structuredClone(game)
    expect(changeRoomFinish(game, home, 'sage').ok).toBe(true)
    expect(changeRoomFinish(game, west, 'slate').ok).toBe(true)
    expect(changeRoomFinish(game, west, 'stripe').ok).toBe(true)
    expect(game.roomFinishes).toEqual({
      '0,0': { floor: 'cherry', wallpaper: 'sage' },
      '-1,0': { floor: 'slate', wallpaper: 'stripe' },
    })
    const installed = game.roomFinishes['-1,0']
    expect(changeRoomFinish(game, west, 'stripe').ok).toBe(true)
    expect(game.roomFinishes['-1,0']).toBe(installed)
    expect(loadGame(false, JSON.stringify(game)).state.roomFinishes).toEqual(game.roomFinishes)
    changeRoomFinish(game, west, 'cherry')
    expect(game.roomFinishes['-1,0']?.wallpaper).toBe('stripe')
    changeRoomFinish(game, west, 'burgundy')
    changeRoomFinish(game, home, 'burgundy')
    expect(game).toEqual(before)
  })

  it('supports older saves and recovers each unknown finish independently', () => {
    const game = createGame(true)
    expandShelter(game, 'west')
    const { roomFinishes: _unused, ...old } = game
    expect(loadGame(true, JSON.stringify(old))).toMatchObject({ restored: true, state: { rooms: game.rooms, roomFinishes: {} } })
    const raw = JSON.stringify({ ...game, roomFinishes: {
      '0,0': { floor: 'oak', wallpaper: 'missing' },
      '-1,0': { floor: 'sage', wallpaper: 'linen' },
      '8,8': { floor: 'checker', wallpaper: 'stripe' },
    } })
    expect(parseSave(raw)?.roomFinishes).toEqual({
      '0,0': { ...DEFAULT_FINISHES, floor: 'oak' },
      '-1,0': { ...DEFAULT_FINISHES, wallpaper: 'linen' },
    })
    expect(parseSave(JSON.stringify({ ...game, roomFinishes: 'invalid' }))?.roomFinishes).toEqual({})
  })

  it('guards inactive games and unbuilt plots and leaves new rooms in their original finish', () => {
    const game = createGame()
    expect(changeRoomFinish(game, home, 'oak').ok).toBe(false)
    game.started = true
    expect(changeRoomFinish(game, west, 'oak').ok).toBe(false)
    expect(game.roomFinishes).toEqual({})
    changeRoomFinish(game, home, 'oak')
    expect(expandShelter(game, 'west').ok).toBe(true)
    expect(game.roomFinishes).toEqual({ '0,0': { floor: 'oak', wallpaper: 'burgundy' } })
    game.gameOver = 'end'
    expect(changeRoomFinish(game, home, 'slate').ok).toBe(false)
    expect(changeRoomFinishColor(game, home, 'wallpaper', '#364d6b').ok).toBe(false)
  })

  it('recolors floor and wallpaper independently, preserves colors across style changes, validates saves and resets cleanly', () => {
    const game = createGame()
    game.started = true
    expect(expandShelter(game, 'west').ok).toBe(true)
    game.credits = game.resources.materials = game.actions = 0
    const before = structuredClone(game)

    // Recoloring default cherry floor / burgundy wallpaper stores the custom hex (normalized lowercase).
    expect(changeRoomFinishColor(game, home, 'floor', '#5F3B2E').ok).toBe(true)
    expect(changeRoomFinishColor(game, home, 'wallpaper', '#364D6B').ok).toBe(true)
    expect(game.roomFinishes['0,0']).toEqual({
      floor: 'cherry',
      wallpaper: 'burgundy',
      floorColor: '#5f3b2e',
      wallpaperColor: '#364d6b',
    })

    // Switching pattern preserves custom color on that surface.
    expect(changeRoomFinish(game, home, 'sage').ok).toBe(true)
    expect(game.roomFinishes['0,0']).toEqual({
      floor: 'cherry',
      wallpaper: 'sage',
      floorColor: '#5f3b2e',
      wallpaperColor: '#364d6b',
    })

    // Switching style back to default does NOT drop custom color.
    expect(changeRoomFinish(game, home, 'burgundy').ok).toBe(true)
    expect(game.roomFinishes['0,0']?.wallpaperColor).toBe('#364d6b')

    // Persistence preserves valid colors and ignores malformed colors without losing valid styles.
    expect(loadGame(false, JSON.stringify(game)).state.roomFinishes).toEqual(game.roomFinishes)
    const mixedRaw = JSON.stringify({
      ...game,
      roomFinishes: {
        '0,0': { floor: 'oak', wallpaper: 'stripe', floorColor: '#AABBCC', wallpaperColor: 'red' },
        '-1,0': { floor: 'cherry', wallpaper: 'burgundy', floorColor: 'invalid' },
      },
    })
    expect(parseSave(mixedRaw)?.roomFinishes).toEqual({
      '0,0': { floor: 'oak', wallpaper: 'stripe', floorColor: '#aabbcc' },
    })

    // Invalid hex color or unbuilt room is rejected.
    expect(changeRoomFinishColor(game, home, 'floor', '#123').ok).toBe(false)
    expect(changeRoomFinishColor(game, { x: 2, z: 2 }, 'wallpaper', '#364d6b').ok).toBe(false)

    // Resetting both custom colors on default styles removes the room finish entry completely.
    expect(changeRoomFinishColor(game, home, 'floor', null).ok).toBe(true)
    expect(game.roomFinishes['0,0']).toEqual({ floor: 'cherry', wallpaper: 'burgundy', wallpaperColor: '#364d6b' })
    expect(changeRoomFinishColor(game, home, 'wallpaper', null).ok).toBe(true)
    expect(game).toEqual(before)
  })
})
