import * as Model from './model'
import { roundedBoxGeometry } from './geometry'
import { characterScale } from '../game/appearance'
import type { CharacterAnimation, CharacterAppearance } from '../game/types'
import { batchStaticMeshes } from './batch'
import { characterPose } from './characterAnimation'
import {
  createBootSoleGeometry,
  createBootUpperGeometry,
  createButtonNoseGeometry,
  createFaceArcGeometry,
  createFacePatchGeometry,
  createHeadGeometry,
  createSculptedTorsoGeometry,
  createTaperedLimbGeometry,
  createTaperedTubeGeometry,
  projectOnHeadFront,
} from './characterGeometry'
import { characterSurface, disposeCharacterTextures, type CharacterSurface } from './characterSurfaces'
import { createHair } from './characterHair'

const materials = new Map<string, Model.Surface>()
const shared = new Set<Model.Surface>()
const references = new Map<Model.Surface, number>()
const ownedMaterials = new WeakMap<Model.Node, Set<Model.Surface>>()

function material(color: string, surface: CharacterSurface) {
  const key = `${surface}:${color}`
  if (!materials.has(key)) {
    const mat = characterSurface(color, surface)
    mat.name = `character-${key}`
    materials.set(key, mat)
    shared.add(mat)
  }
  return materials.get(key)!
}
export const isCharacterMaterial = (mat: Model.Surface) => shared.has(mat)
export function disposeCharacterMaterials() {
  materials.forEach(m => m.dispose())
  materials.clear()
  shared.clear()
  references.clear()
  disposeCharacterTextures()
}
export function releaseCharacterInstances(root: Model.Node) {
  root.traverse(object => {
    const owned = ownedMaterials.get(object)
    if (!owned) return
    ownedMaterials.delete(object)
    for (const mat of owned) {
      const count = (references.get(mat) ?? 1) - 1
      if (count > 0) references.set(mat, count)
      else {
        references.delete(mat)
        materials.delete(mat.name.slice('character-'.length))
        shared.delete(mat)
        mat.dispose()
      }
    }
  })
  if (!materials.size) disposeCharacterTextures()
}

function mesh(parent: Model.Node, geometry: Model.Geometry, color: string, x: number, y: number, z: number, surface: CharacterSurface = 'twill') {
  const object = new Model.Mesh(geometry, material(color, surface))
  object.position.set(x, y, z)
  object.castShadow = true
  object.receiveShadow = true
  object.renderOrder = 2
  parent.add(object)
  return object
}
function oval(parent: Model.Node, color: string, x: number, y: number, z: number, w: number, h: number, d: number, surface: CharacterSurface = 'skin') {
  const object = mesh(parent, Model.sphere(1, 20, 14), color, x, y, z, surface)
  object.scale.set(w, h, d)
  return object
}
function rounded(parent: Model.Node, color: string, x: number, y: number, z: number, w: number, h: number, d: number, radius = .02, surface: CharacterSurface = 'twill') {
  return mesh(parent, roundedBoxGeometry(w, h, d, 3, radius), color, x, y, z, surface)
}
function joint(parent: Model.Node, name: string, x = 0, y = 0, z = 0) {
  const group = new Model.Group()
  group.name = name
  group.position.set(x, y, z)
  parent.add(group)
  return group
}
const tint = (color: string, toward: string, amount: number) =>
  `#${new Model.Tint(color).lerp(new Model.Tint(toward), amount).getHexString()}`

/** Helper to evaluate the plush pear torso outer radius at local spine height y ∈ [-0.25, +0.25]. */
function torsoRadii(y: number) {
  const t = Model.clamp((y + 0.25) / 0.50, 0, 1)
  const inv = 1 - t
  const rx = inv * inv * 0.242 + 2 * inv * t * 0.222 + t * t * 0.148
  const rz = inv * inv * 0.186 + 2 * inv * t * 0.182 + t * t * 0.132
  const zShift = Math.sin(t * Math.PI) * 0.012
  return { rx, rz, zShift }
}

/** Wraps a soft curved detail band (collar stripe, belt, toggle cord) cleanly around the front/360° of the plump torso. */
function torsoBelt(parent: Model.Node, color: string, y: number, height: number, extraR: number, surface: CharacterSurface) {
  const top = torsoRadii(y + height * 0.5)
  const mid = torsoRadii(y)
  const bot = torsoRadii(y - height * 0.5)
  const geo = createSculptedTorsoGeometry({
    height,
    topRx: top.rx + extraR,
    topRz: top.rz + extraR,
    midRx: mid.rx + extraR,
    midRz: mid.rz + extraR,
    botRx: bot.rx + extraR,
    botRz: bot.rz + extraR,
    bellyShiftZ: mid.zShift,
    roundTop: 0.25,
    roundBot: 0.25,
    segU: 32,
    segV: 6,
  })
  return mesh(parent, geo, color, 0, y, 0, surface)
}

