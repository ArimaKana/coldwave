// Builds the game saves used by the trailer and the covers with the real engine rules.
// `load` resolves a project module (Vite ssrLoadModule), so placements, floors,
// pets, power plant grid, floor heating and room finishes are validated by the
// same engine code the live game uses.

// Late-game Floor 1, fully furnished 9-room sanctuary (Power Plant online,
// so the central-north hall becomes a cozy Pet Sanctuary instead of a generator room!).
// Item format: [kind, localX, localZ, rotation, material?].
const SANCTUARY_FLOOR1 = [
  { at: [0, 0], name: 'main living & pet hearth', finish: { floor: 'oak', wallpaper: 'linen', wallpaperColor: '#e1d2b8' }, items: [
    ['stove', 0, 0, 0], ['kitchen', 1, 0, 0, 'oak'], ['coffee', 5, 0, 0], ['aircon', 7, 0, 0],
    ['rug', 2, 2, 0, 'oat'], ['table', 3, 3, 0, 'oak'], ['chandelier', 3, 3, 0],
    ['sofa', 0, 5, 0, 'emerald'], ['armchair', 2, 5, 1, 'ivory'],
    ['catbed', 6, 2, 0], ['doghouse', 6, 5, 0], ['catcondo', 7, 7, 0, 'sage'],
    ['plantstand', 0, 7, 0, 'oak'], ['floorlamp', 7, 1, 0, 'amber'], ['floorlamp', 0, 2, 0, 'cream'],
    ['walllamp', 2, 0, 0], ['painting', 6, 0, 0], ['walllamp', 0, 6, 0],
  ] },
  { at: [0, -1], name: 'pet conservatory', finish: { floor: 'oak', wallpaper: 'sage', floorColor: '#d9c5a3', wallpaperColor: '#8ea885' }, items: [
    ['snaketerrarium', 0, 0, 0], ['geckoterrarium', 1, 0, 0], ['hedgehoghabitat', 2, 0, 0], ['hamsterhabitat', 5, 0, 0], ['floorlamp', 7, 0, 0, 'cream'],
    ['pandaperch', 0, 1, 1], ['plantstand', 7, 1, 0, 'oak'], ['aquarium', 5, 6, 2],
    ['rug', 2, 2, 0, 'sage'], ['chandelier', 3, 3, 0], ['armchair', 6, 2, 3, 'ivory'],
    ['catcondo', 0, 6, 0, 'default'], ['floorlamp', 7, 6, 0, 'amber'],
    ['walllamp', 6, 0, 0], ['painting', 0, 5, 0],
  ] },
  { at: [1, 0], name: 'living room', finish: { floor: 'oak', wallpaper: 'linen' }, items: [
    ['bookshelf', 0, 0, 0, 'oak'], ['plantstand', 2, 0, 0, 'oak'], ['aquarium', 5, 0, 0], ['floorlamp', 7, 0, 0, 'cream'],
    ['television', 0, 1, 1], ['heater', 7, 1, 0], ['catcondo', 7, 2, 0, 'sage'],
    ['rug', 2, 2, 0, 'oat'], ['table', 3, 3, 0, 'marble'], ['chandelier', 3, 3, 0],
    ['sofa', 6, 3, 2, 'emerald'], ['sofa', 2, 6, 1, 'emerald'],
    ['armchair', 5, 6, 2, 'ivory'], ['plantstand', 0, 6, 0, 'ivory'], ['guitar', 7, 6, 0], ['floorlamp', 0, 7, 0, 'cream'],
    ['painting', 0, 5, 0], ['walllamp', 6, 0, 0],
  ] },
  { at: [1, -1], name: 'cyber arcade and game room', finish: { floor: 'slate', wallpaper: 'stripe', wallpaperColor: '#364d6b' }, items: [
    ['gamingdesk', 0, 0, 0, 'cyber'], ['clawmachine', 2, 0, 0, 'mint'], ['figurecabinet', 5, 0, 0, 'default'], ['floorlamp', 7, 0, 0, 'cream'],
    ['arcade', 7, 1, 3], ['arcade', 7, 2, 3],
    ['billiards', 2, 2, 0], ['chandelier', 3, 2, 0],
    ['rug', 1, 4, 0, 'indigo'], ['chess', 0, 5, 0], ['armchair', 6, 5, 3, 'emerald'],
    ['clawmachine', 7, 6, 3, 'default'], ['floorlamp', 0, 7, 0, 'cream'],
    ['neonlamp', 1, 0, 0, 'teal'], ['neonlamp', 6, 0, 0, 'default'], ['neonlamp', 0, 2, 0, 'coral'], ['painting', 0, 6, 0],
  ] },
  { at: [-1, -1], name: 'music and craft bar lounge', finish: { floor: 'cherry', wallpaper: 'burgundy', wallpaperColor: '#84333d' }, items: [
    ['piano', 0, 0, 0, 'ivory'], ['guitar', 2, 0, 0], ['barcounter', 5, 0, 0, 'emerald'], ['floorlamp', 7, 0, 0, 'amber'],
    ['plantstand', 0, 2, 0, 'oak'],
    ['rug', 2, 2, 0], ['table', 3, 3, 0, 'ebony'], ['chandelier', 3, 3, 0],
    ['sofa', 6, 2, 2, 'camel'], ['armchair', 2, 3, 1, 'emerald'], ['armchair', 3, 5, 2, 'camel'],
    ['recordplayer', 0, 5, 1], ['bookshelf', 5, 7, 2, 'forest'], ['floorlamp', 0, 7, 0, 'amber'], ['plantstand', 7, 6, 0, 'forest'], ['radio', 7, 5, 0],
    ['neonlamp', 2, 0, 0, 'coral'], ['walllamp', 6, 0, 0], ['painting', 0, 5, 0],
  ] },
  { at: [-1, 0], name: 'bedroom', finish: { floor: 'oak', wallpaper: 'sage', wallpaperColor: '#395b4e' }, items: [
    ['doublebed', 0, 0, 0, 'sage'], ['radio', 2, 0, 0], ['doublebed', 5, 0, 0, 'champagne'], ['floorlamp', 7, 0, 0, 'cream'], ['aircon', 7, 2, 0],
    ['rug', 2, 2, 0, 'sage'], ['chandelier', 3, 3, 0],
    ['bunk', 0, 5, 0, 'sage'], ['bunk', 5, 5, 0, 'cream'], ['plantstand', 2, 6, 0, 'oak'], ['floorlamp', 0, 7, 0, 'cream'],
    ['painting', 2, 0, 0], ['walllamp', 0, 2, 0],
  ] },
  { at: [0, -2], name: 'cinema', finish: { floor: 'checker', wallpaper: 'burgundy' }, items: [
    ['cinema', 0, 0, 0], ['aquarium', 5, 0, 0], ['floorlamp', 7, 0, 0, 'amber'],
    ['rug', 0, 2, 0], ['sofa', 1, 3, 1], ['sofa', 1, 5, 1], ['armchair', 0, 2, 0],
    ['table', 5, 3, 0, 'ebony'], ['chandelier', 5, 3, 0], ['figurecabinet', 7, 5, 3, 'walnut'],
    ['floorlamp', 0, 7, 0, 'amber'], ['barcounter', 5, 7, 2, 'default'],
    ['walllamp', 0, 5, 0], ['neonlamp', 6, 0, 0, 'coral'],
  ] },
  { at: [1, -2], name: 'spa and gym', finish: { floor: 'checker', wallpaper: 'sage' }, items: [
    ['spa', 0, 0, 0], ['massagechair', 2, 0, 0, 'camel'], ['aquarium', 5, 0, 0], ['floorlamp', 7, 0, 0, 'cream'], ['massagechair', 6, 2, 3, 'ivory'],
    ['rug', 2, 2, 0, 'sage'], ['chandelier', 3, 3, 0], ['treadmill', 0, 5, 0], ['plantstand', 5, 5, 0, 'ivory'], ['floorlamp', 0, 7, 0, 'cream'],
    ['painting', 0, 2, 0],
  ] },
  { at: [-1, -2], name: 'study', finish: { floor: 'oak', wallpaper: 'linen', wallpaperColor: '#b86852' }, items: [
    ['bookshelf', 0, 0, 0, 'oak'], ['floorlamp', 2, 0, 0, 'cream'], ['bookshelf', 5, 0, 0, 'ivory'], ['floorlamp', 7, 0, 0, 'cream'], ['bookshelf', 0, 1, 1, 'oak'],
    ['desk', 2, 2, 0, 'oak'], ['armchair', 2, 3, 2, 'ivory'], ['desk', 5, 2, 0, 'ebony'], ['armchair', 5, 3, 2, 'camel'],
    ['rug', 2, 4, 0, 'indigo'], ['bookshelf', 0, 5, 1, 'ivory'], ['armchair', 3, 5, 0, 'emerald'], ['chess', 5, 5, 0], ['floorlamp', 0, 7, 0, 'cream'],
  ] },
]

