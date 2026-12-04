import { expect, it } from 'vitest'
import { PET_COATS, petCoatFor } from '../game/petAppearance'
import { PET_SPECIES } from '../game/pets'
import type { PetSpecies } from '../game/types'
import { petPortrait } from './petPortrait'

// Suffixes from saved pet IDs using the original per-species coat ordering.
const savedCoats: Record<PetSpecies, Record<number, string>> = {
  cat: { 0: 'silver', 1: 'ginger', 2: 'tuxedo', 3: 'sand' },
  dog: { 0: 'cocoa', 1: 'sesame', 2: 'honey' },
  snake: { 0: 'jade', 1: 'amber', 3: 'sage' },
  gecko: { 0: 'leaf', 1: 'leopard' },
  hedgehog: { 0: 'chestnut' },
  redpanda: { 0: 'russet' },
  hamster: { 0: 'golden', 1: 'biscuit', 2: 'snow' },
}

it.each(PET_SPECIES)('resolves every saved %s coat to its matching baked portrait', species => {
  expect(Object.values(savedCoats[species]).sort()).toEqual(PET_COATS[species].map(coat => coat.id).sort())
  for (const [suffix, coat] of Object.entries(savedCoats[species])) {
    const pet = { species, id: `pet-${species}-8-${suffix}` }
    expect(petCoatFor(pet).id).toBe(coat)
    expect(petPortrait(pet)).toContain(`/${species}-${coat}.webp`)
  }
})
