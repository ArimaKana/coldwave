import { addResource, dailyActions, log, storageCapacity, storageUsed } from './engine'
import { hasActions, spendActions } from './cheats'
import { expeditionDamage, type DangerLevel, type ExpeditionEncounter } from './expeditions'
import { POWER_PLANT_VISITS_REQUIRED } from './power'
import { professionBonus } from './professions'
import { FIRE_AXE, RECON_DRONE, RESOURCE_DEFS, WHEEL_BOT } from './catalog'
import { AMMO_DEFS, AMMO_IDS, FIREARMS, isFirearm, MAX_CARRIED_MAGAZINES, type AmmoId, type FirearmId } from './firearms'
import { PET_DEFS, rollPetDiscovery } from './pets'
import type { ActionResult, ExpeditionItem, GameState, Pet, Resource, SurfaceLocationId } from './types'

export type { SurfaceLocationId }
export type MeleeWeapon = 'unarmed' | 'axe'
export type RaidWeapon = MeleeWeapon | FirearmId
export type RaidOutcome = 'extracted' | 'timeout' | 'defeated' | 'abandoned'
export type RaidLoot = { resources: Partial<Record<Resource, number>>; equipment: Partial<Record<ExpeditionItem, number>>; credits: number }

export interface SurfaceRegionAction { location: SurfaceLocation; label: string }
export interface SurfaceRegionMarker extends SurfaceRegionAction { x: number; y: number; visible: boolean }

export interface SurfaceLocation {
  id: SurfaceLocationId
  name: string
  icon: string
  danger: DangerLevel
  description: string
  specialty: string
  encounterChance: number
  supplies: number
  credits: number
  resources: readonly Resource[]
  world: { x: number; z: number; width: number; depth: number; labelHeight: number }
  palette: { ground: string; grid: string; accent: string }
}

export const EXTRACTION_DURATION = 120
export const raidDuration = (extraActions = 0) => EXTRACTION_DURATION + extraActions * 60
export const FAILED_EXTRACTION_HEALTH_LOSS = 50
export const TIMEOUT_HEALTH_LOSS = FAILED_EXTRACTION_HEALTH_LOSS
export { MAX_CARRIED_MAGAZINES }
export const MAX_CARRIED_FIRST_AID = 3
export const RAID_COMPANION_HEALTH = 60
export const RAID_COMPANION_AMMO = 10
export const RAID_WHEELBOT_HEALTH = 50