export interface CharacterRig {
  motion: Model.Group; spine: Model.Group; head: Model.Group
  arms: Model.Group[]; elbows: Model.Group[]; hands: Model.Group[]; legs: Model.Group[]; knees: Model.Group[]; eyes: Model.Group[]
  time: number; stride: number
}
const rigs = new WeakMap<Model.Group, CharacterRig>()
export function getCharacterRig(root: Model.Group) { return rigs.get(root) }

/**
 * Animal Crossing: New Horizons inspired villager model:
 * - ~2.1 head-to-body ratio with chubby-cheeked mochi head & flush expressive face
 * - Iconic rosy button-triangle nose, gentle smile, sparkling eyes & soft layered blush
 * - Plump 360°-rounded pear torso, mitten-paw hands, stubby legs & bulbous winter boots
 * - Full-coverage 360° sculpted hairstyles and cozy handcrafted clothing details
 */
export function createCharacter(a: CharacterAppearance) {
  const root = new Model.Group()
  root.name = 'resident'
  root.scale.fill(characterScale(a))
  root.userData.appearance = { ...a }
  root.userData.animation = 'idle'

  const motion = joint(root, 'motion')
  const spine = joint(motion, 'spine', 0, 0.65, 0)
  const head = joint(spine, 'head', 0, 0.605, 0)

  const rig: CharacterRig = {
    motion, spine, head,
    arms: [], elbows: [], hands: [], legs: [], knees: [], eyes: [],
    time: 0,
    stride: a.outfit === 'duffle' || a.outfit === 'dress' ? 0.58 : 1,
  }

  const main = a.color
  const dark = tint(main, '#222634', 0.36)
  const pale = tint(main, '#faf4ef', 0.48)
  const cream = '#f3ece2'
  const warmWhite = '#fbf7f0'
  const brass = '#d4aa6a'
  const pants = a.outfit === 'dress' ? '#434656' : '#3d4758'
  const shoes = a.outfit === 'dress' ? '#6b423f' : '#5c4138'
  const sole = '#352e34'
  const coat = a.outfit === 'duffle' || a.outfit === 'dress'
  const surface: CharacterSurface =
    a.outfit === 'puffer' ? 'nylon'
      : a.outfit === 'workshirt' ? 'twill'
        : a.outfit === 'duffle' || a.outfit === 'cape' ? 'wool'
          : 'knit'

  // --- Plump 360°-rounded ACNH Pear Torso & Soft Pelvis ---
  const torso = joint(spine, 'torso')
  if (a.outfit !== 'cape') {
    mesh(torso, createSculptedTorsoGeometry({
      height: 0.50,
      topRx: 0.148,
      topRz: 0.132,
      midRx: 0.222,
      midRz: 0.182,
      botRx: 0.242,
      botRz: 0.186,
      bellyShiftZ: 0.014,
      roundTop: 0.16,
      roundBot: 0.12,
    }), main, 0, 0.0, 0, surface)
  }
  // Soft rounded hip/shorts base tucked smoothly under torso hem
  oval(spine, pants, 0, -0.225, 0, 0.205, 0.105, 0.155, 'twill')
  // Soft tiny ACNH neck connecting torso to chubby head
  mesh(spine, createTaperedLimbGeometry(0.068, 0.078, 0.055, 16, 3), a.skin, 0, 0.258, 0, 'skin')

  // --- Iconic Animal Crossing Chubby-Cheeked Mochi Head & Expressive Face ---
  mesh(head, createHeadGeometry(36, 24), a.skin, 0, 0, 0, 'skin')

  // Iconic warm rosy-coral ACNH nose tint (clearly readable across every skin tone)
  const noseColor = tint(a.skin, '#e35e50', 0.42)
  const blushOuter = tint(a.skin, '#f3848b', 0.26)
  const blushInner = tint(a.skin, '#ee6a77', 0.46)
  const earInnerColor = tint(a.skin, '#d87670', 0.30)
  const mouthColor = tint(a.skin, '#964045', 0.62)
  const browColor = tint(a.hair, '#3b2c2a', 0.30)
  const irisGlow = tint(a.hair, '#4e332a', 0.68)

  // Iconic ACNH rosy button-triangle nose nestled snugly between the lower eyes
  const nosePos = projectOnHeadFront(0, -0.068, 0.002)
  mesh(head, createButtonNoseGeometry(0.062, 0.054, 0.032), noseColor, nosePos.x, nosePos.y, nosePos.z, 'cheek')

  // Sweet curved Animal Crossing smile right beneath the rosy nose
  mesh(head, createFaceArcGeometry(
    [[-0.047, -0.142], [-0.024, -0.158], [0, -0.163], [0.024, -0.158], [0.047, -0.142]],
    0.0082,
    0.0045,
    undefined,
    true,
  ), mouthColor, 0, 0, 0, 'cheek')

  // Ears, curved sparkling ACNH eyes, soft layered cheek blush & gentle arched eyebrows
  const isFeminine = a.gender === 'female'
  for (const side of [-1, 1]) {
    // Cute rounded ACNH shell-ears slightly lower along the cheek midline
    const ear = joint(head, side < 0 ? 'ear-left' : 'ear-right', side * 0.365, -0.048, -0.012)
    ear.rotation.y = side * -0.18
    ear.rotation.z = side * -0.12
    oval(ear, a.skin, 0, 0, 0, 0.066, 0.082, 0.052, 'skin')
    oval(ear, earInnerColor, side * -0.008, -0.004, 0.032, 0.036, 0.046, 0.022, 'cheek')

    // Curved flush-fitting Animal Crossing eye anchored to surface center so blink (scale.y) works cleanly
    const ex = side * 0.138
    const ey = -0.010
    const anchor: [number, number] = [ex, ey]
    const eyeCenter = projectOnHeadFront(ex, ey, 0)
    const eye = joint(head, side < 0 ? 'eye-left' : 'eye-right', eyeCenter.x, eyeCenter.y, eyeCenter.z)
    // Bright warm-white sclera peeking cleanly on the outer & lower crescent (classic ACNH eye shape!)
    mesh(eye, createFacePatchGeometry(ex + side * 0.006, ey - 0.003, 0.064, 0.075, 0.0018, 0.004, anchor, 4, 20), warmWhite, 0, 0, 0, 'eye')
    // Large soulful glossy dark espresso iris filling the center-inner eye
    const ix = ex - side * 0.004
    mesh(eye, createFacePatchGeometry(ix, ey + 0.002, 0.052, 0.068, 0.0042, 0.005, anchor, 4, 20), '#201820', 0, 0, 0, 'eye')
    // Subtle warm chestnut crescent nestled in the lower quarter of the iris
    mesh(eye, createFacePatchGeometry(ix, ey - 0.036, 0.028, 0.018, 0.0068, 0.0025, anchor, 3, 14), irisGlow, 0, 0, 0, 'eye')
    // Crisp curved upper eyelash / eyelid arch hugging tightly onto the top rim of the eye
    const lashPts: [number, number][] = isFeminine
      ? [
          [ex - side * 0.052, ey + 0.028],
          [ex - side * 0.020, ey + 0.066],
          [ex + side * 0.026, ey + 0.066],
          [ex + side * 0.060, ey + 0.038],
          [ex + side * 0.080, ey + 0.054],
        ]
      : [
          [ex - side * 0.050, ey + 0.028],
          [ex - side * 0.018, ey + 0.064],
          [ex + side * 0.024, ey + 0.064],
          [ex + side * 0.056, ey + 0.032],
        ]
    mesh(eye, createFaceArcGeometry(lashPts, 0.0095, 0.0082, anchor, true), '#201820', 0, 0, 0, 'hair')
    // Iconic dual crisp white ACNH starlight catchlights (upper-left sparkle + tiny lower-right glint!)
    mesh(eye, createFacePatchGeometry(ix - 0.018, ey + 0.026, 0.017, 0.021, 0.0092, 0.0025, anchor, 3, 14), '#ffffff', 0, 0, 0, 'eye')
    mesh(eye, createFacePatchGeometry(ix + 0.018, ey - 0.024, 0.0085, 0.010, 0.0088, 0.0018, anchor, 2, 12), '#f2f7ff', 0, 0, 0, 'eye')
    rig.eyes.push(eye)

    // Soft two-tone airbrushed blush cheeks conformed flush to the chubby cheeks (zero floating!)
    const bx = side * 0.218
    const by = -0.104
    mesh(head, createFacePatchGeometry(bx, by, 0.070, 0.044, 0.0022, 0.001, undefined, 4, 18, side * -0.14), blushOuter, 0, 0, 0, 'cheek')
    mesh(head, createFacePatchGeometry(bx, by, 0.046, 0.028, 0.0038, 0.001, undefined, 3, 16, side * -0.14), blushInner, 0, 0, 0, 'cheek')

    // Subtle soft arched eyebrows
    const browPts: [number, number][] = [
      [ex - side * 0.040, ey + 0.096],
      [ex, ey + 0.107],
      [ex + side * 0.042, ey + 0.092],
    ]
    mesh(head, createFaceArcGeometry(browPts, 0.0072, 0.0055, undefined, true), browColor, 0, 0, 0, 'hair')
  }

  // Full 360° sculpted Animal Crossing hairstyle
  head.add(createHair(a, color => material(color, 'hair')))

  // Cozy plush ACNH grandpa beard + gentle curved mustache blending naturally into sideburns
  if (a.beard || a.age === 'elder') {
    const beard = joint(head, 'beard')
    // Soft sculpted rounded jaw/chin beard curving smoothly up toward the sideburns
    const chinCurve = [
      new Model.Vector3(-0.305, -0.065, 0.105),
      new Model.Vector3(-0.225, -0.165, 0.185),
      new Model.Vector3(-0.115, -0.255, 0.225),
      new Model.Vector3(0, -0.290, 0.242),
      new Model.Vector3(0.115, -0.255, 0.225),
      new Model.Vector3(0.225, -0.165, 0.185),
      new Model.Vector3(0.305, -0.065, 0.105),
    ]
    mesh(beard, createTaperedTubeGeometry(chinCurve, [
      [0.028, 0.024], [0.056, 0.048], [0.088, 0.072], [0.106, 0.084], [0.088, 0.072], [0.056, 0.048], [0.028, 0.024],
    ], 22, 12), a.hair, 0, 0, 0, 'hair')
    // Soft central chin fluff bridging under the mouth so the beard feels cozy and full, never strap-like
    oval(beard, a.hair, 0, -0.235, 0.232, 0.115, 0.088, 0.082, 'hair')
    // Cozy fluffy mustache framing the rosy button nose
    for (const side of [-1, 1]) {
      const stache = [
        new Model.Vector3(side * 0.014, -0.120, 0.312),
        new Model.Vector3(side * 0.088, -0.126, 0.300),
        new Model.Vector3(side * 0.160, -0.148, 0.258),
      ]
      mesh(beard, createTaperedTubeGeometry(stache, [[0.032, 0.026], [0.038, 0.028], [0.015, 0.014]], 10, 10), a.hair, 0, 0, 0, 'hair')
    }
  }

  // --- Plump Tapered Sleeves, Iconic ACNH Mitten Hands, Cute Stubby Legs & Bulbous Boots ---
  const cuffColor = a.outfit === 'knit' || a.outfit === 'duffle' || a.outfit === 'cape' ? cream : dark
  for (const side of [-1, 1]) {
    // Smooth sloped arm tucked naturally into the plump pear shoulders
    const arm = joint(spine, side < 0 ? 'arm-left' : 'arm-right', side * 0.172, 0.148, 0)
    // Soft shoulder cap blends seamlessly into torso during any arm pose
    oval(arm, main, 0, 0.005, 0, 0.072, 0.072, 0.070, surface)
    mesh(arm, createTaperedLimbGeometry(0.068, 0.059, 0.115, 16, 4), main, 0, -0.078, 0, surface)

    const elbow = joint(arm, 'elbow', 0, -0.155, 0)
    mesh(elbow, createTaperedLimbGeometry(0.059, 0.053, 0.095, 16, 4), main, 0, -0.055, 0, surface)
    // Cozy rolled knit cuff around the wrist
    const cuff = mesh(elbow, Model.torus(0.054, 0.018, 8, 20), cuffColor, 0, -0.118, 0, 'knit')
    cuff.rotation.x = Math.PI / 2

    // Iconic Animal Crossing plump mitten-paw hand with adorable tucked thumb nub
    const hand = joint(elbow, 'hand', 0, -0.162, 0.008)
    oval(hand, a.skin, 0, 0, 0, 0.061, 0.064, 0.057, 'skin')
    const thumb = oval(hand, a.skin, -side * 0.042, 0.010, 0.025, 0.026, 0.032, 0.026, 'skin')
    thumb.rotation.z = side * 0.42

    // Cute stubby tapered ACNH legs & cozy cuffed bulbous winter boots (seamless knee overlap!)
    const leg = joint(motion, side < 0 ? 'leg-left' : 'leg-right', side * 0.114, 0.415, 0)
    mesh(leg, createTaperedLimbGeometry(0.090, 0.074, 0.125, 18, 4), pants, 0, -0.095, 0, 'twill')

    const knee = joint(leg, 'knee', 0, -0.185, 0)
    mesh(knee, createTaperedLimbGeometry(0.073, 0.059, 0.095, 18, 4), pants, 0, -0.040, 0, 'twill')
    // Cozy knit sock / fleece boot cuff peeking above the boot
    const sock = mesh(knee, Model.torus(0.062, 0.022, 8, 22), cream, 0, -0.098, 0.006, 'knit')
    sock.rotation.x = Math.PI / 2

    // Plump bulbous rounded-toe Animal Crossing boot seated cleanly at y = -0.230 (world y = 0.00)
    mesh(knee, createBootSoleGeometry(0.180, 0.026, 0.252), sole, 0, -0.230, 0.036, 'rubber')
    mesh(knee, createBootUpperGeometry(0.172, 0.118, 0.244), shoes, 0, -0.208, 0.036, 'leather')
    if (a.outfit === 'dress') {
      // Cute Mary-Jane strap + tiny brass button on booties
      const strap = mesh(knee, createTaperedTubeGeometry(
        [new Model.Vector3(-0.075, -0.145, 0.07), new Model.Vector3(0, -0.125, 0.105), new Model.Vector3(0.075, -0.145, 0.07)],
        [[0.010, 0.008], [0.012, 0.009], [0.010, 0.008]], 10, 6,
      ), dark, 0, 0, 0, 'leather')
      strap.renderOrder = 2
      oval(knee, brass, side * 0.068, -0.142, 0.075, 0.012, 0.012, 0.008, 'metal')
    } else {
      // Cozy cream boot laces across the plump vamp
      for (const [ly, lz] of [[-0.128, 0.118], [-0.146, 0.135]] as const) {
        mesh(knee, createTaperedTubeGeometry(
          [new Model.Vector3(-0.036, ly, lz - 0.008), new Model.Vector3(0, ly + 0.005, lz + 0.006), new Model.Vector3(0.036, ly, lz - 0.008)],
          [[0.0055, 0.0055], [0.006, 0.006], [0.0055, 0.0055]], 8, 6,
        ), cream, 0, 0, 0, 'knit')
      }
    }

    rig.arms.push(arm)
    rig.elbows.push(elbow)
    rig.hands.push(hand)
    rig.legs.push(leg)
    rig.knees.push(knee)
  }

  // --- Handcrafted Animal Crossing Outfit Details ---
  if (a.outfit === 'puffer') {
    // Pillowy 360° quilted puffer rings following the soft pear torso contour
    for (const y of [-0.17, -0.055, 0.06, 0.175]) {
      torsoBelt(torso, main, y, 0.108, 0.012, 'nylon')
    }
    // Cozy plush stand-collar with cream fleece interior peeking out
    const outerCollar = mesh(torso, Model.torus(0.118, 0.036, 10, 28), dark, 0, 0.242, 0.004, 'nylon')
    outerCollar.rotation.x = Math.PI / 2
    outerCollar.scale.set(1.04, 0.96, 0.92)
    const innerCollar = mesh(torso, Model.torus(0.098, 0.022, 8, 24), cream, 0, 0.258, 0.004, 'wool')
    innerCollar.rotation.x = Math.PI / 2
    // Clean curved front zipper placket & chunky brass pull tab
    const zipPts = [-0.21, -0.07, 0.07, 0.21].map(y => {
      const r = torsoRadii(y)
      return new Model.Vector3(0, y, r.rz + r.zShift + 0.015)
    })
    mesh(torso, createTaperedTubeGeometry(zipPts, [[0.016, 0.010], [0.017, 0.010], [0.017, 0.010], [0.015, 0.010]], 12, 8), dark, 0, 0, 0, 'nylon')
    const pullR = torsoRadii(0.15)
    rounded(torso, brass, 0, 0.15, pullR.rz + pullR.zShift + 0.028, 0.026, 0.042, 0.014, 0.006, 'metal')
    // Cute cozy hand-warmer pockets
    for (const side of [-1, 1]) {
      const pocket = joint(torso, 'zip-pocket', side * 0.122, -0.115, 0.178)
      pocket.rotation.y = side * 0.45
      pocket.rotation.z = side * 0.22
      rounded(pocket, dark, 0, 0, 0, 0.092, 0.022, 0.016, 0.008, 'nylon')
      oval(pocket, brass, side * 0.032, -0.004, 0.012, 0.010, 0.014, 0.007, 'metal')
    }
    torsoBelt(torso, dark, -0.228, 0.048, 0.010, 'knit')
  } else if (a.outfit === 'knit') {
    // Cozy Scandinavian / Animal Crossing colorblock winter knit sweater!
    torsoBelt(torso, pale, 0.14, 0.115, 0.008, 'knit')
    torsoBelt(torso, cream, 0.045, 0.028, 0.009, 'knit')
    torsoBelt(torso, cream, -0.012, 0.024, 0.009, 'knit')
    torsoBelt(torso, dark, -0.215, 0.068, 0.009, 'knit')
    // Plush rolled knit turtleneck collar
    const collar = mesh(torso, Model.torus(0.110, 0.036, 10, 28), cream, 0, 0.246, 0.004, 'knit')
    collar.rotation.x = Math.PI / 2
    collar.scale.set(1.06, 0.96, 0.95)
    // Cute Nordic knit diamonds wrapping 360° around the upper chest yoke
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2
      const r = torsoRadii(0.088)
      const dot = oval(torso, dark, Math.sin(ang) * (r.rx + 0.010), 0.088, Math.cos(ang) * (r.rz + 0.010) + r.zShift, 0.014, 0.018, 0.009, 'knit')
      dot.rotation.y = ang
    }
  } else if (a.outfit === 'workshirt') {
    // Cozy ACNH chore jacket with cream tee neck, folded shirt lapels, chunky buttons & patch pockets
    const teeCollar = mesh(torso, Model.torus(0.098, 0.022, 8, 24), cream, 0, 0.244, 0.005, 'knit')
    teeCollar.rotation.x = Math.PI / 2
    for (const side of [-1, 1]) {
      const lapel = rounded(torso, dark, side * 0.072, 0.215, 0.135, 0.086, 0.092, 0.026, 0.012, 'twill')
      lapel.rotation.z = -side * 0.36
      lapel.rotation.y = side * 0.26
      lapel.rotation.x = -0.18
      // Cute rounded chest pockets with chunky flaps & brass snaps
      const pocket = joint(torso, 'patch-pocket', side * 0.105, -0.015, 0.174)
      pocket.rotation.y = side * 0.38
      rounded(pocket, tint(main, '#faf4ef', 0.12), 0, 0, 0, 0.104, 0.110, 0.022, 0.016, 'twill')
      rounded(pocket, dark, 0, 0.042, 0.010, 0.110, 0.032, 0.018, 0.009, 'twill')
      oval(pocket, brass, 0, 0.038, 0.022, 0.011, 0.011, 0.007, 'metal')
    }
    const placketPts = [-0.21, -0.07, 0.07, 0.19].map(y => {
      const r = torsoRadii(y)
      return new Model.Vector3(0, y, r.rz + r.zShift + 0.010)
    })
    mesh(torso, createTaperedTubeGeometry(placketPts, [[0.020, 0.009], [0.020, 0.009], [0.020, 0.009], [0.018, 0.009]], 12, 8), dark, 0, 0, 0, 'twill')
    for (const y of [-0.15, -0.045, 0.06, 0.155]) {
      const r = torsoRadii(y)
      oval(torso, brass, 0, y, r.rz + r.zShift + 0.020, 0.014, 0.014, 0.009, 'metal')
    }
    torsoBelt(torso, dark, -0.222, 0.046, 0.008, 'twill')
  } else if (coat) {
    // Adorable flared 360° bell skirt for duffle coat & pleated knit dress!
    const isDress = a.outfit === 'dress'
    mesh(torso, createSculptedTorsoGeometry({
      height: 0.33,
      topRx: 0.225,
      topRz: 0.176,
      midRx: isDress ? 0.278 : 0.258,
      midRz: isDress ? 0.222 : 0.204,
      botRx: isDress ? 0.322 : 0.278,
      botRz: isDress ? 0.252 : 0.218,
      bellyShiftZ: 0.008,
      pleatCount: isDress ? 14 : 0,
      pleatDepth: isDress ? 0.056 : 0,
      roundTop: 0.10,
      roundBot: 0.08,
      segU: 36,
      segV: 12,
    }), main, 0, -0.285, 0, surface)

    if (a.outfit === 'duffle') {
      // Iconic ACNH plush cream shearling collar / mini-hood wrap + 3 chunky toggle clasps!
      const hoodCollar = mesh(torso, Model.torus(0.125, 0.042, 10, 28), cream, 0, 0.242, -0.006, 'wool')
      hoodCollar.rotation.x = Math.PI / 2
      hoodCollar.scale.set(1.08, 1.05, 0.92)
      // Cute rounded hood fold resting gently on the upper back
      oval(torso, cream, 0, 0.185, -0.145, 0.135, 0.072, 0.072, 'wool')
      for (const y of [-0.10, 0.025, 0.145]) {
        const r = torsoRadii(y)
        const fz = r.rz + r.zShift + 0.008
        for (const side of [-1, 1]) oval(torso, '#64483e', side * 0.068, y, fz - 0.005, 0.022, 0.026, 0.012, 'leather')
        mesh(torso, createTaperedTubeGeometry(
          [new Model.Vector3(-0.066, y, fz + 0.006), new Model.Vector3(0, y - 0.008, fz + 0.015), new Model.Vector3(0.066, y, fz + 0.006)],
          [[0.007, 0.007], [0.007, 0.007], [0.007, 0.007]], 8, 6,
        ), '#785a4d', 0, 0, 0, 'leather')
        const toggle = rounded(torso, cream, 0, y, fz + 0.024, 0.066, 0.026, 0.022, 0.010, 'rubber')
        toggle.rotation.z = 0.12
      }
      for (const side of [-1, 1]) {
        const pocket = joint(torso, 'duffle-pocket', side * 0.135, -0.255, 0.186)
        pocket.rotation.y = side * 0.42
        rounded(pocket, dark, 0, 0, 0, 0.104, 0.106, 0.024, 0.022, 'wool')
      }
    } else {
      // Iconic ACNH Peter-Pan cream collar + cinched leather belt with chunky brass buckle!
      const collar = mesh(torso, Model.torus(0.114, 0.030, 10, 28), cream, 0, 0.246, 0.004, 'knit')
      collar.rotation.x = Math.PI / 2
      for (const side of [-1, 1]) {
        const petal = oval(torso, cream, side * 0.076, 0.214, 0.132, 0.068, 0.038, 0.026, 'knit')
        petal.rotation.z = side * 0.28
        petal.rotation.y = side * 0.36
        petal.rotation.x = -0.18
      }
      torsoBelt(torso, dark, -0.125, 0.052, 0.012, 'leather')
      const beltR = torsoRadii(-0.125)
      rounded(torso, brass, 0, -0.125, beltR.rz + beltR.zShift + 0.022, 0.058, 0.048, 0.018, 0.009, 'metal')
      rounded(torso, dark, 0, -0.125, beltR.rz + beltR.zShift + 0.029, 0.030, 0.024, 0.008, 0.004, 'leather')
      // Soft cream hem trim along the bottom of the flared dress
      mesh(torso, createSculptedTorsoGeometry({
        height: 0.042,
        topRx: 0.312, topRz: 0.244, midRx: 0.320, midRz: 0.250, botRx: 0.326, botRz: 0.256,
        bellyShiftZ: 0.008, pleatCount: 14, pleatDepth: 0.056, roundTop: 0.2, roundBot: 0.2, segU: 36, segV: 4,
      }), pale, 0, -0.432, 0, 'knit')
    }
  } else if (a.outfit === 'cape') {
    // Adorable ACNH cream ribbed sweater + softly draped 360° wool capelet with plush trim & cute bow brooch!
    mesh(torso, createSculptedTorsoGeometry({
      height: 0.50,
      topRx: 0.148, topRz: 0.132, midRx: 0.222, midRz: 0.182, botRx: 0.242, botRz: 0.186,
      bellyShiftZ: 0.014, roundTop: 0.16, roundBot: 0.12,
    }), cream, 0, 0.0, 0, 'knit')
    // Plush draped capelet wrapping gently over shoulders and upper torso
    mesh(torso, createSculptedTorsoGeometry({
      height: 0.28,
      topRx: 0.172, topRz: 0.156, midRx: 0.248, midRz: 0.206, botRx: 0.292, botRz: 0.236,
      bellyShiftZ: 0.010, roundTop: 0.22, roundBot: 0.12, segU: 36, segV: 12,
    }), main, 0, 0.125, 0, 'wool')
    // Soft pale fleece hem trim along capelet bottom edge
    mesh(torso, createSculptedTorsoGeometry({
      height: 0.044,
      topRx: 0.288, topRz: 0.232, midRx: 0.298, midRz: 0.242, botRx: 0.302, botRz: 0.246,
      bellyShiftZ: 0.010, roundTop: 0.25, roundBot: 0.25, segU: 36, segV: 5,
    }), pale, 0, -0.008, 0, 'wool')
    // Cozy turtleneck + cute sculpted ACNH ribbon bow & brass clasp brooch
    const neckCollar = mesh(torso, Model.torus(0.114, 0.030, 10, 28), pale, 0, 0.252, 0.004, 'wool')
    neckCollar.rotation.x = Math.PI / 2
    oval(torso, brass, 0, 0.202, 0.188, 0.025, 0.025, 0.014, 'metal')
    for (const side of [-1, 1]) {
      const bow = oval(torso, dark, side * 0.044, 0.200, 0.182, 0.038, 0.024, 0.016, 'wool')
      bow.rotation.z = side * -0.22
      bow.rotation.y = side * 0.28
      const tail = [
        new Model.Vector3(side * 0.012, 0.192, 0.185),
        new Model.Vector3(side * 0.036, 0.148, 0.200),
        new Model.Vector3(side * 0.052, 0.105, 0.210),
      ]
      mesh(torso, createTaperedTubeGeometry(tail, [[0.013, 0.007], [0.016, 0.007], [0.011, 0.006]], 8, 6), dark, 0, 0, 0, 'wool')
    }
    torsoBelt(torso, dark, -0.222, 0.052, 0.008, 'knit')
  }

  // Batch each rigid limb separately, retaining joints for all five animations and tactical gear.
  batchStaticMeshes(root)
  const owned = new Set<Model.Surface>()
  root.traverse(object => {
    if (object instanceof Model.Mesh && object.material instanceof Model.Surface) owned.add(object.material)
  })
  ownedMaterials.set(root, owned)
  for (const mat of owned) references.set(mat, (references.get(mat) ?? 0) + 1)
  rigs.set(root, rig)
  updateCharacter(root, 0, 'idle', 0, true)
  return root
}

