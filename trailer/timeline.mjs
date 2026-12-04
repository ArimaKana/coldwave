// Single source of truth for the 77.3s v0.5.2 update showcase,
// synchronized to trailer/music/v052-update.mp3 (Suno remix of "Warm Beneath the Frost",
// ~112.35 BPM, 4/4; continuous uncut window 0:56.80 -> 2:14.13).
//
// Fresh reverse-hook structure (zero hype copy, uniform large bottom-left pills):
//   Cold Open (in-medias-res loot & fight) -> Warm Pets -> Underground 3 Floors
//   -> Power Plant & Floor Heating -> Full-Loadout Raid Finale -> Clean Minimalist Outro
//
// camera:     [[t, [targetX, targetZ], zoom, azimuthDegrees, targetY?]]
// layer:      'basement' (default) | 'surface' (county town view)
// raid:       launches live 3D ExtractionGame choreography for real-time combat / extraction shots
// actions:    { at, move: target, dur } | { at, click: true } | { at, tap: true }
//             | { at, state: name } | { at, freeCamera: true } | { at, petDiscovery: {...} }
// targets:    { sel, text?, child?, scroll? } DOM element centre, { world: [x, y, z] }, { pet: id }, { xy: [x, y] }
// transition: how this shot enters from the previous one (cut | dissolve)

export const FPS = 30
export const WIDTH = 1920
export const HEIGHT = 1080

// Exact 112.50 BPM 4/4 bar grid offset from MUSIC_START = 56.800s so the continuous
// uncut Suno window lands its 65.33s Rhodes sparkle breakdown on 0:08.53 (pet_find),
// 112.35s guitar climax into the raid finale, and 129.44s serene Rhodes outro on 1:12.53!
const BAR_SEC = 64 / 30
const MUSIC_START = 56.800
const barAt = n => MUSIC_START + (n - 1) * BAR_SEC

export const MUSIC = {
  file: 'trailer/music/v052-update.mp3',
  start: MUSIC_START,
  bars: {
    1: barAt(1),   // 0:00.00 Cold Open: driving Moog bass + tight beat (Loot & instant use)
    5: barAt(5),   // 0:08.53 Chapter I: warm Rhodes + nylon guitar (Pet discovery modal)
    7: barAt(7),   // 0:12.80 Playful Rhodes + woodblock + rim (Pet close-up, pet & feed)
    10: barAt(10), // 0:19.20 Lush Juno + Rhodes + guitar (7 pets & habitats glide)
    13: barAt(13), // 0:25.60 Chapter II: architectural indie groove (Dig down to Floor 3)
    17: barAt(17), // 0:34.13 Groovy Rhodes + bass (Horizontal 4-way rotate & recolor)
    20: barAt(20), // 0:40.53 Snappy beat (Warehouse sell by quantity + 5+ daily actions)
    22: barAt(22), // 0:44.80 Chapter III: radiant Juno + Rhodes (5/5 Power Plant restart)
    25: barAt(25), // 0:51.20 Bright uplifting lift (Day 40 Full-House Floor Heating 22°C)
    28: barAt(28), // 0:57.60 Chapter IV: driving electro-rock (Expedition prep upgrades)
    30: barAt(30), // 1:01.87 Higher-energy groove (Snowfield Rifle 0.5s + Body Armor)
    32: barAt(32), // 1:06.13 Climax groove + drum turnaround (Defibrillator rescue & extract)
    35: barAt(35), // 1:12.53 Minimalist outro: single warm Fmaj9 Rhodes + nylon guitar harmonic
  },
}

const songBar = n => {
  const time = MUSIC.bars[n]
  if (time === undefined) throw new Error(`No measured bar line for song bar ${n}`)
  return time
}

const MINT = '#8bf2be'
const PET = '#ffca99'
const WARM = '#ffd98a'
const ICE = '#9ad8ff'
const COMBAT = '#ffb07c'

const pill = (tag, title, out, accent, layout = 'pill-bl-shelf', sub, extra = {}) => ({
  layout, tag, title, ...(sub ? { sub } : {}), accent, in: .22, out, fadeIn: .36, fadeOut: .28, ...extra,
})

