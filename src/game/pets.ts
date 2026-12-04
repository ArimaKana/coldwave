import { BUILDINGS, GRID_DEPTH, GRID_WIDTH } from './catalog'
import { availableCredits, availableResource, constructionCost } from './cheats'
import { canPlace, log } from './engine'
import { floorOf, isOpenDoorTile, withFloor } from './layout'
import { powerStatus } from './power'
import { rotationState } from './rotation'
import type { ActionResult, Building, BuildingKind, FurnitureRotation, GameState, Pet, PetInteraction, PetSpecies, Position, SurfaceLocationId } from './types'

export const PET_SPECIES = ['cat', 'dog', 'snake', 'gecko', 'hedgehog', 'redpanda', 'hamster'] as const
export const TERRARIUM_SPECIES: readonly PetSpecies[] = ['snake', 'gecko', 'hedgehog', 'hamster']
export const SURFACE_LOCATION_IDS: readonly SurfaceLocationId[] = ['powerPlant', 'supermarket', 'residential', 'hospital', 'park', 'fireStation', 'school']

export const MAX_PETS = 14
export const AUTO_PET_DISCOVERY_CHANCE = 0.40
export const MANUAL_PET_DISCOVERY_CHANCE = 0.50
export const REPEAT_AUTO_PET_DISCOVERY_CHANCE = 0.18
export const REPEAT_MANUAL_PET_DISCOVERY_CHANCE = 0.22

export interface PetDefinition {
  id: PetSpecies
  speciesName: string
  requiresTerrarium: boolean
  facility: BuildingKind
  acceptedFacilities: readonly BuildingKind[]
  accent: string
  names: readonly string[]
  description: string
  terrariumPrompt: string
  preferredLocations: readonly SurfaceLocationId[]
  petReactions: readonly string[]
  feedReactions: readonly string[]
}

