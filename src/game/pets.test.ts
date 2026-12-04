import { describe, expect, it } from 'vitest'
import { BUILDINGS, FURNITURE_CATEGORIES } from './catalog'
import { createGame, moveBuilding, placeBuilding, recycleBuilding, rotateBuilding } from './engine'
import { autoExplore, beginManualExpedition, settleManualExpedition, type RaidResult } from './extraction'
import { parseSave, serializeSave } from './persistence'
import { buyPetTerrarium, findAutoPlacement, interactWithPet, PET_DEFS, PET_SPECIES, petFacilityDef, petFacilityStatus, rollPetDiscovery, SURFACE_LOCATION_IDS, TERRARIUM_SPECIES } from './pets'
import type { Pet, PetSpecies } from './types'

function winterGame(seed = 77, cheatMode = false) {
  const s = createGame(cheatMode, seed)
  Object.assign(s, { started: true, day: 8, credits: 5000 })
  s.resources = { food: 40, water: 40, fuel: 40, materials: 80, medicine: 10 }
  return s
}

function raidOutcome(outcome: RaidResult['outcome']): RaidResult {
  return { outcome, health: 90, ammo: 0, firstAid: 0, loot: { resources: { food: 3 }, equipment: {}, credits: 60 }, kills: 1, searched: 2, elapsed: 45 }
}

