import * as Model from './model'
import type { RaidWeapon } from '../game/extraction'
import { isFirearm } from '../game/firearms'
import type { RaidEnemyAiState, RaidTelegraphKind } from '../game/raid'
import { getCharacterRig } from './characters'
import { sampleGunRecoil } from './raidGunfire'
import type { BeastRig, DroneRig, WheelbotRig } from './raidModels'

export interface HumanoidAnimState {
  currentAngle: number
  legAngle: number
  walkCycle: number
  runBlend: number
  prevSpeed: number
  accelLean: number
  recoilTime: number
  pump: number
  meleeSwing: number
  hurt: number
  deathProgress: number
  blinkTime: number
  weaponPivot?: Model.Group
  weaponPump?: Model.Node
}

export interface HumanoidAnimInput {
  dt: number
  targetAngle: number
  vx: number
  vz: number
  weapon: RaidWeapon
  sprinting: boolean
  dodgeProgress: number
  dodgeAngle: number
  searching: boolean
  reviving?: boolean
  extracting: boolean
  dead: boolean
  isAimingTelegraph?: boolean
}

export interface BeastAnimState {
  currentAngle: number
  strideCycle: number
  hurt: number
  deathProgress: number
  rearAmount: number
  slamSnap: number
}

export interface BeastAnimInput {
  dt: number
  time: number
  targetAngle: number
  speed: number
  aiState: RaidEnemyAiState
  telegraphKind?: RaidTelegraphKind
  telegraphFrac: number
  dead: boolean
}

