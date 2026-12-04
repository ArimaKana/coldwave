import * as Model from './model'
import { GRID_DEPTH, GRID_WIDTH } from '../game/catalog'
import { worldRooms } from '../game/layout'
import { batchStaticMeshes } from './batch'
import { finishBuild } from './loading'
import { box, cylinder, material } from './models'
import {
  buildCivicUtility,
  buildHospital,
  buildNorthResidential,
  buildPark,
  buildPowerPlant,
  buildSchool,
  buildShoppingMall,
  buildSouthResidential,
  buildTownSquare,
} from './townDistricts'
import {
  createTownContext,
  type Footprint2D,
  meshBox,
  meshCylinder,
  snowCap,
  type TownPalette,
  vehicle,
} from './townPrimitives'

export const SURFACE_Y = 4.05
const ROAD_LINES = new Set([-1, 2])
const isVerticalRoad = (x: number) => ROAD_LINES.has(x)
const isHorizontalRoad = (z: number) => ROAD_LINES.has(z)

export const ROAD_BANDS = [
  { min: -12, max: -4 },
  { min: 12, max: 20 },
] as const

export interface CommunityLayoutReport {
  streetlights: { x: number; z: number }[]
  trafficLights: { x: number; z: number }[]
  crosswalks: { x: number; z: number }[]
  trees: { x: number; z: number; radius: number }[]
  buildings: Footprint2D[]
  vehicles: Model.Group[]
}

export interface CommunityController {
  update: (dt: number, time: number) => void
  report: CommunityLayoutReport
}

function seededRandom(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
}

export function soilMaterial() {
  if (typeof document === 'undefined') return new Model.Surface({ color: '#302824', roughness: 1 })
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')!
  const random = seededRandom(7319)
  context.fillStyle = '#302824'
  context.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 7800; i++) {
    const light = random() > .55
    context.fillStyle = light ? `rgba(139,112,87,${.025 + random() * .09})` : `rgba(4,7,9,${.04 + random() * .13})`
    const size = .4 + random() * 2.2
    context.fillRect(random() * 256, random() * 256, size, size * .65)
  }
  for (let i = 0; i < 24; i++) {
    context.strokeStyle = '#0f101133'
    context.lineWidth = .5 + random()
    context.beginPath()
    const x = random() * 256, y = random() * 256
    context.moveTo(x, y)
    context.lineTo(x + (random() - .5) * 30, y + random() * 18)
    context.stroke()
  }
  const texture = Model.canvasTexture(canvas)
  texture.repeatWrap = true
  texture.anisotropy = 4
  return new Model.Surface({ map: texture, bumpMap: texture, bumpScale: .045, roughness: 1, color: '#d2c6bb' })
}

/** Sidewalk-mounted streetlight whose pole sits firmly on the curb while the arm cantilevers toward the road. */
function streetlight(parent: Model.Node, x: number, z: number, p: TownPalette, rotY = 0) {
  const group = new Model.Group()
  group.position.set(x, SURFACE_Y + .08, z)
  group.rotation.y = rotY
  if (p.winter) group.rotation.z = .045
  const metal = p.gloss(p.winter ? '#434f5a' : '#4d585d', .42, .48, .15)
  meshCylinder(group, 0, .09, 0, .12, .15, .18, 8, metal)
  meshCylinder(group, 0, 1.65, 0, .045, .075, 3.25, 7, metal)
  meshBox(group, .38, 3.24, 0, .9, .07, .07, metal)
  meshBox(group, .76, 3.15, 0, .38, .12, .28, p.lamp)
  meshBox(group, .76, 3.24, 0, .46, .08, .36, metal)
  snowCap(group, .76, 3.28, 0, .44, .34, p, .08)
  parent.add(group)
}