describe('animal discovery, survival facilities, greenhouse auto-placement and interaction', () => {
  it('defines all seven requested animals and registers matching survival facilities', () => {
    expect(PET_SPECIES).toEqual(['cat', 'dog', 'snake', 'gecko', 'hedgehog', 'redpanda', 'hamster'])
    expect(PET_SPECIES.map(sp => PET_DEFS[sp].speciesName)).toEqual(['猫', '狗', '蛇', '壁虎', '刺猬', '小熊猫', '仓鼠'])
    expect(TERRARIUM_SPECIES).toEqual(['snake', 'gecko', 'hedgehog', 'hamster'])
    expect(FURNITURE_CATEGORIES.some(c => c.id === 'pets')).toBe(true)

    for (const species of PET_SPECIES) {
      const def = PET_DEFS[species]
      const facility = petFacilityDef(species)
      expect(facility, species).toBeDefined()
      expect(facility.category).toBe('pets')
      expect(BUILDINGS.some(b => b.id === def.facility)).toBe(true)
      expect(def.requiresTerrarium).toBe((TERRARIUM_SPECIES as readonly string[]).includes(species))
      if (def.requiresTerrarium) expect(facility.watts).toBeGreaterThan(0)
    }
  })

  it('has a chance to discover all seven animals across auto exploration and successful manual extraction', () => {
    const locations = SURFACE_LOCATION_IDS
    const autoFound = new Set<PetSpecies>()
    for (let i = 0; i < 200; i++) {
      const seed = (Math.imul(i + 1, 2654435761) >>> 0) || 1
      const s = winterGame(seed)
      const res = autoExplore(s, locations[i % locations.length]!)
      expect(res.ok).toBe(true)
      if (res.report?.discoveredPet) {
        const pet = res.report.discoveredPet
        autoFound.add(pet.species)
        expect(s.pets).toEqual(PET_DEFS[pet.species].requiresTerrarium ? [] : [pet])
        expect(s.logs[0]?.text).toContain(pet.name)
      }
    }
    expect(autoFound.size).toBe(7)

    const manualFound = new Set<PetSpecies>()
    for (let i = 0; i < 200; i++) {
      const seed = (Math.imul(i + 501, 2654435761) >>> 0) || 1
      const s = winterGame(seed)
      const session = beginManualExpedition(s, locations[i % locations.length]!, { weapon: 'melee', magazines: 0, firstAid: 0, companionId: null }).session!
      const settlement = settleManualExpedition(s, session, raidOutcome('extracted'))
      if (settlement.discoveredPet) {
        const pet = settlement.discoveredPet
        manualFound.add(pet.species)
        expect(s.pets).toEqual(PET_DEFS[pet.species].requiresTerrarium ? [] : [pet])
        expect(s.logs[0]?.text).toContain(pet.name)
      }
      // Calling settlement again remains idempotent.
      const before = structuredClone(s)
      expect(settleManualExpedition(s, session, raidOutcome('extracted'))).toEqual(settlement)
      expect(s).toEqual(before)
    }
    expect(manualFound.size).toBe(7)
  })

  it.each(['timeout', 'defeated', 'abandoned'] as const)('never discovers pets when manual extraction ends in %s', outcome => {
    for (let i = 0; i < 40; i++) {
      const seed = (Math.imul(i + 1, 2654435761) >>> 0) || 1
      const s = winterGame(seed)
      const session = beginManualExpedition(s, 'park', { weapon: 'melee', magazines: 0, firstAid: 0, companionId: null }).session!
      const settlement = settleManualExpedition(s, session, raidOutcome(outcome))
      expect(settlement.discoveredPet).toBeUndefined()
      expect(s.pets).toHaveLength(0)
    }
  })

  it.each([['auto', .40, .18], ['manual', .50, .22]] as const)(
    'uses the increased %s discovery rates before and after adopting every species', (mode, firstChance, repeatChance) => {
      const s = winterGame(18, true)
      expect(rollPetDiscovery(s, 'park', mode, () => firstChance)).toBeNull()
      const firstRolls = [firstChance - .001, 0, .1, 0]
      expect(rollPetDiscovery(s, 'park', mode, () => firstRolls.shift()!)).toMatchObject({ species: 'cat' })

      for (const species of PET_SPECIES.filter(item => item !== 'cat')) {
        const pet: Pet = { id: `pet-${species}`, species, name: PET_DEFS[species].names[0]!, foundDay: 8, foundAt: 'park', bond: 15 }
        if (PET_DEFS[species].requiresTerrarium) expect(buyPetTerrarium(s, pet).ok).toBe(true)
        else s.pets.push(pet)
      }

      expect(rollPetDiscovery(s, 'park', mode, () => repeatChance)).toBeNull()
      const repeatRolls = [repeatChance - .001, 0, .2, 0]
      expect(rollPetDiscovery(s, 'park', mode, () => repeatRolls.shift()!)).toMatchObject({ species: 'cat' })
      expect(s.pets).toHaveLength(PET_SPECIES.length + 1)
    },
  )

  it.each(TERRARIUM_SPECIES)('buys and auto-places the greenhouse for %s even at zero actions, then allows manual repositioning', species => {
    const s = winterGame(42)
    s.actions = 0
    const pet: Pet = { id: `pet-${species}`, species, name: PET_DEFS[species].names[0]!, foundDay: 8, foundAt: 'park', bond: 15 }
    const def = petFacilityDef(species)
    const beforeCredits = s.credits
    const beforeMaterials = s.resources.materials

    const purchased = buyPetTerrarium(s, pet)
    expect(purchased.ok, purchased.message).toBe(true)
    expect(purchased.building?.kind).toBe(def.id)
    expect(s.credits).toBe(beforeCredits - def.price)
    expect(s.resources.materials).toBe(beforeMaterials - def.materials)
    expect(s.actions).toBe(0)
    expect(s.pets).toEqual([pet])
    expect(petFacilityStatus(s, s.pets[0]!).hasFacility).toBe(true)
    expect(parseSave(serializeSave(s))).toEqual(s)
    const afterPurchase = structuredClone(s)
    expect(buyPetTerrarium(s, pet).ok).toBe(false)
    expect(recycleBuilding(s, purchased.building!.uid)).toMatchObject({ ok: false, message: expect.stringContaining('对应温室') })
    expect(s).toEqual(afterPurchase)

    // Player can manually move and rotate the auto-placed greenhouse afterward for free.
    const nextSpot = findAutoPlacement(s, def.id)
    expect(nextSpot).not.toBeNull()
    expect(moveBuilding(s, purchased.building!.uid, nextSpot!.position, nextSpot!.rotation).ok).toBe(true)
    expect(rotateBuilding(s, purchased.building!.uid).ok).toBe(true)
    expect(parseSave(serializeSave(s))).toEqual(s)
  })

  it('refuses greenhouse auto-purchase atomically when funds are short or no empty space remains', () => {
    const s = winterGame(42)
    const snake: Pet = { id: 'pet-snake', species: 'snake', name: '小青', foundDay: 8, foundAt: 'park', bond: 15 }
    s.credits = 50
    const lowFunds = structuredClone(s)
    expect(buyPetTerrarium(s, snake).ok).toBe(false)
    expect(s).toEqual(lowFunds)
    s.credits = 5000
    s.resources.materials = 0
    const lowMaterials = structuredClone(s)
    expect(buyPetTerrarium(s, snake).ok).toBe(false)
    expect(s).toEqual(lowMaterials)

    // Fill every remaining non-door floor tile to test no-space handling.
    const full = createGame(true, 42)
    full.day = 8
    const hamster: Pet = { id: 'pet-hamster', species: 'hamster', name: '布丁', foundDay: 8, foundAt: 'residential', bond: 15 }
    while (true) {
      const spot = findAutoPlacement(full, 'stove')
      if (!spot) break
      expect(placeBuilding(full, 'stove', spot.position, spot.rotation).ok).toBe(true)
    }
    const beforeFull = structuredClone(full)
    expect(buyPetTerrarium(full, hamster)).toMatchObject({ ok: false, message: expect.stringContaining('空地') })
    expect(full).toEqual(beforeFull)
  })

  it('uses a vacant matching greenhouse immediately and treats an occupied greenhouse as unavailable', () => {
    const s = winterGame(15, true)
    const spot = findAutoPlacement(s, 'snaketerrarium')!
    expect(placeBuilding(s, 'snaketerrarium', spot.position, spot.rotation).ok).toBe(true)
    const rolls = [.05, .32, .2, .3]
    const roll = () => rolls.shift()!
    const pet = rollPetDiscovery(s, 'park', 'auto', roll)!
    expect(pet.species).toBe('snake')
    expect(s.pets).toEqual([pet])

    const extra = { ...pet, id: 'legacy-extra-snake' }
    s.pets.push(extra)
    expect(petFacilityStatus(s, extra).hasFacility).toBe(false)
    expect(interactWithPet(s, extra.id, 'feed').ok).toBe(false)
    expect(parseSave(serializeSave(s))?.pets).toEqual([pet])
  })

  it('filters unfunded legacy pets after restoring checkpoint references', () => {
    const s = winterGame(42)
    s.day = 9
    const snake: Pet = { id: 'pet-unhoused', species: 'snake', name: '小青', foundDay: 8, foundAt: 'park', bond: 15 }
    const cat: Pet = { id: 'pet-cat', species: 'cat', name: '橘宝', foundDay: 8, foundAt: 'park', bond: 30 }
    s.pets.push(snake, cat)
    const { previousDay, ...progress } = s
    s.previousDay = { ...progress, day: 8, pets: [cat] }
    const restored = parseSave(serializeSave(s))
    expect(restored?.pets).toEqual([cat])
    expect(restored?.previousDay?.pets).toEqual([cat])
  })

  it('supports petting and feeding interactions with bond growth and active-facility health bonuses', () => {
    const s = winterGame(19)
    s.health = 70
    s.pets.push({ id: 'pet-cat', species: 'cat', name: '橘宝', foundDay: 8, foundAt: 'residential', bond: 15 })

    // Petting without facility: +10 bond, +2 daily health.
    const first = interactWithPet(s, 'pet-cat', 'pet')
    expect(first.ok).toBe(true)
    expect(first.reaction).toContain('橘宝')
    expect(first.healthGain).toBe(2)
    expect(s.health).toBe(72)
    expect(s.pets[0]!.bond).toBe(25)

    // Repeat petting on the same day still gives a reaction & small bond boost without farming health.
    const repeat = interactWithPet(s, 'pet-cat', 'pet')
    expect(repeat.ok).toBe(true)
    expect(repeat.healthGain).toBe(0)
    expect(s.health).toBe(72)
    expect(s.pets[0]!.bond).toBe(27)

    // Build catbed survival facility and feed treat: -1 food, active facility bonus +5 health & +15 bond.
    const spot = findAutoPlacement(s, 'catbed')!
    expect(placeBuilding(s, 'catbed', spot.position, spot.rotation).ok).toBe(true)
    expect(petFacilityStatus(s, s.pets[0]!).active).toBe(true)
    const foodBefore = s.resources.food
    const fed = interactWithPet(s, 'pet-cat', 'feed')
    expect(fed.ok).toBe(true)
    expect(s.resources.food).toBe(foodBefore - 1)
    expect(fed.healthGain).toBe(5)
    expect(s.health).toBe(77)
    expect(s.pets[0]!.bond).toBe(42)

    // Feeding fails cleanly with 0 food.
    s.resources.food = 0
    expect(interactWithPet(s, 'pet-cat', 'feed').ok).toBe(false)
  })

  it('round-trips pets through saves and checkpoints, migrates legacy saves, and rejects malformed pet data', () => {
    const s = winterGame(99)
    let calls = 0
    const forcedRoll = () => (calls++ % 2 === 0 ? 0.01 : 0.04)
    const pet = rollPetDiscovery(s, 'park', 'auto', forcedRoll)
    expect(pet).not.toBeNull()
    const restored = parseSave(serializeSave(s))!
    expect(restored).toEqual(s)

    // Legacy save without `pets` migrates cleanly to `[]`.
    const legacy = JSON.parse(JSON.stringify(s))
    delete legacy.pets
    expect(parseSave(JSON.stringify(legacy))?.pets).toEqual([])

    // Invalid species or duplicate IDs are rejected.
    const badSpecies = JSON.parse(JSON.stringify(s))
    badSpecies.pets[0].species = 'dragon'
    expect(parseSave(JSON.stringify(badSpecies))).toBeNull()

    const dupIds = JSON.parse(JSON.stringify(s))
    dupIds.pets.push({ ...dupIds.pets[0] })
    expect(parseSave(JSON.stringify(dupIds))).toBeNull()
  })
})
