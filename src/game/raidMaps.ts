import type { SurfaceLocationId } from './extraction'
import type { RaidContainerKind, RaidRect } from './raid'

export const RAID_WORLD_SIZE = 48
export const EXTRACTION_POINT = { x: 2, z: RAID_WORLD_SIZE / 2 }

export type RaidFloorSurface = 'snow' | 'asphalt' | 'concrete' | 'tile' | 'wood' | 'metal' | 'court' | 'ice' | 'grass'

export interface RaidFloorZone {
  id: string
  name: string
  x: number
  z: number
  w: number
  d: number
  surface: RaidFloorSurface
  indoor?: boolean
  accent?: string
}

export interface RaidDoorway {
  x: number
  z: number
  w: number
  d: number
  horizontal: boolean
}

export interface RaidMapContainerSpot {
  x: number
  z: number
  kind: RaidContainerKind
  rare?: boolean
}

export interface RaidMapLayout {
  locationId: SurfaceLocationId
  worldSize: number
  zones: RaidFloorZone[]
  doorways: RaidDoorway[]
  obstacles: RaidRect[]
  containers: RaidMapContainerSpot[]
  barrels: readonly [number, number][]
  spawns: readonly [number, number][]
  reinforcements: readonly [number, number][]
}

const rect = (
  x: number, z: number, w: number, d: number, h: number, kind: string, color?: string, blocksSight?: boolean,
): RaidRect => (blocksSight === undefined ? { x, z, w, d, h, kind, color } : { x, z, w, d, h, kind, color, blocksSight })

/** Build a solid rectangular block by corner bounds [x1, z1] -> [x2, z2]. */
function block(x1: number, z1: number, x2: number, z2: number, h: number, kind: string, color?: string, blocksSight?: boolean): RaidRect {
  return rect((x1 + x2) / 2, (z1 + z2) / 2, x2 - x1, z2 - z1, h, kind, color, blocksSight)
}

/** Build a floor zone by corner bounds [x1, z1] -> [x2, z2]. */
function zone(
  id: string, name: string, x1: number, z1: number, x2: number, z2: number,
  surface: RaidFloorSurface, indoor = false, accent?: string,
): RaidFloorZone {
  return { id, name, x: (x1 + x2) / 2, z: (z1 + z2) / 2, w: x2 - x1, d: z2 - z1, surface, indoor, accent }
}

/** Horizontal wall along z from x1 to x2 with doorway gaps specified as [doorCenterX, doorWidth]. */
function wallH(
  obstacles: RaidRect[], doorways: RaidDoorway[],
  x1: number, x2: number, z: number, doors: readonly [number, number][],
  color: string, thickness = .85, h = 2.05, kind = 'wall', blocksSight?: boolean,
) {
  const sorted = [...doors].sort((a, b) => a[0] - b[0])
  let cur = x1
  for (const [cx, width] of sorted) {
    const start = Math.max(cur, cx - width / 2)
    const end = Math.min(x2, cx + width / 2)
    if (start - cur >= .4) obstacles.push(block(cur, z - thickness / 2, start, z + thickness / 2, h, kind, color, blocksSight))
    if (end > start) doorways.push({ x: (start + end) / 2, z, w: end - start, d: thickness + .35, horizontal: true })
    cur = Math.max(cur, end)
  }
  if (x2 - cur >= .4) obstacles.push(block(cur, z - thickness / 2, x2, z + thickness / 2, h, kind, color, blocksSight))
}

/** Vertical wall along x from z1 to z2 with doorway gaps specified as [doorCenterZ, doorWidth]. */
function wallV(
  obstacles: RaidRect[], doorways: RaidDoorway[],
  x: number, z1: number, z2: number, doors: readonly [number, number][],
  color: string, thickness = .85, h = 2.05, kind = 'wall', blocksSight?: boolean,
) {
  const sorted = [...doors].sort((a, b) => a[0] - b[0])
  let cur = z1
  for (const [cz, width] of sorted) {
    const start = Math.max(cur, cz - width / 2)
    const end = Math.min(z2, cz + width / 2)
    if (start - cur >= .4) obstacles.push(block(x - thickness / 2, cur, x + thickness / 2, start, h, kind, color, blocksSight))
    if (end > start) doorways.push({ x, z: (start + end) / 2, w: thickness + .35, d: end - start, horizontal: false })
    cur = Math.max(cur, end)
  }
  if (z2 - cur >= .4) obstacles.push(block(x - thickness / 2, cur, x + thickness / 2, z2, h, kind, color, blocksSight))
}

