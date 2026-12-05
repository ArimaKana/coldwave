import { BUILDINGS, FLOOR_HEATING, COMFORT_TARGET, emptyEquipment, inventoryItemDefinition, MAX_BASEMENT_FLOORS, starterFurniture, WORLD_ROOM_CAPACITY, RESOURCE_DEFS, EQUIPMENT_DEFS } from './catalog'
import { WEATHER, weatherForDay } from './weather'
import { heatingFuelNeed, powerStatus, POWER_REASON } from './power'
import { professionBonus } from './professions'
import { FURNITURE_MILESTONES, furnitureUnlockNote, isFurnitureUnlocked, survivedWinterDays } from './progression'
import { initialPlayerAppearance } from './appearance'
import { normalizeSurvivorNames } from './survivorNames'
import { availableCredits, availableResource, constructionCost, hasActions, spendActions } from './cheats'
import type { ActionResult, Building, BuildingKind, Choice, Direction, ExpeditionItem, FurnitureRotation, GameEvent, GameState, InventoryItem, Position, Resource, Room } from './types'
import { rollWinterEvent } from './winterEvents'
import { furnitureRotation, nextRotation, rotationState } from './rotation'
import { DEFAULT_FINISHES, finishColorKey, isDefaultRoomFinishes, normalizeFinishColor, ROOM_STYLES, type RoomStyleId, type RoomSurface } from './roomFinishes'
import { DEFAULT_FURNITURE_MATERIAL, furnitureMaterialsFor } from './furnitureMaterials'
import { DEFAULT_EXPEDITION_LOCATION, DANGER_LABELS, EXPEDITION_LOCATIONS, expeditionDamage, expeditionEncounter, expeditionPlan, type ExpeditionLocationId, type ScavengeReport, type ScavengeResult } from './expeditions'
import { AMMO_DEFS } from './firearms'
import { SURFACE_JOBS } from './surfaceJobs'
import { PET_DEFS, petHomeBuilding } from './pets'
import type { SurfaceLocationId } from './extraction'

import { createNavigation } from './navigation'
import { buildingsOnFloor, canCrossWall, expansionDoorTiles, expansionPreview, floorOf, hasRoom, houseArea, inWorld, isOpenDoorTile, isWallRemoved, neighbor, roomAt, roomKey, roomPorts, roomWallKey, roomsOnFloor, sameRoom, sharedWallSides, wallSideAt, withFloor } from './layout'
export { houseBounds, houseWidth, houseDepth, houseArea, entrance, expansionPreview } from './layout'

const ok = (message: string): ActionResult => ({ ok: true, message })
const fail = (message: string): ActionResult => ({ ok: false, message })
const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value))
export const BASE_DAILY_ACTIONS = 5
export const RESIDENTS_PER_ACTION = 3
export const isWinter = (s: GameState) => s.day > 7
export const winterDay = (s: GameState) => Math.max(0, s.day - 7)
export const expansionCost = (s: GameState) => constructionCost(s, 420 + s.expansion * 160, 24 + s.expansion * 6)
export const floorDigCost = (s: GameState) => constructionCost(s, 600 + (s.floors - 1) * 300, 30 + (s.floors - 1) * 12, 2)
export const floorHeatingCost = (s: GameState) => constructionCost(s, FLOOR_HEATING.price, FLOOR_HEATING.materials)
export const insulationCost = (s: GameState) => constructionCost(s, 180 + s.insulation * 100, 8 + s.insulation * 4)
export const population = (s: GameState) => 1 + s.survivors.length
export const dailyActions = (s: Pick<GameState, 'survivors'>) => BASE_DAILY_ACTIONS + Math.floor(s.survivors.length / RESIDENTS_PER_ACTION)
export const countBuilding = (s: GameState, kind: BuildingKind) => s.buildings.filter(b => b.kind === kind).length
export const capacity = (s: GameState) => (countBuilding(s, 'bunk') + countBuilding(s, 'doublebed')) * 2
export const storageCapacity = (s: GameState) => 120 + countBuilding(s, 'locker') * 100
export const storageUsed = (s: GameState) => RESOURCE_DEFS.reduce((sum, r) => sum + (s.cheatMode && r.id === 'materials' ? 0 : s.resources[r.id]), 0)
  + EQUIPMENT_DEFS.reduce((sum, item) => sum + s.equipment[item.id], 0)
export const outdoorTemp = (s: GameState) => isWinter(s)
  ? -50 - Math.min(42, Math.floor((winterDay(s) - 1) * 1.15)) - WEATHER[weatherForDay(s.day)].cooling
  : [19, 17, 16, 14, 12, 9, 5][s.day - 1] ?? 5
export function fuelNeed(s: GameState): number {
  return heatingFuelNeed(s) + powerStatus(s, Infinity).fuel
}
export function electricHeat(s: GameState, power = powerStatus(s)): number {
  return s.buildings.reduce((sum, b) => {
    const heat = BUILDINGS.find(def => def.id === b.kind)?.heat
    return heat && power.appliances[b.uid]?.powered ? sum + heat : sum
  }, 0)
}
export function indoorTemp(s: GameState, fueled?: boolean): number {
  if (s.floorHeating) return FLOOR_HEATING.temperature
  if (!isWinter(s)) return 22
  const power = fueled === undefined ? powerStatus(s) : fueled ? powerStatus(s, Infinity) : powerStatus(s, 0)
  const coverage = fueled === undefined ? power.heating.ratio : Number(fueled)
  const stoveHeating = s.heating !== 'off' && countBuilding(s, 'stove') > 0
    ? 19 + countBuilding(s, 'stove') * 9 + ({ eco: -9, normal: 0, boost: 12 } as const)[s.heating] : 0
  const electric = electricHeat(s, power)
  return Math.round(Math.min(26, outdoorTemp(s) + 10 + s.insulation * 9 + stoveHeating * coverage + electric) * 10) / 10
}
export const dailyFood = (s: GameState) => population(s) * (s.ration === 'normal' ? 2 : 1)
export const dailyWater = (s: GameState) => population(s) * (s.ration === 'normal' ? 3 : 2)
export const itemPrice = (s: GameState, price: number) => s.cheatMode ? 0 : Math.ceil(price * (isWinter(s) ? 1.5 : 1))
// Replacing renewable biomass with purchased fuel needs a sustainable late-game
// income. Continued survival gradually funds comfort beyond the basic supplies.
export const dailyIncome = (s: GameState) => isWinter(s) ? 75 + population(s) * 25 + Math.min(300, winterDay(s) * 5) : 100

