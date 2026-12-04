import { createTaperedLimbGeometry, createTaperedTubeGeometry } from './characterGeometry'
import { ellipsoid, interiorMesh } from './interior'
import * as Model from './model'

type Point = [x: number, y: number, z: number]
type StrokePoint = [x: number, y: number, z: number, radius: number]

export function joint(parent: Model.Group, x: number, y: number, z: number) {
  const group = new Model.Group()
  group.position.set(x, y, z)
  parent.add(group)
  return group
}

function strokeGeometry(points: StrokePoint[], steps: number, sides: number) {
  return createTaperedTubeGeometry(
    points.map(([x, y, z]) => new Model.Vector3(x, y, z)),
    points.map(([, , , r]) => [r, r]), steps, sides,
  )
}

export function stroke(parent: Model.Group, tint: string, points: StrokePoint[], steps = 12, sides = 8) {
  return interiorMesh(parent, strokeGeometry(points, steps, sides), 'paper', 0, 0, 0, tint)
}

function colorGeometry(geometry: Model.Geometry, base: string, layers: [string, (vertex: number) => number][]) {
  const baseColor = new Model.Tint(base).toLinear(new Model.Tint())
  const pigments = layers.map(([color, mix]) => ({ color: new Model.Tint(color).toLinear(new Model.Tint()), mix }))
  const tint = new Model.Tint()
  const count = geometry.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    tint.copyFrom(baseColor)
    for (const { color, mix } of pigments) tint.lerp(color, mix(i))
    tint.toArray(colors, i * 3)
  }
  return geometry.setAttribute('color', Model.floats(colors, 3))
}

function addCoat(parent: Model.Group, geometry: Model.Geometry, material: Model.Surface) {
  const mesh = new Model.Mesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

export function markedBody(parent: Model.Group, material: Model.Surface, position: Point, radii: Point,
  base: string, ...layers: [string, (x: number, y: number, z: number) => number][]) {
  const geometry = Model.sphere(1, 36, 24)
  const p = geometry.getAttribute('position')
  colorGeometry(geometry, base, layers.map(([color, mix]) => [color, i => mix(p.getX(i), p.getY(i), p.getZ(i))]))
  const mesh = addCoat(parent, geometry, material)
  mesh.position.set(...position)
  mesh.scale.set(...radii)
  return mesh
}

export function markedStrokeGeometry(points: StrokePoint[],
  base: string, marking: string, mix: (along: number, normalY: number) => number, steps = 48, sides = 12) {
  const geometry = strokeGeometry(points, steps, sides)
  const uv = geometry.getAttribute('uv'), normal = geometry.getAttribute('normal')
  return colorGeometry(geometry, base, [[marking, i => mix(uv.getY(i), normal.getY(i))]])
}

export function markedStroke(parent: Model.Group, material: Model.Surface, points: StrokePoint[],
  base: string, marking: string, mix: (along: number, normalY: number) => number, steps = 48) {
  return addCoat(parent, markedStrokeGeometry(points, base, marking, mix, steps), material)
}

export function pointedEars(head: Model.Group, position: Point, height: number, width: number, outward: number, coat: string, inner: string) {
  const shape = createTaperedTubeGeometry(
    [0, .3, .71, 1].map(y => new Model.Vector3(0, y * height, -y * height * .14)),
    [[width * .83, width * .52], [width, width * .53], [width * .54, width * .28], [width * .08, width * .09]],
    10, 12,
  )
  for (const side of [-1, 1]) {
    const ear = joint(head, side * position[0], position[1], position[2])
    ear.rotation.z = -side * outward
    interiorMesh(ear, shape, 'paper', 0, 0, 0, coat)
    interiorMesh(ear, shape, 'paper', 0, height * .12, width * .33, inner).scale.set(.64, .68, .53)
  }
}

export function whiskers(head: Model.Group, start: Point, length: number, tint: string) {
  const [x, y, z] = start
  for (const side of [-1, 1]) {
    for (const lift of [-.13, .09]) {
      stroke(head, tint, [
        [side * x, y + lift * length * .15, z, length * .027],
        [side * (x + length * .52), y + lift * length, z + length * .07, length * .021],
        [side * (x + length), y + lift * length * 1.6, z - length * .09, length * .008],
      ], 6, 5)
    }
  }
}

export function walkingLegs(body: Model.Group, hips: { x: number; y: number; front: number; back: number },
  radius: number, fur: string, feet: string) {
  const legs = []
  const shin = createTaperedLimbGeometry(radius * 1.1, radius * .77, hips.y * .54, 12, 3)
  for (const z of [hips.front, hips.back]) {
    for (const side of [-1, 1]) {
      const leg = joint(body, side * hips.x, hips.y, z)
      interiorMesh(leg, shin, 'paper', 0, -hips.y * .43, 0, fur)
      if (z === hips.back) ellipsoid(leg, 'paper', 0, -.01, -.008, radius * 1.5, hips.y * .48, radius * 1.65, fur)
      ellipsoid(leg, 'paper', 0, -hips.y + radius * .6, radius * .34, radius, radius * .62, radius * 1.35, feet)
      legs.push(leg)
    }
  }
  return legs
}