function buildPowerPlant(): RaidMapLayout {
  const obstacles: RaidRect[] = []
  const doorways: RaidDoorway[] = []
  const wallColor = '#667882'
  const vaultColor = '#546672'

  const zones: RaidFloorZone[] = [
    zone('gate', '厂区西门检查站', 0, 14, 13, 34, 'asphalt', false, '#e4ad62'),
    zone('northRoad', '北侧输电通道', 12, 2, 35, 15, 'snow'),
    zone('coolingYard', '冷却塔北院', 13, 3, 34, 14.5, 'concrete', false, '#7f919b'),
    zone('substation', '东北变电配电区', 35, 3, 47, 15, 'metal', true, '#e4ad62'),
    zone('turbineHall', '主涡轮机大厅', 13, 15, 34, 33, 'concrete', true, '#73858c'),
    zone('controlVault', '高压主控室', 34, 15, 47, 33, 'tile', true, '#e4ad62'),
    zone('cargoDock', '南侧管廊货场', 12, 33, 35, 46, 'asphalt', false, '#b18653'),
    zone('southDepot', '东南储备站', 35, 33, 47, 45, 'concrete', true, '#5f7784'),
  ]

  // Non-square industrial silhouette: carved NW/SW outer boiler blocks & cliffs
  obstacles.push(
    block(0, 0, 11.5, 13.5, 3.1, 'ruin', '#4b5a64'),
    block(0, 34.5, 11.5, 48, 2.9, 'ruin', '#4b5a64'),
    block(44.5, 43.5, 48, 48, 2.4, 'ruin', '#53626c'),
  )

  // Central Turbine Hall enclosure with 4 tactical entryways (West main gate, North/South flank doors, East vault hall)
  wallV(obstacles, doorways, 13, 15, 33, [[24, 4.2]], wallColor)
  wallH(obstacles, doorways, 13, 34, 15, [[18.5, 3.2], [29.5, 3.2]], wallColor)
  wallH(obstacles, doorways, 13, 34, 33, [[19, 3.2], [29, 3.2]], wallColor)
  wallV(obstacles, doorways, 34, 15, 33, [[19.5, 3.0], [28.5, 3.0]], vaultColor)

  // NE Substation & SE Reserve partitions (with chain-link fence north divider so you can scout across!)
  wallV(obstacles, doorways, 35, 2, 15, [[8.5, 3.2]], '#5d707a', .45, 1.5, 'fence', false)
  wallH(obstacles, doorways, 34, 47, 15, [[40.5, 3.4]], vaultColor)
  wallH(obstacles, doorways, 34, 47, 33, [[40.5, 3.4]], wallColor)
  wallV(obstacles, doorways, 35, 33, 46, [[39.5, 3.2]], wallColor)

  // Interior machinery, cooling towers, pipelines, guard booth & tactical cover
  obstacles.push(
    // West checkpoint
    rect(7.5, 17.5, 2.2, 2.0, 2.1, 'booth', '#5e727c'),
    rect(8.5, 29.5, 2.6, .85, .95, 'barrier', '#8e989e'),
    rect(6.5, 20.5, .65, .65, 3.0, 'lamp', '#60737e'),
    // Cooling Tower North Yard
    rect(19, 7.5, 3.8, 3.8, 4.8, 'tower', '#7f919b'),
    rect(29, 7.5, 3.8, 3.8, 4.5, 'tower', '#7f919b'),
    rect(24, 11.2, 2.4, .85, .95, 'sandbag', '#9b8f79'),
    // Main Turbine Hall
    rect(20, 21.5, 4.6, 2.2, 1.85, 'generator', '#73858c'),
    rect(20, 27.0, 4.6, 2.2, 1.85, 'generator', '#73858c'),
    rect(27.5, 24.0, 1.1, 1.1, 2.2, 'pillar', '#6d7f88'),
    rect(29.5, 20.5, 2.4, .85, .95, 'barrier', '#8e989e'),
    rect(29.5, 28.0, 2.4, .85, .95, 'barrier', '#8e989e'),
    // High-Voltage Control Vault (leave x=46, z=24 completely clear!)
    rect(39.5, 24.0, 4.2, 1.8, 1.4, 'cabinet', '#5e7682'),
    rect(42.5, 18.5, 2.8, 1.1, 1.15, 'locker', '#697e88'),
    rect(42.5, 29.5, 2.8, 1.1, 1.15, 'locker', '#697e88'),
    // NE Substation
    rect(41.5, 7.5, 4.2, 2.1, 1.85, 'generator', '#6d828c'),
    // South Pipeline & Cargo Dock
    rect(17.5, 39.5, 1.2, 6.2, 1.15, 'pipe', '#b18653'),
    rect(25.5, 39.0, 4.8, 2.1, 1.5, 'container', '#5f7784'),
    rect(25.5, 43.8, 3.4, 1.4, 1.15, 'car', '#587484'),
    rect(31.5, 37.5, 2.2, 1.2, .95, 'crate'),
    // SE Reserve
    rect(40.5, 39.5, 3.8, 1.9, 1.35, 'container', '#70848e'),
  )

  return {
    locationId: 'powerPlant',
    worldSize: RAID_WORLD_SIZE,
    zones,
    doorways,
    obstacles,
    containers: [
      { x: 10.5, z: 19.5, kind: 'supply' },
      { x: 14.5, z: 5.5, kind: 'military' },
      { x: 32.5, z: 5.5, kind: 'supply' },
      { x: 44.5, z: 6.5, kind: 'military' },
      { x: 24.5, z: 24.0, kind: 'military' },
      { x: 44.5, z: 24.0, kind: 'safe', rare: true },
      { x: 14.5, z: 42.5, kind: 'supply' },
      { x: 31.5, z: 43.0, kind: 'medical' },
      { x: 44.5, z: 36.5, kind: 'safe', rare: true },
    ],
    barrels: [[16.5, 18.0], [31.5, 24.0], [21.5, 36.5], [38.0, 12.0]],
    spawns: [[17.5, 11.5], [24.0, 18.0], [29.0, 30.5], [38.0, 21.0], [42.0, 11.0], [22.0, 43.0], [38.5, 37.0], [45.0, 28.0]],
    reinforcements: [[45.5, 4.5], [45.5, 40.5], [15.0, 45.0], [15.0, 4.0], [46.0, 24.0]],
  }
}

