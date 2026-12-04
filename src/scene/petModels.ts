import * as Model from './model'
import type { PetCoat } from '../game/petAppearance'
import type { PetInteraction, PetSpecies } from '../game/types'
import { batchStaticMeshes } from './batch'
import { ellipsoid, interiorMesh, ring, softBox } from './interior'
import { joint, markedBody, markedStroke, markedStrokeGeometry, pointedEars, stroke, walkingLegs, whiskers } from './petGeometry'

export interface PetRig {
  root: Model.Group
  body: Model.Group
  head: Model.Group
  tail?: Model.Group
  legs: Model.Group[]
  hearts: Model.Group
  pettingHand: Model.Group
  snack: Model.Group
  species: PetSpecies
}

export interface PetInteractionAnimation {
  action: PetInteraction
  elapsed: number
}

export const PET_INTERACTION_DURATION = 2.2

const HEAD_CONTACT: Record<PetSpecies, { crown: number; mouthY: number; mouthZ: number }> = {
  cat: { crown: .116, mouthY: -.048, mouthZ: .137 },
  dog: { crown: .126, mouthY: -.075, mouthZ: .195 },
  redpanda: { crown: .128, mouthY: -.055, mouthZ: .146 },
  snake: { crown: .055, mouthY: -.025, mouthZ: .107 },
  gecko: { crown: .068, mouthY: -.03, mouthZ: .114 },
  hedgehog: { crown: .078, mouthY: -.029, mouthZ: .136 },
  hamster: { crown: .088, mouthY: -.027, mouthZ: .111 },
}

function addEyes(head: Model.Group, x: number, y: number, z: number, radius: number, iris?: string) {
  for (const side of [-1, 1]) {
    const eye = joint(head, side * x, y, z)
    eye.rotation.y = side * .38
    ellipsoid(eye, 'ceramic', 0, 0, 0, radius, radius * 1.08, radius * .66, iris ?? '#232028')
    if (iris) ellipsoid(eye, 'ceramic', 0, radius * .04, radius * .37, radius * .61, radius * .88, radius * .42, '#242129')
    ellipsoid(eye, 'paper', -radius * .25, radius * .38, radius * .65, radius * .24, radius * .25, radius * .17, '#fff7df')
  }
}

function createHeartBurst(): Model.Group {
  const burst = new Model.Group()
  burst.name = 'pet-hearts'
  burst.visible = false
  const offsets: [number, number, number, number][] = [
    [0, .18, 0, 1],
    [-.14, .06, .04, .76],
    [.14, .1, -.04, .72],
  ]
  for (const [x, y, z, scale] of offsets) {
    const heart = new Model.Group()
    heart.position.set(x, y, z)
    heart.scale.fill(scale)
    // Two plump lobes + tapered tip read clearly as a glowing heart from isometric angles.
    ellipsoid(heart, 'ember', -.024, .016, 0, .03, .03, .022, '#ff6a8a')
    ellipsoid(heart, 'ember', .024, .016, 0, .03, .03, .022, '#ff6a8a')
    const tip = interiorMesh(heart, Model.cone(.042, .06, 6), 'ember', 0, -.018, 0, '#ff6a8a')
    tip.rotation.z = Math.PI
    burst.add(heart)
  }
  return burst
}

function createPettingHand(): Model.Group {
  const hand = new Model.Group()
  hand.name = 'petting-hand'
  hand.visible = false
  ellipsoid(hand, 'paper', 0, 0, 0, .068, .034, .087, '#f3dfc4')
  ellipsoid(hand, 'paper', -.06, -.004, .014, .036, .024, .041, '#f3dfc4')
  softBox(hand, 'paint', 0, .002, -.079, .116, .068, .059, .02, '#4f9b9b')
  return hand
}

function createSnack(species: PetSpecies): Model.Group {
  const snack = new Model.Group()
  snack.name = 'pet-snack'
  snack.visible = false
  const fruit = species === 'redpanda'
  softBox(snack, 'paper', 0, 0, 0, .103, .055, .087, .02, fruit ? '#e46b48' : '#ce8353')
  softBox(snack, 'paper', -.012, .02, -.002, .073, .028, .053, .012, fruit ? '#ffdb9a' : '#f4bf7b')
  return snack
}

