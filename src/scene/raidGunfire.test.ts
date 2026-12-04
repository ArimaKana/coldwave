import { expect, it } from 'vitest'
import { initialPlayerAppearance } from '../game/appearance'
import { FIREARMS, FIREARM_IDS } from '../game/firearms'
import { createCharacter } from './characters'
import { Group } from './model'
import { disposeGroup } from './models'
import { mountCombatWeapon, updateCombatHumanoid, type HumanoidAnimState } from './raidAnimation'
import { GUNFIRE } from './raidGunfire'

it.each(FIREARM_IDS)('%s shows the full kick on a slow firing frame and settles before the next shot', weapon => {
  const actor = createCharacter(initialPlayerAppearance())
  const anim: HumanoidAnimState = {
    currentAngle: 0, legAngle: 0, walkCycle: 0, runBlend: 0, prevSpeed: 0, accelLean: 0,
    recoilTime: 0, pump: 0, meleeSwing: 0, hurt: 0, deathProgress: 0, blinkTime: 0,
  }
  mountCombatWeapon(actor, new Group(), anim)

  function pitches(dt: number) {
    anim.recoilTime = GUNFIRE[weapon].recovery
    const frames: number[] = []
    for (let time = 0; time < FIREARMS[weapon].cooldown; time += dt) {
      updateCombatHumanoid(actor, anim, {
        dt, weapon, targetAngle: 0, vx: 0, vz: 0, sprinting: false,
        dodgeProgress: 0, dodgeAngle: 0, searching: false, extracting: false, dead: false,
      })
      frames.push(anim.weaponPivot!.rotation.x)
    }
    return frames
  }

  try {
    const fast = pitches(1 / 60)
    const slow = pitches(1 / 20)
    expect(slow[0]).toBeCloseTo(fast[0]!)
    for (const frames of [fast, slow]) {
      expect(frames[0]).toBeLessThan(0)
      expect(frames[0]).toBe(Math.min(...frames))
      expect(Math.max(...frames)).toBeGreaterThan(0)
      expect(frames.at(-1)).toBe(0)
    }
  } finally {
    disposeGroup(actor)
  }
})