export const SURFACE_LOCATIONS: readonly SurfaceLocation[] = [
  { id: 'powerPlant', name: '发电厂', icon: 'action', danger: 'high', description: '风雪包围着机组和配电室，厂区里还留有工业补给。', specialty: '燃料、建材与子弹', encounterChance: .68, supplies: 26, credits: 240, resources: ['fuel', 'materials'], world: { x: -24, z: -24, width: 24, depth: 24, labelHeight: 10 }, palette: { ground: '#53616a', grid: '#71818b', accent: '#e4ad62' } },
  { id: 'supermarket', name: '超市', icon: 'shop', danger: 'medium', description: '货架间还留着尚未被搜走的食品，狭窄过道不利于脱身。', specialty: '食材、饮水与急救包', encounterChance: .48, supplies: 20, credits: 140, resources: ['food', 'water', 'medicine'], world: { x: 28, z: 4, width: 16, depth: 16, labelHeight: 6 }, palette: { ground: '#65727a', grid: '#829099', accent: '#7fc6ae' } },
  { id: 'residential', name: '居民楼', icon: 'shelter', danger: 'low', description: '熟悉的楼道已经断电，逐户搜寻仍能凑齐日常物资。', specialty: '综合生活物资', encounterChance: .32, supplies: 15, credits: 95, resources: ['food', 'water', 'materials'], world: { x: 4, z: -24, width: 16, depth: 24, labelHeight: 9 }, palette: { ground: '#657078', grid: '#84919a', accent: '#d4b48b' } },
  { id: 'hospital', name: '医院', icon: 'medicine', danger: 'high', description: '药房与住院部充满回声，医疗物资也引来了不速之客。', specialty: '药品与急救包', encounterChance: .62, supplies: 19, credits: 205, resources: ['medicine', 'water', 'food'], world: { x: 28, z: -24, width: 16, depth: 24, labelHeight: 7 }, palette: { ground: '#5c7079', grid: '#7e949e', accent: '#8ed2d4' } },
  { id: 'park', name: '公园', icon: 'tree', danger: 'low', description: '冰封湖面视野开阔，野兽在枯树与凉亭之间游荡。', specialty: '食材、燃料与较多回响', encounterChance: .38, supplies: 14, credits: 125, resources: ['food', 'fuel', 'materials'], world: { x: -24, z: 4, width: 24, depth: 16, labelHeight: 4 }, palette: { ground: '#566b67', grid: '#718a82', accent: '#a4c995' } },
  { id: 'fireStation', name: '消防站', icon: 'fuel', danger: 'medium', description: '车库与装备室保存着救援器材，通道堆满了坍塌杂物。', specialty: '建材、子弹与急救包', encounterChance: .5, supplies: 19, credits: 170, resources: ['materials', 'fuel', 'medicine'], world: { x: 28, z: 28, width: 16, depth: 16, labelHeight: 7 }, palette: { ground: '#665f60', grid: '#8a7c7d', accent: '#d89082' } },
  { id: 'school', name: '学校', icon: 'journal', danger: 'medium', description: '教室与操场静得反常，应急储备分散在不同楼层。', specialty: '食材、饮水与建材', encounterChance: .46, supplies: 18, credits: 145, resources: ['food', 'water', 'materials'], world: { x: 4, z: 28, width: 16, depth: 16, labelHeight: 5 }, palette: { ground: '#6b6e72', grid: '#8b9096', accent: '#c5b78a' } },
]

export const DEFAULT_SURFACE_LOCATION = SURFACE_LOCATIONS[2]!
export const surfaceLocation = (id: SurfaceLocationId) => SURFACE_LOCATIONS.find(location => location.id === id) ?? DEFAULT_SURFACE_LOCATION

export interface AutoExploreReport {
  day: number
  location: SurfaceLocation
  resources: Partial<Record<Resource, number>>
  leftBehind: number
  credits: number
  encounter: ExpeditionEncounter | null
  healthLost: number
  armorReduction: number
  ammoUsed: number
  ammoItem?: AmmoId
  firstAidUsed: number
  discoveredPet?: Pet
}
export interface AutoExploreResult extends ActionResult { report?: AutoExploreReport }

// The primary slot holds a gun or stays on melee. An axe and tactical robots are packed separately.
export interface RaidLoadout {
  weapon: FirearmId | 'melee'
  axe?: boolean
  drone?: boolean
  wheelbot?: boolean
  bodyArmor?: boolean
  defibrillator?: boolean
  extraActions?: number
  magazines: number
  firstAid: number
  companionId: string | null
}
export function meleeWeapon(loadout: Pick<RaidLoadout, 'axe'>): MeleeWeapon { return loadout.axe ? 'axe' : 'unarmed' }
export function weaponName(weapon: RaidWeapon) {
  return isFirearm(weapon) ? FIREARMS[weapon].name : weapon === 'axe' ? FIRE_AXE.name : '空手'
}
export function loadoutWeaponNames(loadout: Pick<RaidLoadout, 'weapon' | 'axe'>) {
  if (loadout.weapon === 'melee') return weaponName(meleeWeapon(loadout))
  return loadout.axe ? `${weaponName(loadout.weapon)}、${FIRE_AXE.name}` : weaponName(loadout.weapon)
}
export function loadoutSupportNames(loadout: Pick<RaidLoadout, 'drone' | 'wheelbot'>) {
  const units: string[] = []
  if (loadout.drone) units.push(RECON_DRONE.name)
  if (loadout.wheelbot) units.push(WHEEL_BOT.name)
  return units.join('、')
}
export interface ManualExpeditionSession { locationId: SurfaceLocationId; loadout: RaidLoadout; duration: number; initialHealth: number; seed: number; day: number; companionName?: string; settlement?: RaidSettlement }
export interface RaidResult {
  outcome: RaidOutcome
  health: number
  ammo: number
  firstAid: number
  loot: RaidLoot
  kills: number
  searched: number
  corpsesLooted?: number
  elapsed: number
  defibrillatorUsed?: boolean
  companionDefeated?: boolean
  wheelbotDestroyed?: boolean
}
export interface RaidSettlement extends ActionResult {
  healthLost: number
  stored: RaidLoot
  leftBehind: number
  fallenCompanion?: string
  wheelbotDestroyed?: boolean
  discoveredPet?: Pet
}

