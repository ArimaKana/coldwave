import type { FirearmId } from '../game/firearms'

interface Gunfire {
  kick: number
  recovery: number
  flashLife: number
  flashScale: number
  flashAspect: number
  tracerWidth: number
  tracerLife: number
  hue: 'gold' | 'frost' | 'ember'
}

export const GUNFIRE = {
  pistol: { kick: .55, recovery: .17, flashLife: .114, flashScale: 1.85, flashAspect: .71, tracerWidth: .68, tracerLife: .18, hue: 'gold' },
  rifle: { kick: .84, recovery: .24, flashLife: .14, flashScale: 2.68, flashAspect: .55, tracerWidth: .92, tracerLife: .22, hue: 'frost' },
  shotgun: { kick: 1, recovery: .30, flashLife: .155, flashScale: 2.42, flashAspect: 1.07, tracerWidth: .43, tracerLife: .175, hue: 'ember' },
} satisfies Record<FirearmId, Gunfire>

/** Start at full extension, cross the resting pose once, then settle exactly at zero. */
export function sampleGunRecoil(weapon: FirearmId, timeLeft: number) {
  if (timeLeft <= 0) return 0
  const { kick, recovery } = GUNFIRE[weapon]
  const remaining = Math.min(1, timeLeft / recovery)
  return kick * remaining * remaining * Math.cos((1 - remaining) * Math.PI * 1.5)
}
