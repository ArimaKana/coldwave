import type { CharacterAnimation } from '../game/types'

export function characterPose(mode: CharacterAnimation, time: number) {
  const breathe = Math.sin(time * 2.1), step = Math.sin(time * 8.4), opposite = Math.sin(time * 8.4 + Math.PI)
  const pose = {
    height: breathe * .007, recline: 0, lean: 0, sway: breathe * .014,
    headX: Math.sin(time * 1.1) * .02, headY: Math.sin(time * .65) * .07, headZ: Math.sin(time * .95) * .025,
    leftArm: -.05, rightArm: -.05, leftSpread: -.28, rightSpread: .28,
    leftElbow: -.08, rightElbow: -.08, leftLeg: 0, rightLeg: 0, leftKnee: 0, rightKnee: 0,
    eyes: 1, hands: 0, headLift: 0,
  }
  const blink = time % 4.3
  if (blink > 4.05) pose.eyes = .12 + Math.abs(blink - 4.175) / .125 * .88
  if (mode === 'walk') {
    // Cheerful, bouncy Animal Crossing chibi walk with soft waddle & lively arm swing
    pose.height = Math.abs(step) * .038
    pose.lean = .08
    pose.sway = step * .042
    pose.headX = Math.abs(step) * .045
    pose.headY = 0
    pose.headZ = -step * .038
    pose.leftLeg = step * .62
    pose.rightLeg = opposite * .62
    pose.leftKnee = Math.max(0, -step) * .68
    pose.rightKnee = Math.max(0, -opposite) * .68
    pose.leftArm = opposite * .56
    pose.rightArm = step * .56
    pose.leftSpread = -.30
    pose.rightSpread = .30
    pose.leftElbow = -.24
    pose.rightElbow = -.24
  } else if (mode === 'talk') {
    const gesture = Math.sin(time * 3.8)
    pose.height = Math.abs(gesture) * .014
    pose.headX = Math.sin(time * 2.5) * .08
    pose.headY = Math.sin(time * 1.7) * .14
    pose.headZ = gesture * .05
    pose.leftArm = -.44 - gesture * .24
    pose.rightArm = -.48 + gesture * .26
    pose.leftSpread = -.28 - gesture * .09
    pose.rightSpread = .28 - gesture * .09
    pose.leftElbow = -.58 + gesture * .22
    pose.rightElbow = -.58 - gesture * .22
    pose.hands = gesture * .22
  } else if (mode === 'operate') {
    const work = Math.sin(time * 5.6)
    pose.lean = .12
    pose.headX = .16
    pose.headY = 0
    pose.headZ = work * .03
    pose.leftArm = -1.02 + work * .14
    pose.rightArm = -1.02 - work * .14
    pose.leftElbow = -.42 - work * .20
    pose.rightElbow = -.42 + work * .20
    pose.leftSpread = -.10
    pose.rightSpread = .10
    pose.hands = work * .18
  } else if (mode === 'sleep') {
    pose.recline = -Math.PI / 2
    pose.height = .19 + breathe * .004
    pose.headLift = .17
    pose.sway = 0
    pose.headX = 0
    pose.headY = .08
    pose.headZ = .04
    pose.leftArm = -.22
    pose.rightArm = -.22
    pose.leftElbow = -.55
    pose.rightElbow = -.55
    pose.leftSpread = .08
    pose.rightSpread = -.08
    pose.eyes = .08
    pose.leftLeg = .2
    pose.rightLeg = .2
  }
  return pose
}
