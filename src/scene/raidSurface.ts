import { EXTRACTION_POINT, RAID_WORLD_SIZE, type RaidState } from '../game/raid'

const TAU = Math.PI * 2
const stencil = '900 32px "Arial Black", "Microsoft YaHei", sans-serif'

// Two octaves of long scuffs on top of five octaves of stone. The noise tiles
// seamlessly, so both the colour pass and the reflected lights use the same wet patches.
export function surfaceWear() {
  const side = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(side, side)
  let seed = 713
  const field = Float32Array.from({ length: side * side }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  })
  function noise(x: number, y: number, columns: number, rows = columns) {
    const u = x * columns / side, v = y * rows / side
    const col = Math.floor(u), row = Math.floor(v)
    const u0 = col & (columns - 1), u1 = (col + 1) & (columns - 1)
    const v0 = (row & (rows - 1)) * side, v1 = ((row + 1) & (rows - 1)) * side
    const a = u - col, b = v - row
    return (field[u0 + v0]! * (1 - a) + field[u1 + v0]! * a) * (1 - b)
      + (field[u0 + v1]! * (1 - a) + field[u1 + v1]! * a) * b
  }
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const i = (x + y * side) * 4
    const grain = field[i / 4]!
    const rough = noise(x, y, 4) * .36 + noise(x, y, 8) * .24 + noise(x, y, 16) * .18
      + noise(x, y, 32) * .13 + noise(x, y, 64) * .09
    const scratch = noise(x, y, 8, 128) * .6 + noise(x, y, 64, 128) * .4
    const puddle = Math.min(1, Math.max(0, (rough + scratch * .14 - .58) * 17))
    const value = 92 + (rough - .5) * 210 + (grain - .5) * 56 + (scratch - .5) * 76 + puddle * 42
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value
    pixels.data[i + 3] = 255
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas
}

export function weatherSurface(ctx: CanvasRenderingContext2D, wear: HTMLCanvasElement, light: boolean) {
  ctx.save()
  const scale = ctx.canvas.width / RAID_WORLD_SIZE * 8 / wear.width
  ctx.scale(scale, scale)
  ctx.globalCompositeOperation = light ? 'multiply' : 'overlay'
  ctx.globalAlpha = light ? .78 : .57
  ctx.fillStyle = ctx.createPattern(wear, 'repeat')!
  ctx.fillRect(0, 0, ctx.canvas.width / scale, ctx.canvas.height / scale)
  ctx.restore()
}

