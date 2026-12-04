import { generateAppearance } from './appearance'
import { uniqueSurvivorName } from './survivorNames'
import type { GameEvent, GameState, Profession, Survivor } from './types'

const SURVIVOR_ROSTER: readonly { name: string; profession: Profession }[] = [
  { name: '林岚', profession: 'doctor' },
  { name: '陈默', profession: 'engineer' },
  { name: '许青', profession: 'farmer' },
  { name: '周野', profession: 'scout' },
  { name: '沈禾', profession: 'farmer' },
  { name: '苏宁', profession: 'doctor' },
  { name: '顾川', profession: 'engineer' },
  { name: '叶知', profession: 'scout' },
]

export type WinterEventKind =
  | 'knock'
  | 'radio'
  | 'pipe'
  | 'archive'
  | 'convoy'
  | 'airdrop'
  | 'frost'
  | 'medic'
  | 'broadcast'

const EVENT_TITLES: Record<WinterEventKind, string> = {
  knock: '风雪中的敲门声',
  radio: '共享，还是独占',
  pipe: '墙缝里的寒意',
  archive: '那些还没烧掉的书',
  convoy: '雪原上的交易车队',
  airdrop: '冰雾中的应急信标',
  frost: '风雪压住了通风口',
  medic: '风雪中的巡游药师',
  broadcast: '深夜电台的旧歌',
}

export const WINTER_EVENT_KINDS = Object.keys(EVENT_TITLES) as readonly WinterEventKind[]

function pickRandomSurvivor(s: GameState, roll: () => number): Omit<Survivor, 'joined'> {
  const person = SURVIVOR_ROSTER[Math.floor(roll() * SURVIVOR_ROSTER.length)]!
  const id = `survivor-${s.day}`
  return {
    ...person,
    name: uniqueSurvivorName(person.name, id, s.survivors.map(resident => resident.name)),
    id,
    appearance: generateAppearance(id),
  }
}

export function buildWinterEvent(s: GameState, kind: WinterEventKind, roll: () => number): GameEvent {
  if (kind === 'knock') {
    const person = pickRandomSurvivor(s, roll)
    return {
      id: `knock-${s.day}`,
      eyebrow: '幸存者事件 · 门外的声音',
      title: EVENT_TITLES.knock,
      body: `门外站着一个几乎冻僵的人，名字叫${person.name}，已经在雪里走了很久。你的灯是附近唯一还亮着的灯。多一个人意味着更多消耗，也意味着你不再独自面对长夜。`,
      choices: [
        { label: `让${person.name}留下`, description: '需要空床位 · 食物 −4 · 药品 −1 · 回响 +240', effect: { resources: { food: -4, medicine: -1 }, credits: 240, survivor: person } },
        { label: '给一些补给，指引去下一个避难点', description: '食物 −6 · 燃料 −2 · 回响 +140', effect: { resources: { food: -6, fuel: -2 }, credits: 140, helpedSurvivor: true } },
        { label: '保持沉默', description: '保留物资', effect: {} },
      ],
    }
  }
  if (kind === 'radio') {
    return {
      id: `radio-${s.day}`,
      eyebrow: '道德抉择 · 无线电',
      title: EVENT_TITLES.radio,
      body: '一支救援小队在频道里请求饮水。他们承诺将来会回来，但你知道，寒潮里的承诺比雪更容易消失。',
      choices: [
        { label: '分享净水', description: '饮水 −12 · 回响 +180', effect: { resources: { water: -12 }, credits: 180 } },
        { label: '只交换物资', description: '饮水 −6 · 建材 +10 · 燃料 +6', effect: { resources: { water: -6, materials: 10, fuel: 6 } } },
        { label: '关闭频道', description: '保留物资', effect: {} },
      ],
    }
  }
  if (kind === 'pipe') {
    return {
      id: `pipe-${s.day}`,
      eyebrow: '避难所事件 · 维修',
      title: EVENT_TITLES.pipe,
      body: '寒意沿着窗框渗了进来。你把手贴在墙上，能感觉到冰冷的气流。今晚需要做点什么。',
      choices: [
        { label: '用建材堵住裂缝', description: '建材 −6', effect: { resources: { materials: -6 } } },
        { label: '多烧一些燃料撑过今晚', description: '燃料 −8', effect: { resources: { fuel: -8 } } },
        { label: '裹紧毯子，忍耐', description: '健康 −12', effect: { health: -12 } },
      ],
    }
  }
  if (kind === 'archive') {
    return {
      id: `archive-${s.day}`,
      eyebrow: '道德抉择 · 旧世界',
      title: EVENT_TITLES.archive,
      body: '废弃学校里还有一箱书。它们可以变成炉子里的热量，也可以提醒大家，世界曾经不只有生存。',
      choices: [
        { label: '把书带回家，读给大家听', description: '回响 +80', effect: { credits: 80 } },
        { label: '把纸张用作燃料', description: '燃料 +12', effect: { resources: { fuel: 12 } } },
      ],
    }
  }
  if (kind === 'convoy') {
    return {
      id: `convoy-${s.day}`,
      eyebrow: '偶遇事件 · 商队',
      title: EVENT_TITLES.convoy,
      body: '远处传来履带碾过积雪的低鸣。一支雪地交易车队在街口短暂休整，通过短波向附近避难所开放交换。',
      choices: [
        { label: '用食材换取高热燃料', description: '食材 −8 · 燃料 +10', effect: { resources: { food: -8, fuel: 10 } } },
        { label: '用回响采购应急药品', description: '回响 −160 · 药品 +2', effect: { resources: { medicine: 2 }, credits: -160 } },
        { label: '只交换周边路况与情报', description: '回响 +90', effect: { credits: 90 } },
      ],
    }
  }
  if (kind === 'airdrop') {
    return {
      id: `airdrop-${s.day}`,
      eyebrow: '探索信号 · 补给箱',
      title: EVENT_TITLES.airdrop,
      body: '暴雪间隙，屋外的短波频道捕捉到一枚尚未熄灭的应急空投信标，坐标就在附近街角。',
      choices: [
        { label: '冒雪取回密封补给箱', description: '健康 −6 · 食材 +8 · 药品 +2', effect: { resources: { food: 8, medicine: 2 }, health: -6 } },
        { label: '拆解信标回收金属与元件', description: '材料 +10 · 回响 +100', effect: { resources: { materials: 10 }, credits: 100 } },
        { label: '留在室内保存体力', description: '健康 +4', effect: { health: 4 } },
      ],
    }
  }
  if (kind === 'frost') {
    return {
      id: `frost-${s.day}`,
      eyebrow: '避难所事件 · 检修',
      title: EVENT_TITLES.frost,
      body: '昨夜的积雪在通风井口凝成厚厚的冰壳，室内空气开始发闷，必须尽快处理。',
      choices: [
        { label: '用建材加固防雪挡板', description: '材料 −5 · 回响 +80', effect: { resources: { materials: -5 }, credits: 80 } },
        { label: '加大炉火融化冰层', description: '燃料 −6', effect: { resources: { fuel: -6 } } },
        { label: '徒手破冰勉强疏通', description: '健康 −8', effect: { health: -8 } },
      ],
    }
  }
  if (kind === 'medic') {
    return {
      id: `medic-${s.day}`,
      eyebrow: '幸存者事件 · 互助',
      title: EVENT_TITLES.medic,
      body: '一位背着保温医药箱的旅人敲响了气闸门。她想用多余的药品换一点干净的饮水，顺便借炉火暖暖手。',
      choices: [
        { label: '用饮水换取药品并请教护理经验', description: '饮水 −8 · 药品 +2 · 健康 +10', effect: { resources: { water: -8, medicine: 2 }, health: 10, helpedSurvivor: true } },
        { label: '分享一份热餐，助她赶路', description: '食材 −5 · 回响 +150', effect: { resources: { food: -5 }, credits: 150, helpedSurvivor: true } },
        { label: '婉拒交换，祝她一路平安', description: '保留物资', effect: {} },
      ],
    }
  }
  return {
    id: `broadcast-${s.day}`,
    eyebrow: '温暖时刻 · 广播',
    title: EVENT_TITLES.broadcast,
    body: '电流声里忽然流淌出灾变前的老歌。雪夜另一端仍有人守着发射塔，提醒大家这个世界尚未沉睡。',
    choices: [
      { label: '围炉听完这首久违的歌', description: '健康 +6 · 回响 +80', effect: { health: 6, credits: 80 } },
      { label: '借着信号校准设备，整理零件', description: '材料 +6 · 回响 +140', effect: { resources: { materials: 6 }, credits: 140 } },
    ],
  }
}