const emptyLoot = (): RaidLoot => ({ resources: {}, equipment: {}, credits: 0 })
const clampHealth = (value: number) => Math.max(0, Math.min(100, value))
function random(s: GameState) { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return s.seed / 4294967296 }
function guard(s: GameState, action = true): ActionResult | null {
  if (!s.started) return { ok: false, message: '先接受方舟系统的连接。' }
  if (s.gameOver) return { ok: false, message: '本次避难所旅程已结束。' }
  if (s.event) return { ok: false, message: '请先处理眼前的事件。' }
  if (s.day < 8) return { ok: false, message: '地面探索将在第 8 天寒潮到来后开放。' }
  if (action && !hasActions(s)) return { ok: false, message: '今天的行动力已用完，结束这一天后再来。' }
  return null
}

function countPowerPlantVisit(s: GameState, location: SurfaceLocationId) {
  if (location === 'powerPlant') s.powerPlantVisits = Math.min(POWER_PLANT_VISITS_REQUIRED, s.powerPlantVisits + 1)
}

export function restartPowerPlant(s: GameState): ActionResult {
  const blocked = guard(s, false)
  if (blocked) return blocked
  if (s.powerPlantOnline) return { ok: false, message: '发电厂已经在为避难所供电。' }
  if (s.powerPlantVisits < POWER_PLANT_VISITS_REQUIRED) return { ok: false, message: `还需成功探索发电厂 ${POWER_PLANT_VISITS_REQUIRED - s.powerPlantVisits} 次。` }
  s.powerPlantOnline = true
  const message = '已占领并重启发电厂。避难所已接通厂区电网，仍可前往探索。'
  log(s, message, 'good')
  return { ok: true, message }
}

function autoEncounter(location: SurfaceLocation, roll: number): ExpeditionEncounter | null {
  if (roll >= location.encounterChance) return null
  const danger = location.danger
  const table: ExpeditionEncounter[] = [
    { id: 'wolf', name: '野狼袭击', danger: 'low', damage: 10, mitigable: true, description: '撤离途中遭到野狼扑咬。' },
    { id: 'survivor', name: '敌对幸存者', danger: 'medium', damage: 18, mitigable: true, description: '争夺物资时发生了冲突。' },
    { id: 'bear', name: '熊的袭击', danger: 'high', damage: 28, mitigable: true, description: '惊动了废墟中的熊。' },
    { id: 'weather', name: '极寒失温', danger, damage: danger === 'high' ? 24 : 16, mitigable: false, description: '归途中的风雪造成失温。' },
  ]
  return table[Math.min(table.length - 1, Math.floor(roll / location.encounterChance * table.length))]!
}

