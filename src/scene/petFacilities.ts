import * as Model from './model'
import type { BuildingKind } from '../game/types'
import { ellipsoid, glassPane, pipe, ring, round, softBox } from './interior'

function addTerrariumCabinet(group: Model.Group, baseHeight: number, topY: number, frameColor = '#5e3228') {
  // Cabinet stand with subtle brass feet & front drawer.
  for (const x of [-.36, .36]) for (const z of [-.34, .34]) round(group, 'brass', x, .035, z, .028, .022, .07)
  softBox(group, 'walnut', 0, baseHeight / 2 + .04, 0, .86, baseHeight - .04, .82, .025, frameColor)
  softBox(group, 'panel', 0, baseHeight / 2 + .04, .412, .74, baseHeight - .16, .02, .01)
  softBox(group, 'brass', 0, baseHeight / 2 + .06, .43, .18, .026, .02, .006)
  // Top rim of cabinet & brass corner pillars for the glass enclosure.
  softBox(group, 'walnut', 0, baseHeight + .045, 0, .9, .05, .86, .016, frameColor)
  const glassH = topY - (baseHeight + .07)
  const midY = baseHeight + .07 + glassH / 2
  for (const x of [-.41, .41]) for (const z of [-.39, .39]) {
    softBox(group, 'brass', x, midY, z, .028, glassH, .028, .006)
  }
  // Crystal-clear enclosure glass panes (subtle tint so pets inside stay crisp & visible).
  glassPane(group, 0, midY, .395, .79, glassH - .02, .012, '#d8f0f8', .13)
  glassPane(group, 0, midY, -.395, .79, glassH - .02, .012, '#d8f0f8', .16)
  glassPane(group, -.415, midY, 0, .012, glassH - .02, .76, '#d8f0f8', .14)
  glassPane(group, .415, midY, 0, .012, glassH - .02, .76, '#d8f0f8', .14)
  // Top ventilated canopy frame.
  softBox(group, 'iron', 0, topY + .03, 0, .88, .06, .84, .016)
  softBox(group, 'brass', 0, topY + .064, 0, .74, .012, .7, .004)
  // Miniature brass hygrometer/thermometer dial on front rim.
  const dial = round(group, 'brass', .3, baseHeight + .045, .435, .042, .042, .018)
  dial.rotation.x = Math.PI / 2
  const face = round(group, 'paper', .3, baseHeight + .045, .446, .032, .032, .006)
  face.rotation.x = Math.PI / 2
}

