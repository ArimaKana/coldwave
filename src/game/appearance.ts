import type { CharacterAge, CharacterAppearance, CharacterGender, GameState, Hairstyle, Outfit } from './types'

export const OUTFITS: { id: Outfit; name: string; gender: CharacterGender; description: string }[] = [
  { id: 'puffer', name: '厚呢短外套', gender: 'male', description: '齐胯的厚呢外套、撞色里布与长条纹围巾' },
  { id: 'knit', name: '针织背心套装', gender: 'male', description: '浅色衬衣、撞色 V 领与短条纹围巾' },
  { id: 'workshirt', name: '翻领呢夹克', gender: 'male', description: '短毛呢夹克、翻领滚边与胸前金属扣' },
  { id: 'duffle', name: '宽领毛呢外套', gender: 'female', description: '下摆及大腿上段，搭配宽翻领和长条纹围巾' },
  { id: 'dress', name: '褶裙套装', gender: 'female', description: '浅色衬衣、针织背心与细褶裙摆' },
  { id: 'cape', name: '毛呢短斗篷', gender: 'female', description: '撞色滚边的短斗篷与条纹围巾' },
]
export const CLOTHING_COLORS = ['#a54350', '#3b7187', '#71836a', '#d39c55', '#8b6a9e', '#c98270', '#c8b99a', '#46586e']
const SKIN_COLORS = ['#f1d4b7', '#e5b995', '#d49b78', '#bb805f', '#98634e', '#704a3e']
// Art-direction settings used by the simulation, never player-facing controls.
export const HAIRSTYLES: { id: Hairstyle; name: string }[] = [
  { id: 'swept', name: '蓬松乱发' }, { id: 'crop', name: '利落短发' }, { id: 'bob', name: '齐肩短发' },
  { id: 'ponytail', name: '高马尾' }, { id: 'bun', name: '丸子头' }, { id: 'curly', name: '蓬松卷发' },
  { id: 'long', name: '中分长发' }, { id: 'twintails', name: '双马尾' },
]
const PONYTAIL_ALTERNATIVES: readonly Hairstyle[] = ['swept', 'crop', 'bun', 'curly']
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

export function characterHairstyle(appearance: CharacterAppearance): Hairstyle {
  const style = appearance.hairstyle ?? 'swept'
  if (style !== 'twintails' && style !== 'ponytail') return style
  if (appearance.age !== 'elder' && !appearance.beard) return style

  // Reuse the same alternative when rendering an older save with a ponytail style.
  const seed = characterSeed([appearance.skin, appearance.hair, appearance.gender, style].join(':'))
  return PONYTAIL_ALTERNATIVES[seed % PONYTAIL_ALTERNATIVES.length]!
}

export function generateAppearance(id: string, hints: { gender?: CharacterGender; age?: CharacterAge } = {}): CharacterAppearance {
  let seed = characterSeed(id)
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const gender = hints.gender ?? (random() < .5 ? 'male' : 'female')
  const ageRoll = random(), age = hints.age ?? (ageRoll < .18 ? 'child' : ageRoll < .36 ? 'elder' : 'adult')
  const wardrobe = OUTFITS.filter(o => o.gender === gender)
  const appearance: CharacterAppearance = { gender, age, outfit: wardrobe[Math.floor(random() * wardrobe.length)]!.id,
    color: CLOTHING_COLORS[Math.floor(random() * CLOTHING_COLORS.length)]!, skin: SKIN_COLORS[Math.floor(random() * SKIN_COLORS.length)]!,
    hair: age === 'elder' ? '#d3ccbd' : HAIR_COLORS[Math.floor(random() * HAIR_COLORS.length)]!, beard: age === 'elder',
    hairstyle: HAIRSTYLES[Math.floor(random() * HAIRSTYLES.length)]!.id }
  return { ...appearance, hairstyle: characterHairstyle(appearance) }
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
