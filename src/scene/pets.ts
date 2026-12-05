import { BoundingBox } from '@galacean/engine-math'
import * as Model from './model'
import { GRID_DEPTH, GRID_WIDTH } from '../game/catalog'
import { footprint } from '../game/engine'
import { buildingsOnFloor, floorOf, removedWallsOnFloor, roomsOnFloor, withFloor } from '../game/layout'
import { createNavigation, tileKey } from '../game/navigation'
import { petCoatFor } from '../game/petAppearance'
import { PET_DEFS, petFloor, petHomeBuilding, petsInShelter } from '../game/pets'
import { interactionTiles, sameTile } from '../game/residentActivities'
import { furnitureRotation } from '../game/rotation'
import type { Building, GameState, Pet, PetInteraction, PetSpecies, Position } from '../game/types'
import { disposeGroup } from './models'
import { animatePetRig, createPetModel, PET_INTERACTION_DURATION, type PetInteractionAnimation, type PetRig } from './petModels'

interface PetActor {
  pet: Pet
  rig: PetRig
  localBounds: Model.Bounds
  tile: Position
  path: Position[]
  remaining: number
  sequence: number
  time: number
  interaction: PetInteractionAnimation | null
  homeUid: string | null
  inTerrarium: boolean
}

const petWorld = (p: Position) => new Model.Vector3(p.x - 3.5, .49, p.z - 3.5)

function hashId(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0
  return h
}

function terrariumLocalOffset(species: PetSpecies): { x: number; y: number; z: number } {
  if (species === 'snake') return { x: .04, y: .66, z: .04 }
  if (species === 'gecko') return { x: .02, y: .74, z: .04 }
  if (species === 'hedgehog') return { x: .02, y: .64, z: .06 }
  return { x: .02, y: .66, z: .04 }
}

function positionInTerrarium(actor: PetActor, building: Building, wanderPhase = 0) {
  const size = footprint(building)
  const angle = furnitureRotation(building) * Math.PI / 2
  const base = terrariumLocalOffset(actor.pet.species)
  const swayX = actor.pet.species === 'hedgehog' || actor.pet.species === 'hamster'
    ? Math.sin(wanderPhase * .8) * .08 : 0
  const swayZ = actor.pet.species === 'hedgehog' || actor.pet.species === 'hamster'
    ? Math.cos(wanderPhase * .6) * .05 : 0
  const local = new Model.Vector3(base.x + swayX, 0, base.z + swayZ)
  local.rotateAround(new Model.Vector3(0, 1, 0), angle)
  actor.rig.root.position.set(
    building.x - GRID_WIDTH / 2 + size.width / 2 + local.x,
    .49 + base.y,
    building.z - GRID_DEPTH / 2 + size.depth / 2 + local.z,
  )
  actor.rig.root.rotation.y = angle + (actor.pet.species === 'gecko' ? .2 : 0) + Math.sin(wanderPhase * .5) * .25
}

