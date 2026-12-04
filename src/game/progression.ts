import { BUILDINGS, FLOOR_HEATING } from './catalog'
import type { BuildingKind, GameState } from './types'

// Day 8 is the first winter morning. Rewards are earned after completing whole
// winter days: the TV is unlocked after day 14 settles, on the day 15 morning.
export const survivedWinterDays = (s: Pick<GameState, 'day'>) => Math.max(0, s.day - 8)

export type BuildCatalogId = BuildingKind | typeof FLOOR_HEATING.id
const catalog = [...BUILDINGS, FLOOR_HEATING]
export const FURNITURE_MILESTONES = [...new Set(catalog.flatMap(b => b.unlockAfterDays ? [b.unlockAfterDays] : []))]
  .sort((a, b) => a - b)
  .map(day => ({ day, items: catalog.filter(b => b.unlockAfterDays === day) }))

export const FINAL_UNLOCK_DAY = Math.max(0, ...FURNITURE_MILESTONES.map(milestone => milestone.day))

type UnlockState = Pick<GameState, 'day' | 'cheatMode'>

export function isFurnitureUnlocked(s: UnlockState, kind: BuildCatalogId) {
  const def = catalog.find(b => b.id === kind)
  return !!def && (s.cheatMode || survivedWinterDays(s) >= (def.unlockAfterDays ?? 0))
}

export function furnitureUnlockNote(s: UnlockState, kind: BuildCatalogId) {
  if (s.cheatMode) return '作弊模式 · 已解锁'
  const day = catalog.find(b => b.id === kind)?.unlockAfterDays
  if (!day) return '初始可建造'
  const remaining = day - survivedWinterDays(s)
  return remaining > 0 ? `寒潮生存满 ${day} 天解锁 · 还需 ${remaining} 天` : `寒潮生存满 ${day} 天 · 已解锁`
}

export function nextFurnitureMilestone(s: UnlockState) {
  if (s.cheatMode) return undefined
  return FURNITURE_MILESTONES.find(milestone => milestone.day > survivedWinterDays(s))
}