export function freshSeed(): number {
  return ((Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0) || 73622
}

export function createGame(cheatMode = false, seed = 73622): GameState {
  return {
    version: 1, worldVersion: 2, furnitureVersion: 1, day: 1, started: cheatMode, cheatMode, credits: 2400, followRewardClaimed: false, previousDay: null,
    readAnnouncementVersions: [],
    resources: { food: 14, water: 18, fuel: 12, materials: 24, medicine: 3 },
    equipment: emptyEquipment(),
    removedWalls: [], roomFinishes: {},
    health: 100, actions: BASE_DAILY_ACTIONS, insulation: 0, floorHeating: false, powerPlantVisits: 0, powerPlantOnline: false, expansion: 0, floors: 1, rooms: [{ x: 0, z: 0 }], heating: 'normal', ration: 'normal',
    buildings: [
      { uid: 'initial-stove', kind: 'stove', x: 0, z: 0, rotated: false },
      { uid: 'initial-bunk', kind: 'bunk', x: 6, z: 0, rotated: false },
      { uid: 'initial-locker', kind: 'locker', x: 6, z: 6, rotated: false },
      ...starterFurniture(),
    ],
    survivors: [], pets: [], rescued: 0, player: { x: 5, z: 6 }, playerAppearance: initialPlayerAppearance(), event: null, lastReport: null, gameOver: null,
    logs: [{ id: 2, day: 1, text: cheatMode ? '作弊模式已开启：全部家具解锁，回响、建材与行动次数无限。' : '「方舟系统」已连接。初始补助 2,400 回响已到账。', type: 'good' },
      { id: 1, day: 1, text: '你从噩梦中醒来。手机上的日期，是灾变发生的七天前。', type: 'info' }],
    totalSpent: 0, seed,
  }
}

export function log(s: GameState, text: string, type: 'info' | 'good' | 'warning' = 'info') {
  s.logs.unshift({ id: (s.logs[0]?.id ?? 0) + 1, day: s.day, text, type })
  s.logs = s.logs.slice(0, 100)
}

function random(s: GameState) {
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0
  return s.seed / 4294967296
}

export function addResource(s: GameState, resource: Resource, amount: number): number {
  if (s.cheatMode && resource === 'materials') return 0
  const added = Math.max(0, Math.min(amount, storageCapacity(s) - storageUsed(s)))
  s.resources[resource] += added
  return added
}

function actionGuard(s: GameState, needsAction = false): ActionResult | null {
  if (!s.started) return fail('先接受方舟系统的连接。')
  if (s.gameOver) return fail('本次避难所旅程已结束。')
  if (s.event) return fail('请先处理眼前的事件。')
  if (needsAction && !hasActions(s)) return fail('今天的行动力已用完，休息后再来。')
  return null
}

export function buyResource(s: GameState, id: Resource, packs = 1): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  const def = RESOURCE_DEFS.find(r => r.id === id)
  if (!def || !Number.isInteger(packs) || packs < 1 || packs > 10) return fail('无效的采购数量。')
  if (s.cheatMode && id === 'materials') return ok('建材已无限供应，无需采购。')
  const price = itemPrice(s, def.price) * packs
  const quantity = def.pack * packs
  if (availableCredits(s) < price) return fail('回响不足。救助、搜寻与每日存续可以获得回响。')
  if (storageUsed(s) + quantity > storageCapacity(s)) return fail('仓库空间不足，可在仓库回收多余物资，或建造物资储藏架。')
  s.credits -= price
  s.totalSpent += price
  s.resources[id] += quantity
  log(s, `购入${def.name} ×${quantity}，消耗 ${price} 回响。`, 'good')
  return ok(`${def.name} +${quantity}`)
}

function isResource(id: InventoryItem): id is Resource {
  return RESOURCE_DEFS.some(resource => resource.id === id)
}

export const inventoryQuantity = (s: GameState, id: InventoryItem) => isResource(id) ? s.resources[id] : s.equipment[id]

export function resourceRecyclingValue(id: InventoryItem, quantity: number): number {
  const def = inventoryItemDefinition(id)
  // Use the preparation price in both seasons; round the whole batch only once.
  return def && Number.isSafeInteger(quantity) && quantity > 0 ? Math.floor(def.price * quantity / (def.pack * 2)) : 0
}

export function resourceRecyclingIssue(s: GameState, id: InventoryItem, quantity: number): string {
  const blocked = actionGuard(s)
  if (blocked) return blocked.message
  const def = inventoryItemDefinition(id)
  if (!def) return '无效的出售物品。'
  if (s.cheatMode && id === 'materials') return '建材无限供应且不占仓容，无需回收。'
  if (!Number.isSafeInteger(quantity) || quantity < 1) return '请输入大于 0 的整数出售数量。'
  if (quantity > inventoryQuantity(s, id)) return `${def.name}库存不足，请减少出售数量。`
  return ''
}

export function recycleResource(s: GameState, id: InventoryItem, quantity: number): ActionResult {
  const issue = resourceRecyclingIssue(s, id, quantity)
  if (issue) return fail(issue)
  const def = inventoryItemDefinition(id)!
  const refund = resourceRecyclingValue(id, quantity)
  if (isResource(id)) s.resources[id] -= quantity
  else s.equipment[id] -= quantity
  s.credits += refund
  const message = `出售${def.name} ${quantity} ${def.unit}，腾出 ${quantity} 仓容，返还 ${refund} 回响。`
  log(s, message)
  return ok(message)
}

export function buyEquipment(s: GameState, id: ExpeditionItem, packs = 1): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  const def = EQUIPMENT_DEFS.find(item => item.id === id)
  if (!def || !Number.isInteger(packs) || packs < 1 || packs > 10) return fail('无效的采购数量。')
  const quantity = def.pack * packs
  if (def.limit && s.equipment[id] + quantity > def.limit) return fail(`${def.name}最多持有 ${def.limit} ${def.unit}。`)
  const price = itemPrice(s, def.price) * packs
  if (availableCredits(s) < price) return fail('回响不足。救助、搜寻与每日存续可以获得回响。')
  if (storageUsed(s) + quantity > storageCapacity(s)) return fail('仓库空间不足，可在仓库回收多余物资，或建造物资储藏架。')
  s.credits -= price
  s.totalSpent += price
  s.equipment[id] += quantity
  log(s, `购入${def.name} ×${quantity}，消耗 ${price} 回响。`, 'good')
  return ok(`${def.name} +${quantity}`)
}