export function autoExplore(s: GameState, locationId: SurfaceLocationId): AutoExploreResult {
  const blocked = guard(s)
  if (blocked) return blocked
  const location = SURFACE_LOCATIONS.find(item => item.id === locationId)
  if (!location) return { ok: false, message: '请选择有效的地面区域。' }
  spendActions(s)
  const encounter = autoEncounter(location, random(s))
  const injury = encounter ? expeditionDamage(encounter, s.equipment) : { damage: 0, armorReduction: 0, ammoUsed: 0, ammoItem: undefined, firstAidUsed: 0 }
  if (injury.ammoItem) s.equipment[injury.ammoItem] -= injury.ammoUsed
  s.equipment.firstAid -= injury.firstAidUsed
  const healthLost = Math.min(s.health, injury.damage)
  s.health = clampHealth(s.health - injury.damage)
  const supplies = location.supplies + professionBonus(s, 'scout')
  const firstAmount = Math.ceil(supplies * .6)
  const bundles = [
    { resource: location.resources[Math.floor(random(s) * location.resources.length)]!, amount: firstAmount },
    { resource: location.resources[Math.floor(random(s) * location.resources.length)]!, amount: supplies - firstAmount },
  ]
  const found: Partial<Record<Resource, number>> = {}
  let requested = 0
  for (const bundle of bundles) {
    requested += bundle.amount
    found[bundle.resource] = (found[bundle.resource] ?? 0) + addResource(s, bundle.resource, bundle.amount)
  }
  s.credits += location.credits
  const leftBehind = s.cheatMode ? 0 : requested - Object.values(found).reduce((sum, amount) => sum + amount, 0)
  const lootText = RESOURCE_DEFS.filter(def => found[def.id]).map(def => `${def.name} ×${found[def.id]}`).join('、') || '无物资'
  const ammoName = injury.ammoItem ? AMMO_DEFS[injury.ammoItem].name : '弹夹'
  const risk = encounter ? `${encounter.name}，健康 −${healthLost}${injury.armorReduction ? `，防弹衣减伤 ${injury.armorReduction}` : ''}${injury.ammoUsed ? `，${ammoName} −1` : ''}${injury.firstAidUsed ? '，急救包 −1' : ''}` : '一路平安'
  if (s.health <= 0) s.gameOver = `自动探索${location.name}时遭遇${encounter?.name ?? '危险'}，你没能平安返回避难所。`
  let discoveredPet: Pet | undefined
  if (!s.gameOver) {
    countPowerPlantVisit(s, locationId)
    discoveredPet = rollPetDiscovery(s, locationId, 'auto', () => random(s)) ?? undefined
  }
  const petNote = discoveredPet ? `；途中发现了小动物「${discoveredPet.name}（${PET_DEFS[discoveredPet.species].speciesName}）」` : ''
  const message = `自动探索（${location.name}）：${risk}。获得${lootText}、${location.credits} 回响${leftBehind ? `；仓容不足，留下 ${leftBehind} 份物资` : ''}${petNote}。`
  log(s, message, healthLost ? 'warning' : 'good')
  return { ok: true, message, report: { day: s.day, location, resources: found, leftBehind, credits: location.credits, encounter, healthLost, armorReduction: injury.armorReduction, ammoUsed: injury.ammoUsed, ammoItem: injury.ammoItem, firstAidUsed: injury.firstAidUsed, ...(discoveredPet ? { discoveredPet } : {}) } }
}

