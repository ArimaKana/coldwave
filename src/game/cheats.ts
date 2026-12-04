import type { GameState, Resource } from './types'

export const isCheatEntry = (search: string) => new URLSearchParams(search).get('cheat') === '1'

// Infinity is derived at runtime, never written into JSON saves.
export const availableCredits = (s: GameState) => s.cheatMode ? Infinity : s.credits
export const availableResource = (s: GameState, id: Resource) => s.cheatMode && id === 'materials' ? Infinity : s.resources[id]
export const availableActions = (s: GameState) => s.cheatMode ? Infinity : s.actions
export const hasActions = (s: GameState, amount = 1) => s.cheatMode || s.actions >= amount
export function spendActions(s: GameState, amount = 1) {
  if (!s.cheatMode) s.actions = Math.max(0, s.actions - amount)
}
export const constructionCost = (s: GameState, credits: number, materials: number, actions = 1) => ({
  credits: s.cheatMode ? 0 : credits,
  materials: s.cheatMode ? 0 : materials,
  actions: s.cheatMode ? 0 : actions,
})
