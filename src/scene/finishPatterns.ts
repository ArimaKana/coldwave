import type { RoomStyleId } from '../game/roomFinishes'

// One seamless two-metre repeat is shared by the swatch and the room material.
const SIZE = 128
const MAX_CUSTOM_TILES = 48
const tiles = new Map<string, HTMLCanvasElement>()

function clamp01(value: number) { return Math.max(0, Math.min(1, value)) }

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function toHex(r: number, g: number, b: number) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > .5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
  else if (max === gn) h = ((bn - rn) / d + 2) / 6
  else h = ((rn - gn) / d + 4) / 6
  return [h * 360, s, l]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360
  if (s === 0) {
    const v = l * 255
    return [v, v, v]
  }
  const q = l < .5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const hue = (t: number) => {
    const tn = t < 0 ? t + 1 : t > 1 ? t - 1 : t
    if (tn < 1 / 6) return p + (q - p) * 6 * tn
    if (tn < 1 / 2) return q
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6
    return p
  }
  return [hue(hn + 1 / 3) * 255, hue(hn) * 255, hue(hn - 1 / 3) * 255]
}

function shiftColor(hex: string, dh: number, ds: number, dl: number) {
  const [h, s, l] = rgbToHsl(...parseHex(hex))
  return toHex(...hslToRgb(h + dh, clamp01(s + ds), clamp01(l + dl)))
}

function mixHex(a: string, b: string, t: number) {
  const [ar, ag, ab] = parseHex(a)
  const [br, bg, bb] = parseHex(b)
  return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t)
}

function hexAlpha(hex: string, alpha: number) {
  return hex + Math.round(clamp01(alpha) * 255).toString(16).padStart(2, '0')
}

function lightness(hex: string) {
  return rgbToHsl(...parseHex(hex))[2]
}

function planks(c: CanvasRenderingContext2D, colors: readonly string[], seam = '#432f214a', grainColor = '#68462635') {
  c.fillStyle = colors[0]
  c.fillRect(0, 0, SIZE, SIZE)
  for (let row = 0; row < 4; row++) {
    const y = row * 32
    const joint = row % 2 ? 32 : 96
    c.fillStyle = colors[row % colors.length]
    c.fillRect(0, y, joint, 31)
    c.fillStyle = colors[(row + 1) % colors.length]
    c.fillRect(joint + 1, y, SIZE - joint, 31)
    c.fillStyle = seam
    c.fillRect(0, y, SIZE, 1)
    c.fillRect(joint, y, 1, 32)
    c.strokeStyle = grainColor
    c.lineWidth = .8
    for (let line = 4; line < 30; line += 5) {
      c.beginPath()
      for (let x = 0; x <= SIZE; x += 4) {
        const grain = Math.sin(x * Math.PI / 32 + row + line) * 1.5
        if (!x) c.moveTo(x, y + line + grain)
        else c.lineTo(x, y + line + grain)
      }
      c.stroke()
    }
  }
}

function stone(c: CanvasRenderingContext2D, checker: boolean, color?: string) {
  let colors: readonly string[]
  let grout: string
  if (!color) {
    colors = checker ? ['#e6d6af', '#51615a'] : ['#70828a', '#88979a', '#657983', '#7d9094']
    grout = checker ? '#9a9685' : '#46565d'
  } else if (checker) {
    const l = lightness(color)
    const partner = l >= .48 ? shiftColor(color, -6, -.08, -.34) : shiftColor(color, 4, -.18, .36)
    colors = [color, partner]
    grout = mixHex(color, partner, .5)
  } else {
    const l = lightness(color)
    colors = [color, shiftColor(color, 0, -.02, .055), shiftColor(color, -2, .01, -.045), shiftColor(color, 1, -.01, .025)]
    grout = l > .25 ? shiftColor(color, 0, -.05, -.16) : shiftColor(color, 0, -.04, .12)
  }
  c.fillStyle = grout
  c.fillRect(0, 0, SIZE, SIZE)
  for (let row = 0; row < 2; row++) {
    const offset = !checker && row ? 32 : 0
    for (let col = -1; col < 2; col++) {
      c.fillStyle = colors[(col + (checker ? row : row * 2) + colors.length) % colors.length]
      c.fillRect(col * 64 + offset + 1, row * 64 + 1, 62, 62)
    }
  }
}