export const SHOTS = [
  {
    // 1. Cold Open (0:00.00 -> 0:08.53, 8.53s): empty rifle & low 44 HP -> open crate -> auto-rearm rifle + usable firstAid -> Q heal (44->82) -> 5-round counterattack!
    id: 'cold_open_loot', state: 'raidPrep', from: 1, ui: true,
    raid: {
      mode: 'loot_use',
      locationId: 'powerPlant',
      loadout: { weapon: 'rifle', axe: true, drone: false, wheelbot: false, bodyArmor: true, defibrillator: false, extraActions: 0, magazines: 1, firstAid: 0, companionId: null },
    },
    captions: [pill('0.5.2', '搜到的弹夹和急救包，当场就能用', 8.20, MINT, 'pill-bl-raid', '空弹残血开箱 · 自动装填步枪 · 立刻按 Q 回血反杀', { in: .35 })],
  },
  {
    // 2. Smash-cut to Pets (0:08.53 -> 0:12.80, 4.27s): warm Rhodes + nylon guitar -> Pet discovery modal & auto-place terrarium!
    id: 'pet_find', state: 'petDiscoveryDemo', from: 5, ui: true, transition: { type: 'dissolve', dur: .30 }, warmup: 3,
    camera: [[0, [0, 0], 2.15, 0], [4.27, [0, 0], 2.28, 0]],
    cursorFrom: [1080, 620],
    actions: [
      { at: -.25, petDiscovery: { id: 'pet-trailer-hamster', species: 'hamster', name: '布丁', foundDay: 26, foundAt: 'supermarket', bond: 1 } },
      { at: 1.65, move: { sel: '.pet-discovery-card button.primary-button', text: '购买温室并收养' }, dur: .55 },
      { at: 2.26, click: true },
    ],
    captions: [pill('小动物', '探索遇到 7 种小动物，配温室自动安置', 4.10, PET, 'pill-bl-shelf')],
  },
  {
    // 3. Pet Close-up & Interactions (0:12.80 -> 0:19.20, 6.40s): live click pet -> smooth zoom close-up -> Pet & Feed animations!
    id: 'pet_interact', state: 'petSanctuary', from: 7, ui: true, transition: { type: 'cut' }, warmup: 4,
    camera: [[0, [0, 0], 2.25, 0]],
    cursorFrom: [980, 560],
    actions: [
      { at: .35, move: { pet: 'pet-redpanda-hongdou' }, dur: .70 },
      { at: 1.12, freeCamera: true },
      { at: 1.14, click: true },
      { at: 3.15, move: { sel: '.furniture-shortcuts button', text: '喂食' }, dur: .55 },
      { at: 3.78, click: true },
    ],
    captions: [pill('小动物', '点击拉近特写，抚摸喂食各有独立动画', 6.18, PET, 'pill-bl-shelf')],
  },
  {
    // 4. Seven Pets Showcase (0:19.20 -> 0:25.60, 6.40s): unhurried clean glide across all 7 pets & 7 pet habitats/terrariums.
    id: 'pets_gallery', state: 'petSanctuary', from: 10, ui: false, transition: { type: 'dissolve', dur: .35 }, warmup: 6,
    camera: [
      [0, [-1.5, -2.1], 3.30, -10],
      [3.2, [0.9, -1.7], 3.45, 4],
      [6.4, [0.0, 0.2], 3.10, 16],
    ],
    vignette: [[0, .34]],
    captions: [pill('小动物', '猫、狗、小熊猫、蛇、壁虎、刺猬、仓鼠', 6.18, PET, 'pill-bl')],
  },
  {
    // 5. Three Underground Floors (0:25.60 -> 0:34.13, 8.53s): live dig down to Floor 3 and switch B3 -> B2 -> B1!
    id: 'dig_floors', state: 'digDemo', from: 13, ui: true, transition: { type: 'cut' }, warmup: 3,
    camera: [
      [0, [1.5, -2.5], 1.65, 0],
      [2.20, [1.5, -2.5], 1.65, 0],
      [2.32, [0, 0], 2.25, 0],
      [4.22, [0, 0], 2.25, 0],
      [4.34, [3.6, 0], 1.95, 0],
      [6.22, [3.6, 0], 1.95, 0],
      [6.34, [1.5, -2.5], 1.66, 0],
      [8.53, [1.5, -2.5], 1.72, 0],
    ],
    cursorFrom: [520, 480],
    actions: [
      { at: .25, move: { sel: '.dig-floor-button' }, dur: .65 },
      { at: .96, click: true },
      { at: 1.48, move: { sel: '.modal-card button.primary-button', text: '确认挖掘' }, dur: .65 },
      { at: 2.20, click: true },
      { at: 3.55, move: { sel: '.scene-layer-switch button', text: '地下2层' }, dur: .65 },
      { at: 4.26, click: true },
      { at: 5.55, move: { sel: '.scene-layer-switch button', text: '地下1层' }, dur: .65 },
      { at: 6.26, click: true },
    ],
    captions: [pill('地下空间', '避难所可向下挖掘至地下三层', 8.30, WARM, 'pill-bl-shelf', '左下角纵向切换地面与各楼层')],
  },
  {
    // 6. Horizontal Rotation & Recolor (0:34.13 -> 0:40.53, 6.40s): smooth 150° orbit (4-way cutaway) + live wallpaper recoloring!
    id: 'rotate_recolor', state: 'recolorDemo', from: 17, ui: true, transition: { type: 'cut' }, warmup: 3,
    camera: [
      [0, [0, 0], 2.20, 0],
      [2.20, [0, 0], 2.34, 146],
      [3.10, [0, 0], 2.40, 96],
      [6.40, [0, 0], 2.42, 96],
    ],
    cursorFrom: [1100, 620],
    actions: [
      { at: .15, move: { sel: '[aria-label*="拖动旋转视角"]' }, dur: .48 },
      { at: .68, click: true },
      { at: 1.80, move: { sel: '[data-tutorial="build"]' }, dur: .46 },
      { at: 2.32, click: true },
      { at: 2.58, move: { sel: '.build-clear', text: '房间装修' }, dur: .38 },
      { at: 3.02, click: true },
      { at: 3.22, move: { sel: '.surface-switch button', text: '墙纸' }, dur: .34 },
      { at: 3.62, click: true },
      { at: 3.84, move: { sel: '.color-dot[title="深林墨绿"]' }, dur: .36 },
      { at: 4.26, click: true },
      { at: 4.52, move: { sel: '.color-dot[title="午夜深蓝"]' }, dur: .36 },
      { at: 4.94, click: true },
      { at: 5.20, move: { sel: '.color-dot[title="暖陶橘"]' }, dur: .36 },
      { at: 5.62, click: true },
    ],
    captions: [pill('避难所', '水平旋转四向剖切，墙纸地板自由改色', 6.18, WARM, 'pill-bl-shelf')],
  },
  {
    // 7. Warehouse Sell & Daily Actions (0:40.53 -> 0:44.80, 4.27s): sell exploration gear by quantity + 7/7 actions visible in HUD!
    id: 'warehouse_sell', state: 'warehouseDemo', from: 20, ui: true, transition: { type: 'cut' }, warmup: 2,
    camera: [[0, [1.5, -2.5], 1.7, 0]],
    cursorFrom: [960, 660],
    actions: [
      { at: .10, move: { sel: '[data-tutorial="stock"]' }, dur: .38 },
      { at: .54, click: true },
      { at: .80, move: { sel: '.inventory-resource', text: '步枪弹夹', child: '.inventory-recycle', scroll: true }, dur: .54 },
      { at: 1.40, click: true },
      { at: 1.76, move: { sel: '.recycle-quantity-controls button', text: '一半' }, dur: .42 },
      { at: 2.24, click: true },
      { at: 2.60, move: { sel: '.modal-actions button.primary-button', text: '确认出售' }, dur: .48 },
      { at: 3.14, click: true },
    ],
    captions: [pill('日常经营', '仓库物资装备按量出售 · 基础 5 点行动', 4.10, WARM, 'pill-bl-shelf', '每收留 3 名居民额外 +1 行动')],
  },
  {
    // 8. Power Plant Restart (0:44.80 -> 0:51.20, 6.40s): 5/5 Power Plant -> occupy & restart -> switch to lit basement!
    id: 'power_plant', state: 'powerPlantReady', layer: 'surface', from: 22, ui: true, transition: { type: 'cut' }, warmup: 2,
    camera: [
      [0, [-2, 0], .60, 0, 5.5],
      [4.54, [-2, 0], .60, 0, 5.5],
      [4.58, [1.5, -2.5], 1.70, 0, .7],
      [6.40, [1.5, -2.5], 1.78, 10, .7],
    ],
    cursorFrom: [1080, 620],
    actions: [
      { at: .14, move: { sel: '.surface-region-marker', text: '发电厂' }, dur: .46 },
      { at: .66, click: true },
      { at: 1.42, move: { sel: '.plant-progress button.primary-button', text: '占领并重启发电厂' }, dur: .60 },
      { at: 2.08, click: true },
      { at: 3.35, move: { sel: '.expedition-lobby .modal-close' }, dur: .42 },
      { at: 3.84, click: true },
      { at: 4.08, move: { sel: '.scene-layer-switch button', text: '地下1层' }, dur: .42 },
      { at: 4.56, click: true },
    ],
    captions: [pill('电力', '探索发电厂满 5 次，可占领重启全屋供电', 6.18, WARM, 'pill-bl-shelf')],
  },
  {
    // 9. Floor Heating & System Polish (0:51.20 -> 0:57.60, 6.40s): Day 48 install Full-House Floor Heating 22°C + clean status view!
    id: 'floor_heating', state: 'floorHeatingDemo', from: 25, ui: true, transition: { type: 'dissolve', dur: .35 }, warmup: 4,
    camera: [[0, [0, -5.5], 1.55, 0]],
    cursorFrom: [1020, 640],
    actions: [
      { at: .16, move: { sel: '[data-tutorial="build"]' }, dur: .40 },
      { at: .62, click: true },
      { at: .64, waitBuildPreviews: true },
      { at: .90, move: { sel: '[data-building="floorHeating"]', scroll: true }, dur: .58 },
      { at: 1.54, click: true },
      { at: 2.75, move: { sel: '[data-tutorial="status"]' }, dur: .56 },
      { at: 3.38, click: true },
    ],
    captions: [pill('供暖', '满 40 天解锁全屋地暖，恒温 22°C', 6.18, ICE, 'pill-bl-shelf', '扩充寒潮随机事件 · 移除情绪值 · 优先云存档')],
  },
  {
    // 10. Expedition Prep (0:57.60 -> 1:01.87, 4.27s): extra action timer extension + rifle + drone + Chen Mo + armor + defibrillator!
    id: 'raid_prep', state: 'raidPrep', layer: 'surface', from: 28, ui: true, transition: { type: 'cut' }, warmup: 2,
    camera: [[0, [-2, 0], .60, 0, 5.5]],
    cursorFrom: [1100, 640],
    actions: [
      { at: .08, move: { sel: '.surface-region-marker', text: '发电厂' }, dur: .36 },
      { at: .48, click: true },
      { at: .66, move: { sel: '[data-testid="manual-mode"]' }, dur: .32 },
      { at: 1.02, click: true },
      { at: 1.18, move: { sel: '[aria-label="增加探索时间"]' }, dur: .32 },
      { at: 1.54, click: true },
      { at: 1.70, move: { sel: '[data-testid="select-rifle"]', scroll: true }, dur: .30 },
      { at: 2.04, click: true },
      { at: 2.18, move: { sel: '[data-testid="select-drone"]', scroll: true }, dur: .28 },
      { at: 2.50, click: true },
      { at: 2.64, move: { sel: '.companion-options button', text: '陈默', scroll: true }, dur: .28 },
      { at: 2.96, click: true },
      { at: 3.10, move: { sel: '.support-choice', text: '除颤仪', scroll: true }, dur: .28 },
      { at: 3.42, click: true },
      { at: 3.56, move: { sel: '[data-testid="depart-button"]', scroll: true }, dur: .30 },
      { at: 3.90, tap: true },
    ],
    captions: [pill('搜打撤', '多花行动延长时间，配备防弹衣与除颤仪', 4.10, ICE, 'pill-bl')],
  },
  {
    // 11. Rifle Rapid-Fire & Body Armor (1:01.87 -> 1:06.13, 4.27s): Power Plant north yard 0.5s rapid fire + recoil + drone/wheelbot!
    id: 'raid_rifle', state: 'raidPrep', from: 30, ui: true, transition: { type: 'cut' },
    raid: {
      mode: 'rifle_armor',
      locationId: 'powerPlant',
      loadout: { weapon: 'rifle', axe: true, drone: true, wheelbot: true, bodyArmor: true, defibrillator: true, extraActions: 1, magazines: 3, firstAid: 3, companionId: 'survivor-13' },
    },
    captions: [pill('搜打撤', '雪原步枪 0.5 秒连射 · 防弹衣减伤 30%', 4.10, COMBAT, 'pill-bl-raid')],
  },
  {
    // 12. Defibrillator Rescue & Extract (1:06.13 -> 1:12.53, 6.40s): Fire Station — revive downed Chen Mo (V) & extract together!
    id: 'raid_defib', state: 'raidPrep', from: 32, ui: true, transition: { type: 'cut' },
    raid: {
      mode: 'defib_extract',
      locationId: 'fireStation',
      loadout: { weapon: 'shotgun', axe: true, drone: false, wheelbot: false, bodyArmor: true, defibrillator: true, extraActions: 0, magazines: 2, firstAid: 2, companionId: 'survivor-13' },
    },
    captions: [pill('搜打撤', '靠近倒地伙伴按住 V 用除颤仪救起，一起撤离', 6.18, MINT, 'pill-bl-raid')],
  },
  {
    // 13. Clean Minimalist Outro (1:12.53 -> 1:17.33, 4.80s): warm Gmaj9 tonic resolution -> title, version & open-source note!
    id: 'clean_outro', state: 'sanctuary', from: 35, seconds: 4.80, ui: false, transition: { type: 'dissolve', dur: .50 }, warmup: 28,
    camera: [[0, [0, -10.4], 1.24, -8], [4.80, [0, -11.4], 1.12, 16]],
    cover: [[0, .42], [3.55, .48], [4.75, 1]],
    vignette: [[0, .55]],
    captions: [{
      layout: 'outro',
      title: '极寒末世模拟器',
      version: 'v0.5.2',
      note: '项目已开源',
      accent: WARM,
      in: .30,
      out: 4.45,
      fadeIn: .75,
      fadeOut: .65,
      rise: 12,
      blur: 14,
    }],
  },
]

