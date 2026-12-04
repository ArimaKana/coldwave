import * as Model from './model'
import { GRID_DEPTH, GRID_WIDTH, WORLD_COLUMNS, WORLD_MIN_X, WORLD_MIN_Z, WORLD_ROWS } from '../game/catalog'
import { plotVisibility, worldRooms } from '../game/layout'
import type { GameState } from '../game/types'
import { batchStaticMeshes } from './batch'
import { buildCommunitySteps, soilMaterial, SURFACE_Y } from './community'
import { plotLabel } from './house'
import { disposeGroup, material } from './models'
import { finishBuild } from './loading'

const LEFT = WORLD_MIN_X * GRID_WIDTH - GRID_WIDTH / 2
const BACK = WORLD_MIN_Z * GRID_DEPTH - GRID_DEPTH / 2
const WIDTH = WORLD_COLUMNS * GRID_WIDTH
const DEPTH = WORLD_ROWS * GRID_DEPTH
const PADDING = 3.2
// Midpoint between a built room's front cutaway wall top (~1.06) and the surrounding soil rim (SURFACE_Y)
// keeps cutaway expansion buttons centered in the visible dark pocket instead of colliding with front corners.
const CUTAWAY_MARKER_Y = (1.06 + SURFACE_Y) / 2
export const WORLD_CENTER = new Model.Vector3(LEFT + WIDTH / 2, 0, BACK + DEPTH / 2)
export const WORLD_DIAGONAL = Math.hypot(WIDTH + PADDING * 2, DEPTH + PADDING * 2)
export type SceneLayer = 'basement' | 'surface'

function seededRandom(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
}

function soilBox(parent: Model.Node, mat: Model.Surface, x: number, y: number, z: number, width: number, height: number, depth: number) {
  const mesh = new Model.Mesh(Model.box(width, height, depth), mat)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function pebble(parent: Model.Node, shade: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
  const mesh = new Model.Mesh(Model.pebble(1, 0), material(shade))
  mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz)
  mesh.rotation.y = x * .73 + z
  mesh.castShadow = true; mesh.receiveShadow = true
  parent.add(mesh)
}

export function createLandscape(state: GameState, winter: boolean, floor = 1) {
  const root = new Model.Group()
  return finishBuild(buildLandscape(root, state, winter, floor))
}

export function isCutawayPlot(
  at: (x: number, z: number) => 'built' | 'clearing' | 'hidden',
  x: number,
  z: number,
  offsetX: number,
  offsetZ: number,
) {
  if (at(x, z) === 'built') return false
  const sx = offsetX >= 0 ? 1 : -1
  const sz = offsetZ >= 0 ? 1 : -1
  return at(x - sx, z) === 'built' || at(x, z - sz) === 'built' || at(x - sx, z - sz) === 'built'
}

function addSoilPlot(parent: Model.Node, soil: Model.Surface, strata: Model.Surface, rx: number, rz: number) {
  soilBox(parent, soil, rx, (SURFACE_Y - .4) / 2, rz, GRID_WIDTH, SURFACE_Y + .4, GRID_DEPTH)
  for (const y of [.35, 1.55, 2.8]) {
    soilBox(parent, strata, rx + 4.015, y, rz, .035, .1, GRID_DEPTH)
    soilBox(parent, strata, rx - 4.015, y, rz, .035, .1, GRID_DEPTH)
    soilBox(parent, strata, rx, y, rz + 4.015, GRID_WIDTH, .1, .035)
    soilBox(parent, strata, rx, y, rz - 4.015, GRID_WIDTH, .1, .035)
  }
}

function plotGridLines(rx: number, rz: number) {
  const left = rx - 4, right = rx + 4, back = rz - 4, front = rz + 4, y = SURFACE_Y + .025
  return [left,y,back, right,y,back, right,y,back, right,y,front, right,y,front, left,y,front, left,y,front, left,y,back]
}