function buildSupermarket(): RaidMapLayout {
  const obstacles: RaidRect[] = []
  const doorways: RaidDoorway[] = []
  const wallColor = '#788890'
  const innerWall = '#8c9aa0'

  const zones: RaidFloorZone[] = [
    zone('parking', '西侧停车场', 0, 10, 13, 38, 'asphalt', false, '#7fc6ae'),
    zone('lobby', '入口与收银大厅', 13, 8, 22, 40, 'tile', true, '#7fc6ae'),
    zone('aisles', '生鲜与日用货架区', 22, 8, 36, 31, 'tile', true, '#cfa864'),
    zone('pharmacy', '便民药柜区', 22, 31, 36, 42, 'tile', true, '#84d0b8'),
    zone('office', '店长办公室', 36, 5, 46, 16, 'wood', true, '#d4b48b'),
    zone('stockroom', '后仓与卸货通道', 36, 16, 47, 42, 'concrete', true, '#8a9ba3'),
  ]

  // Non-square retail building footprint: carved NW/SW parking corners & NE/SE roof blocks
  obstacles.push(
    block(0, 0, 12.5, 9.5, 2.6, 'ruin', '#55656e'),
    block(0, 38.5, 12.5, 48, 2.6, 'ruin', '#55656e'),
    block(12.5, 0, 35.5, 7.5, 2.8, 'ruin', '#607078'),
    block(12.5, 42.5, 48, 48, 2.8, 'ruin', '#607078'),
    block(35.5, 0, 48, 4.5, 2.5, 'ruin', '#5a6a72'),
  )

  // Storefront glass/wall entrance (West), Stockroom wall (East), Pharmacy divider (South), Manager Office (NE)
  wallV(obstacles, doorways, 13, 8, 40, [[16.5, 3.6], [24, 4.2], [32.5, 3.4]], wallColor)
  wallV(obstacles, doorways, 36, 8, 42, [[12, 3.0], [22, 3.4], [36, 3.4]], innerWall)
  wallH(obstacles, doorways, 22, 36, 31, [[25.5, 3.2], [32.5, 3.2]], innerWall)
  wallH(obstacles, doorways, 36, 47, 16, [[41.5, 3.2]], innerWall)

  // Parking lot vehicles, checkout lanes, supermarket shelving aisles, fridges, stockroom crates
  obstacles.push(
    // West parking lot
    rect(7.0, 15.0, 3.0, 1.55, 1.15, 'car', '#587484'),
    rect(7.2, 32.5, 3.0, 1.55, 1.15, 'car', '#7c6b66'),
    rect(9.0, 27.5, 2.2, .85, .95, 'barrier', '#8e989e'),
    rect(6.5, 20.5, .65, .65, 3.0, 'lamp', '#60737e'),
    // Checkout lobby
    rect(17.5, 13.5, 4.2, 1.25, .98, 'checkout', '#5c8482'),
    rect(17.5, 21.0, 4.2, 1.25, .98, 'checkout', '#5c8482'),
    rect(17.5, 29.0, 4.2, 1.25, .98, 'checkout', '#5c8482'),
    rect(17.5, 36.5, 3.6, 1.25, .98, 'checkout', '#5c8482'),
    // Supermarket Aisles (split north/south with wide central cross-aisle at z=19.5!)
    rect(24.8, 13.0, 1.2, 6.2, 1.55, 'shelf', '#749489'),
    rect(29.2, 13.0, 1.2, 6.2, 1.55, 'shelf', '#9c8a72'),
    rect(33.4, 13.0, 1.2, 6.2, 1.55, 'fridge', '#6ca4b5'),
    rect(24.8, 25.0, 1.2, 6.2, 1.55, 'shelf', '#9c8a72'),
    rect(29.2, 25.0, 1.2, 6.2, 1.55, 'shelf', '#749489'),
    rect(33.4, 25.0, 1.2, 6.2, 1.55, 'fridge', '#6ca4b5'),
    // Pharmacy Corner
    rect(28.5, 36.5, 4.6, 1.3, 1.25, 'cabinet', '#74949d'),
    rect(24.0, 39.5, 2.2, 1.1, .7, 'desk', '#8f7b5e'),
    // Manager's Office (NE)
    rect(41.5, 9.5, 2.6, 1.2, .72, 'desk', '#8f7b5e'),
    rect(44.5, 11.5, 1.4, 3.2, 1.35, 'locker', '#75858c'),
    // Rear Stockroom & Loading Bay (keep (46, 24) open!)
    rect(40.5, 21.0, 3.2, 1.6, 1.2, 'crate'),
    rect(40.5, 29.5, 3.8, 2.0, 1.45, 'container', '#5f7784'),
    rect(42.0, 37.0, 2.6, 1.4, 1.05, 'crate'),
  )

  return {
    locationId: 'supermarket',
    worldSize: RAID_WORLD_SIZE,
    zones,
    doorways,
    obstacles,
    containers: [
      { x: 10.5, z: 12.5, kind: 'supply' },
      { x: 15.5, z: 39.5, kind: 'supply' },
      { x: 27.0, z: 10.5, kind: 'supply' },
      { x: 31.2, z: 20.0, kind: 'military' },
      { x: 24.5, z: 34.0, kind: 'medical' },
      { x: 33.5, z: 39.5, kind: 'medical' },
      { x: 43.8, z: 6.8, kind: 'safe', rare: true },
      { x: 44.5, z: 26.5, kind: 'supply' },
      { x: 44.5, z: 39.8, kind: 'safe', rare: true },
    ],
    barrels: [[19.5, 25.0], [27.0, 19.5], [38.5, 25.5], [38.5, 34.0]],
    spawns: [[18.0, 10.5], [27.0, 15.0], [31.5, 26.5], [27.0, 39.5], [40.0, 13.0], [43.5, 24.0], [40.0, 33.0], [20.5, 33.0]],
    reinforcements: [[45.5, 19.0], [45.5, 34.0], [15.0, 10.0], [15.0, 38.0], [44.0, 14.0]],
  }
}