export function createPetModel(species: PetSpecies, coat: PetCoat): PetRig {
  const root = new Model.Group()
  root.name = `pet-${species}`
  const body = new Model.Group()
  body.name = 'pet-body'
  root.add(body)

  const head = new Model.Group()
  head.name = 'pet-head'
  body.add(head)

  let tail: Model.Group | undefined
  const legs: Model.Group[] = []
  const markings = new Model.Surface({ vertexColors: true, roughness: .85, fog: false })

  if (species === 'cat') {
    const tabby = (x: number, y: number, z: number) =>
      Model.smoothstep(Math.cos((z + .2 * x * x) * 12), .18, .8) * Model.smoothstep(y, -.27, .4)
    markedBody(body, markings, [0, .207, -.018], [.128, .124, .207], coat.main,
      [coat.marking, tabby], [coat.light, (_x, y, z) => Model.smoothstep(z - .52 * y, .54, .84)])
    markedBody(body, markings, [0, .249, .098], [.102, .106, .096], coat.main,
      [coat.light, (_x, y, z) => Model.smoothstep(z - .22 * y, .04, .42)])
    legs.push(...walkingLegs(body, { x: .074, y: .145, front: .096, back: -.135 }, .032, coat.main, coat.light))

    head.position.set(0, .329, .154)
    markedBody(head, markings, [0, 0, 0], [.134, .113, .11], coat.main,
      [coat.marking, (x, y, z) => Model.smoothstep(Math.cos(x * 19 + Math.abs(x) * y * 5), .05, .82) * Model.smoothstep(y, .24, .65) * Model.smoothstep(z, -.1, .55)],
      [coat.light, (_x, y, z) => Model.smoothstep(z - 1.8 * y, 1.11, 1.37)])
    pointedEars(head, [.079, .068, -.016], .107, .049, .22, coat.main, coat.accent)
    addEyes(head, .06, .014, .094, .024, '#86935f')
    for (const side of [-1, 1]) {
      ellipsoid(head, 'paper', side * .023, -.031, .095, .037, .027, .031, coat.light)
    }
    ellipsoid(head, 'ceramic', 0, -.017, .122, .017, .011, .01, '#b66e6b')
    whiskers(head, [.042, -.035, .12], .115, '#ecdbc1')

    tail = joint(body, 0, .222, -.188)
    markedStroke(tail, markings, [
      [0, 0, 0, .035], [-.017, .068, -.077, .034], [-.046, .18, -.117, .03],
      [-.081, .285, -.104, .028], [-.12, .302, -.063, .022], [-.129, .275, -.033, .013], [-.12, .265, -.019, .004],
    ], coat.main, coat.marking, t => Model.smoothstep(Math.cos(t * 26), .12, .67))
  }

  if (species === 'dog') {
    markedBody(body, markings, [0, .24, -.012], [.153, .144, .235], coat.main,
      [coat.light, (_x, y, z) => Model.smoothstep(z - .76 * y, .56, .84)])
    markedBody(body, markings, [0, .273, .113], [.123, .132, .12], coat.main,
      [coat.light, (_x, y, z) => Model.smoothstep(z - .36 * y, -.12, .34)])
    legs.push(...walkingLegs(body, { x: .092, y: .166, front: .117, back: -.153 }, .04, coat.main, coat.light))

    head.position.set(0, .391, .177)
    markedBody(head, markings, [0, 0, 0], [.152, .128, .131], coat.main,
      [coat.light, (x, y, z) => Model.smoothstep(-y + .28 * z + .19 * Math.abs(x), .34, .54)])
    pointedEars(head, [.087, .079, -.029], .103, .048, .31, coat.main, coat.marking)
    for (const side of [-1, 1]) {
      const brow = ellipsoid(head, 'paper', side * .063, .064, .094, .024, .012, .012, coat.light)
      brow.rotation.z = -side * .22
    }
    addEyes(head, .066, .022, .109, .023)
    ellipsoid(head, 'paper', 0, -.043, .114, .075, .047, .077, coat.light)
    ellipsoid(head, 'ceramic', 0, -.019, .177, .032, .021, .018, '#35282a')
    const collar = ring(body, 'leather', 0, .308, .144, .123, .016, coat.accent)
    collar.rotation.x = Math.PI / 2 + .24
    ellipsoid(body, 'brass', 0, .249, .263, .019, .024, .009, '#dba850')

    tail = joint(body, 0, .274, -.203)
    markedStroke(tail, markings, [
      [0, 0, 0, .047], [-.027, .078, -.078, .056], [-.067, .161, -.068, .057],
      [-.089, .19, .003, .05], [-.095, .153, .059, .04], [-.083, .109, .044, .019],
    ], coat.main, coat.light, t => Model.smoothstep(t, .57, .69))
  }

  if (species === 'redpanda') {
    markedBody(body, markings, [0, .213, -.022], [.154, .132, .211], coat.main,
      [coat.marking, (_x, y) => 1 - Model.smoothstep(y, -.46, -.2)])
    legs.push(...walkingLegs(body, { x: .093, y: .146, front: .121, back: -.135 }, .041, coat.marking, coat.marking))
    head.position.set(0, .331, .167)
    markedBody(head, markings, [0, 0, 0], [.154, .122, .118], coat.main,
      [coat.accent, (x, y, z) => (1 - Model.smoothstep(Math.abs(Math.abs(x) - .44 + .35 * y), .09, .23)) * Model.smoothstep(z, .18, .6)],
      [coat.light, (x, y, z) => {
        const cheek = Math.hypot((Math.abs(x) - .78) / .4, (y + .38 - Math.abs(x) * .18) / .22)
        const brow = Math.hypot((Math.abs(x) - .46) / .23, (y - .54 + .18 * Math.abs(x)) / .16)
        return (1 - Model.smoothstep(Math.min(cheek, brow), .76, 1.25)) * Model.smoothstep(z, -.06, .36)
      }])
    for (const side of [-1, 1]) {
      const ear = joint(head, side * .113, .078, -.018)
      ear.rotation.z = -side * .45
      ellipsoid(ear, 'paper', 0, .016, 0, .047, .06, .027, coat.light)
      ellipsoid(ear, 'paper', 0, .019, .018, .033, .042, .014, coat.accent)
    }
    ellipsoid(head, 'paper', 0, -.037, .094, .064, .042, .046, coat.light)
    ellipsoid(head, 'ceramic', 0, -.018, .136, .022, .014, .012, '#39282a')
    addEyes(head, .063, .02, .103, .022)
    tail = joint(body, 0, .21, -.194)
    markedStroke(tail, markings, [
      [0, 0, 0, .049], [-.033, -.036, -.076, .063], [-.092, -.073, -.143, .073],
      [-.183, -.096, -.157, .074], [-.242, -.095, -.097, .065], [-.239, -.063, -.012, .047],
      [-.203, -.038, .039, .023], [-.17, -.043, .05, .007],
    ], coat.main, coat.accent, t => Model.smoothstep(Math.cos(t * 32), -.2, .32))
  }

  if (species === 'snake') {
    // One continuous coil tapers from the resting tail tip into the raised neck.
    markedStroke(body, markings, [
      [-.183, .019, -.11, .009], [-.08, .035, -.162, .032], [.079, .047, -.137, .044],
      [.158, .049, -.041, .047], [.127, .05, .083, .049], [-.002, .052, .126, .049],
      [-.117, .061, .071, .045], [-.11, .094, -.025, .042], [-.03, .142, -.051, .037],
      [.024, .197, -.002, .031], [.03, .214, .043, .032],
    ], coat.main, coat.marking, (t, ny) =>
      Model.smoothstep(Math.cos(t * 64), .12, .64) * Model.smoothstep(ny, -.28, .5), 80)
    head.position.set(.03, .216, .054)
    ellipsoid(head, 'paper', 0, .002, .025, .064, .043, .079, coat.main)
    ellipsoid(head, 'paper', 0, -.02, .044, .053, .022, .064, coat.light)
    addEyes(head, .049, .018, .06, .016, coat.accent)
    for (const side of [-1, 1]) ellipsoid(head, 'paper', side * .019, .011, .098, .004, .003, .004, coat.marking)
    const tongue = joint(head, 0, -.014, .098)
    tongue.name = 'snake-tongue'
    stroke(tongue, '#b95160', [[0, 0, 0, .0048], [0, -.004, .03, .004], [0, -.003, .049, .0035]], 6)
    for (const side of [-1, 1]) {
      stroke(tongue, '#b95160', [[0, -.003, .047, .0036], [side * .011, .002, .068, .0015]], 5)
    }
  }

  if (species === 'gecko') {
    markedBody(body, markings, [0, .066, -.007], [.066, .048, .135], coat.main,
      [coat.marking, (x, y, z) => Model.smoothstep(Math.cos(x * 7 + z * 1.8) * Math.cos(z * 10), .36, .78) * Model.smoothstep(y, -.1, .4)])
    for (const z of [.069, -.075]) {
      for (const side of [-1, 1]) {
        const leg = joint(body, side * .046, .058, z)
        const knee = z > 0 ? -.034 : .039
        stroke(leg, coat.main, [
          [0, 0, 0, .02], [side * .042, -.016, knee, .015], [side * .063, -.043, .01, .011],
        ])
        for (const angle of [-.7, 0, .7]) {
          const x = side * (.078 + Math.cos(angle) * .012), toeZ = .014 + Math.sin(angle) * .039
          stroke(leg, coat.light, [[side * .06, -.043, .01, .006], [x, -.049, toeZ, .0035]], 4, 5)
          ellipsoid(leg, 'paper', x, -.049, toeZ, .008, .004, .007, coat.light)
        }
        legs.push(leg)
      }
    }
    head.position.set(0, .094, .129)
    ellipsoid(head, 'paper', 0, 0, .023, .076, .051, .083, coat.main)
    ellipsoid(head, 'paper', 0, -.022, .05, .067, .025, .062, coat.light)
    for (const side of [-1, 1]) ellipsoid(head, 'paper', side * .049, .026, .045, .032, .03, .036, coat.main)
    addEyes(head, .058, .03, .065, .023, coat.accent)
    tail = joint(body, 0, .065, -.121)
    markedStroke(tail, markings, [
      [0, 0, 0, .033], [-.031, -.006, -.057, .04], [-.047, -.018, -.119, .035],
      [-.026, -.032, -.184, .022], [.022, -.038, -.216, .013], [.048, -.031, -.205, .005],
    ], coat.main, coat.light, t => Model.smoothstep(Math.cos(t * 23), .39, .82) * .8)
  }

  if (species === 'hedgehog') {
    ellipsoid(body, 'paper', 0, .1, 0, .125, .092, .148, coat.light)
    ellipsoid(body, 'paper', 0, .123, -.028, .137, .109, .151, coat.main)
    // Stagger short, swept quills around the mantle, leaving the face exposed.
    const quill = markedStrokeGeometry([
      [0, 0, 0, .012], [0, .018, -.008, .014], [0, .041, -.033, .001],
    ], coat.main, coat.accent, t => Model.smoothstep(t, .63, .87), 7, 6)
    for (let row = 0; row < 6; row++) {
      const polar = .14 + row * .29, count = 5 + row * 5
      for (let i = 0; i < count; i++) {
        const a = (i + (row % 2) * .5) / count * Math.PI * 2
        const x = Math.cos(a) * Math.sin(polar), z = Math.sin(a) * Math.sin(polar)
        if (z > .78) continue
        const spine = new Model.Mesh(quill, markings)
        spine.castShadow = spine.receiveShadow = true
        spine.position.set(x * .134, .123 + Math.cos(polar) * .104, -.028 + z * .148)
        spine.rotation.set(z * .7 - .54, x * .23, -x * .94)
        body.add(spine)
      }
    }
    for (const z of [.073, -.077]) for (const side of [-1, 1]) {
      const leg = joint(body, side * .074, .035, z)
      ellipsoid(leg, 'paper', 0, -.015, .009, .025, .019, .037, '#d39a88')
      legs.push(leg)
    }
    head.position.set(0, .109, .12)
    ellipsoid(head, 'paper', 0, 0, 0, .092, .073, .086, coat.light)
    stroke(head, coat.light, [[0, -.003, .041, .048], [0, -.014, .08, .032], [0, -.018, .113, .014]])
    ellipsoid(head, 'ceramic', 0, -.014, .119, .019, .015, .016, '#42312e')
    for (const side of [-1, 1]) {
      ellipsoid(head, 'paper', side * .068, .052, -.005, .029, .034, .017, coat.light)
      ellipsoid(head, 'paper', side * .071, .057, .007, .019, .023, .01, '#ba887b')
    }
    addEyes(head, .05, .017, .067, .017)
  }

  if (species === 'hamster') {
    markedBody(body, markings, [0, .111, -.022], [.113, .104, .124], coat.main,
      [coat.marking, (x, y) => (1 - Model.smoothstep(Math.abs(x), .08, .29)) * Model.smoothstep(y, .28, .78) * .83])
    ellipsoid(body, 'paper', 0, .095, .057, .092, .086, .078, coat.light)
    for (const z of [.062, -.071]) for (const side of [-1, 1]) {
      const front = z > 0
      const leg = joint(body, side * (front ? .074 : .071), front ? .088 : .033, z)
      if (front) ellipsoid(leg, 'paper', 0, -.01, .011, .024, .036, .022, coat.light)
      ellipsoid(leg, 'paper', 0, front ? -.029 : -.013, .023, .022, .017, .03, coat.accent)
      legs.push(leg)
    }
    head.position.set(0, .169, .078)
    ellipsoid(head, 'paper', 0, 0, 0, .097, .082, .085, coat.main)
    for (const side of [-1, 1]) {
      ellipsoid(head, 'paper', side * .064, -.027, .035, .053, .049, .046, coat.light)
      const ear = joint(head, side * .069, .064, -.021)
      ear.rotation.z = -side * .28
      ellipsoid(ear, 'paper', 0, .009, 0, .034, .037, .019, coat.main)
      ellipsoid(ear, 'paper', 0, .013, .011, .023, .026, .011, coat.accent)
    }
    ellipsoid(head, 'paper', 0, -.023, .067, .05, .032, .036, coat.light)
    ellipsoid(head, 'ceramic', 0, -.012, .099, .015, .011, .009, '#c77c7b')
    addEyes(head, .047, .018, .071, .019)
    whiskers(head, [.038, -.029, .088], .07, '#cdb99e')
    tail = joint(body, 0, .08, -.138)
    ellipsoid(tail, 'paper', 0, 0, -.007, .019, .018, .025, coat.light)
  }

  const hearts = createHeartBurst()
  const pettingHand = createPettingHand()
  const snack = createSnack(species)
  root.add(hearts, pettingHand, snack)

  // Render above the floor grid like furniture and residents.
  root.traverse(obj => {
    if (obj instanceof Model.Mesh) obj.renderOrder = 2
  })
  // Merge markings, toes and quills within their joints so each animated pivot stays independent.
  batchStaticMeshes(root)

  return { root, body, head, tail, legs, hearts, pettingHand, snack, species }
}

