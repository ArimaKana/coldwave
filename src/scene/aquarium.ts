import * as Model from './model'
import { ellipsoid, interiorMesh, round, softBox } from './interior'

const tankWidth = 1.8, tankDepth = .82
const tankBottom = .92, tankRim = 1.8, waterLevel = 1.69

function addWater(tank: Model.Group, powered: boolean) {
  // All four panes and the surface use tank-local coordinates so their waterlines meet.
  const panes = new Model.Unlit({ effect: 'glass', fog: false, powered, transparent: true, depthWrite: false, doubleSided: true })
  const height = tankRim - tankBottom, middle = tankBottom + height / 2
  for (const side of [-1, 1]) {
    const end = Model.plane(tankDepth, height).rotateY(side * Math.PI / 2).translate(side * tankWidth / 2, middle, 0)
    const face = Model.plane(tankWidth, height).rotateY(side === 1 ? 0 : Math.PI).translate(0, middle, side * tankDepth / 2)
    tank.add(new Model.Mesh(end, panes), new Model.Mesh(face, panes))
  }

  const surface = new Model.Unlit({ effect: 'water', fog: false, powered, transparent: true, depthWrite: false, doubleSided: true })
  const top = Model.plane(tankWidth, tankDepth, 36, 16).rotateX(-Math.PI / 2).translate(0, waterLevel, 0)
  tank.add(new Model.Mesh(top, surface))

  // Broken ribbons of light on the sand make the depth readable through the sides.
  const sand = new Model.Surface({ effect: 'sand', fog: false, powered, roughness: .88 })
  const bed = new Model.Mesh(Model.box(1.78, .056, .8), sand)
  bed.position.y = tankBottom + .028
  bed.receiveShadow = true
  tank.add(bed)

  if (powered) {
    const bubbles = new Model.Unlit({ effect: 'bubble', fog: false, transparent: true, depthWrite: false })
    for (let i = 0; i < 6; i++) {
      const offset = i / 6
      const bubble = Model.sphere(.012 + (i % 3) * .006, 10, 8)
      bubble.translate(-.65 + Math.cos(i * 2.4) * .024, 1.04 + offset * .63, -.09 + Math.sin(i * 2.4) * .017)
      bubble.setAttribute('bubblePhase', Model.floats(new Float32Array(bubble.getAttribute('position').count).fill(offset), 1))
      tank.add(new Model.Mesh(bubble, bubbles))
    }
  }
}

function addPlants(tank: Model.Group) {
  const foliage = Model.plane(1, 1, 2, 10)
  const position = foliage.getAttribute('position')
  const colors = [], root = new Model.Tint('#285e4e'), tip = new Model.Tint('#82b759'), tint = new Model.Tint()
  for (let i = 0; i < position.count; i++) {
    const t = position.getY(i) + .5, side = position.getX(i) * 2
    const width = .006 * (1 - t) + .045 * Math.sin(t * Math.PI)
    position.setXYZ(i, side * width - Math.sin(t * 6) * .07 * t, t * .48, t * t * .1 + (1 - Math.abs(side)) * width * .34)
    tint.copyFrom(root).lerp(tip, t * .68 + (1 - Math.abs(side)) * .16)
    colors.push(tint.r, tint.g, tint.b)
  }
  foliage.setAttribute('color', Model.floats(colors, 3))
  foliage.computeVertexNormals()
  const leaves = new Model.Surface({ doubleSided: true, vertexColors: true, roughness: .74, fog: false })
  for (const [x, z, size] of [[-.71, -.19, .93], [-.55, -.28, .61], [.67, -.22, .86], [.73, .10, .47]]) {
    for (let i = 0; i < 5; i++) {
      const angle = i * 2.4 + x
      const leaf = new Model.Mesh(foliage.clone(), leaves)
      leaf.position.set(x + Math.cos(angle) * .026, .968, z + Math.sin(angle) * .026)
      leaf.scale.fill(size * (.83 + .17 * Math.cos(angle)))
      leaf.useQuaternion = true
      Model.Quaternion.rotationEuler(.18, angle, .14 + .29 * Math.sin(angle), leaf.orientation)
      tank.add(leaf)
    }
  }

}

// Fin outlines radiate from their attachment to the fish. Give each face its own normal.
function finGeometry(outline: [number, number][]) {
  const vertices: number[] = [], indices: number[] = []
  for (const z of [-.006, .006]) for (const [x, y] of outline) vertices.push(x, y, z)
  const count = outline.length
  for (let i = 1; i < count - 1; i++) indices.push(0, i + 1, i, count, count + i, count + i + 1)
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count
    indices.push(i, j, i + count, j, j + count, i + count)
  }
  const result = new Model.Geometry().setAttribute('position', Model.floats(vertices, 3)).setIndex(indices)
  result.computeVertexNormals()
  return result
}

