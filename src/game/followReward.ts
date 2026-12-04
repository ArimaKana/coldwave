import { ref } from 'vue'
import { isFollowingToyAuthor, ToyFollowError } from '../platform/toy'
import { log } from './engine'
import type { ActionResult, GameState } from './types'

export const FOLLOW_REWARD_CREDITS = 5000
interface FollowRewardResult extends ActionResult {
  status: 'granted' | 'claimed' | 'rewound' | 'not-following' | 'error'
}

function withFollowCredits(state: GameState): GameState {
  const next = { ...state, credits: state.credits + FOLLOW_REWARD_CREDITS, followRewardClaimed: true, logs: [...state.logs] }
  log(next, `已关注 UP 主，关注奖励 +${FOLLOW_REWARD_CREDITS} 回响已发放。`, 'good')
  return next
}

export function useFollowReward(game: GameState, save: () => boolean | Promise<boolean>, checkFollowing = isFollowingToyAuthor) {
  const checking = ref(false)
  const saving = ref(false)
  let generation = 0

  function cancel() {
    if (saving.value) return
    generation++
    checking.value = false
  }

  async function check(action: 'credits' | 'rewind' = 'credits'): Promise<FollowRewardResult | null> {
    if (checking.value) return null
    const rewind = action === 'rewind'
    if (!rewind && game.followRewardClaimed) return { status: 'claimed', ok: true, message: '本局的关注奖励已领取。' }
    const checkpoint = game.previousDay
    const eligible = () => game.started && (rewind
      ? !!game.gameOver && !!checkpoint && checkpoint === game.previousDay && checkpoint.day === game.day - 1
      : !game.gameOver)
    if (!eligible()) return null
    checking.value = true
    const request = ++generation
    try {
      const following = await checkFollowing()
      if (request !== generation || !eligible()) return null
      if (!following) return { status: 'not-following', ok: false, message: rewind
        ? '还未检测到关注。请在 B 站关注 UP 主，再回来验证。' : '你还未关注 UP 主，关注后再来检测领取。' }
      if (!rewind && game.followRewardClaimed) return { status: 'claimed', ok: true, message: '本局的关注奖励已领取。' }

      const before = { ...game }
      let next: GameState
      if (rewind && checkpoint) {
        next = { ...checkpoint, previousDay: null, readAnnouncementVersions: game.readAnnouncementVersions }
        // A reward claimed after the checkpoint still belongs to this run.
        if (game.followRewardClaimed && !next.followRewardClaimed) next = withFollowCredits(next)
      } else {
        next = withFollowCredits(game)
      }
      saving.value = true
      Object.assign(game, { playerAppearance: undefined }, next)
      let saved = false
      try {
        const result = save()
        saved = typeof result === 'boolean' ? result : await result
      } catch { /* Restore the original state so the player can retry. */ }
      if (!saved) {
        Object.assign(game, { playerAppearance: undefined }, before)
        return { status: 'error', ok: false, message: rewind ? '回退进度未能保存，请重试。' : '奖励未能保存，请稍后重试。' }
      }
      if (rewind) return { status: 'rewound', ok: true, message: `已回到第 ${game.day} 天结束前。` }
      return { status: 'granted', ok: true, message: `你已关注 UP 主，奖励已发放：+${FOLLOW_REWARD_CREDITS} 回响。` }
    } catch (error) {
      if (request !== generation) return null
      return { status: 'error', ok: false, message: error instanceof ToyFollowError ? error.message : '关注状态检测失败，请稍后重试。' }
    } finally {
      if (request === generation) {
        checking.value = false
        saving.value = false
      }
    }
  }

  return { checking, saving, check, cancel }
}
