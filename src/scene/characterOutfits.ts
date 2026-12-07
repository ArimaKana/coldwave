import type { Outfit } from '../game/types'
import { createSculptedTorsoGeometry, createTaperedTubeGeometry } from './characterGeometry'
import { gridGeometry, signedPow, smooth, TAU, tint } from './characterSculpt'
import type { CharacterSurface } from './characterSurfaces'
import * as Model from './model'

const SHIRT = '#f1e7dc'
const OUTER_CLOTH = '#35343f'
const BRASS = '#c6a269'

const wardrobe = {
  puffer: { hem: .42, scarf: .49, spread: .235, overlap: .46, sleeves: 'wool' },
  knit: { hem: 0, scarf: .22, spread: 0, overlap: 0, sleeves: 'shirt' },
  workshirt: { hem: .37, scarf: 0, spread: .26, overlap: .35, sleeves: 'wool' },
  duffle: { hem: .34, scarf: .53, spread: .265, overlap: .50, sleeves: 'wool' },
  dress: { hem: 0, scarf: 0, spread: .30, overlap: 0, sleeves: 'shirt' },
  cape: { hem: .51, scarf: .33, spread: .35, overlap: .60, sleeves: 'knit' },
} as const satisfies Record<Outfit, { hem: number; scarf: number; spread: number; overlap: number; sleeves: 'wool' | 'shirt' | 'knit' }>

type Sew = (geometry: Model.Geometry, color: string, surface: CharacterSurface) => Model.Mesh

function shoeProfile(profile: [number, number][]) {
  return gridGeometry(28, profile.length - 1, (u, v) => {
    const angle = TAU * u, [radius, y] = profile[Math.round(v * (profile.length - 1))]
    const ankle = smooth(.06, .165, y)
    return [.65 * radius * Math.sin(angle), .65 * y,
      .71 * (radius * Math.cos(angle) * (1.37 - .45 * ankle) - .036 * ankle)]
  })
}

export const shoeSole = shoeProfile([[0, 0], [.114, 0], [.130, .006], [.135, .017], [.135, .031],
  [.132, .039], [.125, .044], [0, .044]])
export const shoeUpper = shoeProfile([[0, .018], [.115, .018], [.131, .033], [.132, .060], [.126, .090],
  [.113, .117], [.090, .139], [.069, .158], [.060, .177], [.058, .191], [0, .191]])

export function sleeveFabric(outfit: Outfit, color: string): { color: string; surface: CharacterSurface } {
  const sleeves = wardrobe[outfit].sleeves
  if (sleeves === 'wool') return { color: tint(OUTER_CLOTH, color, .26), surface: 'wool' }
  if (sleeves === 'knit') return { color, surface: 'knit' }
  return { color: SHIRT, surface: 'twill' }
}

function frontTube(sew: Sew, points: [number, number, number][], color: string, radius: number, surface: CharacterSurface) {
  return sew(Model.tube(points.map(point => new Model.Vector3(...point)), 12, radius, 8), color, surface)
}

function wrap(sew: Sew, color: string, trim: string, length: number) {
  // Match the source scarf's soft rectangular cross section and the off-center hanging end.
  const stripes = [color, trim]
  for (let i = 0; i < 12; i++) {
    sew(gridGeometry(4, 12, (u, v) => {
      const a = TAU * (i + u) / 12, b = TAU * v
      const radius = .033 * signedPow(Math.cos(b), .8)
      return [(.144 + radius) * Math.sin(a), .328 + .038 * signedPow(Math.sin(b), .83) - .026 * Math.cos(a), (.124 + radius) * Math.cos(a) + .007]
    }), stripes[i % 2], 'knit')
  }
  const bands = Math.max(3, Math.round(length / .065))
  for (let i = 0; i < bands; i++) {
    sew(gridGeometry(12, 4, (u, v) => {
      const t = (i + v) / bands, a = TAU * u
      const width = .039 + .016 * t
      return [-.115 - .116 * t + width * signedPow(Math.cos(a), .7), .317 - length * t + .023 * t * Math.cos(a),
        .116 + .089 * Math.sin(t * 1.5) + .017 * signedPow(Math.sin(a), .68)]
    }), stripes[i % 2], 'knit')
  }
  for (const across of [-1, -.5, 0, .5, 1]) {
    const x = -.231 + .042 * across, y = .317 - length + .023 * across, z = .205
    frontTube(sew, [[x, y, z], [x + .002, y - .014, z + .002], [x + .006, y - .030, z]], trim, .006, 'knit')
  }
}