export function beginManualExpedition(s: GameState, locationId: SurfaceLocationId, loadout: RaidLoadout): ActionResult & { session?: ManualExpeditionSession } {
  const blocked = guard(s)
  if (blocked) return blocked
  const extraActions = loadout.extraActions === undefined ? 0 : loadout.extraActions
  if (!Number.isSafeInteger(extraActions) || extraActions < 0 || !Number.isSafeInteger(raidDuration(extraActions))) return { ok: false, message: '延长探索的行动点必须是非负整数。' }
  if (!hasActions(s, 1 + extraActions)) return { ok: false, message: '剩余行动点不足以支付出发和延长的时间。' }
  if (!SURFACE_LOCATIONS.some(location => location.id === locationId)) return { ok: false, message: '请选择有效的地面区域。' }
  if (!Number.isInteger(loadout.firstAid) || loadout.firstAid < 0 || loadout.firstAid > Math.min(MAX_CARRIED_FIRST_AID, s.equipment.firstAid)) return { ok: false, message: '携带急救包数量无效。' }
  for (const [id, name] of [['bodyArmor', '防弹衣'], ['defibrillator', '除颤仪']] as const) {
    if (loadout[id] !== undefined && typeof loadout[id] !== 'boolean') return { ok: false, message: `请选择有效的${name}配置。` }
    if (loadout[id] && s.equipment[id] < 1) return { ok: false, message: `仓库里没有可携带的${name}。` }
  }
  if (loadout.defibrillator && !loadout.companionId) return { ok: false, message: '请先选择需要同行的伙伴。' }
  const weapon = loadout.weapon
  if (loadout.axe !== undefined && typeof loadout.axe !== 'boolean') return { ok: false, message: '请选择有效的近战装备。' }
  if (loadout.axe && s.equipment.axe < 1) return { ok: false, message: '仓库里没有可携带的消防斧。' }
  if (loadout.drone !== undefined && typeof loadout.drone !== 'boolean') return { ok: false, message: '请选择有效的无人机装备。' }
  if (loadout.drone && s.equipment.drone < 1) return { ok: false, message: `仓库里没有可携带的${RECON_DRONE.name}。` }
  if (loadout.wheelbot !== undefined && typeof loadout.wheelbot !== 'boolean') return { ok: false, message: '请选择有效的机器人装备。' }
  if (loadout.wheelbot && s.equipment.wheelbot < 1) return { ok: false, message: `仓库里没有可携带的${WHEEL_BOT.name}。` }
  if (weapon !== 'melee') {
    if (!isFirearm(weapon)) return { ok: false, message: '请选择有效的武器。' }
    if (s.equipment[weapon] < 1) return { ok: false, message: `仓库里没有可携带的${FIREARMS[weapon].name}。` }
    const ammoId = FIREARMS[weapon].ammo
    if (!Number.isInteger(loadout.magazines) || loadout.magazines < 0 || loadout.magazines > Math.min(MAX_CARRIED_MAGAZINES, s.equipment[ammoId])) {
      return { ok: false, message: `携带${AMMO_DEFS[ammoId].name}数量无效（最多 ${MAX_CARRIED_MAGAZINES} 夹）。` }
    }
  } else if (!Number.isInteger(loadout.magazines) || loadout.magazines !== 0) {
    return { ok: false, message: '未选择枪械时无法携带弹夹。' }
  }
  const companion = loadout.companionId ? s.survivors.find(person => person.id === loadout.companionId) : undefined
  if (loadout.companionId && !companion) return { ok: false, message: '这位伙伴目前不在避难所。' }
  spendActions(s, 1 + extraActions)
  let ammoSummary = '未带弹夹'
  if (weapon !== 'melee') {
    const gun = FIREARMS[weapon]
    s.equipment[weapon]--
    s.equipment[gun.ammo] -= loadout.magazines
    ammoSummary = `${AMMO_DEFS[gun.ammo].name} ×${loadout.magazines}（${loadout.magazines * gun.magSize} 发）`
  }
  if (loadout.bodyArmor) s.equipment.bodyArmor--
  if (loadout.defibrillator) s.equipment.defibrillator--
  if (loadout.axe) s.equipment.axe--
  if (loadout.drone) s.equipment.drone--
  if (loadout.wheelbot) s.equipment.wheelbot--
  s.equipment.firstAid -= loadout.firstAid
  const session = { locationId, loadout: { ...loadout }, duration: raidDuration(extraActions), initialHealth: s.health, seed: s.seed, day: s.day, companionName: companion?.name }
  const supportText = loadoutSupportNames(loadout)
  log(s, `手动探索出发（${surfaceLocation(locationId).name}）：${loadoutWeaponNames(loadout)}，时限 ${session.duration / 60} 分钟，${ammoSummary}，急救包 ×${loadout.firstAid}${supportText ? `，随行 ${supportText}` : ''}${companion ? `，伙伴 ${companion.name}` : ''}。`)
  return { ok: true, message: '备战完成，已进入探索区域。', session }
}