// Floor 2 rooms: distinct cool-teal & birch aesthetic so floor switching pops visually!
const FLOOR2_ROOMS = [
  { at: [0, 0], finish: { floor: 'slate', wallpaper: 'stripe', floorColor: '#76878e', wallpaperColor: '#364d6b' }, items: [
    ['gamingdesk', 0, 0, 0, 'cyber'], ['figurecabinet', 2, 0, 0, 'default'], ['aquarium', 5, 0, 0], ['floorlamp', 7, 0, 0, 'cream'],
    ['rug', 2, 2, 0, 'indigo'], ['billiards', 2, 2, 0], ['chandelier', 3, 2, 0],
    ['clawmachine', 0, 5, 0, 'mint'], ['arcade', 0, 6, 1], ['barcounter', 5, 6, 2, 'emerald'], ['floorlamp', 7, 7, 0, 'amber'],
    ['neonlamp', 1, 0, 0, 'teal'], ['neonlamp', 6, 0, 0, 'coral'],
  ] },
  { at: [1, 0], finish: { floor: 'oak', wallpaper: 'sage', floorColor: '#d9c5a3', wallpaperColor: '#395b4e' }, items: [
    ['growbed', 0, 0, 0], ['growbed', 5, 0, 0], ['purifier', 2, 0, 0], ['purifier', 7, 0, 0],
    ['plantstand', 0, 5, 0, 'oak'], ['plantstand', 7, 5, 0, 'forest'], ['locker', 5, 7, 0], ['locker', 0, 7, 0],
    ['floorlamp', 2, 6, 0, 'cream'], ['walllamp', 3, 0, 0],
  ] },
]