export function createShelterPets(initial: GameState, initialFloor = 1) {
  const root = new Model.Group()
  root.name = 'pets'
  const actors = new Map<string, PetActor>()
  const worldBounds = new BoundingBox()
  let state = initial
  let activeFloor = initialFloor
  let layout = ''
  let navigation = createNavigation(initial, activeFloor)

  const busyTiles = (self?: PetActor) =>
    [...actors.values()].filter(a => a !== self && a.rig.root.visible && !a.inTerrarium).map(a => a.path.at(-1) ?? a.tile)

  function pickSpawnTile(id: string, exclude?: PetActor): Position {
    const reserved = new Set([
      ...(floorOf(state.player) === activeFloor ? [tileKey(state.player)] : []),
      ...busyTiles(exclude).map(tileKey),
    ])
    const free = navigation.freeTiles.filter(p => !reserved.has(tileKey(p)))
    const pool = free.length ? free : navigation.freeTiles
    if (!pool.length) return withFloor({ x: 3, z: 3 }, activeFloor)
    return { ...pool[hashId(id) % pool.length]! }
  }

  function placeActor(actor: PetActor) {
    const def = PET_DEFS[actor.pet.species]
    const home = petHomeBuilding(state, actor.pet)
    actor.homeUid = home?.uid ?? null
    if (petFloor(state, actor.pet) !== activeFloor) {
      actor.rig.root.visible = false
      actor.inTerrarium = false
      actor.interaction = null
      actor.path = []
      return
    }
    actor.rig.root.visible = true
    if (def.requiresTerrarium && home && floorOf(home) === activeFloor) {
      actor.inTerrarium = true
      actor.path = []
      actor.rig.body.position.y = 0
      actor.tile = withFloor({ x: home.x, z: home.z }, activeFloor)
      positionInTerrarium(actor, home, actor.time)
      return
    }
    actor.inTerrarium = false
    if (floorOf(actor.tile) !== activeFloor || navigation.occupied(actor.tile.x, actor.tile.z)) {
      actor.tile = pickSpawnTile(actor.pet.id, actor)
    }
    actor.path = []
    actor.rig.root.position.copyFrom(petWorld(actor.tile))
  }

  function sync(next: GameState, floor = activeFloor) {
    state = next
    activeFloor = Math.max(1, Math.min(next.floors, Math.floor(floor)))
    const floorRooms = roomsOnFloor(next, activeFloor)
    const floorBuildings = buildingsOnFloor(next, activeFloor)
    const nextLayout = JSON.stringify([activeFloor, floorRooms, removedWallsOnFloor(next, activeFloor), floorBuildings.map(b => [b.uid, b.kind, b.x, b.z, furnitureRotation(b)])])
    const layoutChanged = layout !== nextLayout
    layout = nextLayout
    if (layoutChanged) navigation = createNavigation(next, activeFloor)

    const sheltered = petsInShelter(next)
    const currentIds = new Set(sheltered.map(p => p.id))
    for (const [id, actor] of actors) {
      if (!currentIds.has(id)) {
        root.remove(actor.rig.root)
        disposeGroup(actor.rig.root)
        actors.delete(id)
      }
    }

    for (const [index, pet] of sheltered.entries()) {
      let actor = actors.get(pet.id)
      if (!actor) {
        const rig = createPetModel(pet.species, petCoatFor(pet))
        rig.root.userData.petId = pet.id
        rig.root.userData.petSpecies = pet.species
        const localBounds = new Model.Bounds().setFromObject(rig.root).expandByScalar(.24)
        root.add(rig.root)
        const tile = pickSpawnTile(pet.id)
        actor = {
          pet,
          rig,
          localBounds,
          tile,
          path: [],
          remaining: 1.5 + (index % 4),
          sequence: index,
          time: (hashId(pet.id) % 100) * .13,
          interaction: null,
          homeUid: null,
          inTerrarium: false,
        }
        actors.set(pet.id, actor)
        actor.rig.root.rotation.y = (hashId(pet.id) % 6) * .8
        placeActor(actor)
      } else {
        actor.pet = pet
        const home = petHomeBuilding(state, pet)
        if (layoutChanged || actor.homeUid !== (home?.uid ?? null)) {
          placeActor(actor)
        }
      }
    }
  }

  function planRoam(actor: PetActor) {
    const def = PET_DEFS[actor.pet.species]
    if (def.requiresTerrarium) {
      actor.remaining = 4
      return
    }
    const routes = navigation.search(actor.tile, 14)
    const unavailable = busyTiles(actor)
    const reserved = new Set(unavailable.map(tileKey))

    // Periodically stroll over to visit their bed / doghouse / bamboo perch.
    if (actor.sequence % 3 === 0) {
      const home = petHomeBuilding(state, actor.pet)
      if (home) {
        for (const tile of interactionTiles(state, home, routes.occupied)) {
          if (reserved.has(tileKey(tile))) continue
          const path = routes.pathTo(tile)
          if (path.length || sameTile(actor.tile, tile)) {
            actor.path = path
            actor.remaining = 6
            actor.sequence++
            return
          }
        }
      }
    }

    const free = navigation.freeTiles.filter(p => !reserved.has(tileKey(p)))
    for (let i = 0; i < Math.min(8, free.length); i++) {
      const tile = free[(hashId(actor.pet.id) + actor.sequence * 11 + i * 5) % free.length]!
      const path = routes.pathTo(tile)
      if (path.length && path.length <= 14) {
        actor.path = path
        actor.sequence++
        return
      }
    }
    actor.sequence++
    actor.remaining = 3.5
  }

  function update(dt: number) {
    for (const actor of actors.values()) {
      if (!actor.rig.root.visible) continue
      actor.time += dt
      if (actor.interaction) {
        actor.interaction.elapsed += dt
        if (actor.interaction.elapsed >= PET_INTERACTION_DURATION) actor.interaction = null
      }
      const def = PET_DEFS[actor.pet.species]
      let walking = false

      if (state.started && !state.gameOver) {
        if (actor.inTerrarium) {
          const home = state.buildings.find(b => b.uid === actor.homeUid)
          if (home) positionInTerrarium(actor, home, actor.time)
        } else if (!def.requiresTerrarium) {
          if (actor.path.length && !actor.interaction) {
            walking = true
            const nextTile = actor.path[0]!
            const target = petWorld(nextTile)
            const direction = target.clone().subtract(actor.rig.root.position)
            direction.y = 0
            const speed = actor.pet.species === 'dog' ? 1.75 : actor.pet.species === 'cat' ? 1.45 : 1.3
            if (direction.length() <= dt * speed) {
              actor.path.shift()
              actor.tile = { ...nextTile }
              actor.rig.root.position.copyFrom(target)
              if (!actor.path.length) actor.remaining = 3 + (actor.sequence % 4)
            } else {
              actor.rig.root.position.addScaledVector(direction.normalize(), dt * speed)
              actor.rig.root.rotation.y = Math.atan2(direction.x, direction.z)
            }
          } else if (!actor.interaction) {
            actor.remaining -= dt
            if (actor.remaining <= 0 && !state.event) planRoam(actor)
          }
        }
      }

      animatePetRig(actor.rig, actor.time, walking, actor.interaction)
    }
  }

  function pickPet(ray: Model.Ray): string | null {
    let bestId: string | null = null
    let bestDistance = Infinity
    for (const [id, actor] of actors) {
      if (!actor.rig.root.visible) continue
      actor.rig.root.updateWorldMatrix(true, false)
      BoundingBox.transform(actor.localBounds, actor.rig.root.matrixWorld, worldBounds)
      const distance = ray.intersectBox(worldBounds)
      if (distance >= 0 && distance < bestDistance) {
        bestDistance = distance
        bestId = id
      }
    }
    return bestId
  }

  function triggerInteract(petId: string, action: PetInteraction) {
    const actor = actors.get(petId)
    if (!actor?.rig.root.visible) return
    actor.interaction = { action, elapsed: 0 }
    actor.path = []
    actor.remaining = 3.5
  }

  function modelFor(petId: string | null | undefined): Model.Group | null {
    const actor = petId ? actors.get(petId) : undefined
    return actor?.rig.root.visible ? actor.rig.root : null
  }

  function bodyBounds(petId: string | null, bounds: Model.Bounds) {
    const actor = petId ? actors.get(petId) : undefined
    return !!actor?.rig.root.visible && !bounds.setFromObject(actor.rig.body).isEmpty()
  }

  function worldPosition(petId: string): Model.Vector3 | null {
    const actor = actors.get(petId)
    return actor?.rig.root.visible ? actor.rig.root.position.clone() : null
  }

  sync(initial, initialFloor)

  return {
    root,
    sync,
    update,
    pickPet,
    triggerInteract,
    modelFor,
    bodyBounds,
    worldPosition,
  }
}