export function footprint(building: Pick<Building, 'kind' | 'rotated' | 'rotation'>) {
  const def = BUILDINGS.find(b => b.id === building.kind)!
  const swapped = furnitureRotation(building) % 2 === 1
  return { width: swapped ? def.depth : def.width, depth: swapped ? def.width : def.depth }
}

function coversTile(b: Building, x: number, z: number) {
  const size = footprint(b)
  return x >= b.x && x < b.x + size.width && z >= b.z && z < b.z + size.depth
}

export function occupied(s: GameState, x: number, z: number, ignoreUid?: string, floor = 1): boolean {
  if (!hasRoom(s, roomAt(withFloor({ x, z }, floor)))) return true
  return s.buildings.some(b => {
    if (floorOf(b) !== floor || b.uid === ignoreUid || BUILDINGS.find(def => def.id === b.kind)?.layer) return false
    return coversTile(b, x, z)
  })
}

function flood(s: GameState, start: Position) {
  const floor = floorOf(start)
  const queue: Position[] = [withFloor({ x: start.x, z: start.z }, floor)]
  const parents = new Map<string, Position | null>([[`${start.x},${start.z}`, null]])
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!
    for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const next = withFloor({ x: p.x + dx!, z: p.z + dz! }, floor), key = `${next.x},${next.z}`
      if (!parents.has(key) && !occupied(s, next.x, next.z, undefined, floor) && canCrossWall(s, p, next)) {
        parents.set(key, p)
        queue.push(next)
      }
    }
  }
  return parents
}

export function findPath(s: GameState, start: Position, end: Position): Position[] {
  if (floorOf(start) !== floorOf(end)) return []
  const floor = floorOf(end)
  if (occupied(s, end.x, end.z, undefined, floor)) return []
  const parents = flood(s, start)
  if (!parents.has(`${end.x},${end.z}`)) return []
  const path: Position[] = []
  let p: Position | null = withFloor({ x: end.x, z: end.z }, floor)
  while (p && (p.x !== start.x || p.z !== start.z)) {
    path.unshift(p)
    p = parents.get(`${p.x},${p.z}`) ?? null
  }
  return path
}

function openDoorsReachable(s: GameState, floor = floorOf(s.player)) {
  const ports = roomsOnFloor(s, floor).flatMap(roomPorts).filter(port => isOpenDoorTile(s, port))
  if (!ports.length) return true
  const navigation = createNavigation(s, floor)
  const anchor = floorOf(s.player) === floor ? s.player : ports[0]!
  const routes = navigation.search(anchor)
  if (!ports.every(port => Number.isFinite(routes.distanceTo(port)))) return false
  if (floorOf(s.player) !== floor) {
    const origin = withFloor({ x: 0, z: 0 }, floor)
    const originFree = navigation.freeTiles.filter(tile => sameRoom(roomAt(tile), origin))
    if (originFree.length && !originFree.some(tile => Number.isFinite(routes.distanceTo(tile)))) return false
  }
  return true
}

export function canPlace(s: GameState, kind: BuildingKind, position: Position, rotation: FurnitureRotation | boolean, movingUid?: string): ActionResult {
  const def = BUILDINGS.find(b => b.id === kind)
  if (!def) return fail('未知设施。')
  const floor = floorOf(position)
  if (!Number.isInteger(floor) || floor < 1 || floor > s.floors) return fail('请选择已开辟的楼层。')
  if (!Number.isInteger(position.x) || !Number.isInteger(position.z)) return fail('请选择室内地格。')
  const existing = movingUid ? s.buildings.find(b => b.uid === movingUid && b.kind === kind) : undefined
  if (movingUid && !existing) return fail('这件家具已不存在。')
  const orientation = rotationState(rotation)
  const size = footprint({ kind, ...orientation })
  if (def.layer === 'wall' && !wallSideAt(s, position)) return fail('这件装饰需要放在有墙的地格。')
  const placed = withFloor({ x: position.x, z: position.z }, floor)
  const firstRoom = roomAt(placed)
  const lastRoom = roomAt(withFloor({ x: position.x + size.width - 1, z: position.z + size.depth - 1 }, floor))
  for (let z = firstRoom.z; z <= lastRoom.z; z++) for (let x = firstRoom.x; x <= lastRoom.x; x++) {
    const room = withFloor({ x, z }, floor)
    if ((x < lastRoom.x && !isWallRemoved(s, room, 'east')) || (z < lastRoom.z && !isWallRemoved(s, room, 'south'))) return fail('设施不能穿过房间墙体。')
  }
  for (let x = position.x; x < position.x + size.width; x++) {
    for (let z = position.z; z < position.z + size.depth; z++) {
      const tile = withFloor({ x, z }, floor)
      if (!hasRoom(s, roomAt(tile))) return fail('请选择已建成的房间。')
      const overlap = s.buildings.some(b => {
        if (floorOf(b) !== floor || b.uid === movingUid || BUILDINGS.find(d => d.id === b.kind)!.layer !== def.layer) return false
        return coversTile(b, x, z)
      })
      if (overlap) return fail('同一位置已摆放了家具，请选择空地。')
      if (!def.layer && floorOf(s.player) === floor && x === s.player.x && z === s.player.z) return fail('人物正在这里，请等他走开后再放置。')
      if (def.layer !== 'floor' && def.layer !== 'ceiling' && isOpenDoorTile(s, tile)) return fail('这里是已连通房间的门口，请留出通道。')
    }
  }
  const preview = { ...s, buildings: [...s.buildings.filter(b => b.uid !== movingUid), { uid: 'preview', kind, ...placed, ...orientation }] }
  if (!def.layer && !openDoorsReachable(preview, floor)) return fail('这样会堵住房间通道，请保持已连通的房门可达。')
  return ok('可以放置')
}

