import * as Model from './model'
import { GRID_DEPTH, GRID_WIDTH, WORLD_MAX_X, WORLD_MAX_Z, WORLD_MIN_X, WORLD_MIN_Z } from '../game/catalog'
import { worldRooms, type plotVisibility } from '../game/layout'
import type { Room } from '../game/types'

export const MAP_FOG_WHITE = new Model.Tint('#ffffff')

export function plotBounds({ x, z }: Room, padding: number) {
  return {
    left: (x - .5) * GRID_WIDTH - (x === WORLD_MIN_X ? padding : 0),
    right: (x + .5) * GRID_WIDTH + (x === WORLD_MAX_X ? padding : 0),
    back: (z - .5) * GRID_DEPTH - (z === WORLD_MIN_Z ? padding : 0),
    front: (z + .5) * GRID_DEPTH + (z === WORLD_MAX_Z ? padding : 0),
  }
}

export function createMapFog(visibility: ReturnType<typeof plotVisibility>, padding: number, tallGrass: boolean) {
  const plots = worldRooms()
  const hidden = plots.filter(r => visibility.at(r.x, r.z) === 'hidden').map(room => ({ room, ...plotBounds(room, padding) }))
  const northWest = plotBounds({ x: WORLD_MIN_X, z: WORLD_MIN_Z }, padding)
  const southEast = plotBounds({ x: WORLD_MAX_X, z: WORLD_MAX_Z }, padding)
  const rimHeight = tallGrass ? .78 : .12

  // The scene background supplies all the white, on and off the board. Draw
  // just the feather on revealed ground, including land touching the outside.
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  function closeEdge(x1: number, z1: number, x2: number, z2: number) {
    // The rim sits above grass tips. Close its outer face down to the lawn so
    // an oblique view cannot see a straight strip of turf beneath the feather.
    const i = positions.length / 3
    positions.push(x1,rimHeight,z1, x2,rimHeight,z2, x1,-.1,z1, x2,-.1,z2)
    for (let vertex = 0; vertex < 4; vertex++) colors.push(255, 255, 255, 255)
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
  }
  for (const room of plots) {
    if (visibility.at(room.x, room.z) === 'hidden') continue
    const neighbors = hidden.filter(p => Math.abs(p.room.x - room.x) <= 1 && Math.abs(p.room.z - room.z) <= 1)
    const { left, right, back, front } = plotBounds(room, padding)
    if (!neighbors.length && left > northWest.left && back > northWest.back && right < southEast.right && front < southEast.front) continue
    const columns = Math.ceil((right - left) * 3), rows = Math.ceil((front - back) * 3)
    const start = positions.length / 3
    for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
      const x = left + (right - left) * col / columns, z = back + (front - back) * row / rows
      let distance = Math.min(x - northWest.left, southEast.right - x, z - northWest.back, southEast.front - z)
      for (const p of neighbors) {
        const dx = Math.max(p.left - x, x - p.right, 0), dz = Math.max(p.back - z, z - p.front, 0)
        distance = Math.min(distance, Math.hypot(dx, dz))
      }
      const width = 1.85 + .42 * Math.sin(x * 1.1 + z * .7) + .23 * Math.cos(z * 1.8 - x * .55)
      const fade = 1 - Model.smoothstep(distance, 0, width)
      const alpha = Math.round(255 * fade)
      positions.push(x, rimHeight * (1 - (1 - fade) ** 3), z)
      colors.push(255, 255, 255, alpha)
      if (row === 0 || col === 0) continue
      const se = start + row * (columns + 1) + col, sw = se - 1, ne = se - columns - 1, nw = ne - 1
      if (alpha || colors[sw * 4 + 3] || colors[ne * 4 + 3] || colors[nw * 4 + 3]) indices.push(nw, sw, ne, ne, sw, se)
    }
    if (visibility.at(room.x, room.z - 1) === 'hidden') closeEdge(left, back, right, back)
    if (visibility.at(room.x + 1, room.z) === 'hidden') closeEdge(right, back, right, front)
    if (visibility.at(room.x, room.z + 1) === 'hidden') closeEdge(right, front, left, front)
    if (visibility.at(room.x - 1, room.z) === 'hidden') closeEdge(left, front, left, back)
  }
  const rim = new Model.Geometry()
  rim.setAttribute('position', Model.floats(positions, 3))
  rim.setAttribute('color', Model.bytes(colors, 4, true))
  rim.setIndex(indices)
  const edge = new Model.Mesh(rim, new Model.Unlit({ color: MAP_FOG_WHITE, fog: false, vertexColors: true, transparent: true, depthWrite: false }))
  edge.name = 'fog-edge'
  edge.position.y = -.32
  return edge
}