function buildResidential(): RaidMapLayout {
  const obstacles: RaidRect[] = []
  const doorways: RaidDoorway[] = []
  const northApt = '#8a817c'
  const southApt = '#79887e'
  const eastApt = '#73838b'

  const zones: RaidFloorZone[] = [
    zone('westStreet', '小区西门街口', 0, 13, 12, 35, 'asphalt', false, '#d4b48b'),
    zone('northUnit', '一号楼北户室', 12, 3, 33, 15, 'wood', true, '#8a817c'),
    zone('courtyard', '中庭小广场', 12, 15, 34, 33, 'snow', false, '#d4b48b'),
    zone('southUnit', '二号楼南户室', 12, 33, 33, 45, 'wood', true, '#79887e'),
    zone('caretaker', '物业值班与储藏室', 33, 4, 46, 15, 'tile', true, '#d4b48b'),
    zone('eastLobby', '东侧单元门厅', 34, 15, 47, 33, 'concrete', true, '#73838b'),
    zone('southAlley', '东南居民后巷', 33, 33, 46, 44, 'asphalt', false, '#8a7c73'),
  ]

  // Non-square residential block outline with surrounding snow-capped neighboring apartments
  obstacles.push(
    block(0, 0, 11.5, 12.5, 3.4, 'building', '#7f7873'),
    block(0, 35.5, 11.5, 48, 3.2, 'building', '#737f78'),
    block(45.5, 0, 48, 12, 2.8, 'ruin', '#6a747c'),
    block(44.5, 35, 48, 48, 3.0, 'building', '#81746c'),
  )

  // Enterable North Apartment Unit (split into West & East rooms with doorway between!)
  wallH(obstacles, doorways, 12, 33, 15, [[17, 3.2], [27.5, 3.2]], northApt)
  wallV(obstacles, doorways, 12, 3, 15, [[9, 3.0]], northApt)
  wallV(obstacles, doorways, 22.5, 3, 15, [[9, 3.2]], northApt)
  wallV(obstacles, doorways, 33, 3, 15, [[9, 3.2]], northApt)

  // Enterable South Apartment Unit (2 rooms + courtyard doors)
  wallH(obstacles, doorways, 12, 33, 33, [[17.5, 3.2], [28, 3.2]], southApt)
  wallV(obstacles, doorways, 12, 33, 45, [[39, 3.0]], southApt)
  wallV(obstacles, doorways, 23, 33, 45, [[39, 3.2]], southApt)
  wallV(obstacles, doorways, 33, 33, 45, [[39, 3.2]], southApt)

  // East Lobby & Caretaker Suite
  wallV(obstacles, doorways, 34, 15, 33, [[19.5, 3.2], [28.5, 3.2]], eastApt)
  wallH(obstacles, doorways, 33, 46, 15, [[39.5, 3.2]], eastApt)
  wallH(obstacles, doorways, 33, 45, 33, [[39.5, 3.2]], eastApt)

  // Furnished apartment rooms, courtyard parklets, parked cars & snow trees
  obstacles.push(
    // West entry street
    rect(7.5, 18.0, 3.0, 1.55, 1.15, 'car', '#738590'),
    rect(8.5, 30.5, 2.2, .85, .95, 'sandbag', '#9b8f79'),
    rect(6.5, 28.0, .65, .65, 3.0, 'lamp', '#60737e'),
    // North Apartment furniture
    rect(16.5, 6.2, 2.4, 1.2, .65, 'bed', '#8fb6bd'),
    rect(19.0, 11.5, 1.5, 1.0, .65, 'desk', '#8f7b5e'),
    rect(27.5, 6.2, 2.4, 1.2, .65, 'bed', '#9c8a72'),
    rect(29.5, 11.5, 2.4, 1.0, 1.2, 'cabinet', '#7b6852'),
    // Central Courtyard
    rect(22.5, 24.0, 3.4, 3.4, 2.2, 'gazebo', '#7e7060'),
    rect(17.5, 20.5, 2.5, 1.0, .65, 'bench', '#7b6852'),
    rect(28.0, 28.0, 2.5, 1.0, .65, 'bench', '#7b6852'),
    rect(17.5, 28.5, 1.05, 1.05, 2.4, 'tree', '#5d7367'),
    rect(28.5, 19.5, 1.05, 1.05, 2.4, 'tree', '#5d7367'),
    rect(22.5, 18.0, .65, .65, 3.0, 'lamp', '#60737e'),
    // South Apartment furniture
    rect(17.0, 41.5, 2.4, 1.2, .65, 'bed', '#8fb6bd'),
    rect(19.0, 36.5, 1.5, 1.0, .65, 'desk', '#8f7b5e'),
    rect(28.0, 41.5, 3.2, 1.1, 1.2, 'cabinet', '#7b6852'),
    // Caretaker & East Lobby (keep (46, 24) open!)
    rect(39.0, 8.5, 2.4, 1.1, .68, 'desk', '#8f7b5e'),
    rect(42.5, 11.0, 1.6, 2.6, 1.25, 'locker', '#75858c'),
    rect(40.0, 24.0, 2.6, 1.4, 1.0, 'crate'),
    rect(39.5, 29.0, 2.4, .85, .95, 'barrier', '#8e989e'),
    rect(39.0, 39.5, 3.0, 1.55, 1.15, 'car', '#667b85'),
  )

  return {
    locationId: 'residential',
    worldSize: RAID_WORLD_SIZE,
    zones,
    doorways,
    obstacles,
    containers: [
      { x: 10.5, z: 21.0, kind: 'supply' },
      { x: 14.5, z: 12.2, kind: 'supply' },
      { x: 30.8, z: 5.5, kind: 'medical' },
      { x: 22.5, z: 29.5, kind: 'supply' },
      { x: 14.5, z: 36.0, kind: 'supply' },
      { x: 30.5, z: 36.2, kind: 'military' },
      { x: 43.2, z: 6.2, kind: 'safe', rare: true },
      { x: 44.5, z: 21.0, kind: 'safe', rare: true },
      { x: 36.5, z: 42.5, kind: 'supply' },
    ],
    barrels: [[16.0, 24.0], [31.5, 23.5], [25.5, 12.0], [37.0, 36.0]],
    spawns: [[18.5, 18.0], [26.5, 9.0], [28.0, 24.5], [18.5, 39.5], [39.5, 19.0], [41.5, 36.5], [36.5, 11.5], [44.5, 27.5]],
    reinforcements: [[44.0, 12.0], [43.0, 42.0], [14.5, 4.5], [14.5, 43.5], [45.5, 24.0]],
  }
}