export function placeBuilding(s: GameState, kind: BuildingKind, position: Position, rotation: FurnitureRotation | boolean): ActionResult {
  const blocked = actionGuard(s, !s.cheatMode)
  if (blocked) return blocked
  const def = BUILDINGS.find(b => b.id === kind)
  if (!def) return fail('未知设施。')
  if (!isFurnitureUnlocked(s, kind)) return fail(furnitureUnlockNote(s, kind))
  const valid = canPlace(s, kind, position, rotation)
  if (!valid.ok) return valid
  const cost = constructionCost(s, def.price, def.materials)
  if (availableCredits(s) < cost.credits) return fail('建造所需回响不足。')
  if (availableResource(s, 'materials') < cost.materials) return fail('材料不足，可以在系统商店购买。')
  s.credits -= cost.credits
  s.totalSpent += cost.credits
  s.resources.materials -= cost.materials
  spendActions(s, cost.actions)
  const placed = withFloor({ x: position.x, z: position.z }, floorOf(position))
  s.buildings.push({ uid: `b-${s.day}-${Math.floor(random(s) * 1e9)}`, kind, ...placed, ...rotationState(rotation), paid: { credits: cost.credits, materials: cost.materials } })
  log(s, `建成${def.name}。${def.effect}。`, 'good')
  return ok(`${def.name}已建成`)
}

export function moveBuilding(s: GameState, uid: string, position: Position, rotation: FurnitureRotation | boolean): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  const building = s.buildings.find(b => b.uid === uid)
  if (!building) return fail('这件家具已不存在。')
  const valid = canPlace(s, building.kind, position, rotation, uid)
  if (!valid.ok) return valid
  const floor = floorOf(position)
  Object.assign(building, { x: position.x, z: position.z }, rotationState(rotation))
  if (floor > 1) building.floor = floor
  else delete building.floor
  return ok('家具已移动，不消耗回响、建材或行动。')
}

export function rotateBuilding(s: GameState, uid: string): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  const building = s.buildings.find(b => b.uid === uid)
  if (!building) return fail('这件家具已不存在。')
  if (BUILDINGS.find(def => def.id === building.kind)?.layer === 'wall') return fail('壁挂家具自动朝向室内，移动到其他墙边即可调整朝向。')
  const rotation = nextRotation(furnitureRotation(building))
  const result = moveBuilding(s, uid, withFloor({ x: building.x, z: building.z }, floorOf(building)), rotation)
  return result.ok ? ok(`家具已旋转至 ${rotation * 90}°，不消耗回响、材料或行动。`) : fail(`无法旋转：${result.message}`)
}

export function recyclingValue(building: Building) {
  const def = BUILDINGS.find(b => b.id === building.kind)!
  const paid = building.paid ?? { credits: def.price, materials: def.materials }
  return { credits: Math.floor(paid.credits / 2), materials: Math.floor(paid.materials / 2) }
}

export function recyclingIssue(s: GameState, uid: string): string {
  const building = s.buildings.find(b => b.uid === uid)
  if (!building) return '这件家具已不存在。'
  const remaining = { ...s, buildings: s.buildings.filter(b => b.uid !== uid) }
  if ((building.kind === 'bunk' || building.kind === 'doublebed') && capacity(remaining) < population(s)) return '回收后床位不足，请先补充床位。'
  const pet = s.pets.find(item => PET_DEFS[item.species].requiresTerrarium
    && petHomeBuilding(s, item)?.kind === building.kind && !petHomeBuilding(remaining, item))
  if (pet) return `回收后${pet.name}缺少对应温室，请先补充同类温室。`
  if (storageUsed(s) + (s.cheatMode ? 0 : recyclingValue(building).materials) > storageCapacity(remaining)) return '回收后仓库容纳不下现有物资和返还建材，请先腾出空间。'
  return ''
}

export function recycleBuilding(s: GameState, uid: string): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  const issue = recyclingIssue(s, uid)
  if (issue) return fail(issue)
  const building = s.buildings.find(b => b.uid === uid)!
  const refund = recyclingValue(building)
  s.buildings = s.buildings.filter(b => b.uid !== uid)
  s.credits += refund.credits
  if (!s.cheatMode) s.resources.materials += refund.materials
  const message = `回收${BUILDINGS.find(b => b.id === building.kind)!.name}，返还 ${refund.credits} 回响、${refund.materials} 建材。`
  log(s, message, 'info')
  return ok(message)
}

export function toggleAppliance(s: GameState, uid: string): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  const building = s.buildings.find(b => b.uid === uid)
  if (!building || (building.kind !== 'generator' && !BUILDINGS.find(def => def.id === building.kind)?.watts)) return fail('这件家具没有电源开关。')
  building.enabled = building.enabled === false
  return ok(`${BUILDINGS.find(def => def.id === building.kind)!.name}${building.enabled ? '已开启' : '已关闭'}，供电已重新分配。`)
}

export function changeFurnitureMaterial(s: GameState, uid: string, materialId: string): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  const building = s.buildings.find(b => b.uid === uid)
  if (!building) return fail('这件家具已不存在。')
  const options = furnitureMaterialsFor(building.kind)
  const option = options.find(item => item.id === materialId)
  if (!option) return fail('这件家具不支持该材质。')
  const def = BUILDINGS.find(item => item.id === building.kind)!
  const current = building.material ?? DEFAULT_FURNITURE_MATERIAL
  if (current === option.id) return ok(`${def.name}已使用${option.name}`)
  if (option.id === DEFAULT_FURNITURE_MATERIAL) delete building.material
  else building.material = option.id
  return ok(`${def.name}已切换为${option.name}`)
}

export function comfortStatus(s: GameState, power = powerStatus(s)) {
  // Collecting different furnishings improves quality of life; stacking a single
  // inexpensive item does not multiply its mood reward.
  const kinds = new Set(s.buildings.filter(b => !BUILDINGS.find(def => def.id === b.kind)!.watts || power.appliances[b.uid]?.powered).map(b => b.kind))
  const points = BUILDINGS.reduce((sum, def) => sum + (kinds.has(def.id) ? def.comfort ?? 0 : 0), 0)
  const score = Math.min(100, Math.round(points / COMFORT_TARGET * 100))
  return { score, bonus: Math.min(5, Math.floor(score / 15)), label: score >= 60 ? '臻享生活' : score >= 40 ? '舒适居所' : score >= 25 ? '温馨之家' : '朴素小屋' }
}

export function changeRoomFinish(s: GameState, room: Room, id: RoomStyleId): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  if (!hasRoom(s, room)) return fail('只能装修已建成的房间。')
  const style = ROOM_STYLES.find(item => item.id === id)
  if (!style) return fail('找不到这个装修款式。')
  const key = roomKey(room)
  const current = s.roomFinishes[key] ?? DEFAULT_FINISHES
  if (current[style.surface] === id) return ok(`已使用${style.name}`)
  const next = { ...current, [style.surface]: id }
  if (isDefaultRoomFinishes(next)) delete s.roomFinishes[key]
  else s.roomFinishes[key] = next
  return ok(`已换上${style.name}${style.surface === 'floor' ? '地板' : '墙纸'}`)
}

