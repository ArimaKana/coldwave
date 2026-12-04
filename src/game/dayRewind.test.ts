import { describe, expect, it, vi } from 'vitest'
import { buyResource, createGame, endDay, previewDay, resolveEvent } from './engine'
import { autoExplore } from './extraction'
import { FOLLOW_REWARD_CREDITS, useFollowReward } from './followReward'
import { parseSave, serializeSave } from './persistence'
import { buildWinterEvent } from './winterEvents'

function daySeven(cheatMode = false) {
  const game = createGame(cheatMode)
  Object.assign(game, { started: true, day: 7, actions: 1, health: 73, seed: 7 })
  buyResource(game, 'food')
  return game
}

describe('previous-day recovery', () => {
  it.each([false, true])('keeps the playable day before a fatal night through reload (cheat=%s)', async cheatMode => {
    const game = daySeven(cheatMode)
    const before = structuredClone(game)
    previewDay(game)
    expect(game.previousDay).toBeNull()
    endDay(game)
    expect(game.day).toBe(8)
    expect(endDay(game).ok).toBe(false) // The cataclysm event is still pending.
    resolveEvent(game, 0)
    game.buildings[0]!.enabled = false
    game.resources.fuel = 0
    game.health = 1
    endDay(game)
    expect(game.gameOver).toBeTruthy()
    expect(game.day).toBe(8)

    const loaded = parseSave(serializeSave(game))!
    const save = vi.fn(() => true)
    const recovery = useFollowReward(loaded, save, async () => true)
    expect(await recovery.check('rewind')).toMatchObject({ status: 'rewound' })
    expect(loaded).toEqual(before)
    expect(await recovery.check('rewind')).toBeNull()
    expect(save).toHaveBeenCalledOnce()
    expect(buyResource(loaded, 'fuel').ok).toBe(true)
    endDay(loaded)
    expect(loaded.previousDay?.resources.fuel).toBeGreaterThan(before.resources.fuel)
    expect(loaded.previousDay).not.toHaveProperty('previousDay')
  })

  it.each(['event', 'exploration'])('uses the latest successful transition for a fatal %s', async cause => {
    const game = daySeven()
    Object.assign(game, { day: 10, insulation: 3 })
    game.resources = { food: 40, water: 40, fuel: 40, materials: 24, medicine: 3 }
    endDay(game)
    expect(game.day).toBe(11)
    game.event = buildWinterEvent(game, 'pipe', () => 0)
    expect(game.event?.id).toBe('pipe-11')
    expect(game.previousDay?.day).toBe(10)
    expect(game.previousDay).not.toHaveProperty('previousDay')
    if (cause === 'event') {
      game.health = 1
      resolveEvent(game, 2)
    } else {
      resolveEvent(game, 0)
      game.seed = 7
      game.health = 1
      autoExplore(game, 'powerPlant')
    }
    expect(game.gameOver).toBeTruthy()
    expect(await useFollowReward(game, () => true, async () => true).check('rewind')).toMatchObject({ status: 'rewound' })
    expect(game).toMatchObject({ day: 10, gameOver: null, previousDay: null })
  })

  it('keeps the ending available on a negative or failed check and ignores a late reply after restart', async () => {
    const game = daySeven()
    endDay(game)
    game.gameOver = '旅程结束'
    const before = structuredClone(game)
    let finish!: (following: boolean) => void
    const follow = vi.fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('SDK unavailable'))
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const save = vi.fn(() => true)
    const recovery = useFollowReward(game, save, follow)
    expect(await recovery.check('rewind')).toMatchObject({ status: 'not-following' })
    expect(await recovery.check('rewind')).toMatchObject({ status: 'error' })
    expect(game).toEqual(before)
    const pending = recovery.check('rewind')
    expect(await recovery.check('rewind')).toBeNull()
    recovery.cancel()
    Object.assign(game, createGame())
    finish(true)
    expect(await pending).toBeNull()
    expect(game.previousDay).toBeNull()
    expect(follow).toHaveBeenCalledTimes(3)
    expect(save).not.toHaveBeenCalled()
  })

  it.each(['before', 'after'])('retains the one-time credit grant claimed %s the checkpoint', async when => {
    const game = daySeven()
    const credits = game.credits
    const follow = vi.fn(async () => true)
    const reward = useFollowReward(game, () => true, follow)
    if (when === 'before') await reward.check()
    endDay(game)
    resolveEvent(game, 0)
    if (when === 'after') await reward.check()
    game.readAnnouncementVersions.push('new')
    buyResource(game, 'water')
    game.gameOver = '旅程结束'
    expect(await reward.check('rewind')).toMatchObject({ status: 'rewound' })
    expect(game.readAnnouncementVersions).toEqual(['new'])
    expect(game.credits).toBe(credits + FOLLOW_REWARD_CREDITS)
    expect(await reward.check()).toMatchObject({ status: 'claimed' })
    expect(follow).toHaveBeenCalledTimes(2)
  })

  it('keeps the main save when the checkpoint is missing, invalid, nested or from another slot', async () => {
    const game = daySeven()
    endDay(game)
    game.gameOver = '旅程结束'
    const stored = JSON.parse(serializeSave(game))
    const previous = stored.previousDay
    expect(previous).not.toHaveProperty('buildings')
    for (const invalid of [undefined, {}, { ...previous, day: 5 }, { ...previous, cheatMode: true },
      { ...previous, gameOver: '已结束' }, { ...previous, health: 0 }, { ...previous, resources: {} },
      { ...previous, logs: [9999] }, { ...previous, previousDay: previous }]) {
      const loaded = parseSave(JSON.stringify({ ...stored, previousDay: invalid }))!
      expect(loaded).toMatchObject({ day: 8, gameOver: '旅程结束', previousDay: null })
      const follow = vi.fn(async () => true)
      expect(await useFollowReward(loaded, () => true, follow).check('rewind')).toBeNull()
      expect(follow).not.toHaveBeenCalled()
    }
    const loaded = parseSave(serializeSave(game))!
    loaded.buildings[0]!.enabled = false
    expect(loaded.previousDay!.buildings[0]!.enabled).toBeUndefined()
  })
})