function animatePetting(rig: PetRig, progress: number) {
  const { body, head, hearts, pettingHand } = rig
  const { crown } = HEAD_CONTACT[rig.species]
  const contact = Model.smoothstep(progress, .03, .2) * (1 - Model.smoothstep(progress, .72, .94))
  const strokeTime = Model.clamp((progress - .2) / .52, 0, 1)
  const stroke = (1 - Math.cos(strokeTime * Math.PI * 4)) / 2
  const lean = contact * (.6 + .4 * stroke)
  body.rotation.z -= .075 * lean
  body.position.y += .022 * lean
  head.rotation.x -= .27 * lean
  head.rotation.z += .29 * lean

  pettingHand.position.set(.03, crown + .027, .06 - stroke * .18)
    .transformCoordinate(head.readMatrix()).transformCoordinate(body.readMatrix())
  pettingHand.position.x += .20 * (1 - contact)
  pettingHand.position.y += .16 * (1 - contact)
  pettingHand.rotation.set(.16 - stroke * .27, -.16, -.26 + stroke * .18)
  const handScale = Model.smoothstep(progress, 0, .12) * (1 - Model.smoothstep(progress, .83, .97))
  pettingHand.visible = handScale > .01
  pettingHand.scale.fill(handScale * (crown < .1 ? .82 : 1))

  hearts.position.set(0, head.position.y + crown + .14 + progress * .28, head.position.z - .07)
  hearts.rotation.y = progress * Math.PI * 1.2
  const heartScale = Model.smoothstep(progress, 0, .22) * (1 - Model.smoothstep(progress, .77, 1))
  hearts.visible = heartScale > .01
  hearts.scale.fill(heartScale * (1 + Math.sin(progress * Math.PI * 4) * .14))
}