// Floor 3 room: warm gold/walnut deep vault!
const FLOOR3_ROOMS = [
  { at: [0, 0], finish: { floor: 'checker', wallpaper: 'linen', floorColor: '#e3d5b8', wallpaperColor: '#c89e5a' }, items: [
    ['piano', 0, 0, 0, 'ivory'], ['cinema', 3, 0, 0], ['floorlamp', 7, 0, 0, 'amber'],
    ['rug', 2, 2, 0, 'oat'], ['sofa', 2, 5, 1, 'camel'], ['table', 3, 3, 0, 'marble'], ['chandelier', 3, 3, 0],
    ['floorlamp', 0, 7, 0, 'amber'], ['walllamp', 1, 0, 0],
  ] },
]

// Dedicated 7-pet single-room showcase (Room (0,0) has NO north neighbor, so ALL 4 terrariums
// + bamboo perch line the unexpanded north wall cleanly — also showcasing outer-wall placement!).
const PET_SHOWCASE_ROOMS = [
  { at: [0, 0], finish: { floor: 'oak', wallpaper: 'linen', floorColor: '#d9c5a3', wallpaperColor: '#e1d2b8' }, items: [
    ['snaketerrarium', 1, 0, 0], ['geckoterrarium', 2, 0, 0], ['hedgehoghabitat', 3, 0, 0], ['hamsterhabitat', 4, 0, 0],
    ['pandaperch', 5, 0, 0], ['catcondo', 7, 0, 0, 'sage'], ['floorlamp', 0, 0, 0, 'cream'],
    ['catbed', 0, 2, 0], ['doghouse', 0, 5, 0], ['plantstand', 0, 7, 0, 'oak'],
    ['rug', 2, 2, 0, 'oat'], ['chandelier', 3, 3, 0],
    ['armchair', 6, 6, 3, 'ivory'], ['floorlamp', 7, 7, 0, 'amber'], ['plantstand', 2, 7, 0, 'oak'],
    ['walllamp', 0, 1, 0], ['painting', 0, 6, 0],
  ] },
  { at: [1, 0], finish: { floor: 'oak', wallpaper: 'sage', wallpaperColor: '#8ea885' }, items: [
    ['kitchen', 0, 0, 0, 'oak'], ['coffee', 2, 0, 0], ['bookshelf', 5, 0, 0, 'oak'], ['floorlamp', 7, 0, 0, 'cream'],
    ['rug', 2, 2, 0, 'sage'], ['table', 3, 3, 0, 'oak'], ['doublebed', 5, 5, 0, 'champagne'],
    ['doublebed', 0, 5, 0, 'sage'], ['floorlamp', 7, 7, 0, 'cream'],
  ] },
]

