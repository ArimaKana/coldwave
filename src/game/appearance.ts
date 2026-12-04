import type { CharacterAge, CharacterAppearance, CharacterGender, GameState, Hairstyle, Outfit } from './types'

export const OUTFITS: { id: Outfit; name: string; gender: CharacterGender; description: string }[] = [
  { id: 'puffer', name: '绗缝棉服', gender: 'male', description: '蓬松分格、立领与拉链口袋' },
  { id: 'knit', name: '拼色针织衫', gender: 'male', description: '罗纹领口、肩部拼色与细条纹' },
  { id: 'workshirt', name: '工装夹克', gender: 'male', description: '翻领、贴袋与铜色按扣' },
  { id: 'duffle', name: '羊角扣大衣', gender: 'female', description: '厚实毛呢、圆领与三枚羊角扣' },
  { id: 'dress', name: '针织连衣裙', gender: 'female', description: '细褶裙摆、腰带与保暖打底裤' },
  { id: 'cape', name: '披肩套装', gender: 'female', description: '柔软短披肩、内搭与长裤' },
]
export const CLOTHING_COLORS = ['#a54350', '#3b7187', '#71836a', '#d39c55', '#8b6a9e', '#c98270', '#c8b99a', '#46586e']
const SKIN_COLORS = ['#f1d4b7', '#e5b995', '#d49b78', '#bb805f', '#98634e', '#704a3e']
// Art-direction settings used by the simulation, never player-facing controls.
export const HAIRSTYLES: { id: Hairstyle; name: string }[] = [
  { id: 'swept', name: '偏分短发' }, { id: 'crop', name: '利落短发' }, { id: 'bob', name: '齐耳短发' },
  { id: 'ponytail', name: '高马尾' }, { id: 'bun', name: '丸子头' }, { id: 'curly', name: '蓬松卷发' },
]
export const HAIR_COLORS = ['#382b2d', '#674436', '#92623d', '#292c38', '#ba8d58', '#a45e39', '#d7bf88', '#d3ccbd', '#706779', '#793d47']
export const PLAYER_HAIR: Pick<CharacterAppearance, 'hair' | 'hairstyle'> = { hair: '#ba8d58', hairstyle: 'swept' }
export const PLAYER_SKIN = '#ecd8bf'
export const AGE_LABELS: Record<CharacterAge, string> = { child: '小孩', adult: '成人', elder: '老人' }
export const characterScale = (appearance: CharacterAppearance) => appearance.age === 'child' ? .72 : appearance.age === 'elder' ? .96 : 1

export function characterSeed(id: string) {
  let seed = 2166136261
  for (const char of id) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0
  return seed
}
export function generateAppearance(id: string, hints: { gender?: CharacterGender; age?: CharacterAge } = {}): CharacterAppearance {
  let seed = characterSeed(id)
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const gender = hints.gender ?? (random() < .5 ? 'male' : 'female')
  const ageRoll = random(), age = hints.age ?? (ageRoll < .18 ? 'child' : ageRoll < .36 ? 'elder' : 'adult')
  const wardrobe = OUTFITS.filter(o => o.gender === gender)
  const appearance: CharacterAppearance = { gender, age, outfit: wardrobe[Math.floor(random() * wardrobe.length)]!.id,
    color: CLOTHING_COLORS[Math.floor(random() * CLOTHING_COLORS.length)]!, skin: SKIN_COLORS[Math.floor(random() * SKIN_COLORS.length)]!,
    hair: age === 'elder' ? '#d3ccbd' : HAIR_COLORS[Math.floor(random() * HAIR_COLORS.length)]!, beard: age === 'elder' }
  return { ...appearance, hairstyle: HAIRSTYLES[Math.floor(random() * HAIRSTYLES.length)]!.id }
}

export function appearanceFor(s: GameState, id: string): CharacterAppearance {
  if (id === 'player') return s.playerAppearance ?? initialPlayerAppearance()
  return s.survivors.find(p => p.id === id)?.appearance ?? generateAppearance(id)
}

export function initialPlayerAppearance(): CharacterAppearance {
  return { ...generateAppearance('player', { gender: 'male', age: 'adult' }), skin: PLAYER_SKIN, ...PLAYER_HAIR }
}

export function validAppearance(value: unknown): value is CharacterAppearance {
  if (!value || typeof value !== 'object') return false
  const a = value as CharacterAppearance
  return ['male', 'female'].includes(a.gender) && ['child', 'adult', 'elder'].includes(a.age)
    && OUTFITS.some(o => o.id === a.outfit) && typeof a.beard === 'boolean'
    && (a.hairstyle === undefined || HAIRSTYLES.some(h => h.id === a.hairstyle))
    && [a.color, a.skin, a.hair].every(c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
}