export function recordRaidCompanionDeath(s: GameState, session: ManualExpeditionSession, awaitingRescue = false) {
  const id = session.loadout.companionId
  if (!id || s.day !== session.day) return
  const companion = s.survivors.find(person => person.id === id)
  if (!companion) return

  s.survivors = s.survivors.filter(person => person.id !== id)
  s.actions = Math.min(s.actions, dailyActions(s))
  log(s, `${companion.name}在${surfaceLocation(session.locationId).name}探索时${awaitingRescue ? '倒地，等待救援' : '阵亡'}。`, 'warning')

  // A rewind within this save must keep the casualty out of the roster.
  const checkpoint = s.previousDay
  if (checkpoint?.survivors.some(person => person.id === id)) {
    const previousDay = { ...checkpoint, survivors: checkpoint.survivors.filter(person => person.id !== id) }
    previousDay.actions = Math.min(previousDay.actions, dailyActions(previousDay))
    s.previousDay = previousDay
  }
  return companion
}

// A closed raid cannot resume. Save the casualty immediately, but allow the live
// raid to restore the roster and its rewind checkpoint when the rescue succeeds.
export function downRaidCompanion(s: GameState, session: ManualExpeditionSession, canRescue: boolean) {
  const { survivors, previousDay, actions } = s
  const companion = recordRaidCompanionDeath(s, session, canRescue)
  if (!canRescue || !companion) return
  return () => {
    s.survivors = survivors
    s.previousDay = previousDay
    s.actions = actions
    log(s, `${companion.name}在探索中被除颤仪救起。`, 'good')
  }
}

const LOOTABLE_EQUIPMENT: readonly (AmmoId | 'firstAid')[] = [...AMMO_IDS, 'firstAid']

function sanitizedLoot(loot: RaidLoot): RaidLoot {
  const clean = emptyLoot()
  for (const def of RESOURCE_DEFS) {
    const amount = loot.resources[def.id]
    if (Number.isInteger(amount) && amount! > 0) clean.resources[def.id] = Math.min(999, amount!)
  }
  for (const id of LOOTABLE_EQUIPMENT) {
    const amount = loot.equipment[id]
    if (Number.isInteger(amount) && amount! > 0) clean.equipment[id] = Math.min(99, amount!)
  }
  clean.credits = Number.isFinite(loot.credits) ? Math.max(0, Math.min(99999, Math.floor(loot.credits))) : 0
  return clean
}

