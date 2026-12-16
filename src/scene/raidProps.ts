import type { RaidRect } from '../game/raid'
import type { SurfaceLocationId } from '../game/extraction'
import type { RaidPalette } from './raidModels'
import * as Model from './model'

// The whole map is flattened by material. Reuse the same low-poly templates
// for small trim, reserving bevels and custom profiles for the silhouette.
const cube = Model.box()
const tube = Model.cylinder(1, 1, 1, 12)
const up = new Model.Vector3(0, 1, 0)
const sides = [-1, 1] as const
type Point = [number, number, number]

export function propParts(root: Model.Group) {
  function part(g: Model.Geometry, m: Model.Surface, x: number, y: number, z: number) {
    const node = new Model.Mesh(g, m)
    node.position.set(x, y, z)
    node.castShadow = node.receiveShadow = !(m instanceof Model.Unlit)
    root.add(node)
    return node
  }
  function box(m: Model.Surface, x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0) {
    if (bevel) return part(Model.bevelBox(w, h, d, 1, bevel), m, x, y, z)
    const node = part(cube, m, x, y, z)
    node.scale.set(w, h, d)
    return node
  }
  function drum(m: Model.Surface, x: number, y: number, z: number, radius: number, height: number) {
    const node = part(tube, m, x, y, z)
    node.scale.set(radius, height, radius)
    return node
  }
  function rail(m: Model.Surface, a: Point, b: Point, radius: number) {
    const delta = new Model.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const node = drum(m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, radius, delta.length())
    node.useQuaternion = true
    Model.rotateBetween(up, delta.normalize(), node.orientation)
  }
  function cross(m: Model.Surface, x: number, y: number, z: number, size: number) {
    box(m, x, y, z, size, .025, size * .32)
    box(m, x, y, z, size * .32, .026, size)
  }
  function pad(m: Model.Surface, x: number, y: number, z: number, w: number, d: number) {
    part(Model.plane(w, d), m, x, y, z).rotation.x = -Math.PI / 2
  }
  return { part, box, drum, rail, cross, pad }
}

type Parts = ReturnType<typeof propParts>

