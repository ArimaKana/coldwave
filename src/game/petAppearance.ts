import type { Pet, PetSpecies } from './types'

export interface PetCoat {
  id: string
  main: string
  light: string
  marking: string
  accent: string
}

// Keep each species' coats in their original seed order for pets in existing saves.
export const PET_COATS = {
  cat: [
    { id: 'ginger', main: '#df8946', light: '#f5e6d2', marking: '#a6522b', accent: '#e8a298' },
    { id: 'tuxedo', main: '#454952', light: '#f0ece6', marking: '#292d36', accent: '#d99890' },
    { id: 'sand', main: '#e8d4b8', light: '#f8f1e6', marking: '#bc956d', accent: '#e6a89e' },
    { id: 'silver', main: '#9aa4ae', light: '#eef2f5', marking: '#636d7a', accent: '#d89fa0' },
  ],
  dog: [
    { id: 'sesame', main: '#d9914a', light: '#f4e4ca', marking: '#945435', accent: '#bd4650' },
    { id: 'honey', main: '#e2b76e', light: '#f7ecd6', marking: '#a07245', accent: '#427f9c' },
    { id: 'cocoa', main: '#8a5b3c', light: '#e7ccb1', marking: '#613d32', accent: '#4c8e6a' },
  ],
  redpanda: [{ id: 'russet', main: '#c65d36', light: '#fae9cf', marking: '#44302b', accent: '#8c3d2a' }],
  snake: [
    { id: 'jade', main: '#59a76b', light: '#d1e8ae', marking: '#346d52', accent: '#efc66a' },
    { id: 'amber', main: '#d88845', light: '#f4d9a6', marking: '#984b34', accent: '#f2ca67' },
    { id: 'sage', main: '#88b782', light: '#e1ebc7', marking: '#507959', accent: '#e4be66' },
  ],
  gecko: [
    { id: 'leaf', main: '#7dbd69', light: '#dfefba', marking: '#be6748', accent: '#e7ba67' },
    { id: 'leopard', main: '#e6b84c', light: '#faecc2', marking: '#764832', accent: '#e9ac5b' },
  ],
  hedgehog: [{ id: 'chestnut', main: '#855f4b', light: '#ecd6b9', marking: '#503c35', accent: '#e1c79c' }],
  hamster: [
    { id: 'golden', main: '#dda05a', light: '#f7eee0', marking: '#b37b43', accent: '#dfa29a' },
    { id: 'biscuit', main: '#e8cc8c', light: '#fbf4e4', marking: '#be9a68', accent: '#dfa69e' },
    { id: 'snow', main: '#ece8e0', light: '#faf8f4', marking: '#b9b2ad', accent: '#e4aaa5' },
  ],
} satisfies Record<PetSpecies, PetCoat[]>

export function petCoatFor({ id, species }: Pick<Pet, 'id' | 'species'>): PetCoat {
  let hash = 2166136261
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619)
  const coats = PET_COATS[species]
  return coats[(hash >>> 0) % coats.length]!
}