function* buildBasementSection(basement: Model.Group, state: GameState, winter: boolean, floor: number) {
  const terrain = new Model.Group()
  const staticTerrain = new Model.Group()
  const decor = new Model.Group()
  terrain.name = 'revealed-terrain'
  terrain.add(staticTerrain)
  basement.add(terrain, decor)
  const visibility = plotVisibility(state, floor)
  const clearingKeys = new Set(visibility.clearings.map(room => `${room.x},${room.z}`))
  const soil = soilMaterial()
  const strata = material(winter ? '#3b3b3b' : '#514034')
  const gridLineMaterial = new Model.Unlit({ color: winter ? '#77838b' : '#9a8067', transparent: true, opacity: .62, depthWrite: false })
  const unbuiltRooms = worldRooms().filter(room => visibility.at(room.x, room.z) !== 'built')
  for (const room of worldRooms()) {
    const key = `${room.x},${room.z}`
    const rx = room.x * GRID_WIDTH, rz = room.z * GRID_DEPTH
    if (visibility.at(room.x, room.z) === 'built') {
      const ground = new Model.Mesh(Model.plane(GRID_WIDTH, GRID_DEPTH), soil)
      ground.rotation.x = -Math.PI / 2
      ground.position.set(rx, -.4, rz)
      ground.receiveShadow = true
      staticTerrain.add(ground)
      continue
    }
    if (clearingKeys.has(key)) continue
    addSoilPlot(staticTerrain, soil, strata, rx, rz)
  }
  const plotGrid = new Model.Lines(new Model.Geometry(), gridLineMaterial)
  plotGrid.name = 'surface-plot-grid'
  plotGrid.renderOrder = 1
  basement.add(plotGrid)
  yield

  const clearingPlots: { room: { x: number; z: number }; terrainGroup: Model.Group; decorGroup: Model.Group }[] = []
  for (const room of visibility.clearings) {
    const terrainGroup = new Model.Group()
    const decorGroup = new Model.Group()
    const rx = room.x * GRID_WIDTH, rz = room.z * GRID_DEPTH
    addSoilPlot(terrainGroup, soil, strata, rx, rz)
    const random = seededRandom((room.x + 8) * 1709 + (room.z + 9) * 2237 + floor * 97)
    for (let i = 0; i < 4; i++) {
      const x = rx + (random() - .5) * (GRID_WIDTH - 1.5)
      const z = rz + (random() - .5) * (GRID_DEPTH - 1.5)
      const shade = winter ? ['#303237','#3d3835','#24282c'][i % 3]! : ['#3b312b','#4a3b31','#282523'][i % 3]!
      pebble(decorGroup, shade, x, SURFACE_Y + .08, z, .18 + random() * .38, .08 + random() * .12, .16 + random() * .3)
    }
    batchStaticMeshes(terrainGroup)
    batchStaticMeshes(decorGroup)
    terrain.add(terrainGroup)
    decor.add(decorGroup)
    clearingPlots.push({ room, terrainGroup, decorGroup })
    yield
  }

  const expansionMarkers: Model.Billboard[] = []
  const frontierControls: { room: { x: number; z: number }; marker: Model.Billboard; corners: Model.Lines }[] = []
  for (const option of visibility.frontier) {
    const x = option.room.x * GRID_WIDTH, z = option.room.z * GRID_DEPTH
    const y = SURFACE_Y + .035
    const corners = new Model.Lines(new Model.Geometry().setAttribute('position', Model.floats([
      x - 3.25,y,z - 3.25, x - 2.35,y,z - 3.25,
      x + 3.25,y,z - 3.25, x + 2.35,y,z - 3.25,
      x - 3.25,y,z + 3.25, x - 2.35,y,z + 3.25,
      x + 3.25,y,z + 3.25, x + 2.35,y,z + 3.25,
    ], 3)), new Model.Unlit({ color: '#c39a65', transparent: true, opacity: .75 }))
    basement.add(corners)
    const label = plotLabel('+', '', winter)
    label.position.set(x, y, z); label.scale.set(1.25,1.25,1); label.userData.expansionRoom = option.room
    expansionMarkers.push(label)
    frontierControls.push({ room: option.room, marker: label, corners })
  }
  batchStaticMeshes(staticTerrain)
  return { visibility, unbuiltRooms, plotGrid, clearingPlots, expansionMarkers, frontierControls }
}

export function* buildLandscape(root: Model.Group, state: GameState, winter: boolean, floor = 1) {
  const basement = new Model.Group()
  const surface = new Model.Group()
  basement.name = 'basement-landscape'
  root.add(basement, surface)
  let section = yield* buildBasementSection(basement, state, winter, floor)
  surface.visible = false
  let community = yield* buildCommunitySteps(surface, winter)

  let lastQuadrant = ''
  let lastOffsetX = 1, lastOffsetZ = 1
  function setViewDirection(offsetX: number, offsetZ: number) {
    lastOffsetX = offsetX
    lastOffsetZ = offsetZ
    const sx = offsetX >= 0 ? 1 : -1
    const sz = offsetZ >= 0 ? 1 : -1
    const quadrant = `${sx},${sz}`
    if (quadrant === lastQuadrant) return
    lastQuadrant = quadrant
    for (const plot of section.clearingPlots) {
      const visible = !isCutawayPlot(section.visibility.at, plot.room.x, plot.room.z, sx, sz)
      plot.terrainGroup.visible = visible
      plot.decorGroup.visible = visible
    }
    const gridPositions: number[] = []
    for (const room of section.unbuiltRooms) {
      if (isCutawayPlot(section.visibility.at, room.x, room.z, sx, sz)) continue
      gridPositions.push(...plotGridLines(room.x * GRID_WIDTH, room.z * GRID_DEPTH))
    }
    section.plotGrid.visible = gridPositions.length > 0
    if (gridPositions.length) {
      section.plotGrid.geometry = new Model.Geometry().setAttribute('position', Model.floats(gridPositions, 3))
    }
    for (const item of section.frontierControls) {
      const cut = isCutawayPlot(section.visibility.at, item.room.x, item.room.z, sx, sz)
      item.corners.visible = !cut
      item.marker.position.y = cut ? CUTAWAY_MARKER_Y : SURFACE_Y + .035
    }
  }
  setViewDirection(1, 1)

  function setLayer(next: SceneLayer) {
    basement.visible = next === 'basement'
    surface.visible = next === 'surface'
    section.expansionMarkers.forEach(marker => { marker.visible = next === 'basement' })
  }
  return {
    root,
    get expansionMarkers() { return section.expansionMarkers },
    setLayer,
    setViewDirection,
    update(dt: number, time: number) {
      if (surface.visible) community.update(dt, time)
    },
    *basementSteps(nextState: GameState, nextWinter: boolean, nextFloor: number) {
      const visible = basement.visible
      disposeGroup(basement)
      basement.clear()
      section = yield* buildBasementSection(basement, nextState, nextWinter, nextFloor)
      lastQuadrant = ''
      setViewDirection(lastOffsetX, lastOffsetZ)
      basement.visible = visible
      section.expansionMarkers.forEach(marker => { marker.visible = visible })
    },
    *communitySteps(nextWinter: boolean) {
      const visible = surface.visible
      disposeGroup(surface)
      surface.clear()
      community = yield* buildCommunitySteps(surface, nextWinter)
      surface.visible = visible
    },
  }
}
