import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createGame, digFloor, occupied, placeBuilding } from '../game/engine'
import { floorOf } from '../game/layout'
import { buyPetTerrarium, findAutoPlacement, PET_DEFS, PET_SPECIES, petFloor, TERRARIUM_SPECIES } from '../game/pets'
import type { GameState, Pet, PetSpecies } from '../game/types'
import { createFacility } from './furnishings'
import * as Model from './model'
import { disposeGroup } from './models'
import { createShelterPets } from './pets'

function addShelteredPet(state: GameState, species: PetSpecies) {
  const pet: Pet = { id: `pet-${species}`, species, name: PET_DEFS[species].names[0]!, foundDay: state.day, foundAt: 'park', bond: 15 }
  if (PET_DEFS[species].requiresTerrarium) expect(buyPetTerrarium(state, pet).ok).toBe(true)
  else state.pets.push(pet)
}

function mockCanvas2d() {
  const noop = () => {}
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    closePath: noop,
    stroke: noop,
    fill: noop,
  }
}

describe('3D shelter pets and survival facilities', () => {
  beforeAll(() => {
    vi.stubGlobal('document', {
      createElement: () => ({ width: 256, height: 256, getContext: () => mockCanvas2d() }),
    })
  })
  afterAll(() => {
    vi.unstubAllGlobals()
  })
  it('builds valid 3D geometry for all seven survival facilities and all seven animal species', () => {
    const s = createGame(true, 123)
    s.day = 8
    for (const species of PET_SPECIES) {
      const facility = createFacility(PET_DEFS[species].facility, true)
      facility.updateWorldMatrix(true, true)
      const bounds = new Model.Bounds().setFromObject(facility)
      expect(bounds.isEmpty(), species).toBe(false)
      disposeGroup(facility)

      addShelteredPet(s, species)
    }

    const pets = createShelterPets(s)
    expect(pets.root.children).toHaveLength(7)
    pets.update(0.1)
    for (const pet of s.pets) {
      const model = pets.modelFor(pet.id)!
      expect(model).not.toBeNull()
      model.updateWorldMatrix(true, true)
      model.traverse(node => expect(node.matrixWorld.elements.every(Number.isFinite)).toBe(true))
    }
    disposeGroup(pets.root)
  })

  it('only renders terrarium species with matching homes and supports ray picking and interaction hearts', () => {
    const s = createGame(true, 55)
    s.day = 8
    for (const species of TERRARIUM_SPECIES) {
      s.pets.push({ id: `pet-${species}`, species, name: PET_DEFS[species].names[0]!, foundDay: 8, foundAt: 'park', bond: 15 })
    }

    const pets = createShelterPets(s)
    // Unsupported animals in old saves should never spawn in the shelter.
    for (const species of TERRARIUM_SPECIES) {
      expect(pets.modelFor(`pet-${species}`)).toBeNull()
    }

    const discovered = s.pets.splice(0)
    for (const pet of discovered) expect(buyPetTerrarium(s, pet).ok).toBe(true)
    pets.sync(s)
    pets.update(0.05)

    for (const species of TERRARIUM_SPECIES) {
      const id = `pet-${species}`
      const model = pets.modelFor(id)!
      expect(model.position.y).toBeGreaterThan(1.0)

      const ray = new Model.Ray(new Model.Vector3(model.position.x, 12, model.position.z), new Model.Vector3(0, -1, 0))
      expect(pets.pickPet(ray)).toBe(id)

      pets.triggerInteract(id, 'pet')
      pets.update(0.1)
      expect(model.getObjectByName('pet-hearts')!.visible).toBe(true)
    }

    // After interaction duration elapses, floating hearts hide cleanly.
    for (let i = 0; i < 90; i++) pets.update(0.05)
    for (const species of TERRARIUM_SPECIES) {
      expect(pets.modelFor(`pet-${species}`)!.getObjectByName('pet-hearts')!.visible).toBe(false)
    }
    disposeGroup(pets.root)
  })

  it('plays separate feeding and petting motions for every species and resets the props when actions change', () => {
    const s = createGame(true, 66)
    for (const species of PET_SPECIES) addShelteredPet(s, species)
    const pets = createShelterPets(s)
    const models = s.pets.map(pet => {
      const model = pets.modelFor(pet.id)!
      return {
        head: model.getObjectByName('pet-head')!,
        snack: model.getObjectByName('pet-snack')!,
        hand: model.getObjectByName('petting-hand')!,
        hearts: model.getObjectByName('pet-hearts')!,
      }
    })

    for (const pet of s.pets) pets.triggerInteract(pet.id, 'feed')
    pets.update(.45)
    for (const { snack, hand, hearts } of models) {
      expect(snack.visible).toBe(true)
      expect(snack.scale.x).toBeCloseTo(1)
      expect(hand.visible).toBe(false)
      expect(hearts.visible).toBe(false)
    }
    pets.update(.52)
    for (const { head, snack } of models) {
      expect(head.rotation.x).toBeGreaterThan(.35)
      expect(snack.scale.x).toBeLessThan(.8)
    }

    for (const pet of s.pets) pets.triggerInteract(pet.id, 'pet')
    pets.update(.57)
    for (const { head, snack, hand, hearts } of models) {
      expect(head.rotation.z).toBeGreaterThan(.12)
      expect(snack.visible).toBe(false)
      expect(hand.visible).toBe(true)
      expect(hearts.visible).toBe(true)
    }

    for (let i = 0; i < 50; i++) pets.update(.05)
    for (const { snack, hand, hearts } of models) {
      expect([snack.visible, hand.visible, hearts.visible]).toEqual([false, false, false])
    }
    disposeGroup(pets.root)
  })

  it('lets free-roaming cats, dogs, and red pandas walk across valid floor tiles without entering obstacles', () => {
    const s = createGame(true, 77)
    s.day = 8
    for (const species of ['cat', 'dog', 'redpanda'] as const) {
      s.pets.push({ id: `pet-${species}`, species, name: PET_DEFS[species].names[0]!, foundDay: 8, foundAt: 'residential', bond: 15 })
    }
    const pets = createShelterPets(s)
    const initialPositions = s.pets.map(p => pets.worldPosition(p.id)!.clone())
    for (let i = 0; i < 600; i++) {
      pets.update(1 / 30)
      for (const pet of s.pets) {
        const pos = pets.worldPosition(pet.id)!
        expect(occupied(s, Math.floor(pos.x + 4), Math.floor(pos.z + 4))).toBe(false)
      }
    }
    const movedCount = s.pets.filter((p, idx) => Model.Vector3.distance(pets.worldPosition(p.id)!, initialPositions[idx]!) > 0.2).length
    expect(movedCount).toBeGreaterThan(0)
    disposeGroup(pets.root)
  })

  it('auto-places a pet greenhouse on a lower floor when B1 is full and filters pet visibility by active floor', () => {
    const s = createGame(true, 91)
    s.day = 9
    // Fill every empty tile on B1, then dig down to B2.
    while (true) {
      const spot = findAutoPlacement(s, 'stove')
      if (!spot) break
      expect(placeBuilding(s, 'stove', spot.position, spot.rotation).ok).toBe(true)
    }
    expect(digFloor(s).ok).toBe(true)
    const pet: Pet = { id: 'pet-b2-snake', species: 'snake', name: '小青', foundDay: 9, foundAt: 'park', bond: 15 }
    const purchased = buyPetTerrarium(s, pet)
    expect(purchased.ok, purchased.message).toBe(true)
    expect(floorOf(purchased.building!)).toBe(2)
    expect(petFloor(s, s.pets[0]!)).toBe(2)

    const pets = createShelterPets(s, 1)
    expect(pets.modelFor('pet-b2-snake')).toBeNull()
    expect(pets.worldPosition('pet-b2-snake')).toBeNull()

    pets.sync(s, 2)
    const model = pets.modelFor('pet-b2-snake')!
    expect(model).not.toBeNull()
    expect(model.visible).toBe(true)
    const ray = new Model.Ray(new Model.Vector3(model.position.x, 12, model.position.z), new Model.Vector3(0, -1, 0))
    expect(pets.pickPet(ray)).toBe('pet-b2-snake')
    disposeGroup(pets.root)
  })
})