// Contoured windshield, recessed wheel hubs, roof rack, bonnet seams and
// light clusters read best from the two camera-facing sides.
function vehicle(k: Parts, p: RaidPalette, w: number, d: number, truck: boolean, ambulance: boolean, color?: string) {
  const { box, drum, rail, cross } = k
  const paint = truck ? p.crimson : ambulance ? p.mint : p.surface(color ?? '#63849b', .42, .16)
  const glass = p.surface('#387893', .16, .27)
  const reflector = p.glow('#ffc157')
  const tire = truck ? .36 : .285
  const z = d * .44
  box(p.rubber, 0, tire, 0, w * .89, .21, d * .75, .06)
  box(paint, 0, tire + .22, 0, w * .98, truck ? .65 : .48, d * .92, .11)
  for (const s of sides) {
    const side = s * z
    box(p.darkMetal, 0, tire * .87, side, w * .9, .105, .09)
    box(truck ? p.mint : ambulance ? p.crimson : p.metal, 0, tire + .23, s * d * .464, w * .93, truck || ambulance ? .15 : .046, .035)
    for (const x of (truck ? [-.33, -.17, .31] : [-.31, .31])) {
      const u = x * w
      drum(p.rubber, u, tire, side, tire, .2).rotation.x = Math.PI / 2
      drum(p.metal, u, tire, side + s * .103, tire * .72, .035).rotation.x = Math.PI / 2
      drum(p.darkMetal, u, tire, side + s * .13, tire * .52, .04).rotation.x = Math.PI / 2
      drum(p.mint, u, tire, side + s * .16, tire * .23, .025).rotation.x = Math.PI / 2
      box(p.darkMetal, u, tire * 2, s * d * .46, tire * 2.08, .082, .12, .035)
    }
    box(p.darkMetal, w * .484 * s, tire + .035, 0, .12, .17, d * .88, .043)
    for (const sign of sides) {
      box(p.rubber, w * .492 * s, tire + .264, sign * d * .305, .085, .195, .38, .035)
      box(s > 0 ? p.glow('#fff1bf') : p.glow('#ff4631'), w * .499 * s, tire + .27, sign * d * .305, .071, .135, .285)
    }
  }
  box(p.rubber, w * .492, tire + .24, 0, .08, .29, d * .34)
  for (let i = -1; i <= 1; i++) box(p.metal, w * .508, tire + .24 + i * .08, 0, .04, .025, d * .32)

  const start = truck ? .74 : .69, cabH = truck ? .91 : ambulance ? .61 : .48
  const cabX = (truck ? .30 : ambulance ? -.04 : -.057) * w
  const span = (truck ? .365 : ambulance ? .73 : .635) * w
  const roof = start + cabH
  const rake = truck ? .13 : .34
  const windshield = box(glass, cabX, start + cabH / 2, 0, span, cabH, z * 1.94, .057)
  const shape = windshield.geometry
  const pos = shape.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / cabH + .5
    pos.setX(i, pos.getX(i) * (1 - t * 2 * rake / span))
    pos.setZ(i, pos.getZ(i) * (1 - .13 * t))
  }
  shape.computeVertexNormals()
  box(paint, cabX, roof, 0, span - rake * 1.6, .098, z * 1.76, .044)
  for (const s of sides) {
    const edge = cabX + s * span / 2
    for (const f of sides) {
      rail(paint, [edge, start, z * f * .94], [edge - s * rake, roof, z * f * .83], .051)
    }
    rail(paint, [cabX, start, z * s], [cabX, roof, z * .86 * s], .044)
    box(paint, cabX + span * .42, start + .06, s * z, .18, .12, .26, .044)
    if (!truck) {
      box(p.rubber, cabX + s * .31, .65, z * 1.066, .19, .05, .033)
      rail(p.metal, [cabX - span * .24, roof + .11, s * z * .6], [cabX + span * .24, roof + .11, s * z * .6], .031)
      for (const a of sides) box(p.rubber, cabX + a * span * .21, roof + .067, s * z * .6, .1, .09, .08)
    }
  }
  if (truck || ambulance) {
    box(p.rubber, cabX + .18, roof + .125, 0, .26, .13, 1.04)
    for (const s of sides) box(p.glow(s > 0 ? '#ff4839' : '#47b9ff'), cabX + .18, roof + .195, .33 * s, .22, .118, .36, .04)
  }
  if (!truck) {
    box(p.snow, cabX - .21, roof + .055, 0, span * .39, .072, z * 1.18, .03)
    box(paint, w * .375, .757, 0, w * .194, .077, d * .68, .03)
    if (ambulance) cross(p.crimson, cabX - .32, roof + .102, 0, .72)
    else for (let i = -2; i <= 2; i++) box(p.darkMetal, w * .302, .803, .1 * i, .105, .022, .055)
    return
  }

  // Compartment shutters, end hose reel and a telescoping roof ladder.
  box(p.red, -.97, 1.18, 0, 3.07, 1, d * .93, .085)
  for (let i = 0; i < 3; i++) {
    const x = -1.94 + .965 * i
    box(p.darkMetal, x, 1.16, z * 1.058, .865, .79, .056)
    for (let j = 0; j < 6; j++) box(p.metal, x, .86 + .116 * j, z * 1.09, .77, .091, .05)
    box(reflector, x, .9, z * 1.13, .34, .05, .05)
  }
  box(p.rubber, -.97, 1.68, 0, 2.88, .1, 1.82)
  drum(p.red, -1.82, 1.83, -.52, .41, .24)
  for (let j = 1; j <= 3; j++) k.part(Model.torus(j * .105, .045, 5, 20), p.sand, -1.82, 1.975, -.52).rotation.x = Math.PI / 2
  for (const s of sides) {
    box(p.metal, -.96, 1.84, .38 + .36 * s, 2.85, .17, .086)
    box(p.mint, -.86, 1.955, .38 + .29 * s, 2.78, .066, .068)
    box(reflector, -.97 + s * 1.36, 1.66, z, .22, .104, .13)
  }
  for (let i = 0; i < 10; i++) box(p.mint, -2.07 + .26 * i, 1.93, .38, .068, .061, .65)
  for (let i = 0; i < 3; i++) box(i === 1 ? p.crimson : p.hazard, -.94 + .39 * i, 1.83, -.51, .34, .2, .57, .048)
}