export function addPetFacilities(group: Model.Group, kind: BuildingKind) {
  if (kind === 'catbed') {
    // Low walnut tray platform with cushioned bolster cat nest, twin bowls & feather arch.
    softBox(group, 'walnut', 0, .035, 0, .86, .07, .84, .022, '#7c4c34')
    // Plush donut cat cushion.
    round(group, 'linen', -.08, .12, -.05, .3, .31, .1, '#efe1cf')
    ring(group, 'velvet', -.08, .17, -.05, .26, .072, '#c86f5c').rotation.x = Math.PI / 2
    ellipsoid(group, 'linen', -.08, .165, -.05, .21, .045, .21, '#f4e8d8')
    // Curved scratching/toy arch with hanging yarn pom.
    pipe(group, 'walnut', [[-.32, .08, -.28], [-.32, .56, -.26], [-.14, .68, -.16], [.04, .58, -.06]], .018)
    pipe(group, 'paper', [[.04, .58, -.06], [.04, .41, -.06]], .006)
    ellipsoid(group, 'velvet', .04, .37, -.06, .048, .048, .048, '#e39652')
    // Twin ceramic food & water dishes + rolled yarn ball.
    round(group, 'ceramic', .27, .11, .24, .09, .1, .075, '#e8b48e')
    round(group, 'walnut', .27, .145, .24, .072, .072, .01, '#683b27')
    round(group, 'ceramic', .08, .11, .3, .085, .095, .075, '#9ec8d8')
    round(group, 'glass', .08, .142, .3, .068, .068, .008, '#8bd1e8')
    ellipsoid(group, 'velvet', .28, .115, -.2, .07, .066, .07, '#d9765f')
  }

  if (kind === 'doghouse') {
    // Warm indoor timber kennel with pitched gable roof, plush cushion & chew bone.
    softBox(group, 'walnut', 0, .035, 0, .88, .07, .86, .02, '#7d4d32')
    // Side & rear walls.
    softBox(group, 'walnut', 0, .34, -.32, .74, .54, .07, .015, '#9c6642')
    for (const x of [-.34, .34]) softBox(group, 'walnut', x, .34, -.04, .07, .54, .62, .015, '#9c6642')
    // Front facade framing an arched doorway.
    for (const x of [-.25, .25]) softBox(group, 'walnut', x, .3, .26, .24, .46, .065, .015, '#9c6642')
    softBox(group, 'walnut', 0, .54, .26, .74, .14, .065, .015, '#9c6642')
    // Cozy warm plush mattress inside peeking toward the doorway.
    softBox(group, 'velvet', 0, .11, .02, .62, .085, .64, .035, '#d68a4c')
    softBox(group, 'linen', 0, .155, -.14, .46, .05, .2, .022, '#f0e2ce')
    // Pitched warm crimson gable roof.
    const leftRoof = softBox(group, 'paint', -.22, .73, -.03, .52, .065, .74, .018, '#a8443d')
    leftRoof.rotation.z = .55
    const rightRoof = softBox(group, 'paint', .22, .73, -.03, .52, .065, .74, .018, '#a8443d')
    rightRoof.rotation.z = -.55
    softBox(group, 'walnut', 0, .86, -.03, .08, .07, .76, .015, '#683828')
    // Brass bone nameplate above door.
    softBox(group, 'brass', 0, .55, .3, .18, .055, .016, .01)
    // Ceramic food bowl + chew bone out front.
    round(group, 'ceramic', .28, .11, .35, .09, .1, .07, '#c75a4a')
    round(group, 'walnut', .28, .142, .35, .072, .072, .01, '#6a3c26')
    softBox(group, 'linen', -.22, .095, .35, .16, .032, .036, .012, '#f2e8d6')
    for (const bx of [-.3, -.14]) for (const bz of [.33, .37]) ellipsoid(group, 'linen', bx, .095, bz, .026, .024, .024, '#f2e8d6')
  }

  if (kind === 'pandaperch') {
    // 2x1 natural timber & bamboo climbing perch with hammock, bamboo stalks & apple platter.
    softBox(group, 'walnut', 0, .04, 0, 1.84, .08, .84, .024, '#6d442d')
    softBox(group, 'linen', 0, .085, 0, 1.72, .024, .74, .012, '#dfd3bd')
    // Four sturdy timber corner posts & mid support.
    for (const [px, pz, ph] of [[-.8, -.3, 1.28], [-.8, .28, .74], [.78, -.3, 1.48], [.78, .28, 1.48], [.12, -.3, 1.18], [.12, .28, 1.18]] as const) {
      round(group, 'walnut', px, .08 + ph / 2, pz, .042, .048, ph, '#7a4b32')
    }
    // Lower left rest platform.
    softBox(group, 'walnut', -.45, .64, 0, .82, .06, .7, .02, '#8e5c3d')
    softBox(group, 'linen', -.45, .685, 0, .72, .035, .6, .016, '#ece0cc')
    // Upper right bamboo lookout deck.
    softBox(group, 'walnut', .45, 1.16, 0, .82, .06, .7, .02, '#8e5c3d')
    softBox(group, 'velvet', .45, 1.21, -.02, .72, .045, .58, .02, '#c86a42')
    // Slanted climbing ramp with ladder slats between tiers.
    const ramp = softBox(group, 'walnut', .01, .9, .08, .54, .045, .32, .012, '#996643')
    ramp.rotation.z = .64
    // Lower ramp from floor to left tier.
    const lowerRamp = softBox(group, 'walnut', -.45, .36, .24, .34, .04, .48, .012, '#996643')
    lowerRamp.rotation.x = .68
    // Hanging plush hammock slung under right platform.
    pipe(group, 'linen', [[.14, 1.1, -.22], [.3, .82, -.22], [.6, .82, -.22], [.76, 1.1, -.22]], .012)
    ellipsoid(group, 'linen', .45, .82, 0, .28, .06, .24, '#e6d6bc')
    // Vibrant green bamboo stalks & leafy canopy tufts on both ends.
    for (const [bx, bz, bh] of [[-.82, -.2, 1.44], [-.72, -.3, 1.24], [.82, -.22, 1.62], [.72, -.31, 1.38]] as const) {
      round(group, 'leaf', bx, .08 + bh / 2, bz, .026, .03, bh, '#5a914c')
      for (let seg = 1; seg <= 4; seg++) {
        ring(group, 'leaf', bx, .08 + seg * (bh / 5), bz, .03, .005, '#7bb261').rotation.x = Math.PI / 2
      }
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + bx
        const leaf = ellipsoid(group, 'leaf', bx + Math.cos(a) * .12, bh + .04, bz + Math.sin(a) * .12, .095, .018, .038, i % 2 ? '#73ac58' : '#4f8545')
        leaf.rotation.set(.2, a, .25)
      }
    }
    // Ceramic bowl filled with crisp red apples & bamboo shoots on the floor right.
    round(group, 'ceramic', .46, .14, .22, .14, .12, .09, '#ebe2d4')
    for (const [ax, az] of [[.42, .2], [.51, .21], [.46, .26]] as const) {
      ellipsoid(group, 'paint', ax, .2, az, .048, .045, .048, '#c9403e')
    }
  }

  if (kind === 'snaketerrarium') {
    addTerrariumCabinet(group, .54, 1.36, '#583127')
    // Warm desert sand/terracotta substrate.
    softBox(group, 'stone', 0, .63, 0, .79, .06, .75, .012, '#c89664')
    // Mossy hide rock cave on left-back + basking flat rock.
    ellipsoid(group, 'stone', -.2, .72, -.16, .18, .12, .16, '#767a72')
    ellipsoid(group, 'iron', -.14, .69, -.03, .065, .055, .05)
    softBox(group, 'stone', .18, .68, .12, .24, .05, .2, .018, '#9b8d7e')
    // Twisted basking branch spanning diagonally across the vivarium.
    pipe(group, 'walnut', [[-.32, .67, .24], [-.1, .86, .04], [.14, .96, -.08], [.34, 1.12, -.24]], .03)
    // Ceramic water dish + small desert succulent tufts.
    round(group, 'ceramic', -.22, .68, .22, .1, .11, .05, '#8c7462')
    round(group, 'glass', -.22, .702, .22, .08, .08, .008, '#72bcd2')
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2
      ellipsoid(group, 'leaf', .28 + Math.cos(a) * .045, .71, -.22 + Math.sin(a) * .045, .05, .02, .025, '#588a4f')
    }
    // Warm glowing basking heat lamp dome hanging inside the top hood.
    round(group, 'iron', .16, 1.28, -.06, .04, .11, .12)
    ellipsoid(group, 'ember', .16, 1.21, -.06, .062, .045, .062, '#ff9a3e')
    softBox(group, 'bulb', -.16, 1.33, -.14, .32, .02, .05, .005, '#ffe2ad')
  }

  if (kind === 'geckoterrarium') {
    addTerrariumCabinet(group, .5, 1.46, '#48342a')
    // Damp moss & tropical soil floor.
    softBox(group, 'leaf', 0, .59, 0, .79, .07, .75, .012, '#4f6e44')
    // Textured mossy cork climbing backdrop along the rear pane.
    softBox(group, 'walnut', 0, 1.02, -.36, .76, .78, .045, .015, '#594234')
    for (const [mx, my] of [[-.22, .85], [.18, 1.16], [-.06, 1.24]] as const) {
      ellipsoid(group, 'leaf', mx, my, -.33, .13, .08, .035, '#558c4d')
    }
    // Diagonal rainforest vine / climbing branch.
    pipe(group, 'walnut', [[-.32, .64, .18], [-.05, .94, .02], [.22, 1.22, -.22]], .028)
    pipe(group, 'walnut', [[.28, .64, .2], [.06, .88, -.02], [-.22, 1.14, -.24]], .02)
    // Lush tropical broadleaf plants & bright coral bromeliad flower.
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5
      const leaf = ellipsoid(group, 'leaf', -.22 + Math.cos(a) * .11, .73 + (i % 2) * .05, -.14 + Math.sin(a) * .11, .085, .018, .12, i % 2 ? '#508e4e' : '#6cb05a')
      leaf.rotation.set(.35, a, .2)
    }
    ellipsoid(group, 'paint', -.22, .81, -.14, .048, .035, .048, '#e86f5c')
    // Stone misting pool.
    round(group, 'stone', .22, .64, .18, .11, .12, .05, '#7a8a86')
    round(group, 'glass', .22, .664, .18, .088, .088, .008, '#7ad0e0')
    // Copper misting nozzle & glowing full-spectrum UVB canopy bar.
    round(group, 'copper', .3, 1.4, -.26, .018, .014, .08)
    softBox(group, 'bulb', 0, 1.43, 0, .62, .024, .09, .008, '#e5f8d0')
  }

  if (kind === 'hedgehoghabitat') {
    addTerrariumCabinet(group, .52, 1.28, '#663c2d')
    // Soft oat fleece & warm bedding liner.
    softBox(group, 'linen', 0, .61, 0, .79, .06, .75, .012, '#e6d6bc')
    // Sage-green ceramic igloo hideout on left-back.
    ellipsoid(group, 'ceramic', -.2, .74, -.14, .17, .14, .16, '#6e9c88')
    round(group, 'iron', -.13, .69, -.01, .06, .065, .04).rotation.x = Math.PI / 2
    // Silent exercise wheel on right-back.
    const wheel = ring(group, 'paint', .22, .84, -.16, .145, .032, '#d88c66')
    wheel.rotation.y = .35
    round(group, 'brass', .22, .72, -.2, .018, .022, .18)
    softBox(group, 'walnut', .22, .645, -.2, .14, .025, .14, .006)
    // Ceramic food bowl & warm water bowl up front.
    round(group, 'ceramic', -.14, .67, .24, .078, .085, .055, '#e8a878')
    round(group, 'ceramic', .08, .67, .25, .075, .082, .055, '#8fc0cf')
    // Overhead ceramic heat emitter glowing warm amber.
    round(group, 'brass', -.16, 1.21, -.04, .035, .085, .1)
    ellipsoid(group, 'ember', -.16, 1.15, -.04, .05, .04, .05, '#ff9848')
    softBox(group, 'bulb', .15, 1.25, -.06, .34, .02, .05, .005, '#ffe5b8')
  }

  if (kind === 'hamsterhabitat') {
    addTerrariumCabinet(group, .52, 1.28, '#7a4d32')
    // Deep golden wood-shaving bedding.
    softBox(group, 'paper', 0, .62, 0, .79, .08, .75, .014, '#e6d4ae')
    // Miniature wooden cabin hideout on left-back.
    softBox(group, 'walnut', -.22, .74, -.16, .24, .17, .22, .015, '#b68352')
    const cabinRoofL = softBox(group, 'paint', -.28, .86, -.16, .16, .03, .25, .008, '#cc6a56')
    cabinRoofL.rotation.z = .5
    const cabinRoofR = softBox(group, 'paint', -.16, .86, -.16, .16, .03, .25, .008, '#cc6a56')
    cabinRoofR.rotation.z = -.5
    round(group, 'iron', -.22, .71, -.045, .048, .048, .015).rotation.x = Math.PI / 2
    // Cheerful sky-blue silent running wheel on right-back.
    const wheel = ring(group, 'ceramic', .22, .84, -.16, .135, .028, '#6caed8')
    wheel.rotation.y = -.35
    round(group, 'ceramic', .22, .84, -.16, .025, .025, .04, '#f2e8d8').rotation.x = Math.PI / 2
    round(group, 'walnut', .22, .71, -.2, .016, .02, .16)
    // Playful curved pastel tunnel tube across front-left.
    pipe(group, 'ceramic', [[-.26, .7, .2], [-.1, .78, .24], [.06, .7, .22]], .048)
    // Hanging water bottle on right pillar + seed dish.
    round(group, 'glass', .36, .92, .14, .034, .034, .18, '#a6dff0')
    round(group, 'paint', .36, 1.02, .14, .036, .036, .03, '#e07a64')
    pipe(group, 'brass', [[.36, .83, .14], [.31, .76, .14]], .008)
    round(group, 'ceramic', .18, .68, .24, .072, .078, .042, '#f0cc7a')
    // Warm overhead dome light.
    softBox(group, 'bulb', 0, 1.25, -.04, .52, .022, .07, .006, '#fff0c4')
  }
}
