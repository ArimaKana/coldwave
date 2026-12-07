import { characterSeed } from '../game/appearance'
import type { CharacterAppearance } from '../game/types'
import * as Model from './model'
import { gridGeometry, signedPow, smooth, smoothRingSeam, TAU, tint } from './characterSculpt'

const HEAD = { x: .485, y: .455, z: .409 }
const FACE = { width: 1.06, height: .98 }
const EYE_WIDTH = .27, EYE_HEIGHT = .25, EYE_OFFSET = .01
const eyeStyles = ['round', 'almond', 'droopy', 'sleepy', 'cat', 'smile'] as const
const noseStyles = ['pointed', 'round', 'upturned', 'wide', 'dot'] as const
const mouthStyles = ['open', 'smile', 'grin', 'cat', 'o', 'pout'] as const
const eyeColors = ['#6b3d1f', '#2c2423', '#3e6ead', '#3e8a5b', '#6f7d86', '#7a55a8']
type EyeStyle = typeof eyeStyles[number]
type MouthStyle = typeof mouthStyles[number]
type FaceLook = ReturnType<typeof characterFaceLook>

export function characterFaceLook(appearance: CharacterAppearance) {
  // Appearance supplies a stable identity even for old saves without an explicit face.
  const { skin, hair, gender, age, hairstyle } = appearance
  const seed = characterSeed([skin, hair, gender, age, hairstyle ?? 'swept'].join(':'))
  return {
    skin, hair,
    eyes: eyeStyles[seed % eyeStyles.length],
    eyeColor: eyeColors[(seed >>> 8) % eyeColors.length],
    nose: noseStyles[(seed >>> 16) % noseStyles.length],
    mouth: mouthStyles[(seed >>> 20) % mouthStyles.length],
    gaze: seed & 256 ? .29 : -.29,
    freckles: seed % 5 === 0,
  }
}

function headSection(y: number) {
  const radius = Math.max(0, 1 - y * y) ** .40
  return { x: HEAD.x * radius * (1 + .055 * smooth(.35, -.55, y)), z: HEAD.z * radius }
}

export function headFront(x: number, y: number) {
  const section = headSection(y / HEAD.y)
  return section.z * Math.max(0, 1 - (Math.abs(x) / section.x) ** (2 / .84)) ** (.84 / 2)
}

function createHead() {
  const columns = 40, rows = 28
  const geometry = gridGeometry(columns, rows, (u, v) => {
    const angle = TAU * u, y = -Math.cos(Math.PI * v), section = headSection(y)
    return [-section.x * signedPow(Math.cos(angle), .84), y * HEAD.y, section.z * signedPow(Math.sin(angle), .84)]
  })
  const { position, normal, uv } = geometry.attributes
  smoothRingSeam(geometry, columns, rows)
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const i = row * (columns + 1) + col
    uv.setXY(i, .5 + position.getX(i) / FACE.width, col <= columns / 2 ? .5 + position.getY(i) / FACE.height : 0)
    if (row === 0 || row === rows) normal.setXYZ(i, 0, row === 0 ? -1 : 1, 0)
  }
  return geometry
}

export const faceGeometry = createHead()

export function eyeGeometry(side: number) {
  const x = side * EYE_X, y = EYE_Y - EYE_OFFSET, z = headFront(x, y)
  const geometry = gridGeometry(10, 10, (u, v) => {
    const dx = (u - .5) * EYE_WIDTH, dy = (v - .5) * EYE_HEIGHT
    return [dx, dy, headFront(x + dx, y + dy) - z + .012]
  })
  return { geometry, x, y, z }
}

