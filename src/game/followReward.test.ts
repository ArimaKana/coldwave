import { describe, expect, it, vi } from 'vitest'
import { ToyFollowError } from '../platform/toy'
import { createGame } from './engine'
import { useFollowReward } from './followReward'
import { parseSave } from './persistence'

function setup(checkFollowing = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)) {
  const game = createGame()
  game.started = true
  let saved = ''
  const save = vi.fn(() => { saved = JSON.stringify(game); return true })
  return { game, save, checkFollowing, reload: () => parseSave(saved)!, ...useFollowReward(game, save, checkFollowing) }
}

describe('Toy follow reward', () => {
  it('grants exactly 5000 credits, saves immediately and cannot be claimed again after reload', async () => {
    const reward = setup()
    const actions = reward.game.actions
    expect(await reward.check()).toMatchObject({ status: 'granted', ok: true })
    expect(reward.game.credits).toBe(7400)
    expect(reward.game.actions).toBe(actions)
    expect(reward.game.logs[0]?.text).toContain('+5000 回响')
    expect(reward.save).toHaveBeenCalledOnce()
    const restored = reward.reload()
    expect(restored.followRewardClaimed).toBe(true)
    expect(await useFollowReward(restored, reward.save, reward.checkFollowing).check()).toMatchObject({ status: 'claimed' })
    expect(restored.credits).toBe(7400)
    expect(reward.checkFollowing).toHaveBeenCalledOnce()
  })

  it('queries again on each manual check and grants only after the player follows', async () => {
    const reward = setup(vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValueOnce(true))
    expect(await reward.check()).toMatchObject({ status: 'not-following', ok: false })
    expect(await reward.check()).toMatchObject({ status: 'not-following', ok: false })
    expect(reward.game.credits).toBe(2400)
    expect(reward.save).not.toHaveBeenCalled()
    expect(await reward.check()).toMatchObject({ status: 'granted', ok: true })
    expect(reward.checkFollowing).toHaveBeenCalledTimes(3)
    expect(reward.game.credits).toBe(7400)
  })

  it('blocks rapid duplicate clicks while a query is pending', async () => {
    let resolve!: (value: boolean) => void
    const reward = setup(vi.fn(() => new Promise<boolean>(done => { resolve = done })))
    const pending = reward.check()
    expect(reward.checking.value).toBe(true)
    expect(await reward.check()).toBeNull()
    resolve(true)
    await pending
    expect(reward.checking.value).toBe(false)
    expect(reward.game.credits).toBe(7400)
    expect(reward.checkFollowing).toHaveBeenCalledOnce()
  })

  it('ignores stale success after closing a dialog or restarting, without releasing a newer query', async () => {
    const resolvers: ((value: boolean) => void)[] = []
    const reward = setup(vi.fn(() => new Promise<boolean>(resolve => resolvers.push(resolve))))
    const stale = reward.check()
    reward.cancel()
    const current = reward.check()
    resolvers[0]!(true)
    expect(await stale).toBeNull()
    expect(reward.checking.value).toBe(true)
    expect(reward.game.credits).toBe(2400)
    resolvers[1]!(true)
    expect(await current).toMatchObject({ status: 'granted' })
    expect(reward.game.credits).toBe(7400)
  })

  it('does not grant on SDK failure and permits retry', async () => {
    const reward = setup(vi.fn<() => Promise<boolean>>().mockRejectedValueOnce(new ToyFollowError('请先登录 B 站，再检测领取。')).mockResolvedValueOnce(true))
    expect(await reward.check()).toMatchObject({ status: 'error', message: '请先登录 B 站，再检测领取。' })
    expect(reward.game.credits).toBe(2400)
    expect(reward.game.followRewardClaimed).toBe(false)
    expect(reward.checking.value).toBe(false)
    expect(reward.save).not.toHaveBeenCalled()
    expect(await reward.check()).toMatchObject({ status: 'granted' })
  })

  it('rolls back both the reward and receipt when storage is unavailable', async () => {
    const reward = setup()
    const before = JSON.stringify(reward.game)
    reward.save.mockReturnValueOnce(false)
    expect(await reward.check()).toMatchObject({ status: 'error', ok: false })
    expect(JSON.stringify(reward.game)).toBe(before)
    expect(await reward.check()).toMatchObject({ status: 'granted' })
    expect(reward.reload().credits).toBe(7400)
  })

  it('waits for asynchronous storage and rolls back the grant if the write fails', async () => {
    const game = createGame()
    game.started = true
    const before = JSON.stringify(game)
    let complete!: (saved: boolean) => void
    const save = vi.fn(() => new Promise<boolean>(resolve => { complete = resolve }))
    const reward = useFollowReward(game, save, async () => true)
    const pending = reward.check()
    await vi.waitFor(() => expect(reward.saving.value).toBe(true))
    expect(await reward.check()).toBeNull()
    complete(false)
    expect(await pending).toMatchObject({ status: 'error' })
    expect(JSON.stringify(game)).toBe(before)
    expect(reward.saving.value).toBe(false)
  })

  it('keeps old saves eligible, rejects malformed receipts and resets the reward for a new game', () => {
    const legacy = JSON.parse(JSON.stringify(createGame()))
    delete legacy.followRewardClaimed
    expect(parseSave(JSON.stringify(legacy))?.followRewardClaimed).toBe(false)
    for (const value of [null, 0, 1, 'true', {}]) {
      expect(parseSave(JSON.stringify({ ...legacy, followRewardClaimed: value }))).toBeNull()
    }
    expect(createGame().followRewardClaimed).toBe(false)
  })

  it('does not query or grant before starting or after game over', async () => {
    const reward = setup()
    reward.game.started = false
    expect(await reward.check()).toBeNull()
    reward.game.started = true
    reward.game.gameOver = '旅程已结束'
    expect(await reward.check()).toBeNull()
    expect(reward.checkFollowing).not.toHaveBeenCalled()
    expect(reward.game.credits).toBe(2400)
  })
})