function generator(k: Parts, p: RaidPalette, w: number, d: number) {
  const { box, drum, rail } = k
  const orange = p.surface('#ed803e', .36, .19)
  const heat = p.glow('#ffb048')
  box(p.darkMetal, 0, .24, 0, w, .43, d, .09)
  box(p.surface('#417389', .48, .19), 0, .84, 0, w * .97, .94, d * .92, .095)
  const z = d * .48
  for (let i = 0; i < 3; i++) {
    const x = -1.63 + i * .98
    box(p.rubber, x, .91, z, .88, .81, .15)
    for (let j = 0; j < 6; j++) box(j < 2 ? heat : p.metal, x, .61 + j * .115, z + .09, .74, .056, .052)
    box(p.darkMetal, x, 1.34, 0, .79, .16, 1.69)
    drum(p.rubber, x, 1.44, -.47, .324, .12)
    drum(heat, x, 1.538, -.47, .28, .11)
    for (let j = 0; j < 5; j++) drum(orange, x, 1.58 + j * .104, -.47, .372, .066)
    drum(p.metal, x, 2.075, -.47, .29, .11)
    drum(heat, x, 2.145, -.47, .15, .046)
    rail(p.brass, [x, 1.89, -.38], [x, 1.89, .57], .1)
    rail(p.brass, [x, 1.89, .57], [x, 1.33, .57], .1)
    drum(p.darkMetal, x, 1.56, .57, .157, .13)
  }
  const x = w / 2 - .62
  box(orange, x, 1.08, 0, 1.04, 1.73, d * .96, .14)
  for (const side of sides) {
    drum(p.darkMetal, x, 1.93, side * .45, .404, .135)
    drum(p.glow('#82eeff'), x, 2.008, side * .45, .32, .035)
    for (let j = 0; j < 4; j++) box(p.darkMetal, x, 2.038, side * .45, .7, .038, .085).rotation.y = j * .7854
    drum(p.metal, x, 2.09, side * .45, .109, .095)
  }
  box(p.darkMetal, x, 1.2, z + .067, .84, .92, .13)
  box(p.glow('#6cfbea'), x, 1.38, z + .15, .64, .28, .08)
  for (let i = 0; i < 3; i++) box(i ? p.hazard : p.red, x + i * .207 - .2, .94, z + .16, .15, .13, .089)
  for (let i = 0; i < 7; i++) box(i % 2 ? p.rubber : p.hazard, w / 2 - .24, .24, .255 * i - .77, .62, .18, .208).rotation.x = .32
}

export function createRaidProp(o: RaidRect, p: RaidPalette, index: number, location: SurfaceLocationId) {
  const root = new Model.Group()
  const k = propParts(root)
  // Long axis runs along local X. Keep the side with the displays towards
  // the camera for both north-south and east-west fixtures.
  if (o.d > o.w) root.rotation.y = Math.PI / 2
  const w = Math.max(o.w, o.d), d = Math.min(o.w, o.d)
  switch (o.kind) {
    case 'firetruck': case 'car':
      vehicle(k, p, w, d, o.kind === 'firetruck', location === 'hospital', o.color)
      break
    case 'generator':
      generator(k, p, w, d)
      break
    case 'barrier': case 'pillar':
      roadwork(k, p, w, d, o.h, o.kind === 'pillar')
      break
    case 'crate': case 'container':
      cargo(k, p, w, d, o.h, o.kind === 'container')
      break
    case 'shelf': case 'fridge':
      aisle(k, p, w, d, o.h, index, o.kind === 'fridge')
      break
    case 'checkout':
      counter(k, p, w, d, o.h, location === 'hospital')
      break
    case 'bed': case 'cabinet': case 'locker': case 'desk': case 'bench':
      furnishings(k, p, w, d, o.h, o.kind, index, location === 'hospital')
      break
    default:
      return null
  }
  // Loose debris stays below ankle height and out of the centre of the aisle.
  if (['shelf', 'fridge', 'checkout', 'crate', 'desk', 'locker', 'bed'].includes(o.kind)) {
    const x = w * .31 * (index % 2 ? 1 : -1), z = d * .5 + .32
    const a = Math.sin(index * 5)
    k.box(p.sand, x, .014, z, .248, .018, .374).rotation.y = a
    k.box(p.cloth, x + .159, .028, z - .09, .262, .022, .34).rotation.y = -.52 * a
    if (o.kind === 'shelf' || o.kind === 'checkout') {
      k.drum(p.crimson, x - .47, .085, z + .206, .083, .244).rotation.set(1.58, 0, .4)
      k.drum(p.metal, x - .47, .085, z + .332, .079, .025).rotation.x = 1.58
    }
  }
  return root
}

