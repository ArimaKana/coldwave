import * as Model from './model'
import { appearanceFor, characterScale, characterSeed } from '../game/appearance'
import { footprint } from '../game/engine'
import { buildingsOnFloor, floorOf, removedWallsOnFloor, roomsOnFloor, withFloor } from '../game/layout'
import { powerStatus } from '../game/power'
import { furnitureRotation } from '../game/rotation'
import { furnitureAvailable, isBed, reachableInteraction, sameTile } from '../game/residentActivities'
import { createNavigation, tileKey, type NavigationSearch } from '../game/navigation'
import type { Building, CharacterAnimation, GameState, Position } from '../game/types'
import { createCharacter, updateCharacter } from './characters'
import { disposeGroup } from './models'
import { finishBuild } from './loading'
import type { Picker } from './view'

interface Task { mode: 'sleep' | 'operate' | 'talk'; building?: string; slot?: number; partner?: string }
interface Resident { id: string; model: Model.Group; appearance: string; tile: Position; path: Position[]; mode: CharacterAnimation; remaining: number; sequence: number; task?: Task; time: number }
export const residentWorld = (p: Position) => new Model.Vector3(p.x - 3.5, .49, p.z - 3.5)

export function createResidents(initial: GameState, onPlayerMove: (p: Position) => void, deferBuild = false) {
  const root = new Model.Group(); root.name = 'residents'
  const actors = new Map<string, Resident>()
  const pickBounds = new Model.Bounds()
  let state = initial, power = powerStatus(initial), layout = '', day = initial.day
  let navigation: ReturnType<typeof createNavigation>
  const busyTiles = (actor: Resident) => [...actors.values()].filter(a => a !== actor).map(a => a.path.at(-1) ?? a.tile)
  const release = (actor: Resident) => {
    const partner = actor.task?.partner ? actors.get(actor.task.partner) : undefined
    if (partner?.task?.partner === actor.id) {
      partner.task = undefined; partner.mode = 'idle'; partner.remaining = 3
      updateCharacter(partner.model, 0, 'idle', partner.time, true)
    }
    actor.path = []; actor.task = undefined; actor.mode = 'idle'; actor.remaining = 3
    actor.model.position.copyFrom(residentWorld(actor.tile))
    updateCharacter(actor.model, 0, 'idle', actor.time, true)
  }
  function updateState(next: GameState) {
    state = next
    const actor = actors.get('player')
    if (actor && !actor.path.length && !actor.task && !sameTile(actor.tile, next.player)) {
      actor.tile = { ...next.player }; actor.model.position.copyFrom(residentWorld(actor.tile))
    }
  }
  function sync(next: GameState) { finishBuild(syncSteps(next)) }
  function* syncSteps(next: GameState) {
    const restart = next.day < day
    const floor = floorOf(next.player)
    state = next; day = next.day; power = powerStatus(next)
    const floorRooms = roomsOnFloor(next, floor)
    const floorBuildings = buildingsOnFloor(next, floor)
    const nextLayout = JSON.stringify([floor, floorRooms, removedWallsOnFloor(next, floor), floorBuildings.map(b => [b.uid, b.kind, b.x, b.z, furnitureRotation(b)])])
    const changed = layout !== nextLayout; layout = nextLayout
    if (changed) navigation = createNavigation(next, floor)
    const ids = ['player', ...next.survivors.map(p => p.id)]
    for (const [id, actor] of actors) if (!ids.includes(id)) { root.remove(actor.model); disposeGroup(actor.model); actors.delete(id) }
    const free = navigation.freeTiles
    for (const [index, id] of ids.entries()) {
      const appearance = appearanceFor(state, id), key = JSON.stringify(appearance)
      let actor = actors.get(id)
      if (!actor) {
        const tile = id === 'player' ? { ...state.player } : free.find(p => ![...actors.values()].some(a => sameTile(a.tile, p))) ?? state.player
        const model = createCharacter(appearance); root.add(model)
        actor = { id, model, appearance: key, tile: { ...tile }, path: [], mode: 'idle', remaining: 2 + index % 5, sequence: index, time: (characterSeed(id) % 100) * .11 }
        actors.set(id, actor); model.position.copyFrom(residentWorld(tile)); model.rotation.y = Math.PI / 5
      } else if (actor.appearance !== key) {
        const model = createCharacter(appearance)
        model.position.copyFrom(actor.model.position); model.rotation.copyFrom(actor.model.rotation)
        root.remove(actor.model); disposeGroup(actor.model); actor.model = model; actor.appearance = key; root.add(model)
        updateCharacter(model, 0, actor.mode, actor.time, true)
      }
      actor.model.userData.residentId = id
      if (restart) { actor.tile = id === 'player' ? { ...state.player } : { ...(free[index] ?? state.player) }; release(actor) }
      if (changed) {
        if (floorOf(actor.tile) !== floor || navigation.occupied(actor.tile.x, actor.tile.z)) actor.tile = { ...(free.find(p => !busyTiles(actor!).some(b => sameTile(b, p))) ?? state.player) }
        release(actor)
      }
      if (actor.task?.building && !floorBuildings.some(b => b.uid === actor!.task!.building && furnitureAvailable(b, power))) release(actor)
      if (id === 'player') updateState(next)
      yield
    }
  }
  function face(actor: Resident, target: Position) {
    actor.model.rotation.y = Math.atan2(target.x - actor.tile.x, target.z - actor.tile.z)
  }
  function arrive(actor: Resident) {
    const task = actor.task
    if (!task) { actor.mode = 'idle'; actor.remaining = 3; return }
    const building = buildingsOnFloor(state, floorOf(actor.tile)).find(b => b.uid === task.building)
    if (building) {
      if (!furnitureAvailable(building, power)) { release(actor); return }
      const size = footprint(building)
      if (task.mode === 'sleep') {
        const scale = characterScale(appearanceFor(state, actor.id)), angle = furnitureRotation(building) * Math.PI / 2
        const offset = new Model.Vector3(building.kind === 'doublebed' ? (task.slot ? .43 : -.43) : 0, 0, .78 * scale).rotateAround(new Model.Vector3(0, 1, 0), angle)
        actor.model.position.set(building.x - 4 + size.width / 2 + offset.x, .49 + (building.kind === 'doublebed' ? .83 : .68 + (task.slot ?? 0) * .96), building.z - 4 + size.depth / 2 + offset.z)
        actor.model.rotation.y = angle
        // Once on the mattress, use the lying pose immediately; the joints keep
        // breathing from here, without sweeping a standing head through a bunk.
        updateCharacter(actor.model, 0, 'sleep', actor.time, true)
      } else face(actor, { x: building.x + (size.width - 1) / 2, z: building.z + (size.depth - 1) / 2 })
    } else if (task.partner) {
      const partner = actors.get(task.partner)
      if (!partner || partner.path.length || !['idle', 'talk'].includes(partner.mode) || Math.abs(partner.tile.x - actor.tile.x) + Math.abs(partner.tile.z - actor.tile.z) > 1) { release(actor); return }
      face(actor, partner.tile); face(partner, actor.tile)
      partner.mode = 'talk'; partner.task = { mode: 'talk', partner: actor.id }; partner.remaining = 7
    } else { release(actor); return }
    actor.mode = task.mode; actor.remaining = task.mode === 'sleep' ? 12 : 7
  }
  function assignFurniture(actor: Resident, b: Building, slot: number, routes: NavigationSearch, unavailable: Position[]) {
    if (!furnitureAvailable(b, power)) return false
    if ([...actors.values()].some(other => other !== actor && other.task?.building === b.uid && (!isBed(b) || other.task.slot === slot))) return false
    const goal = reachableInteraction(state, b, actor.tile, unavailable, routes)
    if (!goal) return false
    release(actor)
    actor.path = goal.path; actor.task = { mode: isBed(b) ? 'sleep' : 'operate', building: b.uid, slot }
    if (!actor.path.length) arrive(actor)
    return true
  }
  function assignTalk(actor: Resident, partner: Resident, routes: NavigationSearch, unavailable: Position[]) {
    if (actor === partner || partner.path.length || partner.task || partner.mode !== 'idle') return false
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const tile = withFloor({ x: partner.tile.x + dx!, z: partner.tile.z + dz! }, floorOf(actor.tile))
      if (navigation.occupied(tile.x, tile.z) || unavailable.some(p => sameTile(p, tile))) continue
      const path = routes.pathTo(tile)
      if (!path.length && !sameTile(actor.tile, tile)) continue
      release(actor); actor.path = path; actor.task = { mode: 'talk', partner: partner.id }
      partner.task = { mode: 'talk', partner: actor.id }
      partner.remaining = path.length / 1.4 + 9
      if (!path.length) arrive(actor)
      return true
    }
    return false
  }
  function plan(actor: Resident) {
    const mode = ['walk', 'operate', 'talk', 'idle', 'sleep'][actor.sequence++ % 5]
    if (mode === 'idle') { actor.remaining = 4; return }
    const routes = navigation.search(actor.tile, mode === 'walk' ? 18 : Infinity)
    const unavailable = busyTiles(actor)
    if (mode === 'operate' || mode === 'sleep') {
      const options = buildingsOnFloor(state, floorOf(actor.tile)).filter(b => furnitureAvailable(b, power) && isBed(b) === (mode === 'sleep'))
      for (let i = 0; i < options.length; i++) {
        const b = options[(i + actor.sequence) % options.length]!
        for (let slot = 0; slot < (isBed(b) ? 2 : 1); slot++) if (assignFurniture(actor, b, slot, routes, unavailable)) return
      }
    } else if (mode === 'talk') {
      for (const partner of actors.values()) if (assignTalk(actor, partner, routes, unavailable)) return
    } else if (mode === 'walk') {
      const reserved = new Set(unavailable.map(tileKey))
      const free = navigation.freeTiles.filter(p => !reserved.has(tileKey(p)))
      for (let i = 0; i < Math.min(8, free.length); i++) {
        const tile = free[(characterSeed(actor.id) + actor.sequence * 13 + i * 7) % free.length]!
        const path = routes.pathTo(tile)
        if (path.length && path.length <= 18) { actor.path = path; return }
      }
    }
    actor.remaining = 4
  }
  function update(dt: number) {
    let planned = false
    for (const actor of actors.values()) {
      actor.time += dt
      if (state.started && !state.gameOver) {
        if (actor.path.length) {
          const tile = actor.path[0]!, target = residentWorld(tile), direction = target.clone().subtract(actor.model.position)
          direction.y = 0
          const speed = actor.id === 'player' ? 1.8 : 1.4
          actor.mode = 'walk'
          if (direction.length() <= dt * speed) {
            actor.path.shift(); actor.tile = { ...tile }; actor.model.position.copyFrom(target)
            if (actor.id === 'player') onPlayerMove({ ...tile })
            if (!actor.path.length) arrive(actor)
          } else {
            actor.model.position.addScaledVector(direction.normalize(), dt * speed)
            actor.model.rotation.y = Math.atan2(direction.x, direction.z)
          }
        } else {
          actor.remaining -= dt
          if (actor.mode === 'talk' && actor.task?.partner) {
            const partner = actors.get(actor.task.partner)
            if (!partner || partner.path.length || Math.abs(partner.tile.x - actor.tile.x) + Math.abs(partner.tile.z - actor.tile.z) > 1) release(actor)
          }
          if (actor.remaining <= 0) {
            release(actor)
            if (!planned && !state.event) { plan(actor); planned = true }
          }
        }
      }
      updateCharacter(actor.model, dt, actor.mode, actor.time)
    }
  }
  function pick(picker: Picker) {
    if (!root.visible) return null
    const candidates = root.children.filter(model => {
      const { x, y, z } = model.position
      // Include the full height when standing and the full length when lying down.
      pickBounds.min.set(x - 1.85, y - .35, z - 1.85)
      pickBounds.max.set(x + 1.85, y + 1.85, z + 1.85)
      return picker.ray.intersectBox(pickBounds) >= 0
    })
    const hit = picker.intersectObjects(candidates)[0]
    if (!hit) return null
    let model: Model.Node = hit.object
    while (model.parent && model.parent !== root) model = model.parent
    return { id: model.userData.residentId as string, distance: hit.distance }
  }
  function headPosition(id: string, out: Model.Vector3) {
    if (root.visible) return actors.get(id)?.model.getObjectByName('head')?.getWorldPosition(out)
  }
  if (!deferBuild) sync(initial)
  return {
    root, sync, syncSteps, updateState, update, pick, headPosition,
    get player() { return actors.get('player')!.model },
  }
}