export function changeRoomFinishColor(s: GameState, room: Room, surface: RoomSurface, color: string | null): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  if (!hasRoom(s, room)) return fail('只能装修已建成的房间。')
  const normalized = color === null ? undefined : normalizeFinishColor(color)
  if (color !== null && !normalized) return fail('颜色格式无效。')
  const label = surface === 'floor' ? '地板' : '墙纸'
  const key = roomKey(room)
  const colorField = finishColorKey(surface)
  const current = s.roomFinishes[key] ?? DEFAULT_FINISHES
  if (current[colorField] === normalized) return ok(normalized ? `已使用当前${label}颜色` : `已恢复${label}默认原色`)
  const next = { ...current }
  if (normalized) next[colorField] = normalized
  else delete next[colorField]
  if (isDefaultRoomFinishes(next)) delete s.roomFinishes[key]
  else s.roomFinishes[key] = next
  return ok(normalized ? `已更换${label}颜色` : `已恢复${label}默认原色`)
}

export function roomWallRemovalCheck(s: GameState, room: Room, side: Direction): { message: string; blocker?: Building } {
  if (!hasRoom(s, room) || !sharedWallSides(s, room).includes(side)) return { message: '只能打通相邻房间之间的隔墙。' }
  if (isWallRemoved(s, room, side)) return { message: '这面隔墙已打通。' }
  const layout = { removedWalls: [...s.removedWalls, roomWallKey(room, side)] }
  const blocker = buildingsOnFloor(s, floorOf(room)).find(b => BUILDINGS.find(def => def.id === b.kind)?.layer === 'wall' && !wallSideAt(layout, b))
  if (!blocker) return { message: '' }
  const name = BUILDINGS.find(def => def.id === blocker.kind)!.name
  return { message: `请先移开墙上的${name}，再打通隔墙。`, blocker }
}

export function removeRoomWall(s: GameState, room: Room, side: Direction): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  const { message } = roomWallRemovalCheck(s, room, side)
  if (message) return fail(message)
  s.removedWalls.push(roomWallKey(room, side))
  log(s, `地下${floorOf(room)}层的一面隔墙已打通。`, 'good')
  return ok('隔墙已打通，原门口可摆放家具。')
}

export function installFloorHeating(s: GameState): ActionResult {
  const blocked = actionGuard(s, true)
  if (blocked) return blocked
  if (s.floorHeating) return fail('全屋地暖已安装。')
  if (!isFurnitureUnlocked(s, FLOOR_HEATING.id)) return fail(furnitureUnlockNote(s, FLOOR_HEATING.id))
  const cost = floorHeatingCost(s)
  if (s.credits < cost.credits || s.resources.materials < cost.materials) return fail(`安装地暖需要 ${cost.credits} 回响和 ${cost.materials} 份建材。`)
  s.credits -= cost.credits
  s.totalSpent += cost.credits
  s.resources.materials -= cost.materials
  spendActions(s, cost.actions)
  s.floorHeating = true
  const message = `全屋地暖已安装，现有和新扩建的房间均保持 ${FLOOR_HEATING.temperature}°C。`
  log(s, message, 'good')
  return ok(message)
}

export function upgradeInsulation(s: GameState): ActionResult {
  const blocked = actionGuard(s, !s.cheatMode)
  if (blocked) return blocked
  if (s.insulation >= 3) return fail('墙体保温已经达到最高等级。')
  const { credits: price, materials, actions } = insulationCost(s)
  if (s.credits < price || s.resources.materials < materials) return fail(`需要 ${price} 回响和 ${materials} 份材料。`)
  s.credits -= price
  s.totalSpent += price
  s.resources.materials -= materials
  s.insulation++
  spendActions(s, actions)
  log(s, `墙体保温提升至 Lv.${s.insulation}，室温额外提升 9°C。`, 'good')
  return ok(`保温等级提升至 Lv.${s.insulation}`)
}

export function expansionDoorCheck(s: GameState, target: Room): { message: string; blocker?: Building } {
  const floor = floorOf(target)
  const tiles = expansionDoorTiles(s, target)
  const blocking = buildingsOnFloor(s, floor).filter(b => {
    const layer = BUILDINGS.find(def => def.id === b.kind)!.layer
    return layer !== 'floor' && layer !== 'ceiling' && tiles.some(tile => coversTile(b, tile.x, tile.z))
  })
  if (blocking.length) {
    const names = [...new Set(blocking.map(b => BUILDINGS.find(def => def.id === b.kind)!.name))]
    return { message: `请先移开挡住新房门的${names.join('、')}，再扩建。`, blocker: blocking[0] }
  }
  const accessible = openDoorsReachable({ ...s, rooms: [...s.rooms, target] }, floor)
  return { message: accessible ? '' : '通往新房门的路被家具挡住了。请先移开家具，留出通道后再扩建。' }
}

export function expandShelter(s: GameState, direction: Direction, from: Room = s.rooms[0]!): ActionResult {
  const blocked = actionGuard(s, !s.cheatMode)
  if (blocked) return blocked
  const floor = floorOf(from)
  if (roomsOnFloor(s, floor).length >= WORLD_ROOM_CAPACITY) return fail(`地下${floor}层空间已挖满，${WORLD_ROOM_CAPACITY} 间房间均已建成。`)
  if (!['north', 'east', 'south', 'west'].includes(direction)) return fail('请选择挖掘方向。')
  if (!hasRoom(s, from)) return fail('请选择已建成的房间作为连接点。')
  if (!inWorld(neighbor(from, direction))) return fail('这里已到地下边界，请选择范围内的地块。')
  if (hasRoom(s, neighbor(from, direction))) return fail('这个方向已经有房间，请换一个连接点或方向。')
  const doorway = expansionDoorCheck(s, neighbor(from, direction))
  if (doorway.message) return fail(doorway.message)
  const { credits: price, materials, actions } = expansionCost(s)
  if (s.credits < price || s.resources.materials < materials) return fail(`挖掘需要 ${price} 回响和 ${materials} 份材料。`)
  s.credits -= price
  s.totalSpent += price
  s.resources.materials -= materials
  spendActions(s, actions)
  const oldArea = houseArea(s)
  const next = expansionPreview(s, direction, from)
  s.expansion = next.expansion
  s.rooms = next.rooms
  const side = { north: '北', east: '东', south: '南', west: '西' }[direction]
  const floorPrefix = s.floors > 1 ? `地下${floor}层` : ''
  log(s, `${floorPrefix}向${side}挖掘完成，增加 ${houseArea(s) - oldArea}㎡ 地下空间。现有 ${s.rooms.length} 间房、${houseArea(s)}㎡，可摆放更多家具与设施。`, 'good')
  return ok(`${floorPrefix || '地下室'}扩建完成 · 总面积 ${houseArea(s)}㎡`)
}

