import * as Model from './model'
import { characterScale } from '../game/appearance'
import type { CharacterAnimation, CharacterAppearance } from '../game/types'
import { batchStaticMeshes } from './batch'
import { characterPose } from './characterAnimation'
import { characterFaceLook, eyeGeometry, eyeTexture, faceGeometry, faceTexture, headFront, pointedNoseGeometry } from './characterFace'
import { createTaperedLimbGeometry, createTaperedTubeGeometry } from './characterGeometry'
import { sculptedHair } from './characterHair'
import { buildOutfit, shoeSole, shoeUpper, sleeveFabric } from './characterOutfits'
import { tint } from './characterSculpt'
import { characterSurface, disposeCharacterTextures, type CharacterSurface } from './characterSurfaces'

const materials = new Map<string, Model.Surface>()
const shared = new Set<Model.Surface>()
const references = new Map<Model.Surface, number>()
const ownedMaterials = new WeakMap<Model.Node, Set<Model.Surface>>()

function cachedMaterial(key: string, create: () => Model.Surface) {
  if (!materials.has(key)) {
    const mat = create()
    mat.name = `character-${key}`
    materials.set(key, mat)
    shared.add(mat)
  }
  return materials.get(key)!
}
function material(color: string, surface: CharacterSurface) {
  return cachedMaterial(`${surface}:${color}`, () => characterSurface(color, surface))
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
  const object = meshWithMaterial(parent, geometry, material(color, surface))
  object.position.set(x, y, z)
  return object
}

