import * as Model from './model'
import type { BuildingKind } from '../game/types'
import { book, ellipsoid, glassPane, mug, pipe, ring, round, screenMaterial, seam, softBox } from './interior'
import type { ScreenProgram } from './screenTextures'

function screen(parent: Model.Node, program: ScreenProgram, x: number, y: number, z: number, w: number, h: number) {
  const mesh = new Model.Mesh(Model.plane(w, h), screenMaterial(program))
  mesh.position.set(x, y, z); parent.add(mesh)
  return mesh
}

function cabinet(parent: Model.Node, width: number, height: number, depth: number) {
  for (const x of [-width * .4, width * .4]) for (const z of [-depth * .35, depth * .35]) round(parent, 'brass', x, .13, z, .035, .05, .26)
  softBox(parent, 'walnut', 0, height / 2 + .18, 0, width, height, depth, .04)
  for (const x of [-width * .24, width * .24]) {
    softBox(parent, 'paint', x, height / 2 + .18, depth / 2 + .01, width * .44, height * .78, .03, .014)
    softBox(parent, 'brass', x, height * .6 + .18, depth / 2 + .034, .16, .025, .025, .006)
  }
  softBox(parent, 'walnut', 0, height + .22, 0, width + .05, .08, depth + .04, .025)
}