export function digFloor(s: GameState): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  if (s.floors >= MAX_BASEMENT_FLOORS) return fail(`挖掘上限为地下${MAX_BASEMENT_FLOORS}层。`)
  const nextFloor = s.floors + 1
  const { credits: price, materials, actions } = floorDigCost(s)
  if (!hasActions(s, actions)) return fail(`挖掘地下${nextFloor}层需要 ${actions} 点行动，今天还剩 ${s.actions} 点。`)
  if (availableCredits(s) < price || availableResource(s, 'materials') < materials) return fail(`挖掘地下${nextFloor}层需要 ${price} 回响和 ${materials} 份材料。`)
  const oldArea = houseArea(s)
  s.credits -= price
  s.totalSpent += price
  s.resources.materials -= materials
  spendActions(s, actions)
  s.floors = nextFloor
  s.rooms.push({ x: 0, z: 0, floor: nextFloor })
  log(s, `向下挖掘完成，开辟地下${nextFloor}层（新增 ${houseArea(s) - oldArea}㎡ 地下空间）。现有 ${s.floors} 层、${s.rooms.length} 间房、${houseArea(s)}㎡。`, 'good')
  return ok(`地下${nextFloor}层已开辟 · 总面积 ${houseArea(s)}㎡`)
}

export function scavenge(s: GameState, locationId: ExpeditionLocationId = DEFAULT_EXPEDITION_LOCATION.id): ScavengeResult {
  const blocked = actionGuard(s, true)
  if (blocked) return blocked
  const location = EXPEDITION_LOCATIONS.find(place => place.id === locationId)
  if (!location) return fail('请选择有效的搜寻地点。')
  const plan = expeditionPlan(s, location)
  if (!plan.available) return fail(`${location.name}在第 ${location.availableFromDay} 天寒潮到来后开放。`)
  spendActions(s)
  const resource = location.resources[Math.floor(random(s) * location.resources.length)]!
  const amount = plan.supplies
  const encounter = isWinter(s) ? expeditionEncounter(s.day, random(s), location) : null
  const injury = encounter ? expeditionDamage(encounter, s.equipment) : { damage: 0, armorReduction: 0, weaponReduction: 0, aidReduction: 0, ammoUsed: 0, ammoItem: undefined, firstAidUsed: 0 }
  if (injury.ammoItem) s.equipment[injury.ammoItem] -= injury.ammoUsed
  s.equipment.firstAid -= injury.firstAidUsed
  const healthLost = Math.min(s.health, injury.damage)
  s.health = clamp(s.health - injury.damage)
  // Supplies consumed on the trip free space before the haul is stored.
  const found = addResource(s, resource, amount)
  const credits = plan.credits
  s.credits += credits
  const label = RESOURCE_DEFS.find(r => r.id === resource)!.name
  const ammoName = injury.ammoItem ? AMMO_DEFS[injury.ammoItem].name : '弹夹'
  const protection = [
    injury.armorReduction ? `防弹衣减伤 ${injury.armorReduction}` : '',
    injury.ammoUsed ? `枪械减伤 ${injury.weaponReduction}（${ammoName} −1）` : '',
    injury.firstAidUsed ? `急救包减伤 ${injury.aidReduction}（急救包 −1）` : '',
    encounter && !encounter.mitigable ? '装备无法减伤，未消耗弹夹或急救包' : '',
  ].filter(Boolean).join('，')
  const risk = encounter ? `${DANGER_LABELS[encounter.danger]} · ${encounter.name}，原始损伤 ${encounter.damage}${protection ? `，${protection}` : ''}，健康 −${healthLost}` : '一路平安，健康无损失'
  const leftBehind = s.cheatMode && resource === 'materials' ? 0 : amount - found
  const loot = s.cheatMode && resource === 'materials' ? '建材已无限供应' : `${label} ×${found}`
  const message = `搜寻归来（${location.name}）：${risk}。获得${loot}、${credits} 回响${leftBehind ? `；仓容不足，留下 ${leftBehind} 份${label}` : ''}。`
  log(s, message, healthLost ? 'warning' : 'good')
  if (s.health <= 0) s.gameOver = `最后一次前往${location.name}时遭遇${encounter?.name ?? '危险'}，你没能平安返回避难所。`
  const report: ScavengeReport = { day: s.day, location, resource, found, leftBehind, credits, encounter, healthLost,
    armorReduction: injury.armorReduction, weaponReduction: injury.weaponReduction, aidReduction: injury.aidReduction, ammoUsed: injury.ammoUsed, ammoItem: injury.ammoItem, firstAidUsed: injury.firstAidUsed }
  return { ...ok(message), report }
}

export function workShift(s: GameState, locationId: SurfaceLocationId): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  if (isWinter(s)) return fail('寒潮已经到来，地面岗位已停工。')
  const job = SURFACE_JOBS.find(job => job.locationId === locationId)
  if (!job) return fail('这个地点没有招工。')
  if (!hasActions(s, job.actions)) return fail(`${job.name}需要 ${job.actions} 次行动，今天还剩 ${s.actions} 次。`)
  spendActions(s, job.actions)
  s.credits += job.wage
  const message = `完成${job.name}，工资 +${job.wage} 回响。`
  log(s, message, 'good')
  return ok(message)
}

export function rest(s: GameState): ActionResult {
  const blocked = actionGuard(s, true)
  if (blocked) return blocked
  spendActions(s)
  s.health = clamp(s.health + 5)
  log(s, '休息了一会儿。健康 +5。', 'good')
  return ok('健康 +5')
}

export function heal(s: GameState): ActionResult {
  const blocked = actionGuard(s, true)
  if (blocked) return blocked
  if (s.health >= 100) return fail('目前健康状况良好，无需使用药品。')
  if (s.resources.medicine < 1) return fail('缺少药品。')
  s.resources.medicine--
  spendActions(s)
  s.health = clamp(s.health + 22)
  log(s, '使用药品，恢复 22 健康。', 'good')
  return ok('治疗完成 · 健康 +22')
}

