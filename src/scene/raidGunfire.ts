import type { FirearmId } from '../game/firearms'

export const GUNFIRE = {
  pistol: { kick: .55, recovery: .17, flashLife: .07, flashScale: 1.7, tracerWidth: 1.65 },
  rifle: { kick: .84, recovery: .24, flashLife: .085, flashScale: 2.5, tracerWidth: 2.25 },
  shotgun: { kick: 1, recovery: .30, flashLife: .095, flashScale: 3.1, tracerWidth: 1.45 },
} satisfies Record<FirearmId, { kick: number; recovery: number; flashLife: number; flashScale: number; tracerWidth: number }>

/** Start at full extension, cross the resting pose once, then settle exactly at zero. */
export function sampleGunRecoil(weapon: FirearmId, timeLeft: number) {
  if (timeLeft <= 0) return 0
  const { kick, recovery } = GUNFIRE[weapon]
  const remaining = Math.min(1, timeLeft / recovery)
  return kick * remaining * remaining * Math.cos((1 - remaining) * Math.PI * 1.5)
}
