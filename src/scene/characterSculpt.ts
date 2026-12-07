import * as Model from './model'

export type Point3 = [number, number, number]
export const TAU = Math.PI * 2
export const smooth = (from: number, to: number, value: number) => Model.smoothstep(value, from, to)
export const signedPow = (value: number, power: number) => Math.sign(value) * Math.abs(value) ** power

export function tint(color: string, toward: string, amount: number) {
  return `#${new Model.Tint(color).lerp(new Model.Tint(toward), amount).getHexString()}`
}

export function gridGeometry(columns: number, rows: number, point: (u: number, v: number) => Point3) {
  const position: number[] = [], uv: number[] = [], indices: number[] = []
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const u = col / columns, v = row / rows
    position.push(...point(u, v)); uv.push(u, v)
    if (row < rows && col < columns) {
      const a = row * (columns + 1) + col, b = a + columns + 1
      indices.push(a, a + 1, b + 1, a, b + 1, b)
    }
  }
  const geometry = new Model.Geometry()
    .setAttribute('position', Model.floats(position, 3)).setAttribute('uv', Model.floats(uv, 2)).setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function smoothRingSeam(geometry: Model.Geometry, columns: number, rows: number) {
  const normal = geometry.attributes.normal, a = new Model.Vector3(), b = new Model.Vector3()
  for (let row = 0; row <= rows; row++) {
    const first = row * (columns + 1), last = first + columns
    a.copyFromArray(normal.array, first * 3).add(b.copyFromArray(normal.array, last * 3)).normalize()
    normal.setXYZ(first, a.x, a.y, a.z)
    normal.setXYZ(last, a.x, a.y, a.z)
  }
}