function eventForDay(s: GameState): GameEvent | null {
  if (s.day === 2) return {
    id: 'warning', eyebrow: '备灾事件 · 邻里', title: '没有人相信的预言',
    body: '楼下的邻居正准备清空旧仓库。你告诉她，七天后太阳可能再也不会升起。她笑了，但还是问你：能借一点食物给她的孩子吗？',
    choices: [
      { label: '送给她一些口粮', description: '食物 −4 · 回响 +100', effect: { resources: { food: -4 }, credits: 100 } },
      { label: '帮她整理仓库', description: '材料 +8 · 回响 +40', effect: { resources: { materials: 8 }, credits: 40 } },
    ],
  }
  if (s.day === 4) return {
    id: 'blackout', eyebrow: '备灾事件 · 预兆', title: '第一次停电',
    body: '窗外整条街的灯同时熄灭。新闻说，这只是一次普通的电网故障。你的记忆却告诉你，地下的岩浆已经开始移动。',
    choices: [
      { label: '加固附近的配电设施', description: '材料 −5 · 回响 +150', effect: { resources: { materials: -5 }, credits: 150 } },
      { label: '趁夜去收集废弃燃料', description: '燃料 +10', effect: { resources: { fuel: 10 } } },
    ],
  }
  if (s.day === 7) return {
    id: 'last-sunset', eyebrow: '备灾事件 · 最后一天', title: '最后一次，看见日落',
    body: '远处的天空浮起一道暗红色的光。手机里，火山群异常活动的消息终于压过了所有娱乐新闻。你还有最后一天，把这里变成真正的家。',
    choices: [
      { label: '向附近的人广播避难信息', description: '回响 +100', effect: { credits: 100 } },
      { label: '把全部注意力放在储备上', description: '食物 +10 · 饮水 +10', effect: { resources: { food: 10, water: 10 } } },
    ],
  }
  if (s.day === 8) return {
    id: 'cataclysm', eyebrow: '灾变降临 · 寒潮第 1 天', title: '这一次，太阳没有升起',
    body: '地壳的轰鸣持续了一整夜。成片的火山喷发，火山灰越过山脉，吞没了最后一道阳光。狂风裹着暴雪掠过地面，社区在风雪中迅速冻结。市政电网中断。发电厂重启前，电器和照明要靠蒸汽发电机。系统的倒计时归零，却没有出现新的结束时间。这个冬天，不会结束。',
    choices: [{ label: '点亮灯，我们还活着', description: '市政断电 · 需燃料发电 · 就近供电，缺电时部分电器停机', effect: {} }],
  }
  if (!isWinter(s)) return null
  return rollWinterEvent(s, () => random(s))
}

export function choiceDisabled(s: GameState, choice: Choice): string | null {
  if (choice.effect.survivor && population(s) >= capacity(s)) return '床位不足'
  if ((choice.effect.credits ?? 0) < 0 && availableCredits(s) < -(choice.effect.credits ?? 0)) return '回响不足'
  for (const [key, amount] of Object.entries(choice.effect.resources ?? {})) {
    if (amount < 0 && availableResource(s, key as Resource) < -amount) return `${RESOURCE_DEFS.find(r => r.id === key)!.name}不足`
  }
  return null
}

export function resolveEvent(s: GameState, index: number): ActionResult {
  if (s.gameOver) return fail('本次避难所旅程已结束。')
  const choice = s.event?.choices[index]
  if (!choice) return fail('事件已处理。')
  const blocked = choiceDisabled(s, choice)
  if (blocked) return fail(blocked)
  normalizeSurvivorNames(s)
  const e = choice.effect
  const resources = Object.entries(e.resources ?? {}) as [Resource, number][]
  // Costs first so rewards can use the newly freed storage.
  resources.filter(([, n]) => n < 0).forEach(([id, n]) => { if (!s.cheatMode || id !== 'materials') s.resources[id] += n })
  resources.filter(([, n]) => n > 0).forEach(([id, n]) => { addResource(s, id, n) })
  const creditDelta = e.credits ?? 0
  if (!s.cheatMode || creditDelta > 0) s.credits = Math.max(0, s.credits + creditDelta)
  s.health = clamp(s.health + (e.health ?? 0))
  let actionBonus = 0
  if (e.survivor) {
    const previousLimit = dailyActions(s)
    s.survivors.push({ ...e.survivor, joined: s.day })
    actionBonus = dailyActions(s) - previousLimit
    s.actions += actionBonus
  }
  if (e.survivor || e.helpedSurvivor) s.rescued++
  log(s, `「${s.event!.title}」：${choice.label}。${choice.description}`)
  if (actionBonus) log(s, s.cheatMode
    ? `已收留 ${s.survivors.length} 位幸存者，作弊模式下行动次数仍然无限。`
    : `已收留 ${s.survivors.length} 位幸存者，每日行动上限提升至 ${dailyActions(s)}，今日行动 +${actionBonus}。`, 'good')
  s.event = null
  if (s.health <= 0) s.gameOver = '你的身体没能熬过这个夜晚。'
  return ok(e.survivor ? `${e.survivor.name}加入了避难所${actionBonus ? (s.cheatMode ? ' · 行动次数无限' : ` · 每日行动 +${actionBonus}`) : ''}` : '选择已记录')
}