// Compact 4-room base for digDemo / recolorDemo / warehouseDemo / powerPlantReady
const BASE_ROOMS = [
  { at: [0, 0], finish: { floor: 'cherry', wallpaper: 'burgundy' }, items: [
    ['stove', 0, 0, 0], ['kitchen', 1, 0, 0, 'oak'], ['coffee', 5, 0, 0], ['floorlamp', 7, 0, 0, 'amber'],
    ['rug', 2, 2, 0], ['table', 3, 3, 0, 'oak'], ['sofa', 0, 5, 0, 'camel'], ['armchair', 5, 5, 3, 'ivory'],
    ['floorlamp', 0, 2, 0, 'cream'], ['walllamp', 2, 0, 0], ['painting', 6, 0, 0],
  ] },
  { at: [1, 0], finish: { floor: 'oak', wallpaper: 'linen' }, items: [
    ['bookshelf', 0, 0, 0, 'oak'], ['plantstand', 2, 0, 0, 'oak'], ['aircon', 7, 0, 0],
    ['rug', 2, 2, 0, 'oat'], ['sofa', 5, 2, 2, 'emerald'], ['television', 0, 5, 1], ['floorlamp', 7, 7, 0, 'cream'],
    ['walllamp', 5, 0, 0],
  ] },
  { at: [-1, 0], finish: { floor: 'oak', wallpaper: 'sage' }, items: [
    ['bunk', 0, 0, 0, 'sage'], ['bunk', 5, 0, 0, 'cream'], ['bunk', 0, 5, 0, 'sage'], ['bunk', 5, 5, 0, 'cream'],
    ['rug', 2, 2, 0, 'sage'], ['floorlamp', 2, 0, 0, 'cream'], ['walllamp', 0, 2, 0],
  ] },
  { at: [0, -1], finish: { floor: 'slate', wallpaper: 'stripe' }, items: [
    ['generator', 0, 0, 0], ['generator', 0, 1, 0], ['generator', 0, 2, 0], ['generator', 5, 0, 0], ['purifier', 2, 0, 0], ['growbed', 0, 5, 0], ['locker', 5, 5, 0],
    ['locker', 5, 7, 0], ['locker', 5, 2, 0], ['floorlamp', 7, 0, 0, 'cream'], ['walllamp', 1, 0, 0],
  ] },
]

// v0.6.0: one room with an open floor, so the residents can line up in front of
// the stove.
const GATHERING_ROOMS = [
  { at: [0, 0], finish: { floor: 'oak', wallpaper: 'linen', wallpaperColor: '#b86852' }, items: [
    ['stove', 0, 0, 0], ['kitchen', 1, 0, 0, 'oak'], ['coffee', 5, 0, 0], ['floorlamp', 7, 0, 0, 'amber'],
    ['bookshelf', 3, 0, 0, 'oak'], ['sofa', 0, 5, 0, 'emerald'], ['rug', 3, 3, 0, 'oat'], ['floorlamp', 0, 7, 0, 'amber'],
    ['walllamp', 2, 0, 0], ['painting', 6, 0, 0],
  ] },
  { at: [-1, 0], finish: { floor: 'oak', wallpaper: 'sage' }, items: [
    ['bunk', 0, 0, 0, 'sage'], ['bunk', 5, 0, 0, 'cream'], ['bunk', 0, 5, 0, 'sage'], ['bunk', 5, 5, 0, 'cream'],
    ['rug', 2, 2, 0, 'sage'], ['floorlamp', 2, 0, 0, 'cream'], ['walllamp', 0, 2, 0],
  ] },
]