function buildHospital(): RaidMapLayout {
  const obstacles: RaidRect[] = []
  const doorways: RaidDoorway[] = []
  const wallColor = '#8ba5ae'
  const wingWall = '#78949e'

  const zones: RaidFloorZone[] = [
    zone('ambulance', '急诊救护通道', 0, 15, 12, 33, 'asphalt', false, '#8ed2d4'),
    zone('triage', '分诊大厅', 12, 13, 21, 35, 'tile', true, '#8ed2d4'),
    zone('northWard', '北翼住院病房', 16, 3, 36, 15, 'tile', true, '#94c5cf'),
    zone('corridor', '中央主走廊', 21, 15, 36, 33, 'tile', true, '#74b5bd'),
    zone('pharmacy', '南翼药房与化验室', 16, 33, 36, 45, 'tile', true, '#7cd8be'),
    zone('isolation', '东翼隔离手术区', 36, 11, 47, 37, 'tile', true, '#e68c82'),
  ]

  // Distinct H/Cross-shaped hospital campus silhouette!
  obstacles.push(
    block(0, 0, 15.5, 12.5, 2.7, 'ruin', '#5b6f78'),
    block(0, 35.5, 15.5, 48, 2.7, 'ruin', '#5b6f78'),
    block(36.5, 0, 48, 10.5, 2.8, 'ruin', '#5e737d'),
    block(36.5, 37.5, 48, 48, 2.8, 'ruin', '#5e737d'),
  )

  // Ambulance entrance wall -> Triage -> Central Corridor -> North Wards & South Pharmacy -> East Isolation Wing
  wallV(obstacles, doorways, 12, 13, 35, [[24, 4.2]], wallColor)
  wallV(obstacles, doorways, 21, 15, 33, [[19.5, 3.2], [28.5, 3.2]], wingWall)
  // North Inpatient Ward (3 partitioned rooms!)
  wallH(obstacles, doorways, 16, 36, 15, [[19.5, 3.0], [26, 3.0], [32.5, 3.0]], wallColor)
  wallV(obstacles, doorways, 22.8, 3, 15, [[8.5, 2.8]], wingWall)
  wallV(obstacles, doorways, 29.2, 3, 15, [[8.5, 2.8]], wingWall)
  // South Pharmacy & Lab (2 large clinical rooms!)
  wallH(obstacles, doorways, 16, 36, 33, [[20, 3.2], [31, 3.2]], wallColor)
  wallV(obstacles, doorways, 26, 33, 45, [[39, 3.0]], wingWall)
  // East Operating / Isolation Wing
  wallV(obstacles, doorways, 36, 11, 37, [[17.5, 3.0], [24, 3.6], [30.5, 3.0]], '#6c8791')
  wallH(obstacles, doorways, 36, 47, 20, [[41.5, 3.0]], wingWall)
  wallH(obstacles, doorways, 36, 47, 28, [[41.5, 3.0]], wingWall)

  // Beds, triage desk, quarantine sandbags, pharmacy cabinets, surgical tables
  obstacles.push(
    // West Ambulance Bay
    rect(7.5, 18.2, 3.2, 1.6, 1.25, 'car', '#d4e2e6'),
    rect(8.5, 29.5, 2.4, .85, .95, 'sandbag', '#9b8f79'),
    rect(6.0, 29.0, .65, .65, 3.0, 'lamp', '#60737e'),
    // Triage Hall
    rect(16.2, 24.0, 1.8, 4.4, 1.02, 'checkout', '#74949d'),
    rect(16.5, 16.0, 2.5, 1.0, .65, 'bench', '#7b6852'),
    rect(16.5, 32.0, 2.5, 1.0, .65, 'bench', '#7b6852'),
    // North Ward Beds
    rect(19.2, 6.2, 2.5, 1.15, .65, 'bed', '#8fb6bd'),
    rect(26.0, 6.2, 2.5, 1.15, .65, 'bed', '#8fb6bd'),
    rect(32.8, 6.2, 2.5, 1.15, .65, 'bed', '#8fb6bd'),
    // Central Corridor tactical pillars & quarantine cover
    rect(25.5, 20.5, 1.0, 1.0, 2.1, 'pillar', '#8ba5ae'),
    rect(31.5, 27.5, 1.0, 1.0, 2.1, 'pillar', '#8ba5ae'),
    rect(28.5, 24.0, 2.4, .85, .95, 'sandbag', '#9b8f79'),
    // South Pharmacy & Lab
    rect(20.5, 41.5, 4.4, 1.4, 1.35, 'cabinet', '#74949d'),
    rect(31.5, 37.5, 4.2, 1.35, 1.35, 'cabinet', '#74949d'),
    rect(31.5, 42.2, 2.6, 1.15, .68, 'desk', '#8fb6bd'),
    // East Operating / Isolation Wing (keep (46, 24) clear!)
    rect(41.5, 15.0, 2.6, 1.2, .72, 'bed', '#94c5cf'),
    rect(41.0, 24.0, 2.6, 1.2, .72, 'bed', '#94c5cf'),
    rect(41.5, 33.0, 3.8, 1.3, 1.35, 'cabinet', '#6f929c'),
  )

  return {
    locationId: 'hospital',
    worldSize: RAID_WORLD_SIZE,
    zones,
    doorways,
    obstacles,
    containers: [
      { x: 10.2, z: 20.2, kind: 'supply' },
      { x: 17.8, z: 10.8, kind: 'medical' },
      { x: 26.0, z: 11.2, kind: 'medical' },
      { x: 34.2, z: 5.5, kind: 'supply' },
      { x: 18.2, z: 36.8, kind: 'medical' },
      { x: 34.2, z: 43.2, kind: 'safe', rare: true },
      { x: 39.0, z: 13.0, kind: 'military' },
      { x: 44.8, z: 24.0, kind: 'safe', rare: true },
      { x: 44.5, z: 35.2, kind: 'medical' },
    ],
    barrels: [[19.0, 24.0], [28.5, 18.0], [28.5, 30.0], [38.5, 24.0]],
    spawns: [[18.0, 19.0], [25.5, 9.0], [28.0, 24.5], [22.0, 38.5], [33.0, 39.5], [39.0, 16.5], [43.5, 24.5], [39.5, 31.5]],
    reinforcements: [[45.5, 13.0], [45.5, 35.0], [18.0, 4.5], [18.0, 43.5], [46.0, 24.0]],
  }
}