export function previewDay(state: GameState) {
  // Only the resource copy and scalar fields change during settlement. The
  // preview never advances time, generates events, or writes to the journal.
  const s = { ...state, resources: { ...state.resources } }
  const power = powerStatus(s)
  const report = { day: s.day, temperature: indoorTemp(s), food: 0, water: 0, fuel: 0, health: 0, income: 0, production: [] as string[] }
  let missingFood = 0, missingWater = 0
  if (isWinter(s)) {
    // Settle from the same allocation shown by the live scene. Heating has fuel
    // priority, and only powered appliances produce resources.
    const needs = { fuel: fuelNeed(s), water: dailyWater(s), food: dailyFood(s) }
    const operating = (kind: BuildingKind) => s.buildings.filter(b => b.kind === kind && power.appliances[b.uid]?.powered).length
    const output = { water: operating('purifier') * 8, food: 0 }
    const produced = { water: 0, food: 0 }
    // Reserve space for today's essentials before storing surplus. Otherwise one
    // overproducing purifier could permanently crowd food out of a full warehouse.
    const growbeds = operating('growbed')
    output.food = indoorTemp(s) >= 0 && growbeds > 0 ? growbeds * 5 + professionBonus(s, 'farmer') : 0
    for (const id of ['water', 'food'] as const) produced[id] += addResource(s, id, Math.min(output[id], Math.max(0, needs[id] - s.resources[id])))
    const order = [...(['water', 'food'] as const)].sort((a, b) => s.resources[a] / Math.max(1, needs[a]) - s.resources[b] / Math.max(1, needs[b]))
    // Leave room to buy whole packs of fuel tomorrow. Surplus water must not
    // lock a fuel-powered shelter out of replenishing its power source.
    const fuelPack = RESOURCE_DEFS.find(def => def.id === 'fuel')!.pack
    const fuelSpace = needs.fuel ? Math.max(0, (Math.ceil(needs.fuel / fuelPack) + 1) * fuelPack - s.resources.fuel) : 0
    for (const id of order) produced[id] += addResource(s, id, Math.min(output[id] - produced[id], Math.max(0, storageCapacity(s) - storageUsed(s) - fuelSpace)))
    const { water, food } = produced
    const temp = indoorTemp(s)
    const electric = electricHeat(s, power)
    report.temperature = temp
    if (s.floorHeating) report.production.push(`全屋地暖恒温 ${temp}°C`)
    if (electric) report.production.push(`电力制热 +${electric}°C`)
    if (water) report.production.push(`净水 +${water} 饮水`)
    if (food) report.production.push(`种植 +${food} 食物`)
    if (countBuilding(s, 'growbed') && temp < 0) report.production.push('室温低于 0°C，种植箱停产')
    const foodRequired = dailyFood(s), waterRequired = dailyWater(s)
    missingFood = Math.max(0, foodRequired - s.resources.food)
    missingWater = Math.max(0, waterRequired - s.resources.water)
    report.food = Math.min(s.resources.food, foodRequired)
    report.water = Math.min(s.resources.water, waterRequired)
    report.fuel = power.heating.fuel + power.fuel
    if (power.heating.required && power.heating.ratio < 1) {
      report.production.push(`供暖不足：燃料 ${power.heating.fuel}/${power.heating.required}，保留约 ${Math.round(power.heating.ratio * 100)}% 热量`)
    }
    s.resources.food -= report.food
    s.resources.water -= report.water
    s.resources.fuel -= report.fuel
    const coldDamage = temp < 8 ? Math.ceil((8 - temp) * 0.7) : 0
    // Health represents the whole shelter: the same shortage per person must
    // not become a lethal penalty merely because more residents were rescued.
    const shortageDamage = Math.ceil((missingFood * 3 + missingWater * 4) / population(s))
    report.health = -(shortageDamage + coldDamage)
    if (shortageDamage) report.production.push(`补给不足：食物缺 ${missingFood}、饮水缺 ${missingWater}，健康 −${shortageDamage}`)
    const supplied = missingFood === 0 && missingWater === 0 && temp >= 8
    if (supplied) report.health = 2 + professionBonus(s, 'doctor')
    const oldHealth = s.health
    s.health = clamp(s.health + report.health)
    report.health = s.health - oldHealth
    report.income = dailyIncome(s)
    if (s.health <= 0) s.gameOver = temp < 8 ? '炉火渐渐熄灭。寒冷、饥饿和疲惫夺走了最后一点体温。' : '储备耗尽了。这个避难所没能等到下一个清晨。'
  } else {
    report.income = dailyIncome(s)
  }
  report.production.push(power.gridSource ? `${POWER_REASON[power.gridSource]}，无发电燃料消耗` : `供电 ${power.used} / ${power.demand}W，发电消耗 ${power.fuel} 燃料`)
  const stopped = s.buildings.filter(b => power.appliances[b.uid] && !power.appliances[b.uid]!.powered && power.appliances[b.uid]!.reason !== 'thermostat')
  if (stopped.length) report.production.push(`未运行电器 ${stopped.length} 台：${[...new Set(stopped.map(b => BUILDINGS.find(def => def.id === b.kind)!.name))].join('、')}`)
  return { report, resources: s.resources, health: s.health, missingFood, missingWater, gameOver: s.gameOver }
}

export function endDay(s: GameState): ActionResult {
  const blocked = actionGuard(s)
  if (blocked) return blocked
  const forecast = previewDay(s)
  if (!forecast.gameOver) {
    // Keep yesterday playable even when tonight's settlement ends the run.
    // The state may be a Vue proxy. Copy only this day, never its history.
    const { previousDay: _older, ...today } = s
    s.previousDay = JSON.parse(JSON.stringify(today))
  }
  const { report } = forecast
  s.resources = forecast.resources
  s.health = forecast.health
  s.credits += report.income
  s.gameOver = forecast.gameOver
  s.lastReport = report
  if (isWinter(s)) {
    const supplied = !forecast.missingFood && !forecast.missingWater && report.temperature >= 8
    log(s, `寒潮第 ${winterDay(s)} 天结算：室温 ${report.temperature}°C，食物 −${report.food}、水 −${report.water}、燃料 −${report.fuel}。存续奖励 +${report.income} 回响。`, supplied ? 'good' : 'warning')
  } else {
    log(s, '新一天的系统备灾补助 +100 回响。备灾期间的日常饮食由城市供给。', 'good')
  }
  if (s.gameOver) return ok('旅程结束了，但你留下的故事不会消失。')
  s.day++
  const milestone = !s.cheatMode && FURNITURE_MILESTONES.find(m => m.day === survivedWinterDays(s))
  const unlockMessage = milestone ? `寒潮生存满 ${milestone.day} 天，解锁${milestone.items.map(item => item.name).join('、')}。` : ''
  if (unlockMessage) {
    log(s, unlockMessage, 'good')
    report.production.push(unlockMessage)
  }
  s.actions = dailyActions(s)
  s.event = eventForDay(s)
  if (s.day === 8) log(s, '火山灰遮蔽了天空，暴雪降临，市政供电中断。可先用蒸汽发电机供电，再探索并重启发电厂。系统兑换价格上涨 50%。', 'warning')
  return ok(s.day === 8 ? '暴雪与寒潮降临。守住这盏灯。' : unlockMessage || `第 ${s.day} 天开始了`)
}