function wrapAngle(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

function lerpAngle(from: number, to: number, t: number) {
  return from + wrapAngle(to - from) * t
}

/** Mounts a weapon onto the character's spine aim rig so arms, recoil, and pump-action move together. */
export function mountCombatWeapon(characterRoot: Model.Group, weaponMesh: Model.Group, anim: HumanoidAnimState) {
  const rig = getCharacterRig(characterRoot)
  if (!rig) {
    characterRoot.add(weaponMesh)
    return
  }
  if (!anim.weaponPivot) {
    const pivot = new Model.Group()
    pivot.name = 'combat-weapon-pivot'
    pivot.position.set(.16, .01, .2)
    rig.spine.add(pivot)
    anim.weaponPivot = pivot
  }
  anim.weaponPivot.clear()
  anim.weaponPivot.add(weaponMesh)
  anim.weaponPump = weaponMesh.userData.pump as Model.Node | undefined
}

/**
 * Expressive Duckov-style tactical humanoid animation driver with:
 * - True upper/lower body split (legs run in movement direction while torso & weapon aim smoothly at target!)
 * - Springy bouncy chibi stride with squash-and-stretch, hip waddle & asymmetric knee-lift + heel-kick
 * - Secondary delayed head bob & start/stop momentum lean
 */
export function updateCombatHumanoid(root: Model.Group, anim: HumanoidAnimState, input: HumanoidAnimInput) {
  const rig = getCharacterRig(root)
  const { dt } = input
  anim.blinkTime += dt
  const kick = isFirearm(input.weapon) ? sampleGunRecoil(input.weapon, anim.recoilTime) : 0
  anim.recoilTime = Math.max(0, anim.recoilTime - dt)
  anim.pump = Math.max(0, anim.pump - dt * 2.5)
  anim.meleeSwing = Math.max(0, anim.meleeSwing - dt * 3.8)
  anim.hurt = Math.max(0, anim.hurt - dt * 5.2)

  const speed = Math.hypot(input.vx, input.vz)
  const moving = speed > .22
  const desiredAim = input.dodgeProgress > 0 ? input.dodgeAngle : input.targetAngle
  const turnSpeed = input.dodgeProgress > 0 ? 28 : 22
  anim.currentAngle = lerpAngle(anim.currentAngle, desiredAim, 1 - Math.exp(-dt * turnSpeed))

  // Lower body (legs & hips) turns naturally toward travel direction while upper body tracks aim!
  let strideDir = 1
  let targetLegAngle = anim.currentAngle
  if (input.dodgeProgress > 0) {
    targetLegAngle = input.dodgeAngle
  } else if (moving && !input.searching && !input.reviving) {
    const moveAngle = Math.atan2(input.vz, input.vx)
    const rel = wrapAngle(anim.currentAngle - moveAngle)
    if (Math.abs(rel) > Math.PI * .58) {
      // Agile combat backpedal: legs face opposite of movement while swinging in reverse
      targetLegAngle = wrapAngle(moveAngle + Math.PI)
      strideDir = -1
    } else {
      targetLegAngle = moveAngle
      strideDir = 1
    }
  }
  anim.legAngle = lerpAngle(anim.legAngle, targetLegAngle, 1 - Math.exp(-dt * (moving ? 14 : 11)))
  root.rotation.y = Math.PI / 2 - anim.legAngle

  if (!rig) return

  const blend = 1 - Math.exp(-Math.min(dt, .05) * 18)
  const approach = (a: number, b: number, factor = blend) => Model.lerp(a, b, factor)

  rig.motion.position.z = 0
  if (input.dead) {
    anim.deathProgress = Math.min(1, anim.deathProgress + dt * 3.2)
    const p = 1 - Math.pow(1 - anim.deathProgress, 3)
    rig.motion.position.y = Model.lerp(0, .14, p)
    rig.motion.rotation.x = Model.lerp(0, -Math.PI / 2, p)
    rig.motion.rotation.z = Model.lerp(0, .28, p)
    rig.motion.scale.set(1, 1, 1)
    rig.spine.rotation.set(0, 0, 0)
    rig.head.rotation.set(.18 * p, .35 * p, 0)
    for (let i = 0; i < 2; i++) {
      rig.arms[i]!.rotation.set(-.5 * p, 0, (i ? .85 : -.85) * p)
      rig.elbows[i]!.rotation.x = -.4 * p
      rig.legs[i]!.rotation.x = (i ? .25 : -.15) * p
      rig.knees[i]!.rotation.x = .3 * p
      rig.eyes[i]!.scale.y = .08
    }
    if (anim.weaponPivot) anim.weaponPivot.visible = false
    return
  }

  anim.deathProgress = 0
  if (anim.weaponPivot) anim.weaponPivot.visible = true

  const blink = anim.blinkTime % 4.1
  const eyeScale = anim.hurt > .25 ? .2 : blink > 3.92 ? .14 + Math.abs(blink - 4.01) / .09 * .86 : 1
  for (let i = 0; i < 2; i++) rig.eyes[i]!.scale.y = approach(rig.eyes[i]!.scale.y, eyeScale)

  // Tactical Dodge Roll (360° tucked forward somersault)
  if (input.dodgeProgress > 0) {
    const t = input.dodgeProgress
    const arc = Math.sin(t * Math.PI)
    // The rig origin is at the feet. Rotate around the tucked torso to keep the roll above ground.
    const pitch = t * Math.PI * 2
    rig.motion.position.y = .72 * (1 - Math.cos(pitch)) + arc * .14
    rig.motion.position.z = -.72 * Math.sin(pitch)
    rig.motion.rotation.x = pitch
    rig.motion.rotation.z = 0
    rig.spine.rotation.set(.38, 0, 0)
    rig.head.rotation.set(.48, 0, 0)
    for (let i = 0; i < 2; i++) {
      rig.arms[i]!.rotation.set(-1.35, 0, i ? -.35 : .35)
      rig.elbows[i]!.rotation.x = -1.2
      rig.legs[i]!.rotation.x = -1.1
      rig.knees[i]!.rotation.x = 1.4
    }
    const squash = 1 + (arc - .35) * .14
    rig.motion.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash))
    if (anim.weaponPivot) {
      anim.weaponPivot.position.set(.18, -.05, .14)
      anim.weaponPivot.rotation.set(.4, -.3, 0)
    }
    return
  }

  // Smooth run energy + start/stop acceleration lean for weighty, organic feel
  const speedNorm = Model.clamp(speed / 4.2, 0, 1.35)
  anim.runBlend = approach(anim.runBlend, moving ? Math.min(1.3, speedNorm) : 0, 1 - Math.exp(-dt * 12))
  const rawAccel = dt > .001 ? Model.clamp((speed - anim.prevSpeed) / dt * .018, -.16, .18) : 0
  anim.accelLean = approach(anim.accelLean, rawAccel, 1 - Math.exp(-dt * 10))
  anim.prevSpeed = speed

  const strideFreq = input.sprinting ? 14.8 : 11.4
  if (anim.runBlend > .04) {
    anim.walkCycle += dt * strideFreq * (.65 + .45 * Math.min(1.25, speedNorm)) * strideDir
  }

  const run = Math.min(1, anim.runBlend)
  const sprintBoost = input.sprinting ? 1 : 0
  const phase = anim.walkCycle
  const s = Math.sin(phase)
  const c = Math.cos(phase)
  const hopWave = Math.pow(Math.abs(s), .72) // Snappy push-off, buoyant airtime!
  const breathe = Math.sin(anim.blinkTime * 2.8)

  // Squash on foot plant (|s| near 0), stretch at apex (|s| near 1)!
  const strideStretch = run * (hopWave - .45) * (input.sprinting ? .115 : .072)
  const hurtPunch = anim.hurt * .11
  const sy = 1 + strideStretch - hurtPunch * .75
  const sxz = 1 / Math.sqrt(Math.max(.75, sy)) + hurtPunch * .5
  rig.motion.scale.set(approach(rig.motion.scale.x, sxz), approach(rig.motion.scale.y, sy), approach(rig.motion.scale.z, sxz))

  // Compute upper-body counter-twist so weapon & head track aimAngle seamlessly while legs run!
  // Note: world rotation.y = PI/2 - legAngle; increasing local spine.rotation.y turns right (-aimAngle).
  const aimOffset = wrapAngle(anim.legAngle - anim.currentAngle)
  const torsoTwist = Model.clamp(aimOffset, -1.15, 1.15)
  const headExtraYaw = Model.clamp(aimOffset - torsoTwist, -.45, .45)

  // Lively chibi locomotion body language
  let motionY = run > .02 ? hopWave * (input.sprinting ? .145 : .088) * run : breathe * .009
  let motionRoll = s * .078 * run * (1 + sprintBoost * .35)
  let spineX = (run * (input.sprinting ? .3 : .15) * strideDir) + anim.accelLean + .03 - kick * .38 - anim.hurt * .26
  let spineY = torsoTwist + c * .12 * run
  let spineZ = -s * .065 * run + breathe * .014

  // Secondary delayed head bob & tilt (gives massive personality!)
  const headLagBounce = Math.abs(Math.sin(phase - .55)) * .085 * run
  let headX = -spineX * .42 + headLagBounce
  let headY = headExtraYaw - c * .07 * run
  let headZ = -motionRoll * .55

  // Asymmetric high-knee lift + trailing heel-kick leg kinematics!
  const legScale = Math.max(.86, rig.stride) * (input.sprinting ? 1.08 : .9) * run
  const leftSwing = Math.sin(phase)
  const rightSwing = Math.sin(phase + Math.PI)
  let leftLeg = (leftSwing < 0 ? leftSwing * 1.12 : leftSwing * .92) * legScale
  let rightLeg = (rightSwing < 0 ? rightSwing * 1.12 : rightSwing * .92) * legScale
  // Knee folds high when lifting thigh forward AND kicks heel up on rear push-off!
  let leftKnee = run * (Math.max(0, -leftSwing) * 1.15 + Math.max(0, leftSwing) * .58) * (1 + sprintBoost * .2)
  let rightKnee = run * (Math.max(0, -rightSwing) * 1.15 + Math.max(0, rightSwing) * .58) * (1 + sprintBoost * .2)

  let leftArmX = -.08, rightArmX = -.08
  let leftSpread = -.2, rightSpread = .2
  let leftElbow = -.15, rightElbow = -.15

  if (input.reviving) {
    const charge = Math.sin(anim.blinkTime * 9)
    motionY = -.19
    motionRoll = 0
    spineX = .52
    spineY = torsoTwist * .25
    headX = .22
    leftLeg = -.52; rightLeg = .42
    leftKnee = .95; rightKnee = .72
    leftArmX = -1.32 + charge * .12
    rightArmX = -1.32 + charge * .12
    leftElbow = -.42 - charge * .1
    rightElbow = -.42 - charge * .1
    leftSpread = -.1; rightSpread = .1
    if (anim.weaponPivot) {
      anim.weaponPivot.position.set(.24, -.12, .05)
      anim.weaponPivot.rotation.set(.9, -.4, .2)
    }
  } else if (input.searching) {
    const rummage = Math.sin(anim.blinkTime * 11)
    motionY = -.17
    motionRoll = 0
    spineX = .44
    spineY = torsoTwist * .4
    headX = .18
    leftLeg = -.45; rightLeg = .35
    leftKnee = .85; rightKnee = .65
    leftArmX = -1.2 + rummage * .22
    rightArmX = -1.2 - rummage * .22
    leftElbow = -.55 - rummage * .15
    rightElbow = -.55 + rummage * .15
    leftSpread = -.06; rightSpread = .06
    if (anim.weaponPivot) {
      anim.weaponPivot.position.set(.24, -.12, .05)
      anim.weaponPivot.rotation.set(.9, -.4, .2)
    }
  } else if (input.weapon === 'unarmed') {
    const jab = Math.sin(anim.meleeSwing * Math.PI)
    rightArmX = -.66 + rightSwing * .48 * run - jab * .98
    rightElbow = -.92 + jab * .78
    rightSpread = .15
    leftArmX = -.73 + leftSwing * .46 * run
    leftElbow = -1
    leftSpread = -.18
    spineY -= jab * .28
    spineX += jab * .12
  } else if (input.weapon === 'axe') {
    if (anim.meleeSwing > 0) {
      const p = 1 - anim.meleeSwing
      let swingAngle = 0
      if (p < .2) swingAngle = Model.lerp(.45, 1.3, p / .2)
      else if (p < .58) {
        const u = (p - .2) / .38
        swingAngle = Model.lerp(1.3, -1.5, 1 - Math.pow(1 - u, 3))
      } else swingAngle = Model.lerp(-1.5, .35, (p - .58) / .42)
      spineY = torsoTwist + swingAngle * .58
      spineX += .16
      rightArmX = -1.35
      rightSpread = .38 - swingAngle * .32
      rightElbow = -.26
      leftArmX = -.55
      leftSpread = -.42
      leftElbow = -.7
      headY = headExtraYaw - swingAngle * .3
      if (anim.weaponPivot) {
        anim.weaponPivot.position.set(.2 + Math.sin(swingAngle) * .12, .05, .24 + Math.cos(swingAngle) * .1)
        anim.weaponPivot.rotation.set(.15, swingAngle * 1.15, -.45)
      }
    } else {
      // Energetic melee run: both arms pump vigorously with the stride!
      spineY += .16
      headY -= .12
      rightArmX = -.85 + rightSwing * .58 * run + breathe * .04
      rightSpread = .32 + run * .08
      rightElbow = -.55 - Math.max(0, -rightSwing) * .35 * run
      leftArmX = -.48 + leftSwing * .78 * run
      leftSpread = -.3 - run * .08
      leftElbow = -.5 - Math.max(0, -leftSwing) * .45 * run
      if (anim.weaponPivot) {
        const wBob = run * s * .045
        anim.weaponPivot.position.set(.27, -.01 + Math.abs(wBob), .22 - leftSwing * .05 * run)
        anim.weaponPivot.rotation.set(-.18 + rightSwing * .26 * run, .26 + c * .12 * run, -.28)
      }
    }
  } else {
    // The compact sidearm draws the support arm closer to the torso.
    const sidearm = input.weapon === 'pistol'
    const aimRaise = input.isAimingTelegraph ? .08 : 0
    const pumpCycle = anim.pump > 0 && anim.pump < .65 ? Math.sin((anim.pump / .65) * Math.PI) : 0
    const sprintCarry = input.sprinting && anim.recoilTime <= 0 && anim.pump < .15 ? 1 : 0
    spineY -= .16 - sprintCarry * .1
    headY += .16 - sprintCarry * .08
    const armBounce = run * c * (sprintCarry ? .16 : .06)
    rightArmX = -1.28 + sprintCarry * .24 - kick * .46 - aimRaise + armBounce
    rightSpread = .1 + sprintCarry * .06
    rightElbow = -.32 - kick * .45 - sprintCarry * .22
    leftArmX = -1.32 + sprintCarry * .2 - kick * .34 + pumpCycle * .26 - aimRaise - armBounce * .7
    leftSpread = sidearm ? .19 : .34
    leftElbow = (sidearm ? -.85 : -.56) - kick * .28 - pumpCycle * .34 - sprintCarry * .16
    if (anim.weaponPivot) {
      const bobY = run * hopWave * (sprintCarry ? .045 : .024) + breathe * .006
      const swayX = run * s * (sprintCarry ? .055 : .02)
      anim.weaponPivot.position.set(.11 + swayX, .02 - sprintCarry * .05 + bobY + kick * .065, .22 - kick * .23)
      anim.weaponPivot.rotation.set(
        -kick * .57 + sprintCarry * .28 + run * c * .05,
        .12 - sprintCarry * .42 + run * s * (sprintCarry ? .16 : .04),
        kick * .11 + sprintCarry * .12,
      )
    }
    if (anim.weaponPump) anim.weaponPump.position.z = .42 - pumpCycle * .13
  }

  // Wrap rotation.x cleanly after a 360° dodge roll so character lands forward smoothly!
  const currentMotionX = wrapAngle(rig.motion.rotation.x)
  rig.motion.position.y = approach(rig.motion.position.y, motionY)
  rig.motion.rotation.x = approach(currentMotionX, 0)
  rig.motion.rotation.z = approach(rig.motion.rotation.z, motionRoll)
  rig.spine.rotation.set(approach(rig.spine.rotation.x, spineX), approach(rig.spine.rotation.y, spineY), approach(rig.spine.rotation.z, spineZ))
  rig.head.rotation.set(approach(rig.head.rotation.x, headX), approach(rig.head.rotation.y, headY), approach(rig.head.rotation.z, headZ))

  rig.arms[0]!.rotation.set(approach(rig.arms[0]!.rotation.x, leftArmX), 0, approach(rig.arms[0]!.rotation.z, leftSpread))
  rig.arms[1]!.rotation.set(approach(rig.arms[1]!.rotation.x, rightArmX), 0, approach(rig.arms[1]!.rotation.z, rightSpread))
  rig.elbows[0]!.rotation.x = approach(rig.elbows[0]!.rotation.x, leftElbow)
  rig.elbows[1]!.rotation.x = approach(rig.elbows[1]!.rotation.x, rightElbow)
  rig.legs[0]!.rotation.x = approach(rig.legs[0]!.rotation.x, leftLeg)
  rig.legs[1]!.rotation.x = approach(rig.legs[1]!.rotation.x, rightLeg)
  rig.knees[0]!.rotation.x = approach(rig.knees[0]!.rotation.x, leftKnee)
  rig.knees[1]!.rotation.x = approach(rig.knees[1]!.rotation.x, rightKnee)
}