function stencilText(ctx: CanvasRenderingContext2D, text: string, x: number, z: number, height: number, angle: number) {
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(angle)
  ctx.scale(height / 32, height / 32)
  ctx.font = stencil
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

function grate(ctx: CanvasRenderingContext2D, x: number, z: number, w: number) {
  ctx.fillStyle = '#111d24'
  ctx.fillRect(x, z, w, .4)
  ctx.fillStyle = '#87989a'
  for (let u = .04; u < w; u += .105) ctx.fillRect(x + u, z + .025, .047, .35)
  ctx.fillStyle = '#b0ae9b'
  ctx.fillRect(x, z, w, .032)
}

export function paintDistricts(ctx: CanvasRenderingContext2D, state: RaidState, scale: number, random: () => number) {
  ctx.save()
  ctx.scale(scale, scale)
  for (const zone of state.zones) {
    const { w, d, surface } = zone
    ctx.save()
    ctx.translate(zone.x - w / 2, zone.z - d / 2)
    ctx.beginPath()
    ctx.rect(0, 0, w, d)
    ctx.clip()
    if (surface === 'wood') {
      for (let y = 0; y < d; y += .85) {
        for (let x = random() * 4 - 4; x < w; x += 4) {
          ctx.fillStyle = random() < .5 ? '#4f260e42' : '#ffa45a1e'
          ctx.fillRect(x, y, 4, .85)
          ctx.fillStyle = '#241717a0'
          ctx.fillRect(x, y, .045, .85)
          for (let i = 0; i < 5; i++) ctx.fillRect(x + .11, y + random() * .81, random() * 3, .014)
        }
      }
    } else if (surface === 'snow' || surface === 'ice') {
      for (let i = 0; i < w * d * .19; i++) {
        const x = random() * w, y = random() * d
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x - 1, y - .11)
        ctx.lineTo(x + random() * 1.5, y + .6)
        ctx.fillStyle = random() < .5 ? '#fff5d932' : '#13576736'
        ctx.fill()
      }
    } else {
      const tile = surface === 'tile' ? 1.5 : surface === 'metal' ? 2 : 2.5
      for (let x = 0; x < w; x += tile) for (let y = 0; y < d; y += tile) {
        const pop = surface === 'tile' && (Math.round((x + y) / tile) % 2 === 0)
        ctx.fillStyle = pop ? '#0a293661' : random() > .5 ? '#08121d2b' : '#daeaff12'
        ctx.fillRect(x, y, tile, tile)
        if (surface === 'asphalt' || surface === 'court') continue
        ctx.strokeStyle = '#071929a6'
        ctx.lineWidth = .04
        ctx.strokeRect(x, y, tile, tile)
        ctx.fillStyle = '#d7eff369'
        ctx.fillRect(x + .05, y + .04, tile - .08, .028)
        ctx.fillStyle = '#18242781'
        for (const u of [.11, tile - .11]) for (const v of [.11, tile - .11]) {
          ctx.fillRect(x + u, y + v, .055, .055)
        }
      }
      if (w > 5 && d > 6) {
        const orange = '#efaf50de'
        ctx.lineWidth = .095
        ctx.strokeStyle = surface === 'tile' ? '#b2865c' : orange
        ctx.strokeRect(.86, .86, w - 1.72, d - 1.72)
        ctx.lineWidth = .036
        ctx.strokeRect(1.04, 1.04, w - 2.08, d - 2.08)
        for (let x = 1.2; x < w - 2; x += 3.5) {
          grate(ctx, x, .21, 2.4)
          grate(ctx, x, d - .63, 2.4)
        }
        ctx.fillStyle = '#fff0cba0'
        stencilText(ctx, zone.name, 1.72, d * .5, .72, -Math.PI / 2)
        ctx.fillStyle = orange
        for (let z = 1.28; z < d - 1.28; z += .48) ctx.fillRect(w - 1.52, z, .36, .19)
      }
      // Chips, windblown paper and fine cracks left in the traffic lanes.
      for (let i = 0; i < w * d * .08; i++) {
        let x = random() * w, y = random() * d
        ctx.beginPath()
        ctx.moveTo(x, y)
        for (let n = 0; n < 6; n++) {
          x += random() * .5 - .14
          y += random() * .56 - .28
          ctx.lineTo(x, y)
        }
        ctx.strokeStyle = '#07131d9c'
        ctx.lineWidth = .025
        ctx.stroke()
        for (let n = 0; n < 5; n++) {
          ctx.save()
          ctx.translate(x + random() - .5, y + random() - .5)
          ctx.rotate(random() * TAU)
          ctx.fillStyle = n ? '#0b22307d' : '#fff1bbbf'
          ctx.fillRect(0, 0, .08 + random() * .18, .055 + random() * .12)
          ctx.restore()
        }
      }
    }
    ctx.restore()
  }
  // Twin maintenance tracks from the lift to the first lit doorway.
  const { x, z } = EXTRACTION_POINT
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#07142199'
    ctx.fillRect(0, z + 2.65 * side - .22, 12, .44)
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = i % 6 ? '#59676b' : '#e99144'
      ctx.fillRect(i * .2, z + 2.65 * side - .17, .11, .34)
    }
    ctx.fillStyle = '#e7af57eb'
    ctx.fillRect(0, z + 2.29 * side, 12, .09)
    ctx.fillStyle = '#fff2ccc2'
    stencilText(ctx, 'RETURN', x + 6.5, z + 1.64 * side, .84, 0)
  }
  const cache = state.containers.find(c => c.bossCache)
  if (cache) {
    ctx.save()
    ctx.translate(cache.x, cache.z)
    ctx.fillStyle = '#0d1e25ee'
    ctx.beginPath()
    ctx.arc(0, 0, 2.48, 0, TAU)
    ctx.fill()
    for (const r of [1.08, 1.2, 1.95, 2.32, 2.5]) {
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, TAU)
      ctx.strokeStyle = r < 2 ? '#d59e5e' : '#8e927b'
      ctx.lineWidth = r === 1.95 ? .09 : .034
      ctx.stroke()
    }
    for (let i = 0; i < 64; i++) {
      ctx.rotate(TAU / 64)
      ctx.fillStyle = i % 8 < 3 ? '#f5af4a' : '#546973'
      ctx.fillRect(2.06, -.065, .22, .13)
      if (i % 4) continue
      ctx.beginPath()
      ctx.moveTo(1.3, -.16)
      ctx.lineTo(1.87, 0)
      ctx.lineTo(1.3, .16)
      ctx.fillStyle = i % 8 ? '#60858a' : '#ffd074'
      ctx.fill()
    }
    ctx.restore()
  }
  ctx.restore()
}