export function addEntertainmentFurniture(group: Model.Group, kind: BuildingKind) {
  if (kind === 'chess') {
    for (const x of [-.48, .48]) for (const z of [-.48, .48]) {
      round(group, 'walnut', x, .4, z, .055, .08, .8)
      round(group, 'brass', x, .12, z, .065, .065, .07)
    }
    softBox(group, 'walnut', 0, .83, 0, 1.35, .14, 1.35, .035)
    softBox(group, 'brass', 0, .907, 0, 1.07, .012, 1.07, .008)
    for (let x = 0; x < 8; x++) for (let z = 0; z < 8; z++) {
      softBox(group, (x + z) % 2 ? 'walnut' : 'stone', (x - 3.5) * .125, .919, (z - 3.5) * .125, .125, .012, .125, 0)
    }
    for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
      const x = (i - 3.5) * .125, z = side * (i % 3 ? .3125 : .1875)
      const tint = side === 1 ? '#e3c9a4' : '#422834'
      round(group, 'ceramic', x, .96, z, .023, .043, .07, tint)
      ellipsoid(group, 'ceramic', x, 1.015, z, .028, .035, .028, tint)
      if (i % 2 === 0) {
        round(group, 'ceramic', x, .98, side * .4375, .023, .043, .12, tint)
        ellipsoid(group, 'brass', x, 1.06, side * .4375, .025, .036, .025)
      }
    }
    for (const x of [-.8, .8]) {
      round(group, 'walnut', x, .21, 0, .06, .1, .42)
      softBox(group, 'velvet', x, .45, 0, .35, .12, .55, .04)
      for (const z of [-.2, .2]) softBox(group, 'brass', x, .52, z, .27, .012, .012, .003)
    }
  }
  if (kind === 'guitar') {
    const instrument = new Model.Group(); group.add(instrument)
    instrument.rotation.z = -.12; instrument.position.set(-.04, .08, -.05)
    for (const [y, sx, sy] of [[.37, .29, .31], [.72, .23, .23]]) {
      ellipsoid(instrument, 'walnut', 0, y!, 0, sx!, sy!, .12, '#b6794c')
      ellipsoid(instrument, 'stone', 0, y!, .073, sx! * .93, sy! * .96, .06, '#d7ad79')
    }
    round(instrument, 'iron', 0, .66, .137, .09, .09, .012).rotation.x = Math.PI / 2
    ring(instrument, 'brass', 0, .66, .147, .102, .009)
    softBox(instrument, 'walnut', 0, 1.11, .02, .1, .76, .07, .01, '#3c2828')
    softBox(instrument, 'walnut', 0, 1.56, .02, .14, .24, .08, .02)
    softBox(instrument, 'walnut', 0, .4, .139, .22, .065, .025, .006)
    for (let i = 0; i < 6; i++) {
      seam(instrument, 'brass', [[-.033 + i * .013, .4, .16], [-.033 + i * .013, 1.6, .075]], .0018)
      round(instrument, 'brass', i % 2 ? -.09 : .09, 1.5 + Math.floor(i / 2) * .06, .02, .025, .025, .025).rotation.x = Math.PI / 2
    }
    for (let i = 0; i < 10; i++) softBox(instrument, 'brass', 0, .83 + i * .056, .06, .1, .006, .006, 0)
    pipe(group, 'iron', [[-.3, .04, .22], [0, .08, -.25], [.3, .04, .22]], .02)
    pipe(group, 'iron', [[0, .08, -.25], [0, .65, -.18], [.05, 1.3, -.14]], .02)
    book(group, .22, .07, .23, .3, .34, '#782d41')
  }
  if (kind === 'television') {
    cabinet(group, 1.84, .55, .82)
    softBox(group, 'walnut', 0, 1.38, -.03, 1.7, 1.05, .69, .09)
    softBox(group, 'brass', -.13, 1.38, .325, 1.29, .89, .025, .03)
    softBox(group, 'iron', -.13, 1.38, .35, 1.22, .82, .055, .07)
    screen(group, 'television', -.13, 1.38, .382, 1.1, .7)
    for (const y of [1.56, 1.3]) {
      round(group, 'brass', .66, y, .34, .075, .075, .07).rotation.x = Math.PI / 2
      softBox(group, 'iron', .66, y, .382, .018, .07, .008, .003).rotation.z = -.4
    }
    for (let i = 0; i < 5; i++) softBox(group, 'iron', .66, 1.02 + i * .034, .325, .18, .012, .012, .003)
    for (const x of [-.58, .58]) softBox(group, 'iron', x, .84, 0, .12, .12, .38, .025)
    pipe(group, 'brass', [[0, 1.93, -.12], [-.25, 2.19, -.2]], .008)
    pipe(group, 'brass', [[0, 1.93, -.12], [.24, 2.21, -.16]], .008)
  }
  if (kind === 'coffee') {
    cabinet(group, 1.83, .8, .82)
    softBox(group, 'stone', 0, 1.07, 0, 1.94, .09, .92, .025)
    softBox(group, 'iron', -.2, 1.15, 0, 1.01, .09, .66, .025)
    softBox(group, 'paint', -.2, 1.49, -.19, 1.01, .63, .29, .05)
    round(group, 'copper', -.2, 1.61, -.02, .19, .19, .82).rotation.z = Math.PI / 2
    for (const x of [-.44, .05]) {
      pipe(group, 'brass', [[x, 1.58, .01], [x, 1.47, .16], [x, 1.39, .16]], .032)
      softBox(group, 'iron', x + .09, 1.46, .18, .22, .035, .05, .01)
      mug(group, x, 1.2, .21)
    }
    for (let i = 0; i < 12; i++) softBox(group, 'brass', -.65 + i * .082, 1.207, .16, .018, .014, .31, .004)
    round(group, 'iron', .65, 1.29, -.15, .13, .17, .34)
    round(group, 'glass', .65, 1.62, -.15, .15, .1, .32)
    for (let i = 0; i < 9; i++) ellipsoid(group, 'walnut', .57 + (i % 3) * .07, 1.64 + Math.floor(i / 3) * .025, -.1, .03, .02, .022)
    round(group, 'brass', .65, 1.8, -.15, .16, .16, .025)
    mug(group, .61, 1.12, .22, '#a13c4a')
  }
  if (kind === 'arcade') {
    softBox(group, 'walnut', 0, .63, 0, .82, 1.26, .88, .035)
    softBox(group, 'paint', 0, .6, .453, .73, 1.04, .025, .012)
    for (const x of [-.42, .42]) {
      softBox(group, 'paint', x, 1.45, -.12, .1, 1.12, .65, .025)
      softBox(group, 'brass', x, 1.45, .22, .017, 1.12, .018, .006)
    }
    softBox(group, 'iron', 0, 1.5, .16, .76, .65, .1, .025).rotation.x = -.15
    screen(group, 'arcade', 0, 1.5, .23, .65, .48).rotation.x = -.15
    softBox(group, 'paint', 0, 2.02, -.08, .93, .3, .75, .035)
    softBox(group, 'bulb', 0, 2.02, .304, .7, .12, .015, .01, '#e9b773')
    for (let i = 0; i < 5; i++) softBox(group, 'velvet', -.25 + i * .125, 2.02, .316, .055, .08, .008, .005)
    softBox(group, 'iron', 0, 1.17, .27, .92, .12, .43, .025)
    round(group, 'brass', -.23, 1.32, .3, .016, .016, .23)
    ellipsoid(group, 'velvet', -.23, 1.45, .3, .065, .065, .065)
    for (const [x, z] of [[.11, .25], [.25, .25], [.19, .38]]) round(group, 'ceramic', x!, 1.25, z!, .04, .04, .03, '#b95f55')
    softBox(group, 'brass', 0, .72, .478, .23, .21, .015, .008)
    softBox(group, 'iron', 0, .75, .49, .12, .017, .012, .004)
    for (let i = 0; i < 7; i++) softBox(group, 'iron', -.25 + i * .085, .3, .477, .025, .22, .01, .003)
  }
  if (kind === 'clawmachine') {
    // Lower pastel cabinet base with recessed front panel, prize drop chute and coin slot.
    softBox(group, 'paint', 0, .45, -.02, .86, .9, .8, .035, '#d45c76')
    softBox(group, 'panel', 0, .44, .386, .74, .74, .02, .012, '#f0dfe2')
    softBox(group, 'iron', -.18, .3, .398, .32, .34, .028, .012)
    softBox(group, 'glass', -.18, .34, .416, .26, .2, .008, .004, '#8fb8cb')
    softBox(group, 'brass', .22, .56, .4, .16, .2, .014, .006)
    softBox(group, 'iron', .22, .59, .41, .08, .016, .008, .002)
    softBox(group, 'bulb', .22, .5, .41, .06, .04, .008, .003, '#ffe29c')
    // Protruding front control deck sits below the display bed and in front of the glass to avoid coplanar overlap.
    softBox(group, 'paint', 0, .88, .38, .88, .09, .16, .022, '#e67890')
    round(group, 'brass', -.16, .995, .41, .014, .014, .14)
    ellipsoid(group, 'ceramic', -.16, 1.08, .41, .045, .045, .045, '#f6efe4')
    round(group, 'bulb', .15, .942, .41, .052, .052, .032, '#ffd27a')
    // Four corner pillars and clear transparent glass showcase panes (set slightly back from the control ledge).
    for (const x of [-.4, .4]) for (const z of [-.39, .32]) softBox(group, 'paint', x, 1.4, z, .075, .96, .075, .016, '#d45c76')
    for (const z of [-.405, .33]) glassPane(group, 0, 1.41, z, .73, .92, .012, '#d6f0fa', .16)
    for (const x of [-.415, .415]) glassPane(group, x, 1.41, -.035, .012, .92, .65, '#d6f0fa', .16)
    // Illuminated marquee header.
    softBox(group, 'paint', 0, 1.98, -.035, .9, .24, .81, .035, '#d45c76')
    softBox(group, 'bulb', 0, 1.98, .375, .72, .12, .016, .01, '#fff0be')
    for (let i = 0; i < 5; i++) ellipsoid(group, 'ceramic', -.24 + i * .12, 1.98, .386, .026, .026, .008, i % 2 ? '#e87c96' : '#65b8c8')
    // Internal gantry rail and suspended 3-prong mechanical claw.
    for (const z of [-.24, .18]) softBox(group, 'iron', 0, 1.81, z, .74, .025, .025, .004)
    softBox(group, 'iron', .06, 1.79, -.03, .035, .03, .48, .005)
    softBox(group, 'brass', .06, 1.75, -.05, .11, .07, .11, .014)
    round(group, 'iron', .06, 1.61, -.05, .009, .009, .22)
    round(group, 'brass', .06, 1.49, -.05, .042, .034, .055)
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3
      pipe(group, 'iron', [[.06, 1.47, -.05], [.06 + Math.cos(a) * .085, 1.39, -.05 + Math.sin(a) * .085], [.06 + Math.cos(a) * .05, 1.31, -.05 + Math.sin(a) * .05]], .009)
    }
    // Display bed, transparent prize chute partition and a colorful pile of miniature plush toys.
    softBox(group, 'ceramic', 0, .928, -.04, .74, .048, .68, .01, '#f7efe8')
    glassPane(group, -.18, 1.12, .11, .3, .32, .016, '#d6f0fa', .24)
    const plushies: [number, number, number, string, 'velvet' | 'linen' | 'ceramic'][] = [
      [.14, 1.05, -.19, '#c88b5a', 'velvet'],
      [-.08, 1.05, -.21, '#f0d7c4', 'linen'],
      [.22, 1.05, .1, '#79b2d8', 'velvet'],
      [.02, 1.06, -.02, '#e68aa2', 'velvet'],
      [-.22, 1.04, -.12, '#7cc2a8', 'velvet'],
      [.16, 1.18, -.06, '#f0cb68', 'ceramic'],
      [-.04, 1.17, -.15, '#b28cd9', 'velvet'],
    ]
    for (const [px, py, pz, color, finish] of plushies) {
      ellipsoid(group, finish, px, py, pz, .085, .08, .08, color)
      ellipsoid(group, finish, px, py + .08, pz, .062, .058, .06, color)
      for (const side of [-.04, .04]) ellipsoid(group, finish, px + side, py + .13, pz, .024, .026, .02, color)
    }
  }
  if (kind === 'gamingdesk') {
    // Sleek Z-frame gaming desk in the rear half of the 2x2 footprint.
    for (const x of [-.84, .84]) {
      softBox(group, 'iron', x, .035, -.42, .08, .06, .76, .014)
      pipe(group, 'iron', [[x, .06, -.12], [x, .48, -.68], [x, .84, -.18]], .034)
      pipe(group, 'iron', [[x, .06, -.74], [x, .84, -.74]], .028)
    }
    softBox(group, 'iron', 0, .38, -.74, 1.68, .06, .04, .008)
    softBox(group, 'panel', 0, .86, -.42, 1.88, .08, .86, .025, '#242630')
    for (const x of [-.935, .935]) softBox(group, 'paint', x, .86, -.42, .026, .055, .82, .008, '#7b4ce2')
    softBox(group, 'paint', 0, .86, .012, 1.86, .026, .02, .006, '#9a70f0')
    // Rear ambient RGB LED light bar (turns dark when unpowered).
    softBox(group, 'bulb', 0, .91, -.84, 1.76, .026, .024, .008, '#c6a0ff')
    // Full-width gaming desk mat, RGB mechanical keyboard, gaming mouse and headset stand.
    softBox(group, 'velvet', -.2, .907, -.26, 1.18, .012, .44, .008, '#2b2438')
    softBox(group, 'iron', -.25, .925, -.22, .52, .024, .18, .006)
    softBox(group, 'bulb', -.25, .916, -.22, .54, .01, .2, .004, '#b8e8ff')
    for (let row = 0; row < 3; row++) for (let col = 0; col < 10; col++) {
      softBox(group, 'ceramic', -.46 + col * .046, .942, -.28 + row * .052, .034, .012, .036, .002, col === 0 || col === 9 ? '#8a76b5' : '#353846')
    }
    ellipsoid(group, 'iron', .18, .93, -.22, .045, .024, .07)
    softBox(group, 'paint', .18, .948, -.21, .014, .01, .06, .003, '#9a70f0')
    // Headset on desk stand.
    round(group, 'iron', -.78, .92, -.16, .07, .07, .018)
    round(group, 'iron', -.78, 1.08, -.16, .012, .012, .3)
    pipe(group, 'iron', [[-.86, 1.07, -.16], [-.85, 1.22, -.16], [-.78, 1.25, -.16], [-.71, 1.22, -.16], [-.7, 1.07, -.16]], .012)
    for (const hx of [-.86, -.7]) ellipsoid(group, 'paint', hx, 1.05, -.16, .028, .052, .045, '#7b4ce2')
    mug(group, .28, .9, -.45, '#3b374a')
    // Main ultrawide gaming monitor + monitor light bar.
    round(group, 'iron', -.22, 1.08, -.74, .032, .036, .38)
    softBox(group, 'iron', -.22, 1.32, -.66, .96, .5, .048, .018)
    screen(group, 'gaming', -.22, 1.32, -.632, .88, .42)
    softBox(group, 'iron', -.22, 1.59, -.64, .44, .028, .036, .008)
    softBox(group, 'bulb', -.22, 1.572, -.622, .4, .01, .016, .003, '#ffe7c2')
    // Vertical secondary monitor angled slightly inward on the left.
    const sideMonitor = new Model.Group()
    sideMonitor.position.set(-.8, 1.33, -.56)
    sideMonitor.rotation.y = .34
    softBox(sideMonitor, 'iron', 0, 0, 0, .34, .52, .044, .014)
    screen(sideMonitor, 'gamingSide', 0, 0, .025, .28, .45)
    group.add(sideMonitor)
    // Tempered-glass gaming PC tower on the right side of the desk with visible glowing internal fans & GPU bar.
    softBox(group, 'iron', .68, 1.56, -.46, .34, .05, .62, .014)
    softBox(group, 'iron', .68, .93, -.46, .34, .05, .62, .014)
    softBox(group, 'iron', .825, 1.245, -.46, .04, .58, .56, .01)
    softBox(group, 'iron', .68, 1.245, -.745, .32, .58, .04, .01)
    softBox(group, 'iron', .68, 1.245, -.165, .32, .58, .03, .008)
    glassPane(group, .515, 1.24, -.46, .012, .58, .54, '#8db8d8', .22)
    softBox(group, 'panel', .76, 1.24, -.46, .03, .52, .48, .006, '#1f2330')
    softBox(group, 'ember', .63, 1.18, -.46, .12, .042, .36, .006, '#ff68a8')
    for (let i = 0; i < 3; i++) {
      ring(group, 'bulb', .68, 1.06 + i * .18, -.14, .068, .014, '#7be8ff')
      round(group, 'iron', .68, 1.06 + i * .18, -.146, .055, .055, .012).rotation.x = Math.PI / 2
    }
    // Ergonomic racing gaming chair positioned in front facing the desk (-z).
    const chair = new Model.Group()
    chair.position.set(-.2, 0, .44)
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5
      pipe(chair, 'iron', [[0, .1, 0], [Math.cos(a) * .33, .065, Math.sin(a) * .33]], .02)
      round(chair, 'iron', Math.cos(a) * .33, .032, Math.sin(a) * .33, .032, .032, .042)
    }
    round(chair, 'iron', 0, .28, 0, .038, .044, .34)
    softBox(chair, 'leather', 0, .47, 0, .54, .11, .52, .045, '#292533')
    for (const sx of [-.25, .25]) {
      softBox(chair, 'paint', sx, .51, .02, .09, .12, .5, .035, '#7b4ce2')
      softBox(chair, 'iron', sx * 1.14, .61, .02, .035, .22, .05, .008)
      softBox(chair, 'leather', sx * 1.16, .73, -.02, .085, .045, .28, .018, '#292533')
    }
    // Tall winged racing backrest with lumbar and headrest pillows.
    softBox(chair, 'leather', 0, .96, .25, .48, .88, .12, .05, '#292533').rotation.x = .12
    for (const sx of [-.23, .23]) softBox(chair, 'paint', sx, .95, .22, .1, .82, .12, .035, '#7b4ce2').rotation.x = .12
    softBox(chair, 'velvet', 0, .68, .18, .3, .14, .09, .04, '#43315e')
    softBox(chair, 'velvet', 0, 1.24, .21, .28, .15, .09, .04, '#543c75')
    group.add(chair)
  }
  if (kind === 'billiards') {
    for (const x of [-1.1, 1.1]) for (const z of [-.59, .59]) {
      round(group, 'walnut', x, .43, z, .11, .16, .86)
      round(group, 'brass', x, .13, z, .15, .17, .1)
      round(group, 'walnut', x, .48, z, .16, .16, .13)
    }
    softBox(group, 'walnut', 0, .92, 0, 2.84, .37, 1.78, .07)
    softBox(group, 'velvet', 0, 1.12, 0, 2.54, .07, 1.47, .025, '#325e54')
    for (const x of [-1.34, 1.34]) softBox(group, 'walnut', x, 1.16, 0, .17, .12, 1.72, .03)
    for (const z of [-.82, .82]) softBox(group, 'walnut', 0, 1.16, z, 2.7, .12, .17, .03)
    for (const x of [-1.23, 0, 1.23]) for (const z of [-.69, .69]) {
      round(group, 'iron', x, 1.19, z, .078, .078, .012)
      ring(group, 'brass', x, 1.196, z, .077, .009).rotation.x = Math.PI / 2
    }
    for (let i = 0; i < 6; i++) ellipsoid(group, 'ceramic', .22 + i % 3 * .11, 1.2, -.13 + Math.floor(i / 3) * .11, .05, .05, .05, ['#d7ae39', '#9d3042', '#3d527e', '#293134', '#e7d9c6', '#6c437d'][i])
    ellipsoid(group, 'ceramic', -.65, 1.2, .25, .05, .05, .05)
    pipe(group, 'stone', [[-.98, 1.24, -.5], [.9, 1.24, .58]], .012)
    for (let i = 0; i < 5; i++) for (const z of [-.83, .83]) ellipsoid(group, 'brass', -.9 + i * .45, 1.224, z, .016, .006, .016)
  }
  if (kind === 'treadmill') {
    softBox(group, 'iron', 0, .17, .08, .9, .28, 1.78, .07)
    softBox(group, 'leather', 0, .32, .13, .65, .035, 1.45, .015, '#252b30')
    for (let i = 0; i < 13; i++) softBox(group, 'iron', 0, .342, -.54 + i * .107, .63, .006, .012, .002, '#48464b')
    for (const x of [-.42, .42]) {
      softBox(group, 'paint', x, .32, .06, .11, .08, 1.7, .025)
      pipe(group, 'iron', [[x, .2, -.68], [x, 1.3, -.7], [x, 1.29, -.1]], .035)
      softBox(group, 'leather', x, 1.29, -.1, .09, .09, .35, .035, '#28252c')
    }
    const console = new Model.Group(); console.position.set(0, 1.42, -.69); console.rotation.x = -.45; group.add(console)
    softBox(console, 'paint', 0, 0, 0, .87, .37, .12, .04)
    screen(console, 'fitness', -.06, .03, .065, .5, .22)
    round(console, 'velvet', .29, -.05, .075, .037, .037, .025).rotation.x = Math.PI / 2
    for (const x of [-.34, .34]) round(group, 'brass', x, .18, .83, .07, .07, .08).rotation.z = Math.PI / 2
  }
  if (kind === 'massagechair') {
    softBox(group, 'iron', 0, .18, 0, .81, .28, 1.4, .09)
    softBox(group, 'leather', 0, .55, -.02, .86, .4, 1.1, .13)
    softBox(group, 'leather', 0, 1.11, -.57, .86, 1.26, .35, .14).rotation.x = -.24
    for (let i = 0; i < 4; i++) softBox(group, 'velvet', 0, .8 + i * .2, -.33 - i * .049, .56, .17, .16, .06, '#ad4556').rotation.x = -.24
    softBox(group, 'velvet', 0, .77, -.01, .59, .16, .68, .06, '#ae4858')
    for (const x of [-.39, .39]) {
      softBox(group, 'leather', x, .8, -.1, .19, .45, 1.07, .085)
      softBox(group, 'brass', x, .48, .19, .018, .035, .52, .008)
      softBox(group, 'leather', x * .49, .49, .66, .29, .29, .52, .07).rotation.x = .32
    }
    softBox(group, 'iron', .4, 1.05, .19, .14, .04, .23, .016).rotation.x = -.2
    softBox(group, 'bulb', .4, 1.076, .16, .08, .009, .07, .006, '#b0dcbb')
  }
  if (kind === 'cinema') {
    for (const x of [-1.22, 1.22]) softBox(group, 'iron', x, .87, -.84, .08, 1.74, .1, .02)
    softBox(group, 'walnut', 0, 1.46, -.86, 2.86, 1.65, .16, .035, '#3f2530')
    screen(group, 'cinema', 0, 1.46, -.772, 2.64, 1.42)
    for (const x of [-1.34, 1.34]) {
      softBox(group, 'iron', x, .36, -.57, .24, .67, .28, .025)
      for (const y of [.24, .47]) round(group, 'iron', x, y, -.422, .08, .08, .02, '#5b5358').rotation.x = Math.PI / 2
    }
    for (const x of [-.77, .77]) {
      softBox(group, 'walnut', x, .21, .49, .9, .35, .87, .05)
      softBox(group, 'velvet', x, .46, .49, .83, .24, .76, .09)
      softBox(group, 'velvet', x, .83, .86, .89, .85, .21, .09)
      for (const xx of [x - .38, x + .38]) softBox(group, 'leather', xx, .61, .52, .15, .27, .78, .06)
      for (const xx of [x - .18, x + .18]) ellipsoid(group, 'brass', xx, .9, .744, .021, .021, .012)
    }
    softBox(group, 'walnut', 0, .33, .64, .42, .58, .54, .025)
    softBox(group, 'iron', 0, .7, .62, .39, .14, .3, .025)
    round(group, 'brass', 0, .7, .452, .07, .07, .06).rotation.x = Math.PI / 2
    round(group, 'bulb', 0, .7, .414, .048, .048, .014).rotation.x = Math.PI / 2
  }
  if (kind === 'spa') {
    softBox(group, 'walnut', 0, .32, 0, 1.9, .62, 1.9, .09)
    for (const x of [-.96, .96]) for (let i = 0; i < 7; i++) softBox(group, 'brass', x, .32, -.72 + i * .24, .014, .46, .018, .005)
    softBox(group, 'stone', 0, .5, 0, 1.7, .2, 1.7, .12)
    for (const x of [-.85, .85]) softBox(group, 'ceramic', x, .72, 0, .24, .4, 1.85, .095)
    for (const z of [-.85, .85]) softBox(group, 'ceramic', 0, .72, z, 1.55, .4, .24, .095)
    softBox(group, 'glass', 0, .68, 0, 1.47, .03, 1.47, .12, '#7eacb5')
    for (const x of [-.69, .69]) for (const z of [-.41, .41]) round(group, 'brass', x, .7, z, .036, .036, .016)
    pipe(group, 'copper', [[-.54, .9, -.82], [-.54, 1.2, -.82], [-.34, 1.22, -.7], [-.34, 1.08, -.63]], .028)
    for (const x of [-.72, -.32]) round(group, 'brass', x, .95, -.82, .055, .055, .1)
    for (let i = 0; i < 3; i++) softBox(group, 'linen', .52, .95 + i * .06, -.78, .4, .055, .28, .025, i % 2 ? '#af5564' : '#ead2b7')
    softBox(group, 'leather', 0, .91, .82, .55, .12, .24, .04)
    const bubbles = new Model.Group(); bubbles.userData.requiresPower = true; group.add(bubbles)
    for (let i = 0; i < 12; i++) {
      const x = Math.sin(i * 2.4) * .53, z = Math.cos(i * 3.7) * .53
      ring(bubbles, 'ceramic', x, .704, z, .025 + i % 3 * .015, .003, '#c5e0d8').rotation.x = Math.PI / 2
    }
  }
}