/** Expressive stylized procedural animations for Frost-Mane Wolf & Tundra Boss Bear. */
export function updateArticulatedBeast(root: Model.Group, anim: BeastAnimState, input: BeastAnimInput) {
  const rig = root.userData.beastRig as BeastRig | undefined
  const { dt, time } = input
  anim.hurt = Math.max(0, anim.hurt - dt * 5)
  anim.slamSnap = Math.max(0, anim.slamSnap - dt * 4.5)
  anim.currentAngle = lerpAngle(anim.currentAngle, input.targetAngle, 1 - Math.exp(-dt * 12))
  root.rotation.y = Math.PI / 2 - anim.currentAngle

  if (!rig) return

  const blend = 1 - Math.exp(-Math.min(dt, .05) * 14)
  const approach = (a: number, b: number, f = blend) => Model.lerp(a, b, f)

  if (input.dead) {
    anim.deathProgress = Math.min(1, anim.deathProgress + dt * 2.8)
    const p = 1 - Math.pow(1 - anim.deathProgress, 3)
    rig.motion.position.y = Model.lerp(0, -.14, p)
    rig.motion.rotation.z = Model.lerp(0, Math.PI / 2, p)
    rig.motion.scale.set(1, 1, 1)
    rig.rearPivot.rotation.x = approach(rig.rearPivot.rotation.x, 0)
    rig.jaw.rotation.x = .25 * p
    for (const leg of rig.legs) {
      leg.hip.rotation.x = approach(leg.hip.rotation.x, .35)
      leg.lower.rotation.x = approach(leg.lower.rotation.x, -.4)
    }
    return
  }

  const moving = input.speed > .08
  if (moving) anim.strideCycle += dt * (rig.kind === 'wolf' ? 13.8 : 8.2) * Math.min(1.75, input.speed / 1.55)

  if (rig.kind === 'wolf') {
    const gallop = moving ? Math.sin(anim.strideCycle) : 0
    const hop = moving ? Math.pow(Math.max(0, Math.sin(anim.strideCycle)), .8) : 0
    let bodyY = 0, bodyPitch = 0, headPitch = 0, jawOpen = .08, earPin = 0, stretch = 0
    if (input.aiState === 'telegraph' && input.telegraphKind === 'lunge') {
      const shiver = Math.sin(time * 52) * .032
      bodyY = -.17 * input.telegraphFrac
      bodyPitch = .26 * input.telegraphFrac
      headPitch = -.22
      jawOpen = .46 + input.telegraphFrac * .28
      earPin = -.65
      stretch = -.12 * input.telegraphFrac
      rig.motion.position.x = shiver
    } else if (input.aiState === 'attack') {
      bodyY = .24
      bodyPitch = -.28
      headPitch = .1
      jawOpen = .78
      earPin = -.68
      stretch = .14
      rig.motion.position.x = 0
    } else {
      rig.motion.position.x = 0
      bodyY = moving ? hop * .155 : Math.sin(time * 3.4) * .016
      bodyPitch = moving ? Math.cos(anim.strideCycle) * .21 : 0
      headPitch = moving ? -bodyPitch * .7 : Math.sin(time * 1.5) * .06
      jawOpen = input.aiState === 'chase' ? .3 : .06
      stretch = moving ? (hop - .4) * .09 : 0
    }

    const sY = 1 + stretch - anim.hurt * .09
    const sXZ = 1 / Math.sqrt(Math.max(.72, sY)) + anim.hurt * .08
    rig.motion.scale.set(approach(rig.motion.scale.x, sXZ), approach(rig.motion.scale.y, sY), approach(rig.motion.scale.z, sXZ))
    rig.motion.rotation.z = approach(rig.motion.rotation.z, moving ? gallop * .06 : 0)
    rig.motion.position.y = approach(rig.motion.position.y, bodyY)
    rig.rearPivot.rotation.x = approach(rig.rearPivot.rotation.x, bodyPitch)
    rig.head.rotation.x = approach(rig.head.rotation.x, headPitch)
    rig.head.rotation.y = approach(rig.head.rotation.y, input.aiState === 'patrol' ? Math.sin(time * 1.8) * .26 : 0)
    rig.jaw.rotation.x = approach(rig.jaw.rotation.x, jawOpen)
    for (const ear of rig.ears) ear.rotation.x = approach(ear.rotation.x, earPin + (moving ? Math.cos(anim.strideCycle) * .12 : 0))

    for (const leg of rig.legs) {
      let hipX = 0, lowX = 0
      if (input.aiState === 'telegraph') {
        hipX = leg.front ? -.6 : .6
        lowX = leg.front ? .78 : -.65
      } else if (input.aiState === 'attack') {
        hipX = leg.front ? -1.05 : .95
        lowX = leg.front ? .2 : -.25
      } else if (moving) {
        const sw = Math.sin(anim.strideCycle + leg.phase)
        hipX = sw * .88
        lowX = Math.max(0, -sw) * .72
      }
      leg.hip.rotation.x = approach(leg.hip.rotation.x, hipX)
      leg.lower.rotation.x = approach(leg.lower.rotation.x, lowX)
    }
    const tailFreq = moving ? 11.5 : 4.5
    if (rig.tail[0]) rig.tail[0].rotation.y = Math.sin(time * tailFreq) * .28
    if (rig.tail[1]) rig.tail[1].rotation.y = Math.sin(time * tailFreq - .75) * .36
    if (rig.tail[2]) rig.tail[2].rotation.y = Math.sin(time * tailFreq - 1.5) * .42
    return
  }

  // Stylized Tundra Boss Bear
  const lumber = moving ? Math.sin(anim.strideCycle) : 0
  let rearTarget = 0, bodyY = 0, bodyRoll = 0, headPitch = 0, jawOpen = .08, stretch = 0
  if (input.aiState === 'telegraph' && (input.telegraphKind === 'slam' || input.telegraphKind === 'frost')) {
    rearTarget = -1.04 * Math.min(1, input.telegraphFrac * 1.35)
    bodyY = .1 * input.telegraphFrac
    bodyRoll = Math.sin(time * 22) * .06
    headPitch = .36 * input.telegraphFrac
    jawOpen = .64 + Math.sin(time * 28) * .12
    stretch = .08 * input.telegraphFrac
  } else if (input.aiState === 'attack' || anim.slamSnap > .05) {
    rearTarget = .22
    bodyY = -.16 * Math.max(.45, anim.slamSnap)
    headPitch = .26
    jawOpen = .48
    stretch = -.14 * Math.max(.4, anim.slamSnap)
  } else {
    bodyY = moving ? Math.abs(lumber) * .085 : Math.sin(time * 2.2) * .018
    bodyRoll = moving ? lumber * .135 : 0
    headPitch = moving ? Math.cos(anim.strideCycle) * .09 : Math.sin(time * 1.1) * .05
    jawOpen = input.aiState === 'chase' ? .28 : .06
    stretch = moving ? (Math.abs(lumber) - .5) * .06 : 0
  }

  const sY = 1 + stretch - anim.hurt * .08
  const sXZ = 1 / Math.sqrt(Math.max(.75, sY)) + anim.hurt * .07
  rig.motion.scale.set(approach(rig.motion.scale.x, sXZ), approach(rig.motion.scale.y, sY), approach(rig.motion.scale.z, sXZ))
  rig.motion.rotation.z = approach(rig.motion.rotation.z, 0)
  rig.motion.position.y = approach(rig.motion.position.y, bodyY)
  rig.rearPivot.rotation.x = approach(rig.rearPivot.rotation.x, rearTarget, 1 - Math.exp(-dt * 11))
  rig.body.rotation.z = approach(rig.body.rotation.z, bodyRoll)
  rig.head.rotation.x = approach(rig.head.rotation.x, headPitch)
  rig.jaw.rotation.x = approach(rig.jaw.rotation.x, jawOpen)

  for (const leg of rig.legs) {
    let hipX = 0, hipZ = 0, lowX = 0
    if (input.aiState === 'telegraph') {
      if (leg.front) {
        hipX = -1.42 * input.telegraphFrac + Math.sin(time * 22 + leg.side) * .14
        hipZ = leg.side * .42
        lowX = .42
      } else { hipX = .92 * input.telegraphFrac; lowX = -.26 }
    } else if (input.aiState === 'attack' || anim.slamSnap > .1) {
      if (leg.front) { hipX = -.38; lowX = .28 }
    } else if (moving) {
      const sw = Math.sin(anim.strideCycle + leg.phase)
      hipX = sw * .64
      lowX = Math.max(0, -sw) * .52
    }
    leg.hip.rotation.x = approach(leg.hip.rotation.x, hipX)
    leg.hip.rotation.z = approach(leg.hip.rotation.z, hipZ)
    leg.lower.rotation.x = approach(leg.lower.rotation.x, lowX)
  }
}

