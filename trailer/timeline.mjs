// Single source of truth for the v0.6.0 trailer: 80s, 40 bars of 4/4 at 120 BPM,
// so a bar is 2s (60 frames) and a beat is .5s (15 frames).
//
//   Beast King wakes -> title -> seven maps -> three guns and a barrel
//   -> perfect dodge and counter -> phone controls -> home: outfits and lines,
//   walls removed, the whole shelter -> Beast King duel -> lift-off -> end card
//
// from:       bar (1-based, fractions allowed) where the shot takes over
// camera:     home shots   [[t, [targetX, targetZ], zoom, azimuthDegrees, targetY?]]
//             raid shots   [[t, [x, z] | null, zoom, [shiftX, shiftZ]?, 'linear'?]]; null follows the player
// raid:       { location, loadout, scene, options, clock, reveal, hud }; see raids.js
//   clock     [[filmTime, simulatedTime], …] pins moments of the fight to moments
//             of the film; the speed in between is smooth. Everything before the
//             first frame is simulated without being filmed. Without a clock the
//             shot runs in real time. `node trailer/probe.mjs` prints both times.
// actions:    { at, move: target, dur } | { at, click: true } | { at, freeCamera: true }
//             | { at, waitBuildPreviews: true }
// targets:    { sel, text?, child?, scroll? } DOM element centre, { world: [x, y, z] },
//             { head: residentId }, { xy: [x, y] }
// transition: how this shot enters from the previous one (cut | dissolve)

export const FPS = 30
export const WIDTH = 1920
export const HEIGHT = 1080
export const BEAT = .5
export const BAR = BEAT * 4

// trailer/generate-bgm.mjs composes this score on the same bar grid. For a
// remix, `start` is the second of the file where bar 1 begins; it must keep
// 120 BPM, or the cuts and the gunfire drift off the beat.
export const MUSIC = { file: 'trailer/music/v060-update.mp3', start: 0 }

const MINT = '#8bf2be'
const WARM = '#ffd98a'
const ICE = '#9ad8ff'
const GOLD = '#ffcf6b'
const COMBAT = '#ffb07c'

const pill = (tag, title, out, accent, extra = {}) => ({ layout: 'pill-bl', tag, title, accent, in: .2, out, fadeIn: .36, fadeOut: .26, ...extra })
const kit = (weapon, extra = {}) => ({ weapon, axe: true, drone: false, wheelbot: false, bodyArmor: true, defibrillator: false, extraActions: 0, magazines: 3, firstAid: 2, companionId: null, ...extra })

// Seven one-beat-pair looks at the rebuilt maps; the caption stays up across the cuts.
const MAPS = [
  ['powerPlant', '发电厂', [[0, [22.5, 26.5], .60], [2.2, [25.5, 22.5], .68]]],
  ['hospital', '医院', [[0, [24.5, 9.5], .86], [1.2, [27, 7.6], .92]]],
  ['residential', '居民楼', [[0, [21.5, 25.5], .62], [1.2, [23.5, 23], .67]]],
  ['supermarket', '超市', [[0, [16.5, 25.4], .80], [1.2, [18.6, 22.8], .86]]],
  ['park', '公园', [[0, [23, 25.5], .62], [1.2, [25, 23], .67]]],
  ['fireStation', '消防站', [[0, [21.4, 25.2], .70], [1.2, [23.6, 22.8], .76]]],
  ['school', '学校', [[0, [39, 32.6], .74], [1.2, [41, 30], .80]]],
]
const mapShots = MAPS.map(([location, name, camera], i) => ({
  id: `map_${i + 1}_${location}`, from: i ? 6.5 + i * .5 : 6, state: 'raidPrep',
  raid: { location, loadout: kit('rifle'), scene: 'empty', options: {}, skip: 1.2, reveal: true },
  camera,
  captions: [pill(name, '七张地图的灯光、地面反光和场景全部重做', i === 6 ? .9 : 99, ICE, i ? { in: -1 } : {})],
}))