// Timeline positions in trailer seconds. `line` is the bar line where the
// shot takes over; a dissolve starts half its duration earlier and the shot
// is held for half of the next dissolve after its last bar.
export function schedule(shots = SHOTS) {
  const half = shot => shot?.transition?.type === 'dissolve' ? shot.transition.dur / 2 : 0
  return shots.map((shot, index) => {
    const next = shots[index + 1]
    const frame = bar => Math.round((songBar(bar) - MUSIC.start) * FPS) / FPS
    const line = frame(shot.from)
    const length = next ? frame(next.from) - line : shot.seconds
    if (!(length > 0)) throw new Error(`Shot ${shot.id} has no length; check its \`from\` bar or \`seconds\``)
    const lead = index ? half(shot) : 0, tail = half(next)
    for (const caption of shot.captions ?? []) {
      if (caption.out > length + tail) throw new Error(`A caption in ${shot.id} ends at ${caption.out}s, after the shot (${length.toFixed(2)}s)`)
    }
    for (const action of shot.actions ?? []) {
      if (action.at >= length) throw new Error(`An action in ${shot.id} at ${action.at}s falls after the shot (${length.toFixed(2)}s)`)
    }
    return { ...shot, bars: next ? next.from - shot.from : undefined, line, lead, tail, start: line - lead, end: line + length + tail, duration: lead + length + tail }
  })
}

export const totalDuration = () => schedule().at(-1).end