export interface DroneAnimState {
  currentAngle: number
  rotorPhase: number
  pulseRecoil: number
}

export function updateDroneAnim(root: Model.Group, anim: DroneAnimState, input: { dt: number; time: number; targetAngle: number; vx: number; vz: number }) {
  const rig = root.userData.droneRig as DroneRig | undefined
  const { dt, time } = input
  anim.rotorPhase += dt * 36
  anim.pulseRecoil = Math.max(0, anim.pulseRecoil - dt * 6)
  anim.currentAngle = lerpAngle(anim.currentAngle, input.targetAngle, 1 - Math.exp(-dt * 12))
  root.rotation.y = Math.PI / 2 - anim.currentAngle

  if (!rig) return
  const hoverY = 2.28 + Math.sin(time * 4.2) * .085
  root.position.y = hoverY

  // Bank smoothly into velocity vector in local frame (+Z is forward, +X is right)
  const cos = Math.cos(anim.currentAngle), sin = Math.sin(anim.currentAngle)
  const forwardVel = input.vx * cos + input.vz * sin
  const rightVel = -input.vx * sin + input.vz * cos
  const blend = 1 - Math.exp(-Math.min(dt, .05) * 10)
  rig.body.rotation.x = Model.lerp(rig.body.rotation.x, Model.clamp(forwardVel * .065 - anim.pulseRecoil * .18, -.32, .32), blend)
  rig.body.rotation.z = Model.lerp(rig.body.rotation.z, Model.clamp(-rightVel * .065, -.3, .3), blend)
  rig.gimbal.position.z = .07 - anim.pulseRecoil * .05
  rig.scanCone.rotation.y = time * 1.15
  const conePulse = 1 + Math.sin(time * 5.2) * .06
  rig.scanCone.scale.set(conePulse, 1, conePulse)
  for (let i = 0; i < rig.rotors.length; i++) {
    rig.rotors[i]!.rotation.y = anim.rotorPhase * (i % 2 === 0 ? 1 : -1)
  }
}