function buildPark(): RaidMapLayout {
  const obstacles: RaidRect[] = []
  const doorways: RaidDoorway[] = []
  const hedgeColor = '#4a6658'

  const zones: RaidFloorZone[] = [
    zone('westGate', '公园西门步道', 0, 14, 13, 34, 'snow', false, '#a4c995'),
    zone('northTrail', '北林松径', 9, 3, 39, 14, 'snow', false, '#718a82'),
    zone('lake', '冰封湖面', 13, 14, 35, 34, 'ice', false, '#538396'),
    zone('island', '冰封湖心岛', 19, 19, 29, 29, 'wood', false, '#a4c995'),
    zone('bridgeW', '西侧木栈道', 12, 22, 20, 26, 'wood'),
    zone('bridgeN', '北侧木栈道', 22, 13, 26, 20, 'wood'),
    zone('bridgeS', '南侧木栈道', 22, 28, 26, 35, 'wood'),
    zone('bridgeE', '东侧木栈道', 28, 22, 36, 26, 'wood'),
    zone('southMeadow', '南岸休憩草坪', 9, 34, 39, 45, 'snow', false, '#718a82'),
    zone('eastPlaza', '东岸观景广场', 35, 13, 47, 35, 'concrete', false, '#a4c995'),
  ]

  // Organic chamfered park corners carved by frozen pine cliffs & rock ridges
  obstacles.push(
    block(0, 0, 9.5, 11.5, 2.8, 'cliff', '#4c6260'),
    block(0, 36.5, 9.5, 48, 2.8, 'cliff', '#4c6260'),
    block(39.5, 0, 48, 11.5, 2.8, 'cliff', '#4c6260'),
    block(39.5, 36.5, 48, 48, 2.8, 'cliff', '#4c6260'),
  )

  // Four frozen lake quadrants leaving 4 wide 3.6m boardwalk bridges connecting to the central island!
  obstacles.push(
    block(13.5, 14.5, 22.0, 22.0, .12, 'pond', '#538396', false),
    block(26.0, 14.5, 34.5, 22.0, .12, 'pond', '#538396', false),
    block(13.5, 26.0, 22.0, 33.5, .12, 'pond', '#538396', false),
    block(26.0, 26.0, 34.5, 33.5, .12, 'pond', '#538396', false),
  )

  // Park snow-hedges & low stone garden walls creating winding sightlines & flank trails
  wallV(obstacles, doorways, 12.5, 12, 36, [[17.5, 3.2], [24, 4.2], [30.5, 3.2]], hedgeColor, .8, 1.35, 'hedge')
  wallH(obstacles, doorways, 13, 35, 11.5, [[18, 3.4], [24, 3.8], [30.5, 3.4]], hedgeColor, .8, 1.35, 'hedge')
  wallH(obstacles, doorways, 13, 35, 36.5, [[18, 3.4], [24, 3.8], [30.5, 3.4]], hedgeColor, .8, 1.35, 'hedge')
  wallV(obstacles, doorways, 35.5, 13, 35, [[18, 3.2], [24, 4.2], [30, 3.2]], '#6d7e79', .75, 1.5, 'fence', false)

  // Iconic island gazebo, park benches, pine trees, sandbag outpost & street lamps
  obstacles.push(
    rect(24.0, 24.0, 3.4, 3.4, 2.2, 'gazebo', '#7e7060'),
    rect(7.5, 19.0, 2.4, .9, .9, 'sandbag', '#9b8f79'),
    rect(8.5, 29.0, 2.5, 1.0, .65, 'bench', '#7b6852'),
    rect(7.0, 21.5, .65, .65, 3.0, 'lamp', '#60737e'),
    // East Lookout Plaza (keep (46, 24) clear!)
    rect(41.0, 19.5, 2.5, 1.0, .65, 'bench', '#7b6852'),
    rect(41.0, 28.5, 2.5, 1.0, .65, 'bench', '#7b6852'),
    rect(42.5, 24.0, 2.2, 2.0, 2.1, 'booth', '#6c7c73'),
    rect(38.5, 20.5, .65, .65, 3.0, 'lamp', '#60737e'),
    // North & South Pine Forest trees
    ...[
      [13.5, 6.0], [20.5, 5.5], [27.5, 6.2], [34.5, 6.0], [16.0, 9.2], [32.0, 9.2],
      [13.5, 41.5], [20.5, 42.0], [27.5, 41.5], [34.5, 42.0], [16.5, 39.0], [31.5, 39.0],
      [39.5, 15.0], [39.5, 33.0],
    ].map(([x, z]) => rect(x!, z!, 1.1, 1.1, 2.6, 'tree', '#516c5f')),
  )

  return {
    locationId: 'park',
    worldSize: RAID_WORLD_SIZE,
    zones,
    doorways,
    obstacles,
    containers: [
      { x: 10.2, z: 16.0, kind: 'supply' },
      { x: 11.5, z: 8.5, kind: 'supply' },
      { x: 24.0, z: 4.5, kind: 'military' },
      { x: 37.2, z: 7.5, kind: 'supply' },
      { x: 24.0, z: 27.5, kind: 'safe', rare: true },
      { x: 11.5, z: 39.5, kind: 'medical' },
      { x: 24.0, z: 43.5, kind: 'supply' },
      { x: 37.0, z: 40.5, kind: 'supply' },
      { x: 45.2, z: 16.5, kind: 'safe', rare: true },
    ],
    barrels: [[17.5, 8.0], [30.5, 8.0], [17.5, 40.0], [38.5, 24.0]],
    spawns: [[17.0, 6.0], [24.0, 17.5], [32.5, 7.5], [20.5, 39.5], [33.5, 41.0], [39.0, 24.0], [44.0, 29.5], [24.0, 31.5]],
    reinforcements: [[37.5, 4.5], [37.5, 43.5], [45.5, 14.5], [45.5, 33.5], [11.5, 43.5]],
  }
}