function counter(k: Parts, p: RaidPalette, w: number, d: number, h: number, clinic: boolean) {
  const { box, drum, cross } = k
  const teal = p.surface('#4c9fa3', .44)
  const led = p.glow('#70f6ec')
  const z = d / 2
  box(p.darkMetal, 0, h * .5, 0, w * .98, h, d * .95, .07)
  for (let i = 0; i < 4; i++) {
    const x = w * ((i + .5) / 4 - .5)
    box(teal, x, h * .53, z - .04, w / 4 - .06, h * .69, .1, .03)
    box(p.darkMetal, x, h * .64, z + .03, .4, .055, .04)
  }
  box(led, 0, .14, z, w * .92, .045, .05)
  box(p.mint, 0, h - .015, 0, w, .14, d, .047)
  const x = w * .31
  box(p.metal, x, h + .12, -.07, .84, .18, .78, .043)
  box(p.rubber, x, h + .218, .1, .61, .04, .35)
  for (let i = 0; i < 3; i++) box(p.sand, x - .04, h + .24, -.006 + i * .078, .45, .022, .043)
  box(p.rubber, x, h + .515, -.21, .83, .57, .15, .045).rotation.x = -.25
  box(led, x, h + .53, -.126, .7, .388, .03).rotation.x = -.25
  for (let i = 0; i < 3; i++) box(teal, x - .078, h + .45 + .09 * i, -.07 - i * .022, i ? .34 : .46, .041, .024)
  if (clinic) {
    box(teal, -w * .18, h + .12, 0, w * .41, .14, .88, .043)
    cross(p.mint, -w * .18, h + .2, 0, .69)
    for (let i = 0; i < 4; i++) box(i % 2 ? p.red : p.mint, -w * .36 + .22 * i, h + .31, -.52, .17, .47, .29)
  } else {
    box(p.rubber, -w * .15, h + .066, 0, w * .56, .065, d * .78)
    for (let i = 0; i < 6; i++) box(p.metal, -w * .397 + i * .065, h + .111, 0, .049, .025, d * .7)
    box(p.red, -w * .13, h + .23, 0, .79, .28, .56, .044)
    box(p.crimson, -w * .13, h + .38, 0, .84, .065, .61)
    for (let i = 0; i < 5; i++) {
      const u = -w * .13 - .27 + .135 * i
      box(p.rubber, u, h + .24, .284, .07, .13, .016)
      drum(i % 2 ? p.mint : p.hazard, u, h + .443, -.094 + i % 2 * .19, .09, .22 + i % 3 * .08)
    }
    box(p.sand, .26, h + .169, .08, .36, .145, .45).rotation.y = -.21
    box(p.darkMetal, -w * .38, h + .58, -.47, .082, 1.17, .08)
    box(teal, -w * .38, h + 1.12, -.47, .86, .59, .14, .056)
    for (let i = -1; i <= 1; i++) box(led, -w * .38 + .17 * i, h + 1.12, -.388, .09, .33, .02).rotation.z = -.31
  }
}