// v0.6.0: two furnished rooms that share a wall; nothing stands on either side of it.
const WALL_ROOMS = [
  { at: [0, 0], finish: { floor: 'oak', wallpaper: 'linen', wallpaperColor: '#b86852' }, items: [
    ['stove', 0, 0, 0], ['kitchen', 1, 0, 0, 'oak'], ['coffee', 5, 0, 0], ['floorlamp', 7, 0, 0, 'amber'],
    ['rug', 2, 3, 0, 'oat'], ['table', 3, 3, 0, 'oak'], ['chandelier', 3, 3, 0], ['sofa', 0, 5, 0, 'emerald'],
    ['plantstand', 0, 7, 0, 'oak'], ['walllamp', 2, 0, 0], ['painting', 6, 0, 0],
  ] },
  { at: [1, 0], finish: { floor: 'oak', wallpaper: 'linen', wallpaperColor: '#b86852' }, items: [
    ['bookshelf', 1, 0, 0, 'oak'], ['aquarium', 3, 0, 0], ['plantstand', 6, 0, 0, 'forest'], ['floorlamp', 7, 0, 0, 'cream'],
    ['rug', 2, 3, 0, 'sage'], ['chandelier', 3, 3, 0], ['armchair', 4, 4, 2, 'ivory'], ['sofa', 6, 3, 2, 'camel'],
    ['floorlamp', 7, 7, 0, 'amber'], ['walllamp', 5, 0, 0],
  ] },
  { at: [-1, 0], finish: { floor: 'oak', wallpaper: 'sage' }, items: [
    ['bunk', 0, 0, 0, 'sage'], ['bunk', 5, 0, 0, 'cream'], ['bunk', 0, 5, 0, 'sage'], ['bunk', 5, 5, 0, 'cream'],
    ['rug', 2, 2, 0, 'sage'], ['floorlamp', 2, 0, 0, 'cream'], ['walllamp', 0, 2, 0],
  ] },
]

// Every outfit once, across ages and hairstyles.
const WARDROBE = {
  player: { gender: 'male', age: 'adult', outfit: 'puffer', color: '#a54350', skin: '#ecd8bf', hair: '#ba8d58', beard: false, hairstyle: 'swept' },
  'survivor-9': { gender: 'female', age: 'adult', outfit: 'cape', color: '#a54350', skin: '#f1d4b7', hair: '#382b2d', beard: false, hairstyle: 'long' },
  'survivor-13': { gender: 'male', age: 'adult', outfit: 'workshirt', color: '#3b7187', skin: '#d49b78', hair: '#292c38', beard: false, hairstyle: 'crop' },
  'survivor-17': { gender: 'female', age: 'elder', outfit: 'duffle', color: '#71836a', skin: '#e5b995', hair: '#d3ccbd', beard: false, hairstyle: 'bun' },
  'survivor-21': { gender: 'male', age: 'child', outfit: 'knit', color: '#d39c55', skin: '#f1d4b7', hair: '#92623d', beard: false, hairstyle: 'curly' },
  'survivor-25': { gender: 'female', age: 'child', outfit: 'dress', color: '#8b6a9e', skin: '#f1d4b7', hair: '#a45e39', beard: false, hairstyle: 'twintails' },
  'survivor-29': { gender: 'male', age: 'elder', outfit: 'puffer', color: '#46586e', skin: '#bb805f', hair: '#d3ccbd', beard: true, hairstyle: 'swept' },
}

const SURVIVORS = [
  ['survivor-9', '林岚', 'doctor', 9, { gender: 'female', age: 'adult' }],
  ['survivor-13', '陈默', 'engineer', 10, { gender: 'male', age: 'adult' }],
  ['survivor-17', '许青', 'farmer', 12, { gender: 'female', age: 'elder' }],
  ['survivor-21', '周野', 'scout', 14, { gender: 'male', age: 'child' }],
  ['survivor-25', '沈禾', 'farmer', 15, { gender: 'female', age: 'child' }],
  ['survivor-29', '苏宁', 'doctor', 16, { gender: 'male', age: 'elder' }],
]