interface EyeShape { a: number; b: number; iris?: number; tilt?: number; lid?: number; slit?: boolean; closed?: boolean }
const EYES: Record<EyeStyle, EyeShape> = {
  round:  { a: 0.094, b: 0.107, tilt: 0.035, iris: 0.63 },
  almond: { a: 0.100, b: 0.080, tilt: 0.15, iris: 0.62 },
  droopy: { a: 0.098, b: 0.085, tilt: -0.17, iris: 0.65 },
  sleepy: { a: 0.094, b: 0.075, tilt: 0.02, iris: 0.64, lid: 0.32 },
  cat:    { a: 0.101, b: 0.077, tilt: 0.27, iris: 0.54, slit: true },
  smile:  { a: 0.092, b: 0.055, closed: true },
}
const EYE_X = 0.197, EYE_Y = -0.087
function drawEye(ctx: CanvasRenderingContext2D, side: number, look: FaceLook) {
  const eye = EYES[look.eyes]
  const { a, b } = eye
  ctx.save()
  ctx.scale(side, 1)
  ctx.rotate(eye.tilt || 0)
  if (eye.closed) {
    ctx.beginPath()
    ctx.moveTo(-a, -0.014)
    ctx.bezierCurveTo(-a * 0.40, 0.052, a * 0.45, 0.055, a, -0.008)
    ctx.strokeStyle = '#533326'; ctx.lineWidth = 0.012; ctx.stroke()
    ctx.restore()
    return
  }

  const top = b * (eye.lid ?? 1)
  function upperLid() {
    ctx.moveTo(-a, -0.67 * b)
    ctx.bezierCurveTo(-a, 0.32 * top, -0.69 * a, top, -0.04 * a, top)
    ctx.bezierCurveTo(0.58 * a, top, 0.91 * a, 0.43 * top, a, -0.66 * b)
  }
  ctx.beginPath(); upperLid()
  ctx.bezierCurveTo(0.57 * a, -0.98 * b, -0.52 * a, -1.04 * b, -a, -0.67 * b)
  ctx.closePath()
  const white = ctx.createLinearGradient(0, top, 0, -b)
  white.addColorStop(0, '#e4cebf'); white.addColorStop(0.24, '#f2e6dc'); white.addColorStop(1, '#fff2e8')
  ctx.fillStyle = white; ctx.fill()
  ctx.save(); ctx.clip()
  // 两眼看向同一侧；虹膜和高光一起被下眼睑截住。
  const gaze = look.gaze
  const cx = side * a * gaze
  const ink = ctx.createLinearGradient(cx, top, cx, -b)
  ink.addColorStop(0, tint(look.eyeColor, '#392622', .15))
  ink.addColorStop(1, tint(look.eyeColor, '#fae0b9', .11))
  ctx.fillStyle = ink
  ctx.beginPath(); ctx.ellipse(cx, -0.035 * b, a * (eye.iris ?? .63), b * 0.91, 0, 0, TAU); ctx.fill()
  if (eye.slit) {
    ctx.fillStyle = tint(look.eyeColor, '#261c20', .65)
    ctx.beginPath(); ctx.ellipse(cx, 0, a * 0.15, b * 0.71, 0, 0, TAU); ctx.fill()
  }
  ctx.fillStyle = '#fff0d8'
  ctx.beginPath(); ctx.ellipse(cx - side * a * 0.17, 0.39 * b, 0.014, 0.017, 0, 0, TAU); ctx.fill()
  ctx.restore()
  // 上眼缘两端收尖，白眼球的下缘与皮肤自然相接。
  ctx.beginPath(); upperLid()
  ctx.bezierCurveTo(0.94 * a, 0.43 * top + 0.012, 0.57 * a, top + 0.015, -0.04 * a, top + 0.015)
  ctx.bezierCurveTo(-0.73 * a, top + 0.015, -a - 0.009, 0.30 * top, -a, -0.67 * b)
  ctx.fillStyle = '#603b2c'; ctx.fill()
  ctx.restore()
}
function drawMouth(ctx: CanvasRenderingContext2D, kind: MouthStyle) {
  const y = -0.238, line = '#8b4540'
  ctx.save(); ctx.translate(0, y)
  ctx.beginPath()
  if (kind === 'open' || kind === 'grin') {
    const w = kind === 'grin' ? 0.107 : 0.094, h = kind === 'grin' ? 0.075 : 0.096
    ctx.moveTo(-w, 0.009)
    ctx.bezierCurveTo(-w * 0.9, 0.020, w * 0.50, 0.005, w * 0.94, 0.024)
    ctx.bezierCurveTo(w * 1.12, 0.015, w * 0.87, -h, w * 0.03, -h)
    ctx.bezierCurveTo(-w * 0.58, -h, -w * 1.02, -0.028, -w, 0.009)
    ctx.closePath()
    const inside = ctx.createLinearGradient(0, 0.018, 0, -h)
    inside.addColorStop(0, '#913c37'); inside.addColorStop(0.28, '#c95451'); inside.addColorStop(1, '#ed7269')
    ctx.fillStyle = inside; ctx.fill()
    if (kind === 'grin') {
      ctx.clip(); ctx.fillStyle = '#fff1db'; ctx.fillRect(-w, -0.018, 2 * w, 0.055)
    }
  } else if (kind === 'o') {
    ctx.ellipse(0, -0.025, 0.035, 0.048, 0, 0, TAU)
    ctx.fillStyle = line; ctx.fill()
  } else {
    if (kind === 'smile') {
      ctx.moveTo(-0.079, 0.005); ctx.quadraticCurveTo(-0.005, -0.071, 0.084, 0.013)
    } else if (kind === 'cat') {
      ctx.moveTo(-0.080, 0.005); ctx.quadraticCurveTo(-0.038, -0.052, 0, -0.004); ctx.quadraticCurveTo(0.043, -0.052, 0.079, 0.005)
    } else {
      ctx.moveTo(-0.044, -0.024); ctx.quadraticCurveTo(0.001, 0.012, 0.046, -0.021)
    }
    ctx.strokeStyle = line; ctx.lineWidth = 0.012; ctx.stroke()
  }
  ctx.restore()
}