function leaves(c: CanvasRenderingContext2D, stem = '#466451', petal = '#53765f') {
  c.strokeStyle = stem
  c.fillStyle = petal
  c.lineWidth = 1.5
  for (const [x, y] of [[32, 32], [96, 96]]) {
    c.beginPath()
    c.moveTo(x - 5, y + 26)
    c.quadraticCurveTo(x + 6, y + 4, x, y - 21)
    c.stroke()
    for (const [dx, dy, angle] of [[-4, 10, -.9], [6, 4, .8], [-3, -6, -.8], [5, -13, .7], [0, -21, .1]]) {
      c.beginPath()
      c.ellipse(x + dx, y + dy, 3.5, 8, angle, 0, Math.PI * 2)
      c.fill()
    }
  }
}

export function finishTile(id: RoomStyleId, color?: string): HTMLCanvasElement {
  const key = color ? `${id}:${color}` : id
  const cached = tiles.get(key)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const c = canvas.getContext('2d')!
  const paper = { burgundy: '#84333d', sage: '#afc2a4', stripe: '#7295a9', linen: '#e1d2b8' }
  switch (id) {
    case 'cherry':
    case 'oak': {
      if (!color) {
        planks(c, id === 'cherry'
          ? ['#985a43', '#aa664c', '#89503e', '#a26047']
          : ['#c49861', '#d9b37b', '#cfa874', '#dfbb88'])
      } else {
        const l = lightness(color)
        const step = id === 'oak' ? .055 : .045
        const palette = [
          color,
          shiftColor(color, 3, .02, step),
          shiftColor(color, -2, -.02, -step),
          shiftColor(color, 1, .01, step * .45),
        ]
        const seam = hexAlpha(l < .22 ? shiftColor(color, 0, -.05, .16) : mixHex(color, '#16110e', .62), .36)
        const grain = hexAlpha(l < .22 ? shiftColor(color, 0, -.05, .12) : mixHex(color, '#241810', .45), .24)
        planks(c, palette, seam, grain)
      }
      break
    }
    case 'slate':
    case 'checker':
      stone(c, id === 'checker', color)
      break
    default: {
      const base = color ?? paper[id]
      const l = lightness(base)
      c.fillStyle = base
      c.fillRect(0, 0, SIZE, SIZE)
      if (id === 'sage') {
        if (!color) leaves(c)
        else if (l >= .38) leaves(c, shiftColor(base, -4, .08, -.26), shiftColor(base, -2, .06, -.19))
        else leaves(c, shiftColor(base, 4, -.05, .24), shiftColor(base, 2, -.04, .17))
      }
      if (id === 'stripe') {
        const wide = !color ? '#b5c9c9' : l >= .55 ? shiftColor(base, 0, -.08, -.14) : shiftColor(base, 0, -.1, .18)
        const thin = !color ? '#e6dfc7' : l >= .72 ? shiftColor(base, 0, -.06, -.24) : mixHex(base, '#f2ead7', .65)
        for (let x = 0; x < SIZE; x += 32) {
          c.fillStyle = wide
          c.fillRect(x + 3, 0, 7, SIZE)
          c.fillStyle = thin
          c.fillRect(x + 12, 0, 2, SIZE)
        }
      }
      if (id === 'linen') {
        const darkLine = !color ? '#826b502b' : hexAlpha(mixHex(base, '#1c1610', .55), l < .25 ? .22 : .18)
        const lightLine = !color ? '#fff8e665' : hexAlpha(mixHex(base, '#fff8e6', .8), l < .25 ? .2 : .35)
        for (let i = 0; i < SIZE; i += 4) {
          c.fillStyle = darkLine
          c.fillRect(i, 0, 1, SIZE)
          c.fillStyle = lightLine
          c.fillRect(0, i, SIZE, 1)
        }
      }
    }
  }
  let seed = 1789
  for (let i = 0; i < SIZE * 12; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    c.fillStyle = (seed & 1) ? '#fffae819' : '#312a2417'
    c.fillRect((seed >>> 8) % SIZE, (seed >>> 20) % SIZE, 1, 1)
  }
  if (color) {
    let customCount = 0
    for (const existing of tiles.keys()) {
      if (!existing.includes(':')) continue
      customCount++
      if (customCount >= MAX_CUSTOM_TILES) {
        tiles.delete(existing)
        break
      }
    }
  }
  tiles.set(key, canvas)
  return canvas
}