/** Sidewalk-corner traffic signal pole cantilevered out over the approaching lane. */
function trafficLight(parent: Model.Node, x: number, z: number, p: TownPalette, rotY = 0) {
  const group = new Model.Group()
  group.position.set(x, SURFACE_Y + .08, z)
  group.rotation.y = rotY
  const pole = p.gloss(p.winter ? '#4a5763' : '#556166', .42, .45, .15)
  const housing = material('#262d33')
  meshCylinder(group, 0, 1.85, 0, .06, .085, 3.7, 6, pole)
  meshBox(group, .92, 3.52, 0, 1.85, .09, .09, pole)
  meshBox(group, 1.4, 3.38, 0, .78, .3, .22, housing)
  const lights = p.winter
    ? [material('#36414a'), material('#36414a'), material('#36414a')]
    : [p.glow('#ef544c', 1.1), material('#5a4e36'), p.glow('#4fe07d', 1.0)]
  meshBox(group, 1.17, 3.38, .12, .15, .15, .04, lights[0]!)
  meshBox(group, 1.4, 3.38, .12, .15, .15, .04, lights[1]!)
  meshBox(group, 1.63, 3.38, .12, .15, .15, .04, lights[2]!)
  snowCap(group, 1.4, 3.54, 0, .74, .2, p, .09)
  parent.add(group)
}

function busStop(parent: Model.Node, x: number, z: number, p: TownPalette, rotY = 0) {
  const group = new Model.Group()
  group.position.set(x, SURFACE_Y + .08, z)
  group.rotation.y = rotY
  const frame = p.gloss(p.winter ? '#4c5c6a' : '#3a7296', .4, .35, .2)
  const glass = p.gloss(p.winter ? '#394c5c' : '#85c3d6', .14, .2, .65)
  meshBox(group, 0, .95, -.38, 2.5, 1.65, .08, glass)
  for (const dx of [-1.2, 0, 1.2]) meshBox(group, dx, .95, -.38, .08, 1.82, .08, frame)
  meshBox(group, 0, 1.88, 0, 2.75, .12, 1.15, frame)
  meshBox(group, 0, .42, -.05, 1.9, .09, .34, p.arch('plaster', p.winter ? '#657380' : '#9c7852', .8, 0, .01))
  snowCap(group, 0, 1.94, 0, 2.65, 1.05, p, .16)
  parent.add(group)
}

/** Paint a crosswalk + right-hand approaching stop bar outside an intersection box. */
function crosswalkApproach(
  parent: Model.Node,
  x: number,
  z: number,
  acrossX: boolean,
  approachSign: 1 | -1,
  crosswalk: Model.Surface,
  report: CommunityLayoutReport,
) {
  // Stripes run along the road direction, evenly spaced across the road width.
  for (let i = -3; i <= 3; i++) {
    const offset = i * .94
    if (acrossX) {
      box(parent, '#e4e0d4', x + offset, SURFACE_Y + .068, z, .42, .025, 1.55, crosswalk)
    } else {
      box(parent, '#e4e0d4', x, SURFACE_Y + .068, z + offset, 1.55, .025, .42, crosswalk)
    }
  }
  // Solid white stop bar on the approaching right-hand lane just before the crosswalk.
  if (acrossX) {
    const stopZ = z + approachSign * 1.18
    const laneX = x + approachSign * 1.9
    box(parent, '#e4e0d4', laneX, SURFACE_Y + .068, stopZ, 3.25, .025, .24, crosswalk)
  } else {
    const stopX = x + approachSign * 1.18
    const laneZ = z - approachSign * 1.9
    box(parent, '#e4e0d4', stopX, SURFACE_Y + .068, laneZ, .24, .025, 3.25, crosswalk)
  }
  report.crosswalks.push({ x, z })
}

/** Smooth world-space snow-dune heightfield so winter roads have continuous drifted snowpack with zero pillow seams. */
function snowWaveHeight(wx: number, wz: number, vertical: boolean, horizontal: boolean) {
  const dx = Math.abs(wx - (wx < 4 ? -8 : 16))
  const dz = Math.abs(wz - (wz < 4 ? -8 : 16))
  const edge = vertical && horizontal ? Math.min(dx, dz) : (vertical ? dx : dz)
  const curb = Model.smoothstep(edge, 1.9, 4.0)
  const dune1 = Math.sin(wx * .24 + wz * .18) * .5 + .5
  const dune2 = Math.cos(wx * .41 - wz * .29 + Math.sin(wz * .15) * 1.3) * .5 + .5
  const ripple = Math.sin(wx * .82 + wz * .58) * .02
  return .035 + dune1 * .11 + dune2 * .095 + ripple + curb * (.22 + dune1 * .14)
}

