import { petCoatFor } from '../game/petAppearance'
import type { Pet } from '../game/types'

const portraits = import.meta.glob<string>('../assets/pets/*.webp', {
  eager: true, import: 'default', query: '?url&no-inline',
})

export function petPortrait(pet: Pick<Pet, 'id' | 'species'>) {
  return portraits[`../assets/pets/${pet.species}-${petCoatFor(pet).id}.webp`]
}