export const PET_DEFS: Record<PetSpecies, PetDefinition> = {
  cat: {
    id: 'cat',
    speciesName: '猫',
    requiresTerrarium: false,
    facility: 'catbed',
    acceptedFacilities: ['catbed', 'catcondo'],
    accent: '#e39652',
    names: ['橘宝', '奶糖', '煤球', '年糕', '芝麻'],
    description: '毛绒绒的小家伙，喜欢在温暖的炉火旁伸懒腰打呼噜。',
    terrariumPrompt: '',
    preferredLocations: ['residential', 'supermarket', 'school'],
    petReactions: [
      '{name}眯起眼睛蹭了蹭你的手心，发出响亮的呼噜声。',
      '{name}翻出软乎乎的肚皮在地上打了个滚，尾巴轻轻摇晃。',
      '{name}竖起尾巴绕着你的脚踝转了一圈，轻轻“喵”了一声。',
    ],
    feedReactions: [
      '{name}小口舔光了温热的罐头肉泥，满足地舔了舔胡须。',
      '{name}叼起零食小鱼干咔嚓咔嚓嚼着，蹭着你表达感谢。',
    ],
  },
  dog: {
    id: 'dog',
    speciesName: '狗',
    requiresTerrarium: false,
    facility: 'doghouse',
    acceptedFacilities: ['doghouse'],
    accent: '#d99c58',
    names: ['豆包', '柴柴', '旺财', '阿福', '可乐'],
    description: '忠诚又热情的小狗，总爱在避难所门口守望并摇着尾巴迎接你。',
    terrariumPrompt: '',
    preferredLocations: ['residential', 'fireStation', 'park'],
    petReactions: [
      '{name}兴奋地摇起蓬松的尾巴，原地转了个圈蹭你的手。',
      '{name}伸出前爪搭在你的膝盖上，歪着脑袋冲你欢快地“汪”了一声。',
      '{name}开心地蹦了两下，把毛绒绒的脑袋埋进你掌心里撒娇。',
    ],
    feedReactions: [
      '{name}一口接住你递来的肉干，尾巴摇得像小螺旋桨。',
      '{name}大口享用完加餐，舔了舔你的手背精神满满。',
    ],
  },
  redpanda: {
    id: 'redpanda',
    speciesName: '小熊猫',
    requiresTerrarium: false,
    facility: 'pandaperch',
    acceptedFacilities: ['pandaperch'],
    accent: '#c95c38',
    names: ['红豆', '枫叶', '糖葫芦', '栗子', '小赤'],
    description: '拖着环纹大尾巴的赤褐色小熊猫，好奇心十足又特别贪吃苹果。',
    terrariumPrompt: '',
    preferredLocations: ['park', 'school'],
    petReactions: [
      '{name}突然站起来高举双爪“威吓”卖萌，随即害羞地抱住大尾巴。',
      '{name}晃了晃白边圆耳朵，凑过来用湿润的小鼻子轻嗅你的指尖。',
      '{name}踩着小碎步围着你转圈，蓬松的条纹尾巴扫过地面。',
    ],
    feedReactions: [
      '{name}两只小爪子抱紧苹果片，鼓着脸颊吃得津津有味。',
      '{name}嚼着脆嫩的竹笋尖，舒服地眯成两条弯弯的月牙。',
    ],
  },
  snake: {
    id: 'snake',
    speciesName: '蛇',
    requiresTerrarium: true,
    facility: 'snaketerrarium',
    acceptedFacilities: ['snaketerrarium'],
    accent: '#59b56c',
    names: ['小青', '翡翠', '卷卷', '玉露', '苍翠'],
    description: '温顺灵巧的小翠蛇，极度怕冷，需要恒温爬虫温室维持体温。',
    terrariumPrompt: '小蛇无法在低温下长期活动，是否立即购买「爬虫恒温温室」并自动摆放在避难所空地？',
    preferredLocations: ['park', 'powerPlant', 'hospital'],
    petReactions: [
      '{name}顺着暖烘烘的枝干抬起小脑袋，好奇地朝你吐了吐红信子。',
      '{name}轻柔地盘成一圈，在温热的光线下闪烁着翡翠般的光泽。',
      '{name}缓缓游到玻璃前贴近你的指尖，安静地陪着你。',
    ],
    feedReactions: [
      '{name}享用完温热的小肉条，满意地缩回暖石旁晒太阳。',
      '{name}慢条斯理地吃完加餐，盘在树枝上惬意地打起盹。',
    ],
  },
  gecko: {
    id: 'gecko',
    speciesName: '壁虎',
    requiresTerrarium: true,
    facility: 'geckoterrarium',
    acceptedFacilities: ['geckoterrarium'],
    accent: '#73c76e',
    names: ['阿壁', '琥珀', '苔藓', '豆丁', '青柠'],
    description: '大眼睛的微笑守宫壁虎，喜欢温暖湿润的雨林微气候。',
    terrariumPrompt: '壁虎需要温暖湿润的栖息环境，是否立即购买「雨林壁虎温室」并自动摆放在避难所空地？',
    preferredLocations: ['hospital', 'school', 'park'],
    petReactions: [
      '{name}歪着小脑袋眨了眨亮晶晶的大眼睛，露出一副微笑的表情。',
      '{name}迈着四只小肉垫轻快地爬到枝头，欢快地摆了摆胖尾巴。',
      '{name}贴在温热的玻璃壁上朝你点头，看起来精力十足。',
    ],
    feedReactions: [
      '{name}伸出粉色小舌头舔了舔果泥，开心地甩了甩尾巴。',
      '{name}精准一口叼住小零食，津津有味地嚼完后又凑回灯下晒暖。',
    ],
  },
  hedgehog: {
    id: 'hedgehog',
    speciesName: '刺猬',
    requiresTerrarium: true,
    facility: 'hedgehoghabitat',
    acceptedFacilities: ['hedgehoghabitat'],
    accent: '#b68b67',
    names: ['团子', '刺球', '板栗', '菠萝', '糯米'],
    description: '圆滚滚的非洲迷你刺猬，一旦受凉就会危险冬眠，离不开恒温温室。',
    terrariumPrompt: '刺猬极易受冻失温，是否立即购买「刺猬恒温温室」并自动摆放在避难所空地？',
    preferredLocations: ['park', 'residential', 'fireStation'],
    petReactions: [
      '{name}收起背上的小刺，摊开软绵绵的肚皮轻嗅你的掌心。',
      '{name}耸动着黑色小鼻头发出“噗噗”的撒娇声，迈着小短腿蹭过来。',
      '{name}从暖窝里探出圆滚滚的小脸，高兴地小跳了一下。',
    ],
    feedReactions: [
      '{name}捧着脆脆的零食小口咀嚼，开心得耳朵都在微微抖动。',
      '{name}吃完美味加餐后在跑轮上撒欢跑了好几圈。',
    ],
  },
  hamster: {
    id: 'hamster',
    speciesName: '仓鼠',
    requiresTerrarium: true,
    facility: 'hamsterhabitat',
    acceptedFacilities: ['hamsterhabitat'],
    accent: '#e2aa63',
    names: ['布丁', '葵花', '泡芙', '麻薯', '花生'],
    description: '鼓着腮帮子的金丝仓鼠，爱囤粮也爱在温暖的生态笼里蹬跑轮。',
    terrariumPrompt: '仓鼠需要防寒保温的生态温室，是否立即购买「生态仓鼠温室」并自动摆放在避难所空地？',
    preferredLocations: ['residential', 'supermarket', 'school'],
    petReactions: [
      '{name}竖起小耳朵站起身，两只粉色小爪子捧着胡须朝你张望。',
      '{name}鼓着塞满瓜子的腮帮子，飞快地在跑轮上冲刺了一小段！',
      '{name}钻出彩色管道探出圆脑袋，蹭了蹭你的手指。',
    ],
    feedReactions: [
      '{name}迅速把瓜子与果干塞进颊囊，圆滚滚地抱回小屋珍藏。',
      '{name}捧着香喷喷的小饼干咔哧咔哧啃得飞快，脸蛋鼓鼓的。',
    ],
  },
}