function aisle(k: Parts, p: RaidPalette, w: number, d: number, h: number, index: number, cold: boolean) {
  const { box, drum } = k
  const z = d / 2
  const trim = cold ? p.glow('#87f4ff') : p.glow('#ffb454')
  const colors = [p.crimson, p.hazard, p.mint, p.surface('#4ca58e'), p.surface('#4489c5')]
  box(p.darkMetal, 0, h * .47, -.28, w, h * .94, .54)
  for (const side of sides) {
    box(p.metal, side * (w / 2 - .05), h * .51, 0, .105, h, d)
    box(trim, side * w * .5, h * .71, 0, .035, .075, d * .86)
  }
  for (let i = 0; i < 4; i++) {
    const x = w * ((i + .5) / 4 - .5)
    const top = h - .02
    if (cold) {
      box(p.darkMetal, x, top, 0, w / 4, .16, d)
      box(p.glass, x, top + .082, 0, w / 4 - .09, .05, d * .84)
      for (const s of sides) box(p.mint, x + s * .32, top + .118, 0, .057, .02, .88).rotation.y = -.45
      box(trim, x, top, z, w / 4 - .09, .075, .072)
      box(p.darkMetal, x + .61, h * .52, z, .082, h * .84, .13)
    } else {
      box(colors[(index + i) % colors.length], x, h - .12, -.23, 1.27, .255, .58, .03)
      for (const s of sides) box(p.sand, x + .31 * s, h + .013, -.23, .075, .023, .58)
    }
  }
  for (let level = 0; level < 3; level++) {
    const y = .16 + level * .47
    box(p.metal, 0, y, 0, w, .075, d)
    box(level === 2 ? trim : p.rubber, 0, y, z, w - .08, .075, .052)
    // Group tins, cartons and tall bottles. Leave bays empty where goods have been taken.
    for (let i = 0; i < 16; i++) {
      if ((i + index + level * 3) % 7 < 2) continue
      const x = w * ((i + .5) / 16 - .5)
      const type = Math.floor((i + level) / 3) + level * 2 + index
      const mat = colors[type % colors.length]
      const height = .265 + (type % 3) * .054
      const base = y + .045
      if (type % 3 === 0) {
        drum(mat, x, base + .137, .32, .12, .274)
        drum(p.mint, x, base + .296, .32, .055, .06)
        drum(p.red, x, base + .33, .32, .057, .046)
      } else {
        box(mat, x, base + height / 2, .3, .301, height, .406)
        box(type % 2 ? p.mint : p.hazard, x, base + .143, .51, .23, .08, .02)
        if (level === 2) box(p.cloth, x, base + height, .3, .066, .022, .41)
      }
      if (level !== 2 && i % 3 === 0) box(p.cloth, x, y, z + .036, .205, .064, .022)
    }
  }
}