export const SHOTS = [
  {
    // Bars 1–3. Open the golden cache; it wakes on the second downbeat and its
    // first frost spike erupts into the title.
    id: 'boss_wake', from: 1, state: 'raidPrep',
    raid: {
      location: 'school', loadout: kit('rifle'), scene: 'wake', options: { stand: [42.7, 37.6], flee: 2.1 },
      clock: [[0, 0], [2, 1.95], [5.9, 4.24], [6, 4.27]],
    },
    camera: [[0, [44.6, 38.6], 1.7], [1.75, [44.4, 38.5], 2.0], [2.2, [41.4, 38.2], 1.28], [6, [41.1, 38.2], 1.4]],
    cover: [[0, 1], [.5, 0]], flash: [[5.86, 0], [5.97, .9]], vignette: [[0, .7]],
    captions: [pill('兽王宝箱', '打开金色宝箱，霜脊兽王就会苏醒', 5.7, GOLD, { in: 2.35 })],
  },
  {
    // Bars 4–5. Title over the frozen county town.
    id: 'title', from: 4, state: 'sanctuary', layer: 'surface', warmup: 5,
    camera: [[0, [0, 2], 1.12, -10, 5.5], [4, [0, 0], 1.32, 4, 5.5]],
    flash: [[0, .9], [.5, 0]], vignette: [[0, 1]], cover: [[0, .2], [.5, .4], [3.7, .4], [4, 1]],
    captions: [{ layout: 'outro', title: '极寒末世模拟器', version: '0.6.0 更新', accent: ICE, in: .1, out: 3.95, fadeIn: .5, fadeOut: .3, rise: 8, blur: 12 }],
  },
  ...mapShots,
  {
    // Bars 10–13. Pistol on every half beat, shotgun on dotted quarters, rifle on
    // every beat, then a fuel barrel.
    id: 'gun_pistol', from: 10, state: 'raidPrep',
    raid: {
      location: 'supermarket', loadout: kit('pistol'), scene: 'gun', clock: [[0, .5], [2, 2.8]],
      options: {
        stand: [14.2, 24.4], first: .5, every: .2875, shots: 8, barrels: [[30, 26]],
        foes: [['wolf', 20.4, 23.4, {}], ['wolf', 21.4, 25.2, {}], ['raider', 20.4, 22.7, { set: { cooldown: 3 } }], ['wolf', 22.6, 24.2, { set: { hp: 28 } }]],
      },
    },
    camera: [[0, [16.8, 24], 1.5], [2, [17.4, 24], 1.62]],
    captions: [pill('巡夜手枪', '三种枪的枪口火焰、弹道和命中特效全部重做', 99, COMBAT)],
  },
  {
    id: 'gun_shotgun', from: 11, state: 'raidPrep',
    raid: {
      location: 'residential', loadout: kit('shotgun'), scene: 'gun', clock: [[0, .5], [2, 2.5]],
      options: {
        stand: [13.6, 25.8], first: .5, every: .75, shots: 3, barrels: [[30, 20]],
        foes: [['raider', 16.4, 25.6, { set: { hp: 70, cooldown: 3 } }], ['wolf', 18.4, 26.4, {}], ['raider', 18.2, 25, { set: { hp: 50, cooldown: 3 } }]],
      },
    },
    camera: [[0, [15.8, 25.4], 1.62], [2, [16.3, 25.4], 1.75]],
    captions: [pill('猎枪', '三种枪的枪口火焰、弹道和命中特效全部重做', 99, COMBAT, { in: -1 })],
  },
  {
    id: 'gun_rifle', from: 12, state: 'raidPrep',
    raid: {
      location: 'school', loadout: kit('rifle'), scene: 'gun', clock: [[0, .5], [2, 2.5]],
      options: {
        stand: [36, 33.4], first: .5, every: .5, shots: 4,
        foes: [['raider', 41.4, 32.6, { set: { hp: 60, cooldown: 3 } }], ['wolf', 43.2, 34.2, {}], ['raider', 43.6, 31.4, { set: { hp: 60, cooldown: 3 } }], ['wolf', 46, 33.2, {}]],
      },
    },
    camera: [[0, [39.2, 33.2], 1.34], [2, [40.2, 33], 1.44]],
    captions: [pill('雪原步枪', '三种枪的枪口火焰、弹道和命中特效全部重做', 1.8, COMBAT, { in: -1 })],
  },
  {
    id: 'barrel', from: 13, state: 'raidPrep',
    raid: {
      location: 'powerPlant', loadout: kit('rifle'), scene: 'barrel', clock: [[0, .5], [.5, 1], [1.2, 1.25], [2, 1.9]],
      options: {
        stand: [20.4, 12.4], first: .97, barrels: [[26.4, 12.3], [28.8, 11.6], [40, 40], [40, 41]],
        foes: [['raider', 27.3, 10.8, { blind: true }], ['raider', 28.4, 12.7, { blind: true }], ['wolf', 27.5, 13, { blind: true }], ['wolf', 29.6, 12, { blind: true }], ['raider', 26, 11, { blind: true }]],
      },
    },
    camera: [[0, [24.2, 12], 1.3], [.45, [24.8, 12.1], 1.34], [.8, [26.4, 12.2], 1.56], [2, [26.6, 12.2], 1.4]],
  },
  {
    // Bars 14–17. Two perfect dodges, each followed by a counter.
    id: 'dodge', from: 14, state: 'raidPrep', viewport: 1440,
    raid: {
      location: 'fireStation', loadout: kit('shotgun'), scene: 'dodge', hud: true,
      options: { stand: [20.6, 24], bear: [26.4, 24], wolf: [28.5, 25.5], bearHp: 120, clear: [24, 24, 3], roll: .35, fireAfter: .62, wolfAt: .9, wolfRoll: -Math.PI / 2, wolfFire: .5 },
      clock: [[0, .2], [1.5, 1.45], [2, 1.77], [3.2, 2.1], [4, 2.34], [5.5, 3.85], [6, 4], [7, 4.43], [8, 5.2]],
    },
    camera: [[0, null, 1.35], [8, null, 1.35]],
    captions: [
      pill('完美闪避', '攻击命中前一刻翻滚，返还 15 点体力', 3.9, MINT, { layout: 'pill-bl-raid' }),
      pill('反击', '1.8 秒内下一次命中，伤害 ×1.6', 7.8, GOLD, { layout: 'pill-bl-raid', in: 4.1 }),
    ],
  },
  {
    // Bars 18–20. Phone, landscape, real multi-touch input. Finger paths are
    // [filmTime, dx, dy] in CSS pixels from the centre of the control.
    id: 'phone', from: 18, state: 'raidPrep', phone: true,
    raid: {
      location: 'residential', loadout: kit('rifle'), scene: 'phone', hud: true, clock: [[0, .4], [2.5, 2.93], [4, 4.1], [6, 6.1]],
      options: {
        stand: [11.8, 25.4], ready: .91, barrels: [[30, 20]],
        foes: [
          ['wolf', 6, 25.6], ['wolf', 4, 24.4], ['wolf', 3, 26.4], ['wolf', 1.4, 25], ['wolf', 1, 25.8],
          ['wolf', -4, 24.8], ['wolf', -5.6, 26], ['wolf', -7.4, 25.2], ['wolf', -9, 25.4],
        ].map(([kind, x, z]) => [kind, Math.max(1, x), z, { awake: true, set: { hp: 60 } }]),
      },
    },
    camera: [[0, null, 1.22, [-1.2, 0]], [6, null, 1.22, [-1.2, 0]]],
    touches: [
      { sel: '.joystick-dial', presses: [{ down: .1, up: 5.9, path: [[.1, 0, 0], [.4, 12, 7], [2.4, 15, 7], [3, 23, 8], [3.8, 18, 2], [4.6, 11, 1], [5.9, 9, -4]] }] },
      { sel: '[data-testid="fire-button"]', presses: [{ down: .4, up: 5.9, path: [[.4, -22, -13], [1.5, -38, -20], [2.6, -36, -24], [3.6, -38, -6], [4.6, -38, -3], [5.8, -36, -5]] }] },
    ],
    captions: [pill('手机和平板', '横屏双指操控：左手移动，右手边瞄准边开火', 5.75, MINT)],
  },
  {
    // Bars 21–23. Residents answer when clicked.
    id: 'residents', from: 21, state: 'residents', ui: true, clean: true, viewport: 1120, warmup: 1.5, transition: { type: 'dissolve', dur: .4 },
    cast: [['player', 3.9, 4.1], ['survivor-9', 2.8, 5.2], ['survivor-13', 5, 3], ['survivor-17', 1.7, 6.2], ['survivor-21', 5.2, 4.6], ['survivor-25', 4.1, 5.8], ['survivor-29', 6.1, 1.9]],
    camera: [[0, [-.6, 1.6], 10.2, -2, 1.2], [6, [1.5, -.3], 9.6, 2, 1.2]],
    cursorFrom: [1300, 900],
    actions: [
      { at: .05, move: { head: 'survivor-9' }, dur: .42 }, { at: .5, click: true },
      { at: 1.9, move: { head: 'player' }, dur: .55 }, { at: 2.5, click: true },
      { at: 3.9, move: { head: 'survivor-13' }, dur: .55 }, { at: 4.5, click: true },
    ],
    captions: [pill('居民', '脸部、发型和六套冬装重制，点击就会聊几句', 5.75, WARM)],
  },
  {
    // Bars 24–26. Remove the wall between two rooms.
    id: 'walls', from: 24, state: 'wallDemo', ui: true, warmup: 1.5,
    cast: [['player', 5, 5], ['survivor-9', 9, 5], ['survivor-13', 10, 2], ['survivor-17', 2, 2], ['survivor-21', 13, 5]],
    camera: [[0, [5, 1.6], 2.9, 0], [4, [5, 1.6], 2.9, 0], [6, [4.4, .4], 3.2, 0]],
    cursorFrom: [1200, 760],
    actions: [
      { at: .05, move: { sel: '[data-tutorial="build"]' }, dur: .4 }, { at: .5, click: true },
      { at: .6, move: { sel: '.build-catalog button, #build-catalog button', text: '装修' }, dur: .36 }, { at: 1, click: true },
      { at: 1.1, move: { sel: '.surface-switch button', text: '隔墙' }, dur: .36 }, { at: 1.5, click: true },
      { at: 1.7, move: { world: [4, 1.2, 1.6] }, dur: .75 }, { at: 2.5, click: true },
      { at: 2.75, move: { sel: '.modal-actions .primary-button' }, dur: .8 }, { at: 4, click: true },
      { at: 4.3, move: { sel: '#build-catalog [aria-label*="关闭"]' }, dur: .55 }, { at: 5, click: true },
    ],
    captions: [pill('装修', '拆掉隔墙，两个房间合成一间', 5.75, WARM, { layout: 'pill-bl-shelf' })],
  },
  {
    // Bars 27–28. The whole shelter.
    id: 'shelter', from: 27, state: 'sanctuary', warmup: 5, transition: { type: 'dissolve', dur: .4 },
    camera: [[0, [-.5, -7], 1.75, -16], [4, [0, -8], 2.15, 8]],
    vignette: [[0, .4]],
    captions: [pill('避难所', '搜到的建材带回家，继续扩建', 3.7, WARM)],
  },
  {
    // Bars 29–35. The duel.
    id: 'boss_duel', from: 29, state: 'raidPrep', viewport: 1440,
    raid: {
      location: 'school', loadout: kit('rifle', { magazines: 6 }), scene: 'duel', hud: true,
      options: {
        stand: [42, 22.4], at: [36.4, 22.8], barrels: [[15.5, 20.5], [30, 27], [25.5, 34], [34, 12]], king: { hp: 340, stateTimer: .6, cooldown: 0 },
        beats: [[0, 'strafe', .5], [.75, 'to', [43.4, 25.8, true]], [2.6, 'to', [46, 21.6, true]], [4, 'hold'], [5.5, 'strafe', -.5], [7.9, 'loot']],
        rollsFrom: 2.4, rolls: ['through', 'through', 'through'], shots: [1, 1.5, 2], counterAfter: .37,
      },
      clock: [[0, .02], [2, 2.08], [3, 2.6], [5, 4.45], [6, 4.9], [7, 5.2], [8.5, 6.88], [9, 7.19], [10, 7.495], [11, 7.9], [12.5, 8.8], [14, 10]],
    },
    camera: [[0, null, 1.16, [-.6, -.6]], [1.2, null, 1.1, [-1.3, -.8]], [3, null, 1.1, [-1.2, -.6]], [4.8, null, 1.14, [-.6, -.3]], [6.1, null, 1.36], [7.2, null, 1.36], [8.4, null, 1.24], [9.8, null, 1.56], [11.2, null, 1.56], [12.6, null, 1.34], [14, null, 1.26]],
    captions: [
      pill('霜脊兽王', '近身震地，远处放冰刺', 2, GOLD, { layout: 'pill-bl-raid' }),
      pill('半血之后', '冰刺变成横排三道，向前或向后翻滚躲开', 7.3, ICE, { layout: 'pill-bl-raid', in: 2.5 }),
      pill('悬赏', '击倒后搜刮，可得回响、建材、药品和急救包', 13.7, GOLD, { layout: 'pill-bl-raid', in: 10.6 }),
    ],
  },
  {
    // Bars 36–37. Lift-off.
    id: 'extract', from: 36, state: 'raidPrep',
    raid: { location: 'school', loadout: kit('rifle'), scene: 'extract', options: { stand: [5, 24], exit: [2, 24], hold: .8 }, clock: [[0, .5], [1.5, 2.03], [4, 2.85]] },
    camera: [[0, [3.4, 23.2], 1.3], [4, [3.8, 23], 1.08]],
    captions: [pill('撤离', '撤离成功，悬赏和物资才算带回', 3.75, MINT)],
  },
  {
    // Bars 38–40. End card.
    id: 'end_card', from: 38, seconds: 6, state: 'sanctuary', warmup: 5, transition: { type: 'dissolve', dur: .5 },
    camera: [[0, [0, -6], 2.9, 8], [6, [0, -7.5], 2.35, -4]],
    vignette: [[0, 1]], cover: [[0, .3], [.8, .58], [4.8, .6], [5.9, 1]],
    captions: [{ layout: 'outro', title: '极寒末世模拟器', version: 'v0.6.0', note: '项目已开源', accent: WARM, in: .3, out: 5.6, fadeIn: .7, fadeOut: .6, rise: 12, blur: 14 }],
  },
]