export function isPetSpecies(value: unknown): value is PetSpecies {
  return typeof value === 'string' && (PET_SPECIES as readonly string[]).includes(value)
}

export function petFacilityDef(species: PetSpecies) {
  return BUILDINGS.find(def => def.id === PET_DEFS[species].facility)!
}

function uniquePetName(species: PetSpecies, existing: readonly Pet[], roll: () => number): string {
  const used = new Set(existing.map(pet => pet.name))
  const pool = PET_DEFS[species].names
  const start = Math.floor(roll() * pool.length)
  for (let i = 0; i < pool.length; i++) {
    const candidate = pool[(start + i) % pool.length]!
    if (!used.has(candidate)) return candidate
  }
  const base = pool[start]!
  for (let suffix = 2; ; suffix++) {
    const candidate = `${base}·${suffix}`
    if (!used.has(candidate)) return candidate
  }
}

export function rollPetDiscovery(
  s: GameState,
  locationId: SurfaceLocationId,
  mode: 'auto' | 'manual',
  roll: () => number,
): Pet | null {
  if (s.pets.length >= MAX_PETS) return null
  const ownedSpecies = new Set(s.pets.map(pet => pet.species))
  const undiscovered = PET_SPECIES.filter(species => !ownedSpecies.has(species))
  const chance = undiscovered.length > 0
    ? (mode === 'manual' ? MANUAL_PET_DISCOVERY_CHANCE : AUTO_PET_DISCOVERY_CHANCE)
    : (mode === 'manual' ? REPEAT_MANUAL_PET_DISCOVERY_CHANCE : REPEAT_AUTO_PET_DISCOVERY_CHANCE)
  if (roll() >= chance) return null

  const pool = undiscovered.length > 0 ? undiscovered : PET_SPECIES
  const weighted = pool.map(species => ({
    species,
    weight: PET_DEFS[species].preferredLocations.includes(locationId) ? 2.5 : 1,
  }))
  const total = weighted.reduce((sum, item) => sum + item.weight, 0)
  let pick = roll() * total
  let chosen = weighted[weighted.length - 1]!.species
  for (const item of weighted) {
    pick -= item.weight
    if (pick < 0) {
      chosen = item.species
      break
    }
  }

  const pet: Pet = {
    id: `pet-${chosen}-${s.day}-${Math.floor(roll() * 1e9)}`,
    species: chosen,
    name: uniquePetName(chosen, s.pets, roll),
    foundDay: s.day,
    foundAt: locationId,
    bond: 15,
  }
  if (!PET_DEFS[pet.species].requiresTerrarium || petHomeBuilding(s, pet)) s.pets.push(pet)
  return pet
}

/**
 * Finds a valid empty indoor floor spot using canPlace() so auto-placed pet
 * greenhouses never overlap furniture, block the player, or seal doorways.
 */