function addFish(bodyTint: string, bandTint: string, scales: Model.Surface) {
  const fish = new Model.Group()
  const body = Model.sphere(1, 20, 28).rotateZ(-Math.PI / 2)
  const position = body.getAttribute('position')
  const main = new Model.Tint(bodyTint), band = new Model.Tint(bandTint), belly = new Model.Tint('#fff0c8')
  const tint = new Model.Tint(), colors = []
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    const girth = .84 + x * .24
    position.setXYZ(i, x * .17, y * .099 * girth, z * .077 * girth)
    const saddle = x + Math.sin(y * 3 + z) * .095
    const stripe = Math.min(Math.abs(saddle + .43), Math.abs(saddle - .38))
    tint.copyFrom(main).lerp(band, 1 - Model.smoothstep(stripe, .11, .19))
    tint.lerp(belly, Model.smoothstep(-y, .25, .9) * .65)
    colors.push(tint.r, tint.g, tint.b)
  }
  body.setAttribute('color', Model.floats(colors, 3))
  body.computeVertexNormals()
  fish.add(new Model.Mesh(body, scales))

  function fin(parent: Model.Group, outline: [number, number][]) {
    const geometry = finGeometry(outline)
    return interiorMesh(parent, geometry, 'ceramic', 0, 0, 0, bodyTint)
  }
  const tail = new Model.Group()
  tail.position.x = -.145
  fin(tail, [[.012, .015], [-.054, .059], [-.132, .095], [-.102, .018], [-.084, -.006], [-.12, -.078], [-.047, -.049], [.012, -.013]])
  fish.add(tail)
  fin(fish, [[-.096, .05], [-.082, .109], [-.036, .144], [.046, .081], [.08, .046]])
  for (const side of [-1, 1]) {
    const pectoral = ellipsoid(fish, 'ceramic', .028, -.022, side * .068, .055, .011, .028, bandTint)
    pectoral.rotation.y = side * .48
    ellipsoid(fish, 'ceramic', .109, .023, side * .055, .022, .022, .012, '#f8dfaa')
    ellipsoid(fish, 'ceramic', .112, .024, side * .064, .014, .015, .008, '#151d28')
  }
  return { fish, tail }
}

const swimmers = [
  { body: '#f26024', band: '#fff0cf', scale: 1.06, x: -.07, y: 1.375, z: .11, phase: -.79, speed: .47 },
  { body: '#194d96', band: '#8de2df', scale: .94, x: .02, y: 1.51, z: -.125, phase: 2.84, speed: .38 },
  { body: '#efad24', band: '#8a4a25', scale: .86, x: .07, y: 1.17, z: .07, phase: .12, speed: .43 },
]

export class Aquarium extends Model.Group {
  private readonly school: ReturnType<typeof addFish>[]

  constructor(powered: boolean) {
    super()
    softBox(this, 'panel', 0, .43, 0, 1.83, .83, .84, .03)
    for (const x of [-.44, .44]) {
      softBox(this, 'paint', x, .45, .43, .83, .69, .035, .015)
      round(this, 'brass', Math.sign(x) * .12, .53, .464, .028, .025, .042).rotation.x = Math.PI / 2
    }
    softBox(this, 'stone', 0, .87, 0, 1.94, .09, .92, .025)
    softBox(this, 'brass', 0, tankBottom, 0, 1.85, .035, .87, .008)
    for (const x of [-.9, .9]) {
      for (const z of [-.41, .41]) softBox(this, 'brass', x, 1.36, z, .024, .88, .024, .005)
      softBox(this, 'brass', x, tankRim, 0, .018, .018, .85, .004)
    }
    softBox(this, 'brass', 0, tankRim, .41, 1.83, .015, .018, .004)
    softBox(this, 'paint', 0, tankRim, -.36, 1.84, .065, .125, .015)
    softBox(this, 'bulb', 0, tankRim - .032, -.302, 1.6, .022, .025, .006, '#d7f6d9')
    addWater(this, powered)
    addPlants(this)
    for (const [x, z, radius] of [[-.7, .025, .11], [-.54, -.04, .067], [-.76, .16, .048], [.59, -.06, .115], [.70, .14, .077], [.47, .07, .051]]) {
      const stone = ellipsoid(this, 'stone', x, .984, z, radius, radius * .62, radius * .77, '#718d89')
      stone.rotation.y = x * 3
    }
    const scales = new Model.Surface({ effect: 'fish', fog: false, powered, vertexColors: true, roughness: .47 })
    this.school = swimmers.map(spec => {
      const swimmer = addFish(spec.body, spec.band, scales)
      swimmer.fish.scale.fill(spec.scale)
      this.add(swimmer.fish)
      return swimmer
    })
    this.swim(0)
  }

  swim(seconds: number) {
    const localTime = seconds + this.position.x * .73 + this.position.z * 1.37
    for (let i = 0; i < this.school.length; i++) {
      const { fish, tail } = this.school[i]!
      const lane = swimmers[i]!
      const t = lane.phase + localTime * lane.speed
      const x = Math.sin(t), z = Math.cos(t)
      // Follow the tangent around the ends of the tank for a smooth turn.
      fish.position.set(lane.x + .51 * x, lane.y + .016 * Math.sin(t * 2), lane.z + .065 * z)
      fish.rotation.y = Math.atan2(.065 * x, .51 * z)
      tail.rotation.y = .38 * Math.sin(localTime * 7 + lane.phase * 3)
    }
  }
}