function buildFireStation(): RaidMapLayout {
  const obstacles: RaidRect[] = []
  const doorways: RaidDoorway[] = []
  const stationWall = '#8e6664'
  const innerWall = '#786c6d'

  const zones: RaidFloorZone[] = [
    zone('apron', '消防车出警坪', 0, 13, 13, 35, 'asphalt', false, '#d89082'),
    zone('garage', '主车库大厅', 13, 14, 33, 34, 'concrete', true, '#d89082'),
    zone('armory', '北翼装备与调度室', 13, 3, 34, 14, 'tile', true, '#e0b949'),
    zone('barracks', '南翼营房宿舍', 13, 34, 34, 45, 'wood', true, '#948682'),
    zone('drillYard', '东侧训练场与水塔', 33, 10, 47, 38, 'asphalt', false, '#88979e'),
  ]

  // Non-square station lot with carved NW/SW/NE/SE perimeter embankments
  obstacles.push(
    block(0, 0, 12.5, 12.5, 2.7, 'ruin', '#5d5558'),
    block(0, 35.5, 12.5, 48, 2.7, 'ruin', '#5d5558'),
    block(34.5, 0, 48, 9.5, 2.6, 'ruin', '#635c5e'),
    block(34.5, 38.5, 48, 48, 2.6, 'ruin', '#635c5e'),
  )

  // Garage bay roll-up doors (West & East), North Armory wing, South Crew Barracks
  wallV(obstacles, doorways, 13, 14, 34, [[19.5, 4.0], [28.5, 4.0]], stationWall)
  wallV(obstacles, doorways, 33, 14, 34, [[19.5, 3.6], [28.5, 3.6]], stationWall)
  wallH(obstacles, doorways, 13, 34, 14, [[18, 3.2], [29, 3.2]], innerWall)
  wallV(obstacles, doorways, 24, 3, 14, [[8.5, 3.0]], innerWall)
  wallH(obstacles, doorways, 13, 34, 34, [[18.5, 3.2], [29, 3.2]], innerWall)
  wallV(obstacles, doorways, 23.5, 34, 45, [[39.5, 3.0]], innerWall)

  // Firetrucks, lockers, hose drying tower, bunks, training yard containers
  obstacles.push(
    // West Apron
    rect(8.0, 17.0, 2.6, .85, .95, 'barrier', '#8e989e'),
    rect(8.0, 31.0, 2.6, .85, .95, 'barrier', '#8e989e'),
    rect(6.5, 20.5, .65, .65, 3.0, 'lamp', '#60737e'),
    // Main Apparatus Garage Bay
    rect(22.5, 19.5, 5.2, 2.2, 1.58, 'firetruck', '#b2524c'),
    rect(22.5, 28.5, 5.2, 2.2, 1.58, 'firetruck', '#b2524c'),
    rect(17.0, 24.0, 1.0, 1.0, 2.2, 'pillar', '#7a6868'),
    rect(28.5, 24.0, 1.0, 1.0, 2.2, 'pillar', '#7a6868'),
    // North Equipment Room & Dispatch Vault
    rect(18.5, 7.0, 4.6, 1.2, 1.3, 'locker', '#75858c'),
    rect(29.0, 7.2, 2.8, 1.2, .72, 'desk', '#8f7b5e'),
    rect(31.8, 10.5, 1.5, 3.0, 1.3, 'locker', '#75858c'),
    // South Crew Barracks
    rect(17.5, 41.5, 2.5, 1.15, .65, 'bed', '#8fb6bd'),
    rect(20.5, 37.5, 1.5, 1.0, .65, 'desk', '#8f7b5e'),
    rect(28.5, 41.5, 2.5, 1.15, .65, 'bed', '#8fb6bd'),
    // East Drill Yard & Hose Drying Tower (keep (46, 24) clear!)
    rect(40.0, 16.5, 3.2, 3.2, 4.4, 'tower', '#88979e'),
    rect(39.5, 31.5, 4.2, 2.1, 1.45, 'container', '#7f6c64'),
    rect(38.0, 24.0, 2.4, .85, .95, 'sandbag', '#9b8f79'),
    rect(43.5, 29.0, 1.8, 2.2, 1.0, 'crate'),
  )

  return {
    locationId: 'fireStation',
    worldSize: RAID_WORLD_SIZE,
    zones,
    doorways,
    obstacles,
    containers: [
      { x: 10.5, z: 15.2, kind: 'supply' },
      { x: 15.0, z: 5.5, kind: 'military' },
      { x: 31.5, z: 5.2, kind: 'safe', rare: true },
      { x: 23.0, z: 24.0, kind: 'military' },
      { x: 15.0, z: 37.0, kind: 'medical' },
      { x: 31.5, z: 42.5, kind: 'supply' },
      { x: 44.5, z: 12.2, kind: 'military' },
      { x: 44.5, z: 24.0, kind: 'medical' },
      { x: 44.5, z: 35.8, kind: 'safe', rare: true },
    ],
    barrels: [[16.5, 17.5], [29.5, 30.5], [36.5, 19.5], [36.5, 28.5]],
    spawns: [[19.5, 24.0], [20.5, 10.5], [29.0, 10.5], [20.0, 39.0], [36.5, 14.0], [42.0, 24.0], [38.0, 35.5], [30.5, 38.0]],
    reinforcements: [[45.5, 11.5], [45.5, 36.5], [15.5, 4.5], [15.5, 43.5], [45.5, 24.0]],
  }
}