export function findAutoPlacement(
  s: GameState,
  kind: BuildingKind,
): { position: Position; rotation: FurnitureRotation } | null {
  const orderedRooms = [...s.rooms].sort((a, b) =>
    (floorOf(a) - floorOf(b)) || ((Math.abs(a.x) + Math.abs(a.z)) - (Math.abs(b.x) + Math.abs(b.z))),
  )
  const candidates: { position: Position; rotation: FurnitureRotation; score: number }[] = []

  for (let roomIndex = 0; roomIndex < orderedRooms.length; roomIndex++) {
    const room = orderedRooms[roomIndex]!
    const floor = floorOf(room)
    for (let z = 0; z < GRID_DEPTH; z++) {
      for (let x = 0; x < GRID_WIDTH; x++) {
        const position = withFloor({ x: room.x * GRID_WIDTH + x, z: room.z * GRID_DEPTH + z }, floor)
        const nearDoor = isOpenDoorTile(s, withFloor({ x: position.x + 1, z: position.z }, floor))
          || isOpenDoorTile(s, withFloor({ x: position.x - 1, z: position.z }, floor))
          || isOpenDoorTile(s, withFloor({ x: position.x, z: position.z + 1 }, floor))
          || isOpenDoorTile(s, withFloor({ x: position.x, z: position.z - 1 }, floor))
        const alongWall = x === 0 || x === GRID_WIDTH - 1 || z === 0 || z === GRID_DEPTH - 1
        for (const rotation of [0, 1, 2, 3] as const) {
          if (!canPlace(s, kind, position, rotation).ok) continue
          const score = roomIndex * 100 + (nearDoor ? 20 : 0) + (alongWall ? 0 : 8) + rotation
          candidates.push({ position, rotation, score })
          break
        }
      }
    }
  }

  if (!candidates.length) return null
  candidates.sort((a, b) => a.score - b.score)
  const best = candidates[0]!
  return { position: best.position, rotation: best.rotation }
}

/**
 * Maps each terrarium pet to a distinct matching terrarium building when owned,
 * or returns the first compatible facility for free-roaming pets.
 */
export function petHomeBuilding(s: Pick<GameState, 'buildings' | 'pets'>, pet: Pet): Building | undefined {
  const def = PET_DEFS[pet.species]
  const matching = s.buildings.filter(b => def.acceptedFacilities.includes(b.kind))
  if (!matching.length) return undefined
  if (!def.requiresTerrarium) return matching[0]
  const sameSpecies = s.pets.filter(item => item.species === pet.species)
  const slot = sameSpecies.findIndex(item => item.id === pet.id)
  return matching[slot >= 0 ? slot : sameSpecies.length]
}

export function petsInShelter(s: Pick<GameState, 'buildings' | 'pets'>) {
  return s.pets.filter(pet => !PET_DEFS[pet.species].requiresTerrarium || petHomeBuilding(s, pet))
}

export function petFloor(s: GameState, pet: Pet): number {
  const home = petHomeBuilding(s, pet)
  return home ? floorOf(home) : floorOf(s.player)
}

export function petFacilityStatus(
  s: GameState,
  pet: Pet,
  power = powerStatus(s),
): { hasFacility: boolean; active: boolean; building?: Building; needsPower: boolean; label: string } {
  const def = PET_DEFS[pet.species]
  const facilityDef = petFacilityDef(pet.species)
  const building = petHomeBuilding(s, pet)
  if (!building) {
    return {
      hasFacility: false,
      active: false,
      needsPower: !!facilityDef.watts,
      label: def.requiresTerrarium ? `未购置${facilityDef.name}` : `可建造${facilityDef.name}`,
    }
  }
  const buildingDef = BUILDINGS.find(item => item.id === building.kind)
  const needsPower = !!buildingDef?.watts
  const active = !needsPower || !!power.appliances[building.uid]?.powered
  return {
    hasFacility: true,
    active,
    building,
    needsPower,
    label: !active
      ? `${buildingDef?.name ?? facilityDef.name}（未通电）`
      : def.requiresTerrarium
        ? `住在${buildingDef?.name ?? facilityDef.name}`
        : `拥有${buildingDef?.name ?? facilityDef.name}`,
  }
}