const ALL_SEVEN_PETS = [
  { id: 'pet-redpanda-hongdou', species: 'redpanda', name: '红豆', foundDay: 16, foundAt: 'park', bond: 5 },
  { id: 'pet-cat-jubao', species: 'cat', name: '橘宝', foundDay: 12, foundAt: 'residential', bond: 6 },
  { id: 'pet-dog-doubao', species: 'dog', name: '豆包', foundDay: 14, foundAt: 'fireStation', bond: 5 },
  { id: 'pet-snake-xiaoqing', species: 'snake', name: '小青', foundDay: 18, foundAt: 'park', bond: 4 },
  { id: 'pet-gecko-qingning', species: 'gecko', name: '青柠', foundDay: 20, foundAt: 'hospital', bond: 4 },
  { id: 'pet-hedgehog-tuanzi', species: 'hedgehog', name: '团子', foundDay: 22, foundAt: 'park', bond: 4 },
  { id: 'pet-hamster-buding', species: 'hamster', name: '布丁', foundDay: 24, foundAt: 'supermarket', bond: 4 },
]

export async function buildStates(load) {
  const { version } = await load('/package.json')
  const engine = await load('/src/game/engine.ts')
  const { BUILDINGS, emptyEquipment } = await load('/src/game/catalog.ts')
  const { roomKey, withFloor } = await load('/src/game/layout.ts')
  const { powerStatus } = await load('/src/game/power.ts')
  const { parseSave } = await load('/src/game/persistence.ts')
  const { generateAppearance } = await load('/src/game/appearance.ts')
  const { createGame, canPlace, dailyActions } = engine
  let uid = 0

  function put(s, kind, rx, rz, lx, lz, rotation = 0, material, floor = 1) {
    const position = withFloor({ x: rx * 8 + lx, z: rz * 8 + lz }, floor)
    const result = canPlace(s, kind, position, rotation)
    if (!result.ok) throw new Error(`Cannot place ${kind} on F${floor} room ${rx},${rz} at ${lx},${lz} (rot ${rotation}): ${result.message}`)
    const def = BUILDINGS.find(b => b.id === kind)
    const entry = { uid: `trailer-${kind}-${++uid}`, kind, ...position, rotation, rotated: rotation % 2 === 1, paid: { credits: def.price, materials: def.materials } }
    if (material && material !== 'default') entry.material = material
    s.buildings.push(entry)
  }

  function addSurvivors(s, count) {
    for (const [id, name, profession, joined, hints] of SURVIVORS.slice(0, count)) {
      s.survivors.push({ id, name, profession, joined, appearance: generateAppearance(id, hints) })
    }
  }

  function buildFromFloors(floorSpecs, { survivors = 6, player = { x: 5, z: 4 }, pets = [] } = {}) {
    const s = createGame(false)
    s.started = true
    s.logs = s.logs.slice(-1)
    s.floors = floorSpecs.length
    s.rooms = []
    s.buildings = []
    s.roomFinishes = {}
    s.player = { ...player }
    for (let fIdx = 0; fIdx < floorSpecs.length; fIdx++) {
      const floor = fIdx + 1
      for (const room of floorSpecs[fIdx]) {
        const r = withFloor({ x: room.at[0], z: room.at[1] }, floor)
        s.rooms.push(r)
        if (room.finish) s.roomFinishes[roomKey(r)] = { ...room.finish }
      }
    }
    s.expansion = Math.max(0, s.rooms.length - s.floors)
    for (let fIdx = 0; fIdx < floorSpecs.length; fIdx++) {
      const floor = fIdx + 1
      for (const room of floorSpecs[fIdx]) {
        for (const [kind, lx, lz, rotation, material] of room.items) {
          put(s, kind, room.at[0], room.at[1], lx, lz, rotation, material, floor)
        }
      }
    }
    addSurvivors(s, survivors)
    s.pets = pets.map(p => ({ ...p }))
    return s
  }

  function finalize(s, day, values = {}, checkPower = true) {
    s.day = day
    s.readAnnouncementVersions = [version]
    s.followRewardClaimed = true
    s.actions = dailyActions(s)
    Object.assign(s, values)
    if (checkPower) {
      const power = powerStatus(s)
      const off = s.buildings.filter(b => power.appliances[b.uid] && !power.appliances[b.uid].powered && power.appliances[b.uid].reason !== 'thermostat')
      if (off.length) throw new Error(`day ${day}: unpowered ${off.map(b => b.kind).join(', ')} (${power.used}/${power.demand}W)`)
      if (power.darkRooms.length) throw new Error(`day ${day}: dark rooms ${JSON.stringify(power.darkRooms)}`)
    }
    if (!parseSave(JSON.stringify(s))) throw new Error(`day ${day}: state rejected by parseSave()`)
    return s
  }

  const resources = (food, water, fuel, materials, medicine) => ({ food, water, fuel, materials, medicine })
  const equip = (overrides = {}) => ({ ...emptyEquipment(), ...overrides })
  const states = {}

  // 1. Hero 3-floor sanctuary (intro, outro_vista, title_card)
  states.sanctuary = finalize(
    buildFromFloors([SANCTUARY_FLOOR1, FLOOR2_ROOMS, FLOOR3_ROOMS], {
      survivors: 6,
      player: { x: 4, z: 5 },
      pets: ALL_SEVEN_PETS,
    }),
    49,
    {
      credits: 6280, health: 100, insulation: 3, floorHeating: true,
      powerPlantVisits: 5, powerPlantOnline: true, rescued: 9,
      resources: resources(96, 118, 160, 74, 12),
      equipment: equip({ rifle: 1, shotgun: 1, pistol: 1, axe: 1, drone: 1, wheelbot: 1, bodyArmor: 1, defibrillator: 1, rifleAmmo: 4, shotgunAmmo: 3, firstAid: 4 }),
    },
  )

  // 2. Digging down to Basement Floor 3 live! (starts at 2 floors, clicks 向下挖掘 -> Floor 3!)
  states.digDemo = finalize(
    buildFromFloors([BASE_ROOMS, FLOOR2_ROOMS], {
      survivors: 6,
      player: { x: 4, z: 5 },
      pets: ALL_SEVEN_PETS.slice(0, 2),
    }),
    28,
    {
      credits: 4800, health: 100, insulation: 2, floorHeating: false,
      powerPlantVisits: 5, powerPlantOnline: true, rescued: 6,
      resources: resources(78, 92, 120, 120, 10),
    },
  )

  // 3. View rotation + live room wallpaper/floor recoloring
  states.recolorDemo = finalize(
    buildFromFloors([BASE_ROOMS, FLOOR2_ROOMS], {
      survivors: 3,
      player: { x: 4, z: 5 },
    }),
    24,
    {
      credits: 3400, health: 100, insulation: 2, floorHeating: false,
      powerPlantVisits: 5, powerPlantOnline: true, rescued: 4,
      resources: resources(68, 84, 108, 64, 9),
    },
  )

  // 4. Warehouse selling supplies & exploration equipment + 7 daily actions (5 base + 6/3)
  states.warehouseDemo = finalize(
    buildFromFloors([BASE_ROOMS, FLOOR2_ROOMS], {
      survivors: 6,
      player: { x: 4, z: 5 },
    }),
    24,
    {
      credits: 2950, health: 100, insulation: 2, floorHeating: false,
      powerPlantVisits: 5, powerPlantOnline: true, rescued: 6,
      resources: resources(48, 56, 44, 52, 10),
      equipment: equip({
        rifle: 1, shotgun: 1, pistol: 1, axe: 1,
        drone: 1, wheelbot: 1, bodyArmor: 1, defibrillator: 2,
        rifleAmmo: 6, shotgunAmmo: 4, pistolAmmo: 4, firstAid: 6,
      }),
    },
  )

  // 5. Blizzard day 18 for surface storm drop & raid prep / 3D extraction raids!
  states.raidPrep = finalize(
    buildFromFloors([BASE_ROOMS], {
      survivors: 6,
      player: { x: 4, z: 5 },
    }),
    18,
    {
      credits: 3650, health: 100, insulation: 2, floorHeating: false,
      powerPlantVisits: 4, powerPlantOnline: false, rescued: 6, seed: 42,
      resources: resources(72, 88, 128, 48, 8),
      equipment: equip({
        rifle: 1, shotgun: 1, pistol: 1, axe: 1,
        drone: 1, wheelbot: 1, bodyArmor: 1, defibrillator: 2,
        rifleAmmo: 6, shotgunAmmo: 4, pistolAmmo: 4, firstAid: 6,
      }),
    },
  )

  // 6. Pet discovery modal -> live auto-placement of Hamster Terrarium!
  const discoveryBase = buildFromFloors([BASE_ROOMS], {
    survivors: 3,
    player: { x: 4, z: 5 },
  })
  // Leave clear north-east tiles in room (0,0) so auto-placement puts the terrarium right in view
  discoveryBase.buildings = discoveryBase.buildings.filter(b => !(b.x >= 4 && b.x <= 6 && b.z >= 0 && b.z <= 2 && b.kind === 'coffee'))
  states.petDiscoveryDemo = finalize(discoveryBase, 26, {
    credits: 3200, health: 100, insulation: 2, floorHeating: false,
    powerPlantVisits: 5, powerPlantOnline: true, rescued: 4,
    resources: resources(64, 78, 110, 58, 9),
  })

  // 7. Pet sanctuary: ALL 7 species + ALL 7 facilities in Room (0,0) for close-up & gallery pan!
  states.petSanctuary = finalize(
    buildFromFloors([PET_SHOWCASE_ROOMS], {
      survivors: 3,
      player: { x: 10, z: 4 },
      pets: ALL_SEVEN_PETS,
    }),
    36,
    {
      credits: 4400, health: 100, insulation: 3, floorHeating: false,
      powerPlantVisits: 5, powerPlantOnline: true, rescued: 6,
      resources: resources(82, 96, 130, 62, 10),
    },
  )

  // 8. Power plant 5/5 ready to occupy & restart live!
  states.powerPlantReady = finalize(
    buildFromFloors([BASE_ROOMS], {
      survivors: 6,
      player: { x: 4, z: 5 },
    }),
    26,
    {
      credits: 4200, health: 100, insulation: 2, floorHeating: false,
      powerPlantVisits: 5, powerPlantOnline: false, rescued: 6,
      resources: resources(74, 90, 124, 56, 9),
      equipment: equip({ rifle: 1, shotgun: 1, axe: 1, drone: 1, bodyArmor: 1, defibrillator: 1, rifleAmmo: 4, firstAid: 4 }),
    },
  )

  // 9. Day 48 (40 full winter days!) -> Floor Heating unlocked & ready to install live!
  states.floorHeatingDemo = finalize(
    buildFromFloors([SANCTUARY_FLOOR1, FLOOR2_ROOMS, FLOOR3_ROOMS], {
      survivors: 6,
      player: { x: 4, z: 5 },
      pets: ALL_SEVEN_PETS,
    }),
    48,
    {
      credits: 5400, health: 100, insulation: 3, floorHeating: false,
      powerPlantVisits: 5, powerPlantOnline: true, rescued: 9,
      resources: resources(64, 72, 68, 68, 10),
    },
  )

  // 10. Seven people in all six winter outfits, for the close-ups and their lines.
  const gathering = buildFromFloors([GATHERING_ROOMS], { survivors: 6, player: { x: 4, z: 4 } })
  gathering.playerAppearance = { ...WARDROBE.player }
  for (const person of gathering.survivors) person.appearance = { ...WARDROBE[person.id] }
  states.residents = finalize(gathering, 30, {
    credits: 4200, health: 100, insulation: 2, powerPlantVisits: 5, powerPlantOnline: true, rescued: 6,
    resources: resources(74, 90, 124, 56, 9),
  })

  // 11. Two rooms, one wall to remove live.
  const walls = buildFromFloors([WALL_ROOMS], { survivors: 4, player: { x: 4, z: 5 } })
  walls.playerAppearance = { ...WARDROBE.player }
  for (const person of walls.survivors) person.appearance = { ...WARDROBE[person.id] }
  states.wallDemo = finalize(walls, 32, {
    credits: 4200, health: 100, insulation: 2, powerPlantVisits: 5, powerPlantOnline: true, rescued: 6,
    resources: resources(74, 90, 124, 56, 9),
  })

  return states
}