function animateFeeding(rig: PetRig, progress: number) {
  const { body, head, snack } = rig
  const { mouthY, mouthZ } = HEAD_CONTACT[rig.species]
  const offer = Model.smoothstep(progress, .09, .30)
  const lean = offer * (1 - Model.smoothstep(progress, .74, 1))
  const bites = Model.clamp((progress - .30) / .44, 0, 1) * 3
  const bite = bites % 1
  const chew = Math.sin(bite * Math.PI) ** 2
  body.rotation.x = .12 * lean
  body.position.y += .018 * lean
  head.rotation.x = head.rotation.x * (1 - lean) + .38 * lean + .24 * chew
  head.rotation.y *= 1 - lean

  snack.position.set(0, mouthY, mouthZ)
    .transformCoordinate(head.readMatrix()).transformCoordinate(body.readMatrix())
  snack.position.z += .028 + (1 - offer) * .17
  snack.position.y += (1 - offer) * .14
  snack.rotation.y = (1 - offer) * .8
  const eaten = (Math.floor(bites) + Model.smoothstep(bite, .42, .72)) / 3
  const snackScale = Model.smoothstep(progress, 0, .10) * (1 - eaten)
  snack.visible = snackScale > .01
  snack.scale.fill(snackScale)
}

export function animatePetRig(rig: PetRig, time: number, walking: boolean, interaction: PetInteractionAnimation | null) {
  const petting = interaction?.action === 'pet'
  const phase = time * (walking ? 10 : 2.8)
  const breath = walking ? Math.abs(Math.sin(phase)) * .035 : Math.sin(phase) * .008
  rig.body.position.y = breath
  rig.body.rotation.set(0, 0, walking ? Math.sin(phase) * .04 : 0)
  if (rig.species === 'snake') {
    rig.head.rotation.set(Math.sin(time * 3.3) * .12, Math.sin(time * 2.1) * .32, 0)
    const tongue = rig.head.getObjectByName('snake-tongue')
    if (tongue) tongue.visible = petting || (!interaction && Math.sin(time * 3.5) > .62)
  } else if (rig.species === 'gecko') {
    rig.head.rotation.set(Math.sin(time * 2.6) * .18, Math.sin(time * 1.7) * .24, 0)
  } else {
    rig.head.rotation.set(0, Math.sin(time * 1.5) * .14, Math.sin(time * 1.1) * .05)
  }

  // Tail swish / wag.
  if (rig.tail) {
    const wagSpeed = petting ? 14 : rig.species === 'dog' ? 9 : walking ? 7 : 3
    const wagAmp = petting ? .55 : rig.species === 'dog' ? .36 : .22
    rig.tail.rotation.y = Math.sin(time * wagSpeed) * wagAmp
  }

  // Leg trot animation for four-legged pets.
  if (rig.legs.length === 4) {
    const amp = walking ? .45 : 0
    rig.legs[0]!.rotation.x = Math.sin(phase) * amp
    rig.legs[1]!.rotation.x = -Math.sin(phase) * amp
    rig.legs[2]!.rotation.x = -Math.sin(phase) * amp
    rig.legs[3]!.rotation.x = Math.sin(phase) * amp
  }

  if (!petting) rig.hearts.visible = rig.pettingHand.visible = false
  if (interaction?.action !== 'feed') rig.snack.visible = false
  if (!interaction) return

  const progress = interaction.elapsed / PET_INTERACTION_DURATION
  if (petting) animatePetting(rig, progress)
  else animateFeeding(rig, progress)
}