function canvasArt(size: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  paint(ctx)
  return Model.canvasTexture(canvas)
}

export function faceTexture(look: FaceLook) {
  return canvasArt(192, ctx => {
    const size = ctx.canvas.width
    ctx.fillStyle = look.skin
    ctx.fillRect(0, 0, size, size)
    ctx.setTransform(size / FACE.width, 0, 0, -size / FACE.height, size / 2, size / 2)
    ctx.lineCap = 'round'
    const blush = tint(look.skin, '#c95762', .44)
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(side * .316, -.222); ctx.scale(.066, .047)
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
      gradient.addColorStop(0, blush)
      gradient.addColorStop(1, blush + '00')
      ctx.fillStyle = gradient; ctx.fillRect(-1, -1, 2, 2); ctx.restore()
      if (look.freckles) {
        ctx.fillStyle = tint(look.skin, '#693a2e', .48)
        for (const [x, y] of [[.257, -.207], [.287, -.192], [.313, -.215], [.341, -.198]]) {
          ctx.beginPath(); ctx.arc(side * x, y, .005, 0, TAU); ctx.fill()
        }
      }
      ctx.save(); ctx.translate(side * EYE_X, EYE_Y + EYES[look.eyes].b + .058); ctx.scale(side, 1)
      ctx.beginPath(); ctx.moveTo(-.061, .001)
      ctx.bezierCurveTo(-.039, .034, .018, .040, .061, .001)
      ctx.bezierCurveTo(.065, -.009, .038, .006, .010, .008)
      ctx.bezierCurveTo(-.038, .015, -.065, -.016, -.061, .001)
      ctx.fillStyle = look.hair; ctx.fill(); ctx.restore()
    }
    drawMouth(ctx, look.mouth)
  })
}

export function eyeTexture(side: number, look: FaceLook) {
  return canvasArt(96, ctx => {
    const size = ctx.canvas.width
    ctx.setTransform(size / EYE_WIDTH, 0, 0, -size / EYE_HEIGHT, size / 2, size * (.5 - EYE_OFFSET / EYE_HEIGHT))
    ctx.lineCap = 'round'
    drawEye(ctx, side, look)
  })
}

export function pointedNoseGeometry() {
  return gridGeometry(12, 12, (u, v) => {
    const t = 1 - v, across = 2 * u - 1
    const x = across * (.001 + .041 * t) + .004 * t
    const y = -.068 - .113 * t + .005 * across ** 2 * t
    const depth = .064 * t * (1 - smooth(.8, 1, t))
    const ridge = 1 - Math.sqrt((across * across + .012) / 1.012)
    return [x, y, headFront(x, y) - .001 + depth * ridge]
  })
}
