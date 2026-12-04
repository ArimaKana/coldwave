export type Weather = 'sunny' | 'overcast' | 'blizzard' | 'typhoon'

export const WEATHER: Record<Weather, { name: string; icon: string; cooling: number }> = {
  sunny: { name: '晴天', icon: 'sun', cooling: 0 },
  overcast: { name: '阴天', icon: 'cloud', cooling: 0 },
  blizzard: { name: '暴雪', icon: 'snow', cooling: 8 },
  typhoon: { name: '台风', icon: 'wind', cooling: 4 },
}

// The disaster opens with a blizzard, then follows an endless, deterministic cycle.
const WINTER_CYCLE: readonly Weather[] = ['overcast', 'overcast', 'blizzard', 'overcast', 'typhoon', 'blizzard', 'overcast', 'typhoon']
export function weatherForDay(day: number): Weather {
  if (day <= 7) return 'sunny'
  if (day === 8) return 'blizzard'
  return WINTER_CYCLE[(day - 8) % WINTER_CYCLE.length]!
}