function buildSchool(): RaidMapLayout {
  const obstacles: RaidRect[] = []
  const doorways: RaidDoorway[] = []
  const schoolWall = '#8d8476'
  const classWall = '#9c9282'

  const zones: RaidFloorZone[] = [
    zone('gatePlaza', '校门广场', 0, 14, 12, 34, 'asphalt', false, '#c5b78a'),
    zone('classrooms', '北教学楼教室', 12, 3, 35, 16, 'wood', true, '#c5b78a'),
    zone('hallway', '教学楼长廊', 12, 16, 33, 31, 'tile', true, '#9ca3a8'),
    zone('southWing', '南侧医务室与食堂', 12, 31, 33, 45, 'tile', true, '#8cc8b8'),
    zone('principal', '校长办公室', 35, 4, 46, 15, 'wood', true, '#d4b48b'),
    zone('sportsCourt', '东侧篮球操场', 33, 15, 47, 42, 'court', false, '#88746a'),
  ]

  // Non-square campus outline with outer school perimeter blocks
  obstacles.push(
    block(0, 0, 11.5, 13.5, 2.7, 'ruin', '#686b70'),
    block(0, 34.5, 11.5, 48, 2.7, 'ruin', '#686b70'),
    block(33.5, 42.5, 48, 48, 2.4, 'ruin', '#686b70'),
    block(45.5, 0, 48, 12.5, 2.6, 'ruin', '#686b70'),
  )

  // Campus main entrance, 3 north classrooms, Principal Office, South Infirmary/Cafeteria, East Court fence
  wallV(obstacles, doorways, 12, 14, 34, [[24, 4.2]], schoolWall)
  wallH(obstacles, doorways, 12, 35, 16, [[16, 3.0], [23.5, 3.0], [31, 3.0]], classWall)
  wallV(obstacles, doorways, 19.5, 3, 16, [[9.5, 2.8]], classWall)
  wallV(obstacles, doorways, 27.5, 3, 16, [[9.5, 2.8]], classWall)
  wallV(obstacles, doorways, 35, 3, 16, [[9.5, 3.0]], classWall)
  wallH(obstacles, doorways, 35, 46, 15, [[40.5, 3.2]], schoolWall)
  wallH(obstacles, doorways, 12, 33, 31, [[17.5, 3.2], [27.5, 3.2]], classWall)
  wallV(obstacles, doorways, 22.5, 31, 45, [[38, 3.0]], classWall)
  // Chain-link yard fence separating academic hallway from outdoor basketball court (can see through!)
  wallV(obstacles, doorways, 33, 16, 42, [[20.5, 3.4], [28, 3.4], [36.5, 3.4]], '#6e7b82', .45, 1.5, 'fence', false)

  // Guard booth, classroom desks, hallway lockers, infirmary beds, basketball court & bleachers
  obstacles.push(
    // West Gate Plaza
    rect(7.2, 18.0, 2.2, 2.0, 2.1, 'booth', '#7c766b'),
    rect(8.5, 29.5, 2.4, .85, .95, 'barrier', '#8e989e'),
    rect(6.5, 27.5, .65, .65, 3.0, 'lamp', '#60737e'),
    // Classroom 1, 2, 3 Desks
    rect(15.2, 7.2, 1.4, 1.0, .65, 'desk', '#8f7b5e'),
    rect(15.2, 11.5, 1.4, 1.0, .65, 'desk', '#8f7b5e'),
    rect(23.5, 7.2, 1.4, 1.0, .65, 'desk', '#8f7b5e'),
    rect(23.5, 11.5, 1.4, 1.0, .65, 'desk', '#8f7b5e'),
    rect(31.2, 7.2, 1.4, 1.0, .65, 'desk', '#8f7b5e'),
    rect(31.2, 11.5, 1.4, 1.0, .65, 'desk', '#8f7b5e'),
    // Central Hallway Lockers & Pillars
    rect(18.5, 23.5, 3.6, 1.0, 1.25, 'locker', '#75858c'),
    rect(27.0, 23.5, 3.6, 1.0, 1.25, 'locker', '#75858c'),
    // Principal's Office (NE)
    rect(40.5, 8.8, 2.6, 1.2, .72, 'desk', '#8f7b5e'),
    rect(43.2, 11.5, 1.4, 2.8, 1.3, 'cabinet', '#7b6852'),
    // South Infirmary & Cafeteria
    rect(16.5, 39.5, 2.5, 1.15, .65, 'bed', '#8fb6bd'),
    rect(16.5, 43.0, 3.4, 1.1, 1.25, 'cabinet', '#74949d'),
    rect(27.5, 36.5, 3.4, 1.1, .68, 'bench', '#7b6852'),
    rect(27.5, 41.5, 3.4, 1.1, .68, 'bench', '#7b6852'),
    // East Basketball Court (low visual court marker offset so (46, 24) stays clear!)
    rect(40.0, 29.0, 6.2, 4.4, .08, 'court', '#7a6e67', false),
    rect(39.5, 20.0, 2.4, .85, .95, 'sandbag', '#9b8f79'),
    rect(44.5, 36.5, 2.4, 1.3, 1.0, 'crate'),
  )

  return {
    locationId: 'school',
    worldSize: RAID_WORLD_SIZE,
    zones,
    doorways,
    obstacles,
    containers: [
      { x: 10.2, z: 20.5, kind: 'supply' },
      { x: 14.5, z: 4.5, kind: 'supply' },
      { x: 23.5, z: 4.5, kind: 'supply' },
      { x: 32.8, z: 4.5, kind: 'military' },
      { x: 22.8, z: 23.5, kind: 'medical' },
      { x: 14.5, z: 34.5, kind: 'medical' },
      { x: 31.2, z: 43.2, kind: 'supply' },
      { x: 43.2, z: 6.2, kind: 'safe', rare: true },
      { x: 45.2, z: 39.5, kind: 'safe', rare: true },
    ],
    barrels: [[15.5, 20.5], [30.0, 27.0], [25.5, 34.0], [37.5, 24.0]],
    spawns: [[17.0, 19.0], [23.5, 9.5], [31.5, 9.5], [27.0, 27.5], [19.5, 36.5], [29.5, 39.0], [39.5, 11.5], [43.5, 24.0]],
    reinforcements: [[44.5, 18.0], [45.0, 34.0], [14.5, 13.5], [14.5, 43.5], [46.0, 24.0]],
  }
}

export function createRaidMapLayout(id: SurfaceLocationId): RaidMapLayout {
  if (id === 'powerPlant') return buildPowerPlant()
  if (id === 'supermarket') return buildSupermarket()
  if (id === 'residential') return buildResidential()
  if (id === 'hospital') return buildHospital()
  if (id === 'park') return buildPark()
  if (id === 'fireStation') return buildFireStation()
  return buildSchool()
}

export function raidZoneAt(zones: readonly RaidFloorZone[], x: number, z: number): RaidFloorZone | undefined {
  // Check more specific (smaller-area) zones first so bridges/islands/rooms take priority over enclosing backdrop zones.
  let best: RaidFloorZone | undefined
  let bestArea = Infinity
  for (let i = 0; i < zones.length; i++) {
    const zItem = zones[i]!
    if (Math.abs(x - zItem.x) <= zItem.w * .5 && Math.abs(z - zItem.z) <= zItem.d * .5) {
      const area = zItem.w * zItem.d
      if (area < bestArea) {
        bestArea = area
        best = zItem
      }
    }
  }
  return best
}