function recentWinterHistory(s: GameState) {
  let lastEventDay = 8
  let lastEventKind: WinterEventKind | null = null
  let lastKnockDay = 8
  const titleToKind = new Map(Object.entries(EVENT_TITLES).map(([kind, title]) => [title, kind as WinterEventKind]))
  for (const entry of s.logs) {
    if (entry.day <= 8) continue
    const match = /^「([^」]+)」：/.exec(entry.text)
    if (!match) continue
    const kind = titleToKind.get(match[1]!)
    if (!kind) continue
    if (lastEventKind === null) {
      lastEventDay = entry.day
      lastEventKind = kind
    }
    if (kind === 'knock' && lastKnockDay === 8) {
      lastKnockDay = entry.day
    }
  }
  return { lastEventDay, lastEventKind, lastKnockDay }
}

/**
 * Randomly rolls whether a post-apocalypse day (day > 8) triggers an event,
 * and randomly chooses among the winter event pool with light pacing guards.
 */
export function rollWinterEvent(s: GameState, roll: () => number): GameEvent | null {
  if (s.day <= 8) return null
  const { lastEventDay, lastEventKind, lastKnockDay } = recentWinterHistory(s)
  const daysQuiet = Math.max(0, s.day - lastEventDay - 1)
  const triggerChance = daysQuiet >= 2 ? 1 : daysQuiet === 0 ? 0.45 : 0.7
  if (roll() >= triggerChance) return null

  const daysSinceKnock = s.day - lastKnockDay
  const weights: { kind: WinterEventKind; weight: number }[] = []
  for (const kind of WINTER_EVENT_KINDS) {
    if (kind === lastEventKind) continue
    let weight = 2
    if (kind === 'knock') {
      weight = daysSinceKnock >= 7 ? 12 : daysSinceKnock >= 3 ? 4 : 1
    } else if (kind === 'pipe' || kind === 'frost') {
      weight = 1.5
    }
    weights.push({ kind, weight })
  }

  const total = weights.reduce((sum, entry) => sum + entry.weight, 0)
  let pick = roll() * total
  let chosen = weights[weights.length - 1]!.kind
  for (const entry of weights) {
    pick -= entry.weight
    if (pick < 0) {
      chosen = entry.kind
      break
    }
  }
  return buildWinterEvent(s, chosen, roll)
}
