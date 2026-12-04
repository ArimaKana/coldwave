import { professionBonus } from './professions'
import { armedFirearm, firearmAmmo, type AmmoId } from './firearms'
import type { ActionResult, ExpeditionItem, GameState, Resource } from './types'

export type DangerLevel = 'low' | 'medium' | 'high'
export const DANGER_LABELS: Record<DangerLevel, string> = { low: '低危', medium: '中危', high: '高危' }
export interface ExpeditionEncounter {
  id: 'wolf' | 'survivor' | 'bear' | 'trap' | 'weather'
  name: string
  danger: DangerLevel
  damage: number
  mitigable: boolean
  description: string
}

export const EXPEDITION_ENCOUNTERS: readonly ExpeditionEncounter[] = [
  { id: 'wolf', name: '野狼袭击', danger: 'low', damage: 10, mitigable: true, description: '一头饥饿的野狼循着气味追来，你在撤离时遭到扑咬。' },
  { id: 'survivor', name: '敌对幸存者', danger: 'medium', damage: 18, mitigable: true, description: '不友好的幸存者拦住去路，争夺物资时发生了冲突。' },
  { id: 'bear', name: '熊的袭击', danger: 'high', damage: 28, mitigable: true, description: '你意外惊动了躲在废墟中的熊，艰难脱身后赶回避难所。' },
  { id: 'trap', name: '积雪下的陷阱', danger: 'medium', damage: 16, mitigable: false, description: '积雪掩盖了废弃的捕兽陷阱，你在穿越小路时不慎踩中。' },
  { id: 'weather', name: '极端天气', danger: 'high', damage: 24, mitigable: false, description: '突如其来的极寒风暴封住归路，你顶着刺骨寒风返回。' },
]

export type ExpeditionLocationId = 'neighborhood' | 'factory' | 'camp'
export interface ExpeditionLocation {
  id: ExpeditionLocationId
  name: string
  danger: DangerLevel
  description: string
  availableFromDay: number
  encounterChance: number
  supplies: number
  credits: number
  resources: readonly Resource[]
  encounterWeights: Record<ExpeditionEncounter['id'], number>
}

export const EXPEDITION_LOCATIONS: readonly ExpeditionLocation[] = [
  { id: 'neighborhood', name: '附近街区', danger: 'low', description: '沿熟悉的街道搜集物资，路程较短，风险相对较低。', availableFromDay: 1,
    encounterChance: 0.3, supplies: 5, credits: 45, resources: ['food', 'fuel', 'materials'],
    encounterWeights: { wolf: 8, survivor: 7, bear: 3, trap: 6, weather: 6 } },
  { id: 'factory', name: '废弃工厂', danger: 'medium', description: '仓库里留着燃料与建材，也吸引了争夺物资的幸存者。', availableFromDay: 8,
    encounterChance: 0.5, supplies: 10, credits: 90, resources: ['fuel', 'materials'],
    encounterWeights: { wolf: 3, survivor: 12, bear: 2, trap: 8, weather: 5 } },
  { id: 'camp', name: '深山营地', danger: 'high', description: '深入山林寻找遗留补给，物资丰厚，但熊与极寒风暴更加常见。', availableFromDay: 8,
    encounterChance: 0.7, supplies: 18, credits: 160, resources: ['food', 'fuel', 'materials'],
    encounterWeights: { wolf: 4, survivor: 4, bear: 10, trap: 4, weather: 8 } },
]
export const DEFAULT_EXPEDITION_LOCATION = EXPEDITION_LOCATIONS[0]!

// The departure preview and settlement use the same rewards, including scouts.
export function expeditionPlan(s: GameState, location: ExpeditionLocation) {
  const available = s.day >= location.availableFromDay
  const safePreparation = s.day <= 7 && available
  const bonus = professionBonus(s, 'scout')
  const baseSupplies = safePreparation ? 8 : location.supplies
  return { location, available, bonus, baseSupplies, supplies: baseSupplies + bonus,
    credits: safePreparation ? 70 : location.credits, encounterChance: safePreparation ? 0 : location.encounterChance }
}
export type ExpeditionPlan = ReturnType<typeof expeditionPlan>

// Keep the neighborhood's established seeded outcomes while varying other routes.
export function expeditionEncounter(day: number, roll: number, location = DEFAULT_EXPEDITION_LOCATION): ExpeditionEncounter | null {
  if (day <= 7 || day < location.availableFromDay || roll >= location.encounterChance) return null
  const total = EXPEDITION_ENCOUNTERS.reduce((sum, encounter) => sum + location.encounterWeights[encounter.id], 0)
  let remaining = roll / location.encounterChance * total
  for (const encounter of EXPEDITION_ENCOUNTERS) {
    remaining -= location.encounterWeights[encounter.id]
    if (remaining < 0) return encounter
  }
  return null
}

export const armorReduction = (damage: number) => Math.floor(damage * .3)

export function expeditionDamage(encounter: ExpeditionEncounter, equipment: Record<ExpeditionItem, number>) {
  let damage = encounter.damage
  const armor = encounter.mitigable && equipment.bodyArmor > 0 ? armorReduction(damage) : 0
  damage -= armor
  let weaponReduction = 0, aidReduction = 0
  const gun = encounter.mitigable ? armedFirearm(equipment) : undefined
  const ammoItem: AmmoId | undefined = gun ? firearmAmmo(gun) : undefined
  const ammoUsed = ammoItem ? 1 : 0
  if (ammoUsed) { weaponReduction = Math.floor(damage / 2); damage -= weaponReduction }
  const firstAidUsed = encounter.mitigable && damage > 0 && equipment.firstAid > 0 ? 1 : 0
  if (firstAidUsed) { aidReduction = Math.floor(damage / 2); damage -= aidReduction }
  return { damage, armorReduction: armor, weaponReduction, aidReduction, ammoUsed, ammoItem, firstAidUsed }
}

export interface ScavengeReport {
  day: number
  location: ExpeditionLocation
  resource: Resource
  found: number
  leftBehind: number
  credits: number
  encounter: ExpeditionEncounter | null
  healthLost: number
  armorReduction: number
  weaponReduction: number
  aidReduction: number
  ammoUsed: number
  ammoItem?: AmmoId
  firstAidUsed: number
}
export interface ScavengeResult extends ActionResult { report?: ScavengeReport }