export function updateCharacter(root: Model.Group, dt: number, mode: CharacterAnimation, atTime?: number, immediate = false) {
  const rig = rigs.get(root)
  if (!rig) return
  rig.time = atTime ?? rig.time + dt
  const pose = characterPose(mode, rig.time)
  const blend = immediate ? 1 : 1 - Math.exp(-Math.min(dt, .1) * 12)
  const approach = (from: number, to: number) => Model.lerp(from, to, blend)
  rig.motion.position.y = approach(rig.motion.position.y, pose.height)
  rig.motion.rotation.x = approach(rig.motion.rotation.x, pose.recline)
  rig.spine.rotation.set(approach(rig.spine.rotation.x, pose.lean), 0, approach(rig.spine.rotation.z, pose.sway))
  rig.head.rotation.set(approach(rig.head.rotation.x, pose.headX), approach(rig.head.rotation.y, pose.headY), approach(rig.head.rotation.z, pose.headZ))
  rig.head.position.z = approach(rig.head.position.z, pose.headLift)
  for (let i = 0; i < 2; i++) {
    const arm = rig.arms[i]!, leg = rig.legs[i]!, elbow = rig.elbows[i]!, knee = rig.knees[i]!
    arm.rotation.x = approach(arm.rotation.x, i ? pose.rightArm : pose.leftArm)
    arm.rotation.z = approach(arm.rotation.z, i ? pose.rightSpread : pose.leftSpread)
    elbow.rotation.x = approach(elbow.rotation.x, i ? pose.rightElbow : pose.leftElbow)
    // Shorter steps keep the thighs inside the rigid hems of long garments.
    leg.rotation.x = approach(leg.rotation.x, (i ? pose.rightLeg : pose.leftLeg) * (mode === 'walk' ? rig.stride : 1))
    knee.rotation.x = approach(knee.rotation.x, i ? pose.rightKnee : pose.leftKnee)
    rig.hands[i]!.rotation.z = approach(rig.hands[i]!.rotation.z, (i ? 1 : -1) * pose.hands)
    rig.eyes[i]!.scale.y = approach(rig.eyes[i]!.scale.y, pose.eyes)
  }
  root.userData.animation = mode
}
