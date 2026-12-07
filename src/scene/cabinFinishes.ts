import * as Model from './model'
import { mergeGeometries } from './model/geometry'
import { GRID_DEPTH, GRID_WIDTH } from '../game/catalog'
import { roomKey } from '../game/layout'
import { DEFAULT_FINISHES, finishColorKey, type FinishesByRoom, type RoomSurface } from '../game/roomFinishes'
import type { Direction, Room } from '../game/types'
import { pruneRoomFinishMaterials, roomFinishMaterial } from './interior'
import type { Picker } from './view'

export interface WallPatch { x: number; y: number; z: number; width: number; height: number }
interface Surface {
  room: string
  kind: RoomSurface
  parent: Model.Group
  geometry: () => Model.Geometry
  mesh?: Model.Mesh
}
interface CabinWall {
  root: Model.Group
  room: Room
  side: Direction
  shared: boolean
  bounds?: Model.Bounds
}

function tiledPlane(width: number, height: number, offsetX = 0, offsetY = 0) {
  const plane = Model.plane(width, height)
  const uv = plane.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) * width + offsetX) / 2, (uv.getY(i) * height + offsetY) / 2)
  }
  return plane
}

// Keep the original planks and mouldings batched. Only fitted surfaces allocate
// a covering mesh, and switching swatches reuses its geometry.
export class CabinFinishes {
  private surfaces: Surface[] = []
  private walls: CabinWall[] = []

  registerWall(root: Model.Group, room: Room, side: Direction, shared: boolean) {
    this.walls.push({ root, room, side, shared })
  }

  pickWall(picker: Picker, maxDistance = Infinity) {
    let nearest: CabinWall | undefined
    let distance = maxDistance
    for (const wall of this.walls) {
      if (!wall.root.visible) continue
      wall.bounds ??= new Model.Bounds().setFromObject(wall.root)
      const entry = picker.ray.intersectBox(wall.bounds)
      if (entry < 0 || entry >= distance) continue
      const hit = picker.intersectObject(wall.root)[0]
      if (hit && hit.distance < distance) {
        nearest = wall
        distance = hit.distance
      }
    }
    return nearest
  }

  addFloor(parent: Model.Group, room: Room) {
    this.surfaces.push({ room: roomKey(room), kind: 'floor', parent, geometry: () =>
      tiledPlane(GRID_WIDTH, GRID_DEPTH).rotateX(-Math.PI / 2).translate(room.x * GRID_WIDTH, .479, room.z * GRID_DEPTH) })
  }

  addWallpaper(parent: Model.Group, room: Room, patches: WallPatch[], reverse: boolean) {
    this.surfaces.push({ room: roomKey(room), kind: 'wallpaper', parent, geometry: () => {
      const planes = patches.map(({ x, y, z, width, height }) => {
        const plane = tiledPlane(width, height, (reverse ? -x : x) - width / 2, y - height / 2)
        if (reverse) plane.rotateY(Math.PI)
        return plane.translate(x, y, z)
      })
      if (planes.length === 1) return planes[0]
      const geometry = mergeGeometries(planes)!

      return geometry
    } })
  }

  apply(finishes: FinishesByRoom) {
    const activeCustomKeys = new Set<string>()
    for (const surface of this.surfaces) {
      const roomFinish = finishes[surface.room]
      const style = roomFinish?.[surface.kind] ?? DEFAULT_FINISHES[surface.kind]
      const color = roomFinish?.[finishColorKey(surface.kind)]
      if (style === DEFAULT_FINISHES[surface.kind] && !color) {
        if (surface.mesh) surface.mesh.visible = false
        continue
      }
      const material = roomFinishMaterial(style, color)
      if (color) activeCustomKeys.add(material.name)
      if (!surface.mesh) {
        surface.mesh = new Model.Mesh(surface.geometry(), material)
        surface.mesh.receiveShadow = true
        surface.mesh.renderOrder = 2
        surface.parent.add(surface.mesh)
      } else {
        surface.mesh.material = material
        surface.mesh.visible = true
      }
    }
    pruneRoomFinishMaterials(activeCustomKeys)
  }
}