function furnishings(k: Parts, p: RaidPalette, w: number, d: number, h: number, kind: string, index: number, clinic: boolean) {
  const { box, drum, rail, cross } = k
  const z = d * .5
  const enamel = p.surface('#6195a5', .56, .08)
  const teal = p.glow('#66efe2')
  if (kind === 'locker' || kind === 'cabinet') {
    const count = Math.max(2, Math.round(w / .84))
    box(p.darkMetal, 0, h / 2, -.05, w, h, d - .1, .048)
    for (let i = 0; i < count; i++) {
      const x = (i + .5) * w / count - w / 2
      const mat = (i + index) % 4 ? enamel : p.red
      box(mat, x, h * .53, z - .051, w / count - .045, h * .89, .12, .026)
      for (let j = 0; j < 3; j++) box(p.darkMetal, x, h * .74 + j * .069, z + .018, w / count * .67, .033, .03)
      box(p.mint, x - .151, h * .52, z + .022, .207, .09, .032)
      box(p.rubber, x + .213, h * .47, z + .04, .071, .246, .056)
      box(i % 3 ? teal : p.glow('#ffad46'), x, h + .014, z - .062, w / count - .083, .05, .089)
    }
    box(p.metal, 0, h, -.062, w, .077, d * .84)
    box(p.sand, -w * .23, h + .222, -.07, .82, .36, .61, .04)
    box(p.hazard, -w * .23, h + .408, -.07, .158, .018, .61)
    for (let i = 0; i < 3; i++) box(i % 2 ? p.cloth : p.olive, .29 * w, h + .082 + i * .097, -.044, .58, .089, .54).rotation.y = -.17 + i * .2
    return
  }

  for (const side of sides) for (const f of sides) {
    const x = w * .41 * side, a = d * .356 * f
    drum(p.metal, x, h * .455, a, .047, h * .91)
    if (kind === 'bed') drum(p.rubber, x, .082, a, .106, .103).rotation.x = Math.PI / 2
  }
  if (kind === 'bed') {
    box(p.darkMetal, 0, h * .73, 0, w, .13, d)
    box(p.cloth, 0, h * .962, 0, w - .08, .247, d - .07, .087)
    box(p.mint, -w * .327, h + .145, 0, .49, .168, d * .74, .081).rotation.y = -.055
    box(enamel, w * .127, h + .132, 0, w * .634, .126, d * .98, .054)
    for (let i = 0; i < 4; i++) box(enamel, -.24 + i * .273, h + .18, .035, .152, .057, d * .855, .026).rotation.y = .075 * Math.sin(i)
    for (const s of sides) {
      const x = s * (w / 2 - .036)
      box(p.mint, x, h, 0, .096, .69, d, .036)
      box(enamel, x, h + .263, 0, .114, .093, d * .65)
      rail(p.metal, [-.4, h + .26, z * s], [.62, h + .26, z * s], .036)
      for (const u of [-.4, .62]) drum(p.metal, u, h + .126, z * s, .035, .287)
    }
    box(p.mint, .7, h + .215, 0, .123, .026, d * .96)
    if (clinic) {
      cross(p.crimson, .185, h + .22, 0, .48)
      drum(p.metal, -.91, 1, -.51, .032, 2)
      box(p.metal, -.74, 1.98, -.51, .4, .045, .046)
      box(p.mint, -.593, 1.787, -.51, .19, .385, .105, .039)
      box(teal, -.593, 1.72, -.45, .16, .148, .021)
      rail(p.metal, [-.593, 1.61, -.51], [-.55, .89, -.17], .013)
    }
  } else if (kind === 'bench') {
    for (let i = 0; i < 4; i++) box(p.wood, 0, h * .7, d * (i - 1.5) * .22, w, .112, d * .196, .032)
    for (const s of sides) {
      box(p.darkMetal, w * .41 * s, .65, -z * .79, .074, .94, .092)
      rail(p.darkMetal, [w * .41 * s, .712, -.39], [w * .41 * s, .712, z * .79], .062)
    }
    for (let i = 0; i < 2; i++) box(i === 1 ? p.snow : p.wood, 0, .79 + .21 * i, -.39, w, .16, .12, .045)
  } else {
    box(p.wood, 0, h, 0, w, .12, d, .045)
    box(p.sand, 0, h + .062, 0, w - .05, .027, d - .045)
    box(enamel, -w * .26, h * .51, 0, w * .35, .48, d * .81, .054)
    box(p.rubber, -w * .26, h * .58, z * .835, .24, .05, .035)
    for (let i = 0; i < 3; i++) box([p.red, p.mint, enamel][i], -w * .255, h + .115 + i * .065, .042, .39, .06, .49).rotation.y = .16 * (i - 1)
    box(p.cloth, w * .17, h + .085, .094, .479, .021, .361).rotation.y = -.25
    box(p.red, w * .17, h + .108, .094, .035, .019, .31).rotation.y = .25
    drum(p.mint, w * .33, h + .192, -.22, .111, .235)
    drum(p.darkMetal, w * .33, h + .315, -.22, .084, .018)
  }
}