export function settleManualExpedition(s: GameState, session: ManualExpeditionSession, result: RaidResult): RaidSettlement {
  if (session.settlement) return session.settlement
  const location = surfaceLocation(session.locationId)
  const success = result.outcome === 'extracted'
  const fallenCompanion = result.companionDefeated && session.loadout.companionId
    ? recordRaidCompanionDeath(s, session)?.name ?? session.companionName
    : undefined
  const wheelbotDestroyed = !!session.loadout.wheelbot && !!result.wheelbotDestroyed
  let healthLost = 0
  if (success) {
    healthLost = Math.max(0, Math.min(s.health, session.initialHealth - Math.max(0, Math.min(session.initialHealth, result.health))))
    s.health = clampHealth(s.health - healthLost)
  } else {
    // Failing extraction evacuates back to base instead of ending the game:
    // confiscate all carried gear & loot and deduct 50 health (keeping at least 1 HP).
    const nextHealth = s.health > 0 ? Math.max(1, s.health - FAILED_EXTRACTION_HEALTH_LOSS) : 0
    healthLost = Math.max(0, s.health - nextHealth)
    s.health = clampHealth(nextHealth)
  }
  const stored = emptyLoot()
  let leftBehind = 0
  let discoveredPet: Pet | undefined
  if (success) {
    countPowerPlantVisit(s, session.locationId)
    const weapon = session.loadout.weapon
    if (weapon !== 'melee') {
      const gun = FIREARMS[weapon]
      s.equipment[weapon] = 1
      const returnedMagazines = Math.max(0, Math.min(session.loadout.magazines, Math.floor(Math.max(0, result.ammo) / gun.magSize)))
      s.equipment[gun.ammo] += returnedMagazines
    }
    if (session.loadout.bodyArmor) s.equipment.bodyArmor++
    if (session.loadout.defibrillator && !result.defibrillatorUsed) s.equipment.defibrillator++
    if (session.loadout.axe) s.equipment.axe = 1
    if (session.loadout.drone) s.equipment.drone = 1
    if (session.loadout.wheelbot && !wheelbotDestroyed) s.equipment.wheelbot = 1
    s.equipment.firstAid += Math.max(0, Math.min(session.loadout.firstAid, Math.floor(result.firstAid)))
    const loot = sanitizedLoot(result.loot)
    for (const def of RESOURCE_DEFS) {
      const amount = loot.resources[def.id] ?? 0
      const added = addResource(s, def.id, amount)
      if (added) stored.resources[def.id] = added
      if (!s.cheatMode || def.id !== 'materials') leftBehind += amount - added
    }
    for (const id of LOOTABLE_EQUIPMENT) {
      const amount = loot.equipment[id] ?? 0
      const added = Math.max(0, Math.min(amount, storageCapacity(s) - storageUsed(s)))
      s.equipment[id] += added
      if (added) stored.equipment[id] = added
      leftBehind += amount - added
    }
    stored.credits = loot.credits
    s.credits += loot.credits
    discoveredPet = rollPetDiscovery(s, session.locationId, 'manual', () => random(s)) ?? undefined
  } else {
    leftBehind = Object.values(result.loot.resources).reduce((sum, amount) => sum + (amount ?? 0), 0)
      + Object.values(result.loot.equipment).reduce((sum, amount) => sum + (amount ?? 0), 0)
  }
  const outcomeText = success
    ? '已返回出发点并完成撤离'
    : result.outcome === 'timeout'
      ? `探索时限 ${session.duration / 60} 分钟耗尽，已紧急撤回基地，全部携行物品与背包物资遗失`
      : result.outcome === 'defeated'
        ? '在探索中重伤倒下，已紧急撤回基地，全部携行物品与背包物资遗失'
        : '放弃探索，已撤回基地，全部携行物品与背包物资遗失'
  const lootCount = Object.values(stored.resources).reduce((sum, amount) => sum + (amount ?? 0), 0) + Object.values(stored.equipment).reduce((sum, amount) => sum + (amount ?? 0), 0)
  const petNote = discoveredPet ? `，途中发现了小动物「${discoveredPet.name}（${PET_DEFS[discoveredPet.species].speciesName}）」` : ''
  const message = `${location.name}探索结算：${outcomeText}；健康 −${healthLost}${success ? `，带回物资与装备 ${lootCount} 件、${stored.credits} 回响` : ''}${leftBehind ? (success ? `，${leftBehind} 件物品未能入库` : `，${leftBehind} 件背包物资未带回`) : ''}${petNote}${fallenCompanion ? `，${fallenCompanion}阵亡` : ''}${wheelbotDestroyed ? '，轮足机器人已报废' : ''}。`
  log(s, message, success && healthLost === 0 && !fallenCompanion && !wheelbotDestroyed ? 'good' : 'warning')
  session.settlement = { ok: true, message, healthLost, stored, leftBehind, fallenCompanion, ...(wheelbotDestroyed ? { wheelbotDestroyed: true } : {}), ...(discoveredPet ? { discoveredPet } : {}) }
  return session.settlement
}