export interface WheelbotAnimState {
  bodyAngle: number
  turretAngle: number
  wheelSpin: number
  stridePhase: number
  recoil: number
  hurt: number
  disabledProgress: number
}

export function updateWheelbotAnim(
  root: Model.Group,
  anim: WheelbotAnimState,
  input: { dt: number; time: number; bodyAngle: number; turretAngle: number; vx: number; vz: number; disabled: boolean },
) {
  const rig = root.userData.wheelbotRig as WheelbotRig | undefined
  const { dt, time } = input
  anim.recoil = Math.max(0, anim.recoil - dt * 6.5)
  anim.hurt = Math.max(0, anim.hurt - dt * 5.2)
  anim.bodyAngle = lerpAngle(anim.bodyAngle, input.bodyAngle, 1 - Math.exp(-dt * 12))
  anim.turretAngle = lerpAngle(anim.turretAngle, input.turretAngle, 1 - Math.exp(-dt * 16))
  root.rotation.y = Math.PI / 2 - anim.bodyAngle

  if (!rig) return
  const blend = 1 - Math.exp(-Math.min(dt, .05) * 14)

  if (input.disabled) {
    anim.disabledProgress = Math.min(1, anim.disabledProgress + dt * 3.2)
    const p = 1 - Math.pow(1 - anim.disabledProgress, 3)
    rig.motion.position.y = Model.lerp(rig.motion.position.y, -.22 * p, blend)
    rig.motion.rotation.z = Model.lerp(rig.motion.rotation.z, .2 * p, blend)
    rig.turret.rotation.x = Model.lerp(rig.turret.rotation.x, .35 * p, blend)
    for (const leg of rig.legs) {
      leg.hip.rotation.z = Model.lerp(leg.hip.rotation.z, leg.side * -.45 * p, blend)
    }
    return
  }

  const speed = Math.hypot(input.vx, input.vz)
  const moving = speed > .12
  if (moving) {
    anim.wheelSpin += (speed / .145) * dt
    anim.stridePhase += dt * 11 * Math.min(1.5, speed / 3)
  }

  // Dynamic active-suspension bounce & firing recoil crouch
  const bob = moving ? Math.abs(Math.sin(anim.stridePhase)) * .038 : Math.sin(time * 2.8) * .01
  const hurtDip = anim.hurt * .06
  rig.motion.position.y = Model.lerp(rig.motion.position.y, bob - anim.recoil * .035 - hurtDip, blend)
  rig.motion.rotation.x = Model.lerp(rig.motion.rotation.x, moving ? .07 : 0, blend)
  rig.motion.rotation.z = Model.lerp(rig.motion.rotation.z, moving ? Math.sin(anim.stridePhase) * .045 : 0, blend)

  // Turret aims independently of chassis heading (world yaw = PI/2 - angle)
  const relTurret = wrapAngle(anim.bodyAngle - anim.turretAngle)
  rig.turret.rotation.y = relTurret
  rig.turret.rotation.x = -anim.recoil * .12
  rig.barrels.position.z = .14 - anim.recoil * .11

  for (const leg of rig.legs) {
    const phase = anim.stridePhase + (leg.front ? 0 : Math.PI) + (leg.side > 0 ? 0 : Math.PI * .5)
    const pump = moving ? Math.sin(phase) * .16 : 0
    leg.hip.rotation.x = Model.lerp(leg.hip.rotation.x, pump, blend)
    leg.knee.rotation.x = Model.lerp(leg.knee.rotation.x, -pump * .85, blend)
    leg.wheel.rotation.x = anim.wheelSpin
  }
}