function cargo(k: Parts, p: RaidPalette, w: number, d: number, h: number, container: boolean) {
  const { box, drum } = k
  const z = d / 2
  const stripe = p.glow('#ffb74b')
  if (container) {
    const paint = p.surface('#407d90', .58, .14)
    box(paint, 0, h / 2, 0, w, h * .97, d * .96, .048)
    for (let i = -7; i <= 7; i++) {
      box(p.darkMetal, w * i * .061, h / 2, z - .017, .074, h * .92, .077)
      box(paint, w * i * .061, h, 0, .133, .075, d * .93)
    }
    for (const side of sides) {
      for (const y of [.11, h - .063]) box(p.metal, 0, y, side * z, w + .06, .116, .117)
      box(p.metal, w * .502, h / 2, side * z * .494, .054, h * .92, z * .9)
      drum(p.rubber, w / 2 + .078, h / 2, side * z * .38, .041, h * .95)
      box(p.hazard, w / 2 + .129, h * .45, side * z * .51, .046, .088, .37)
      box(stripe, side * w * .408, h, z, .35, .107, .14)
      box(p.snow, w * .22 * side, h + .063, side * z * .26, w * .36, .074, d * .4, .032)
    }
    box(p.darkMetal, w * .18, h * .59, z + .05, 1.16, .55, .055)
    for (let i = -1; i <= 1; i++) box(p.hazard, w * .18 + i * .26, h * .59, z + .09, .131, .32, .039).rotation.z = .42
  } else {
    const n = w > 2.4 ? 3 : 2
    for (const side of sides) box(p.wood, 0, .088, side * z * .64, w, .165, .17)
    for (let i = 0; i < 8; i++) box(p.sand, w * ((i + .5) / 8 - .5), .181, 0, w / 8 - .052, .063, d)
    const oak = p.surface('#be8b50')
    for (let i = 0; i < n; i++) {
      const x = w * ((i + .5) / n - .5), size = w / n - .075
      const top = h * (i % 2 ? .77 : 1)
      box(i % 2 ? p.olive : oak, x, (top + .21) / 2, 0, size, top - .21, d * .91, .047)
      for (const s of sides) {
        box(p.darkMetal, x + size * s * .315, top + .022, 0, .092, .061, d * .936)
        box(p.darkMetal, x + size * s * .315, (top + .211) / 2, z * .929, .092, top - .206, .071)
      }
      box(p.sand, x, top + .012, 0, .113, .034, d * .92)
      box(p.mint, x + .051, top + .042, .19, .298, .031, .211).rotation.y = -.14
      box(p.cloth, x, top * .62, z * .935, .31, .197, .036)
    }
  }
}

function roadwork(k: Parts, p: RaidPalette, w: number, d: number, h: number, pillar: boolean) {
  const { box, drum, part } = k
  const amber = p.glow('#ffad4b')
  box(p.concrete, 0, h * .493, 0, w * .97, h * .966, d * .79, .055)
  box(p.darkMetal, 0, .13, 0, w, .246, d, .058)
  if (pillar) {
    for (const y of [.324, h - .24]) {
      box(p.darkMetal, 0, y, 0, w, .231, d * .87)
      box(amber, 0, y + .019, 0, w + .03, .065, d * .91)
    }
    for (let i = -1; i <= 1; i++) {
      box(p.metal, w * .481, h / 2, i * .21, .084, h * .627, .124)
      box(p.rubber, i * .21, h + .013, 0, .098, .081, d * .62)
    }
  } else {
    box(p.darkMetal, 0, h, 0, w, .13, d * .77)
    for (const s of sides) {
      const x = s * (w / 2 - .24)
      drum(p.rubber, x, h + .131, 0, .134, .21)
      drum(amber, x, h + .283, 0, .109, .11)
      drum(p.metal, x, h + .363, 0, .116, .046)
    }
    const cone = -w / 2 + .221, front = d * .5 + .19
    box(p.rubber, cone, .045, front, .35, .086, .34)
    part(Model.cone(.169, .524, 8), p.crimson, cone, .342, front)
    drum(p.mint, cone, .266, front, .115, .079)
  }
  const y = pillar ? .98 : .59
  box(p.rubber, 0, y, d * .414, w * .916, .448, .088)
  for (let i = -.5 * w + .34; i < .5 * w - .18; i += .325) {
    box(p.hazard, i, y, d * .414 + .054, .164, .413, .033).rotation.z = -.41
  }
}