function meshWithMaterial(parent: Model.Node, geometry: Model.Geometry, surface: Model.Surface) {
  const object = new Model.Mesh(geometry, surface)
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
function joint(parent: Model.Node, name: string, x = 0, y = 0, z = 0) {
  const group = new Model.Group()
  group.name = name
  group.position.set(x, y, z)
  parent.add(group)
  return group
}
export interface CharacterRig {
  motion: Model.Group; spine: Model.Group; head: Model.Group
  arms: Model.Group[]; elbows: Model.Group[]; hands: Model.Group[]; legs: Model.Group[]; knees: Model.Group[]; eyes: Model.Group[]
  time: number; stride: number
}
const rigs = new WeakMap<Model.Group, CharacterRig>()
export function getCharacterRig(root: Model.Group) { return rigs.get(root) }

const HEAD_SCALE = .72
const eyes = [-1, 1].map(eyeGeometry)
const nose = pointedNoseGeometry()

function buildHead(head: Model.Group, rig: CharacterRig, appearance: CharacterAppearance) {
  const look = characterFaceLook(appearance)
  const { skin, hair } = appearance
  const style = appearance.hairstyle ?? 'swept'
  const sculpt = joint(head, 'head-sculpture')
  sculpt.scale.fill(HEAD_SCALE)
  meshWithMaterial(sculpt, faceGeometry, cachedMaterial('face:' + JSON.stringify(look), () => {
    const texture = faceTexture(look)
    const surface = new Model.Surface({ color: texture ? '#ffffff' : skin, map: texture, roughness: .83, fog: false })
    if (texture) surface.addEventListener('dispose', () => texture.dispose())
    return surface
  }))

  const covered = style === 'long' || style === 'bob'
  for (const [i, side] of [-1, 1].entries()) {
    const ear = oval(sculpt, skin, side * (covered ? .411 : .466), -.168, -.015, covered ? .076 : .110, .117, .079)
    ear.rotation.z = -side * .30

    const { geometry, x, y, z } = eyes[i]
    const eye = joint(sculpt, side < 0 ? 'eye-left' : 'eye-right', x, y, z)
    const eyeKey = [look.eyes, look.eyeColor, look.gaze, side].join(':')
    const surface = cachedMaterial('eye:' + eyeKey, () => {
      const texture = eyeTexture(side, look)
      const material = new Model.Surface({ map: texture, roughness: .83, fog: false, transparent: true, depthWrite: false })
      if (texture) material.addEventListener('dispose', () => texture.dispose())
      return material
    })
    const eyeMesh = meshWithMaterial(eye, geometry, surface)
    eyeMesh.castShadow = false
    rig.eyes.push(eye)
  }

  const noseColor = tint(skin, '#bc5a3f', .54)
  const nz = headFront(0, -.146)
  switch (look.nose) {
    case 'pointed': mesh(sculpt, nose, noseColor, 0, 0, 0, 'skin'); break
    case 'upturned': {
      const tip = mesh(sculpt, Model.cone(.047, .098, 16), noseColor, 0, -.139, nz + .027, 'skin')
      tip.rotation.x = .97
      break
    }
    case 'round': oval(sculpt, noseColor, 0, -.146, nz + .012, .048, .041, .045); break
    case 'wide': oval(sculpt, noseColor, 0, -.150, nz + .003, .066, .037, .041); break
    case 'dot': oval(sculpt, tint(skin, '#ac644b', .42), 0, -.142, nz + .004, .026, .021, .021); break
  }
  const sculpture = sculptedHair(style)
  mesh(sculpt, sculpture.hair, tint(hair, '#534038', .085), 0, 0, 0, 'sculptedHair')
  if (sculpture.ties) mesh(sculpt, sculpture.ties, tint(appearance.color, '#ead7ae', .39), 0, 0, 0, 'knit')

  if (appearance.beard || appearance.age === 'elder') {
    const beard = joint(sculpt, 'beard')
    const curve = [[-.365, -.216], [-.320, -.303], [-.185, -.385], [0, -.422],
      [.185, -.385], [.320, -.303], [.365, -.216]].map(([x, y]) => new Model.Vector3(x, y, headFront(x, y) - .037))
    mesh(beard, createTaperedTubeGeometry(curve,
      [[.040, .033], [.058, .052], [.070, .065], [.081, .075], [.070, .065], [.058, .052], [.040, .033]],
      20, 10), hair, 0, 0, 0, 'hair')
    if (appearance.gender === 'male') for (const side of [-1, 1]) {
      const whisker = oval(beard, hair, side * .072, -.211, headFront(side * .072, -.211), .075, .024, .027, 'hair')
      whisker.rotation.z = side * -.22
    }
  }
}

export function createCharacter(a: CharacterAppearance) {
  const root = new Model.Group()
  root.name = 'resident'
  root.scale.fill(characterScale(a))
  root.userData.appearance = { ...a }
  root.userData.animation = 'idle'

  const motion = joint(root, 'motion')
  const spine = joint(motion, 'spine', 0, .65, 0)
  const head = joint(spine, 'head', 0, .69, 0)
  const rig: CharacterRig = {
    motion, spine, head, arms: [], elbows: [], hands: [], legs: [], knees: [], eyes: [], time: 0,
    stride: a.outfit === 'duffle' || a.outfit === 'dress' || a.outfit === 'puffer' ? .58 : 1,
  }

  const pants = a.outfit === 'dress' ? '#504855' : '#625d60'
  const shoes = a.outfit === 'dress' ? '#6b423f' : '#65463d'
  const sleeves = sleeveFabric(a.outfit, a.color)
  const torso = joint(spine, 'torso')
  buildOutfit(a.outfit, a.color, (geometry, color, surface) => mesh(torso, geometry, color, 0, 0, 0, surface))
  oval(spine, pants, 0, -.218, 0, .169, .096, .125, 'twill')
  oval(spine, a.skin, 0, .350, 0, .073, .081, .073)
  buildHead(head, rig, a)

  // Keep the game's original limb lengths and grip anchors for interactions and raid equipment.
  for (const side of [-1, 1]) {
    const arm = joint(spine, side < 0 ? 'arm-left' : 'arm-right', side * .172, .148, 0)
    oval(arm, sleeves.color, 0, .026, 0, .073, .095, .073, sleeves.surface)
    mesh(arm, createTaperedLimbGeometry(.070, .062, .125, 16, 4), sleeves.color, 0, -.075, 0, sleeves.surface)

    const elbow = joint(arm, 'elbow', 0, -.155, 0)
    mesh(elbow, createTaperedLimbGeometry(.064, .071, .115, 16, 4), sleeves.color, 0, -.060, 0, sleeves.surface)
    const cuff = mesh(elbow, Model.torus(.060, .011, 8, 20), tint(a.color, '#efe1c4', .45), 0, -.118, 0, 'knit')
    cuff.rotation.x = Math.PI / 2

    const hand = joint(elbow, 'hand', 0, -.162, .008)
    oval(hand, a.skin, 0, 0, 0, .054, .059, .050)
    const thumb = oval(hand, a.skin, -side * .034, .009, .024, .022, .030, .023)
    thumb.rotation.z = side * .42

    const leg = joint(motion, side < 0 ? 'leg-left' : 'leg-right', side * .114, .415, 0)
    mesh(leg, createTaperedLimbGeometry(.083, .073, .158, 16, 4), pants, 0, -.089, 0, 'twill')

    const knee = joint(leg, 'knee', 0, -.185, 0)
    mesh(knee, createTaperedLimbGeometry(.073, .063, .139, 16, 4), pants, 0, -.056, 0, 'twill')
    mesh(knee, shoeSole, '#554039', 0, -.230, .029, 'rubber')
    mesh(knee, shoeUpper, shoes, 0, -.230, .029, 'leather')
    if (a.outfit === 'dress') {
      mesh(knee, createTaperedTubeGeometry(
        [new Model.Vector3(-.068, -.151, .067), new Model.Vector3(0, -.137, .093), new Model.Vector3(.068, -.151, .067)],
        [[.010, .008], [.012, .009], [.010, .008]], 10, 6,
      ), tint(shoes, '#2e2527', .42), 0, 0, 0, 'leather')
      oval(knee, '#c6a269', side * .060, -.147, .071, .010, .010, .007, 'metal')
    }

    rig.arms.push(arm)
    rig.elbows.push(elbow)
    rig.hands.push(hand)
    rig.legs.push(leg)
    rig.knees.push(knee)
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
