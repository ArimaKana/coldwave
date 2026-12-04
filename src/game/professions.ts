import type { GameState, Profession } from './types'

export const MAX_HEATING_SAVING_RATIO = 0.5

// Resource bonuses scale with every resident. Healing has a fixed cap, while
// heating savings are limited by actual demand in power.ts.
export const PROFESSION_RULES: Record<Profession, { perPerson: number; maxBonus: number }> = {
  engineer: { perPerson: 1, maxBonus: Infinity },
  doctor: { perPerson: 4, maxBonus: 12 },
  farmer: { perPerson: 3, maxBonus: Infinity },
  scout: { perPerson: 3, maxBonus: Infinity },
}

export function professionBonus(s: GameState, profession: Profession): number {
  const count = s.survivors.filter(person => person.profession === profession).length
  const rule = PROFESSION_RULES[profession]
  return Math.min(count * rule.perPerson, rule.maxBonus)
}