export function buyPetTerrarium(s: GameState, pet: Pet): ActionResult & { building?: Building } {
  if (!s.started) return { ok: false, message: '先接受方舟系统的连接。' }
  if (s.gameOver) return { ok: false, message: '本次避难所旅程已结束。' }
  if (s.event) return { ok: false, message: '请先处理眼前的事件。' }
  if (!PET_DEFS[pet.species].requiresTerrarium) return { ok: false, message: '这只小动物可以直接收养。' }
  if (s.pets.some(item => item.id === pet.id)) return { ok: false, message: '这只小动物已经安置好了。' }
  if (s.pets.length >= MAX_PETS) return { ok: false, message: '避难所已经达到收养上限。' }
  const def = petFacilityDef(pet.species)
  const spot = findAutoPlacement(s, def.id)
  if (!spot) {
    return { ok: false, message: `避难所暂无空地摆放${def.name}。` }
  }
  const cost = constructionCost(s, def.price, def.materials)
  if (availableCredits(s) < cost.credits) return { ok: false, message: `购买${def.name}需要 ${cost.credits} 回响，当前回响不足。` }
  if (availableResource(s, 'materials') < cost.materials) return { ok: false, message: `购买${def.name}需要 ${cost.materials} 份材料，当前材料不足。` }

  s.credits -= cost.credits
  s.totalSpent += cost.credits
  s.resources.materials -= cost.materials
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0
  const floor = floorOf(spot.position)
  const building: Building = {
    uid: `b-${s.day}-${Math.floor((s.seed / 4294967296) * 1e9)}`,
    kind: def.id,
    ...withFloor({ x: spot.position.x, z: spot.position.z }, floor),
    ...rotationState(spot.rotation),
    paid: { credits: cost.credits, materials: cost.materials },
  }
  s.buildings.push(building)
  s.pets.push({ ...pet })
  const spotLabel = floor > 1 ? `地下${floor}层空地` : '空地'
  const message = `已收养${pet.name}，「${def.name}」已自动摆放在${spotLabel}。`
  log(s, message, 'good')
  return { ok: true, message, building }
}

export function interactWithPet(
  s: GameState,
  petId: string,
  action: PetInteraction = 'pet',
): ActionResult & { reaction?: string; healthGain?: number; bondGain?: number } {
  if (!s.started) return { ok: false, message: '先接受方舟系统的连接。' }
  if (s.gameOver) return { ok: false, message: '本次避难所旅程已结束。' }
  if (s.event) return { ok: false, message: '请先处理眼前的事件。' }
  const pet = s.pets.find(item => item.id === petId)
  if (!pet) return { ok: false, message: '找不到这只小动物。' }
  const def = PET_DEFS[pet.species]
  const status = petFacilityStatus(s, pet)
  if (def.requiresTerrarium && !status.hasFacility) return { ok: false, message: `${pet.name}需要对应的温室才能入住。` }

  if (action === 'feed') {
    if (s.resources.food < 1) return { ok: false, message: '食材不足，无法投喂零食。' }
    s.resources.food -= 1
    const firstToday = pet.lastFedDay !== s.day
    pet.lastFedDay = s.day
    const prevBond = pet.bond
    pet.bond = Math.min(100, pet.bond + (firstToday ? 15 : 5))
    const bondGain = pet.bond - prevBond
    const rawHealth = firstToday ? (status.active ? 5 : 3) : 0
    const prevHealth = s.health
    s.health = Math.min(100, s.health + rawHealth)
    const healthGain = s.health - prevHealth
    const pool = def.feedReactions
    const reaction = pool[(pet.bond + s.day) % pool.length]!.replaceAll('{name}', pet.name)
    const bonusText = healthGain > 0 ? ` 健康 +${healthGain}` : ''
    const message = `${reaction}${bonusText}`
    if (firstToday) log(s, `给${pet.name}（${def.speciesName}）投喂了零食：${reaction}${bonusText}`, 'good')
    return { ok: true, message, reaction, healthGain, bondGain }
  }

  const firstToday = pet.lastInteractedDay !== s.day
  pet.lastInteractedDay = s.day
  const prevBond = pet.bond
  pet.bond = Math.min(100, pet.bond + (firstToday ? 10 : 2))
  const bondGain = pet.bond - prevBond
  const rawHealth = firstToday ? (status.active ? 4 : 2) : 0
  const prevHealth = s.health
  s.health = Math.min(100, s.health + rawHealth)
  const healthGain = s.health - prevHealth
  const pool = def.petReactions
  const reaction = pool[(pet.bond + s.day) % pool.length]!.replaceAll('{name}', pet.name)
  const bonusText = healthGain > 0 ? ` 健康 +${healthGain}` : ''
  const message = `${reaction}${bonusText}`
  if (firstToday) log(s, `与${pet.name}（${def.speciesName}）互动：${reaction}${bonusText}`, 'good')
  return { ok: true, message, reaction, healthGain, bondGain }
}