function roadSnowBlanket(cx: number, cz: number, vertical: boolean, horizontal: boolean) {
  const segs = 8, size = 8.04
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (let iz = 0; iz <= segs; iz++) {
    const vz = iz / segs
    const lz = (vz - .5) * size
    const wz = cz + lz
    for (let ix = 0; ix <= segs; ix++) {
      const vx = ix / segs
      const lx = (vx - .5) * size
      const wx = cx + lx
      const y = SURFACE_Y + snowWaveHeight(wx, wz, vertical, horizontal)
      positions.push(wx, y, wz)
      uvs.push(wx * .16, wz * .16)
    }
  }
  const stride = segs + 1
  for (let iz = 0; iz < segs; iz++) for (let ix = 0; ix < segs; ix++) {
    const a = iz * stride + ix, b = a + 1, c = a + stride, d = c + 1
    indices.push(a, c, b, b, c, d)
  }
  const geo = new Model.Geometry()
  geo.setAttribute('position', Model.floats(positions, 3))
  geo.setAttribute('uv', Model.floats(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function roadCell(
  parent: Model.Node,
  x: number,
  z: number,
  paint: Model.Surface,
  crosswalk: Model.Surface,
  p: TownPalette,
  report: CommunityLayoutReport,
) {
  const cx = x * GRID_WIDTH, cz = z * GRID_DEPTH
  const vertical = isVerticalRoad(x), horizontal = isHorizontalRoad(z)
  meshBox(parent, cx, SURFACE_Y - .44, cz, 8.04, .76, 8.04, p.plinth)
  box(parent, '#454b50', cx, SURFACE_Y - .03, cz, 8.04, .16, 8.04, p.asphalt)

  if (p.winter) {
    const blanket = new Model.Mesh(roadSnowBlanket(cx, cz, vertical, horizontal), p.snow)
    blanket.receiveShadow = true
    parent.add(blanket)
  }

  if (vertical !== horizontal) {
    // Keep yellow center dashes clear of crosswalk approaches next to intersections.
    const nextToMin = vertical ? isHorizontalRoad(z - 1) : isVerticalRoad(x - 1)
    const nextToMax = vertical ? isHorizontalRoad(z + 1) : isVerticalRoad(x + 1)
    for (const offset of [-2.6, 0, 2.6]) {
      if (nextToMin && offset < -1) continue
      if (nextToMax && offset > 1) continue
      box(parent, '#d4bc74', cx + (vertical ? 0 : offset), SURFACE_Y + (p.winter ? .075 : .065), cz + (vertical ? offset : 0), vertical ? .14 : 1.45, .025, vertical ? 1.45 : .14, paint)
    }
  }

  if (vertical && horizontal) {
    // Place crosswalks cleanly on all four intersection approaches outside the junction box.
    crosswalkApproach(parent, cx, cz - 4.95, true, -1, crosswalk, report)
    crosswalkApproach(parent, cx, cz + 4.95, true, 1, crosswalk, report)
    crosswalkApproach(parent, cx - 4.95, cz, false, -1, crosswalk, report)
    crosswalkApproach(parent, cx + 4.95, cz, false, 1, crosswalk, report)

    // Traffic lights mounted firmly on opposite sidewalk corners outside road asphalt.
    const tl1 = { x: cx + 4.45, z: cz + 4.45 }
    const tl2 = { x: cx - 4.45, z: cz - 4.45 }
    trafficLight(parent, tl1.x, tl1.z, p, Math.PI)
    trafficLight(parent, tl2.x, tl2.z, p, 0)
    report.trafficLights.push(tl1, tl2)
  }

  if (!p.winter && (!vertical || !horizontal)) {
    if ((x * 3 + z * 5 + 30) % 7 === 0) {
      const cover = cylinder(parent, '#383e42', cx + 2.1, SURFACE_Y + .068, cz - 1.6, .42, .42, .05, 14)
      cover.material = p.gloss('#3d4549', .5, .4, .1)
    }
  }
}

interface TrafficLoop {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  radius: number
  ccw: boolean
}

/** Sample position and Y heading along a smooth rounded-rectangle right-hand-traffic loop. */
function sampleLoop(loop: TrafficLoop, progress: number) {
  const { minX, maxX, minZ, maxZ, radius: r, ccw } = loop
  const straightX = maxX - minX - 2 * r
  const straightZ = maxZ - minZ - 2 * r
  const arc = Math.PI * r / 2
  const total = 2 * straightX + 2 * straightZ + 4 * arc
  let s = ((progress % 1) + 1) % 1 * total

  const sampleCCW = (dist: number): { x: number; z: number; dx: number; dz: number } => {
    // 1. West edge going South (+Z)
    if (dist < straightZ) return { x: minX, z: minZ + r + dist, dx: 0, dz: 1 }
    dist -= straightZ
    // 2. SW arc turning +Z -> +X
    if (dist < arc) {
      const a = Math.PI - dist / r
      return { x: minX + r + Math.cos(a) * r, z: maxZ - r + Math.sin(a) * r, dx: Math.sin(a), dz: -Math.cos(a) }
    }
    dist -= arc
    // 3. South edge going East (+X)
    if (dist < straightX) return { x: minX + r + dist, z: maxZ, dx: 1, dz: 0 }
    dist -= straightX
    // 4. SE arc turning +X -> -Z
    if (dist < arc) {
      const a = Math.PI / 2 - dist / r
      return { x: maxX - r + Math.cos(a) * r, z: maxZ - r + Math.sin(a) * r, dx: Math.sin(a), dz: -Math.cos(a) }
    }
    dist -= arc
    // 5. East edge going North (-Z)
    if (dist < straightZ) return { x: maxX, z: maxZ - r - dist, dx: 0, dz: -1 }
    dist -= straightZ
    // 6. NE arc turning -Z -> -X
    if (dist < arc) {
      const a = -dist / r
      return { x: maxX - r + Math.cos(a) * r, z: minZ + r + Math.sin(a) * r, dx: Math.sin(a), dz: -Math.cos(a) }
    }
    dist -= arc
    // 7. North edge going West (-X)
    if (dist < straightX) return { x: maxX - r - dist, z: minZ, dx: -1, dz: 0 }
    dist -= straightX
    // 8. NW arc turning -X -> +Z
    const a = -Math.PI / 2 - dist / r
    return { x: minX + r + Math.cos(a) * r, z: minZ + r + Math.sin(a) * r, dx: Math.sin(a), dz: -Math.cos(a) }
  }

  const p = ccw ? sampleCCW(s) : sampleCCW(total - s)
  const dx = ccw ? p.dx : -p.dx
  const dz = ccw ? p.dz : -p.dz
  return { x: p.x, z: p.z, rotY: Math.atan2(dx, dz) }
}

export function* buildCommunitySteps(root: Model.Group, winter: boolean): Generator<void, CommunityController> {
  root.name = 'surface-community'
  const ctx = createTownContext(winter)
  const palette = ctx.palette
  const staticRoot = new Model.Group()
  staticRoot.name = 'surface-static'
  const dynamicRoot = new Model.Group()
  dynamicRoot.name = 'surface-dynamic'
  root.add(staticRoot, dynamicRoot)

  const paint = material(winter ? '#aabfd0' : '#deb962')
  const crosswalk = material(winter ? '#b5c9d9' : '#ece8dc')
  const report: CommunityLayoutReport = {
    streetlights: [],
    trafficLights: [],
    crosswalks: [],
    trees: ctx.treePositions,
    buildings: ctx.buildingFootprints,
    vehicles: [],
  }

  const roadCells = worldRooms().filter(room => isVerticalRoad(room.x) || isHorizontalRoad(room.z))
  for (let i = 0; i < roadCells.length; i++) {
    const room = roadCells[i]!
    const cx = room.x * GRID_WIDTH, cz = room.z * GRID_DEPTH
    roadCell(staticRoot, room.x, room.z, paint, crosswalk, palette, report)
    const intersection = isVerticalRoad(room.x) && isHorizontalRoad(room.z)
    if (!intersection && (room.x + room.z) % 2 === 0) {
      const vertical = isVerticalRoad(room.x)
      // Mount streetlight poles cleanly ON the sidewalk (4.42u from road center, outside the +-4u asphalt).
      const lx = vertical ? cx + 4.42 : cx
      const lz = vertical ? cz : cz + 4.42
      streetlight(staticRoot, lx, lz, palette, vertical ? Math.PI : Math.PI / 2)
      report.streetlights.push({ x: lx, z: lz })
    }
    if ((i + 1) % 8 === 0) yield
  }

  // Sidewalk-mounted county bus stops clear of trees and entrances.
  busStop(staticRoot, 6.2, -3.2, palette, 0)
  busStop(staticRoot, 20.85, 5.4, palette, -Math.PI / 2)
  yield

  const districts = [
    buildPowerPlant,
    buildNorthResidential,
    buildHospital,
    buildPark,
    buildTownSquare,
    buildShoppingMall,
    buildSouthResidential,
    buildSchool,
    buildCivicUtility,
  ]
  for (const build of districts) {
    build(staticRoot, SURFACE_Y, ctx)
    yield
  }

  // Two non-intersecting right-hand-traffic loops around the central county avenues.
  const outerLoop: TrafficLoop = { minX: -9.9, maxX: 17.9, minZ: -9.9, maxZ: 17.9, radius: 2.0, ccw: true }
  const innerLoop: TrafficLoop = { minX: -6.1, maxX: 14.1, minZ: -6.1, maxZ: 14.1, radius: 1.6, ccw: false }

  const movers: { node: Model.Group; loop: TrafficLoop; phase: number; speed: number }[] = []
  const specs: { loop: TrafficLoop; kind: 'bus' | 'sedan'; variant: number; phase: number; speed: number }[] = [
    { loop: outerLoop, kind: 'bus', variant: 0, phase: .72, speed: .036 },
    { loop: outerLoop, kind: 'sedan', variant: 0, phase: .06, speed: .036 },
    { loop: outerLoop, kind: 'sedan', variant: 2, phase: .39, speed: .036 },
    { loop: innerLoop, kind: 'sedan', variant: 1, phase: .14, speed: .046 },
    { loop: innerLoop, kind: 'sedan', variant: 3, phase: .48, speed: .046 },
    { loop: innerLoop, kind: 'sedan', variant: 4, phase: .81, speed: .046 },
  ]
  for (const spec of specs) {
    const pose = sampleLoop(spec.loop, spec.phase)
    const node = vehicle(dynamicRoot, pose.x, SURFACE_Y + (winter ? .14 : .06), pose.z, palette, spec.kind, spec.variant, pose.rotY)
    report.vehicles.push(node)
    movers.push({ node, loop: spec.loop, phase: spec.phase, speed: spec.speed })
  }

  batchStaticMeshes(staticRoot)

  const update = (dt: number, time: number) => {
    // Gentle wind sway on all broadleaf / frost-covered trees.
    for (let i = 0; i < ctx.trees.length; i++) {
      const tree = ctx.trees[i]!
      tree.rotation.z = Math.sin(time * (winter ? 2.6 : 1.15) + i * 1.7) * (winter ? .024 : .007)
      const crown = tree.children.find(c => c.userData.crown)
      if (crown) crown.rotation.z = Math.sin(time * 1.45 + i) * .01
    }
    if (winter) return
    // Smooth right-hand-traffic cruising vehicles on the county avenues before coldwave.
    for (const car of movers) {
      car.phase = (car.phase + dt * car.speed) % 1
      const pose = sampleLoop(car.loop, car.phase)
      car.node.position.set(pose.x, SURFACE_Y + .06, pose.z)
      car.node.rotation.y = pose.rotY
    }
    // Gentle rising & drifting motion on power plant steam plumes.
    for (const puff of ctx.steamPuffs) {
      const wave = Math.sin(time * 1.1 + puff.phase)
      puff.node.position.y = puff.baseY + wave * .18
      puff.node.position.x = puff.baseX + Math.cos(time * .8 + puff.phase) * .12
    }
  }

  root.userData.communityController = { update, report } satisfies CommunityController
  return { update, report }
}

export function createCommunity(winter: boolean) {
  const root = new Model.Group()
  finishBuild(buildCommunitySteps(root, winter))
  return root
}