const frameOf = bar => Math.round((bar - 1) * BAR * FPS) / FPS

// Timeline positions in trailer seconds. `line` is the bar line where the shot
// takes over; a dissolve starts half its duration earlier, and the shot before
// it is held for the other half.
export function schedule(shots = SHOTS) {
  const half = shot => shot?.transition?.type === 'dissolve' ? shot.transition.dur / 2 : 0
  return shots.map((shot, index) => {
    const next = shots[index + 1]
    const line = frameOf(shot.from)
    const length = next ? frameOf(next.from) - line : shot.seconds
    if (!(length > 0)) throw new Error(`Shot ${shot.id} has no length; check its \`from\` bar or \`seconds\``)
    const lead = index ? half(shot) : 0, tail = half(next)
    for (const action of shot.actions ?? []) {
      if (action.at >= length) throw new Error(`An action in ${shot.id} at ${action.at}s falls after the shot (${length.toFixed(2)}s)`)
    }
    return { ...shot, line, lead, tail, length, start: line - lead, end: line + length + tail, duration: lead + length + tail }
  })
}

export const totalDuration = () => schedule().at(-1).end

// Monotone cubic through the clock's anchors (Fritsch–Carlson), so slow motion
// eases in and out and time never runs backwards.
function simulatedTime(clock, t) {
  const n = clock.length
  if (n < 2) return clock[0][1] + t - clock[0][0]
  const slope = clock.slice(1).map(([f, s], i) => (s - clock[i][1]) / (f - clock[i][0]))
  const tangent = clock.map((_, i) => {
    if (!i) return slope[0]
    if (i === n - 1) return slope[n - 2]
    const a = slope[i - 1], b = slope[i]
    return a * b <= 0 ? 0 : 2 * a * b / (a + b)
  })
  if (t <= clock[0][0]) return clock[0][1] + (t - clock[0][0]) * tangent[0]
  if (t >= clock[n - 1][0]) return clock[n - 1][1] + (t - clock[n - 1][0]) * tangent[n - 1]
  const i = clock.findIndex(([f], k) => k && t <= f) - 1
  const [f0, s0] = clock[i], [f1, s1] = clock[i + 1], h = f1 - f0, u = (t - f0) / h
  return s0 * (1 + 2 * u) * (1 - u) ** 2 + tangent[i] * h * u * (1 - u) ** 2 + s1 * u * u * (3 - 2 * u) + tangent[i + 1] * h * u * u * (u - 1)
}

const clockOf = shot => shot.raid?.clock ?? [[0, 0]]
/** Simulated seconds that pass before the shot's first frame. */
export const preRoll = shot => Math.max(0, simulatedTime(clockOf(shot), -shot.lead))
/** Simulated steps for the film frame at `t`. The game caps one step at 50 ms. */
export function simulatedSteps(shot, t) {
  const clock = clockOf(shot)
  const dt = Math.max(1e-4, simulatedTime(clock, t + 1 / FPS) - simulatedTime(clock, t))
  const steps = Math.ceil(dt / .04)
  return Array(steps).fill(dt / steps)
}