function coat(sew: Sew, outfit: Outfit, color: string, lining: string) {
  const cut = wardrobe[outfit]
  const point = (u: number, v: number, inset = 0): [number, number, number] => {
    const flare = 1 - smooth(.02, .87, v)
    const gap = cut.overlap + flare * .12
    const angle = gap + u * (TAU - 2 * gap) + .077 * (1 - v)
    const shoulder = .224 - .104 * smooth(.69, 1, v)
    const radius = Model.lerp(shoulder, cut.spread, flare) + (.008 * Math.cos(6 * angle) + .006 * Math.cos(9 * angle + .8)) * flare + inset
    const hem = (.022 * Math.sin(angle) + .010 * Math.sin(2 * angle - .7)) * flare ** 3
    const y = Model.lerp(cut.hem - .65, .356, v) + hem
    return [.019 * flare + radius * Math.sin(angle), y, radius * (.77 - .10 * flare) * Math.cos(angle)]
  }
  sew(gridGeometry(40, 12, (u, v) => point(u, v)), color, 'wool')
  sew(gridGeometry(40, 12, (u, v) => point(1 - u, v, -.008)), tint(lining, OUTER_CLOTH, .25), 'wool')
  for (const edge of [0, 1]) {
    sew(gridGeometry(3, 12, (u, v) => {
      const facing = u * (.035 + .017 * (1 - v))
      return point(edge ? 1 - facing : facing, v, .003)
    }), lining, 'wool')
  }
  sew(gridGeometry(40, 2, (u, v) => point(u, 0, -.008 * v)), color, 'wool')
}

export function buildOutfit(outfit: Outfit, color: string, sew: Sew) {
  const { hem, scarf, spread } = wardrobe[outfit]
  const outerColor = tint(OUTER_CLOTH, color, .26)
  const trim = tint('#ede2c8', color, .26)

  sew(createSculptedTorsoGeometry({
    height: .56, topRx: .127, topRz: .106, midRx: .193, midRz: .143,
    botRx: .200, botRz: .146, roundTop: .16, roundBot: .09,
  }).translate(0, .055, 0), color, 'knit')
  sew(gridGeometry(12, 12, (u, v) => {
    const x = (.113 * v + .002) * (2 * u - 1)
    return [x, .111 + .234 * v, .147 - .019 * v - .17 * Math.abs(x)]
  }), SHIRT, 'twill')
  for (const side of [-1, 1]) {
    frontTube(sew, [[0, .112, .149], [side * .053, .218, .148], [side * .115, .337, .113]],
      trim, .009, 'knit')
    sew(gridGeometry(6, 6, (u, v) => {
      const x = side * (.013 + .108 * u)
      return [x, .330 + .018 * u - v * (.035 + .037 * u), .139 - .23 * Math.abs(x)]
    }), SHIRT, 'wool')
  }

  if (hem) coat(sew, outfit, outerColor, tint(color, trim, .17))
  if (scarf) wrap(sew, color, trim, scarf)

  if (outfit === 'dress') {
    sew(gridGeometry(64, 10, (u, v) => {
      const angle = TAU * u, radius = Model.lerp(spread, .188, v) + Math.cos(angle * 16) * (.013 - .009 * v)
      return [radius * Math.sin(angle), Model.lerp(-.366, -.073, v), radius * .76 * Math.cos(angle)]
    }), outerColor, 'wool')
    sew(gridGeometry(40, 4, (u, v) => {
      const angle = TAU * u, radius = .198 + .010 * Math.sin(Math.PI * v)
      return [radius * Math.sin(angle), -.103 + .058 * v, radius * .77 * Math.cos(angle)]
    }), outerColor, 'wool')
    sew(createTaperedTubeGeometry([new Model.Vector3(-.076, .245, .136), new Model.Vector3(0, .243, .164),
      new Model.Vector3(.076, .245, .136)], [[.023, .011], [.012, .009], [.023, .011]], 12, 8), outerColor, 'wool')
  }

  if (outfit === 'dress' || outfit === 'workshirt' || outfit === 'cape') {
    const button = sew(Model.sphere(1, 12, 8), BRASS, 'metal')
    button.position.set(outfit === 'workshirt' ? .047 : 0, outfit === 'cape' ? .245 : .217, .178)
    button.scale.set(.018, .018, .010)
  }
}
