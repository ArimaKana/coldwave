import * as Model from './model'

export type ArchTextureKind =
  | 'plaster'
  | 'brick'
  | 'roofTile'
  | 'concrete'
  | 'asphalt'
  | 'snowRoad'
  | 'metal'
  | 'snow'
  | 'ice'
  | 'pondBed'

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

/** Generate a repeatable neutral/grayscale-tinted architectural texture usable as both albedo grain and bump map. */
export function createArchTexture(kind: ArchTextureKind): Model.TextureSource | null {
  if (typeof document === 'undefined') return null
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rand = seeded(kind.split('').reduce((acc, ch) => acc * 131 + ch.charCodeAt(0), 17))

  if (kind === 'plaster') {
    ctx.fillStyle = '#edeae4'
    ctx.fillRect(0, 0, size, size)
    // Subtle plaster mottling and troweled bands.
    for (let i = 0; i < 420; i++) {
      const light = rand() > .48
      ctx.fillStyle = light ? `rgba(255,252,245,${.04 + rand() * .07})` : `rgba(85,78,68,${.03 + rand() * .06})`
      ctx.fillRect(rand() * size, rand() * size, 6 + rand() * 22, 3 + rand() * 10)
    }
    for (let i = 0; i < 3200; i++) {
      ctx.fillStyle = rand() > .5 ? 'rgba(255,255,255,0.06)' : 'rgba(40,35,30,0.055)'
      ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5)
    }
    // Faint architectural joint lines.
    ctx.strokeStyle = 'rgba(65,60,55,0.1)'
    ctx.lineWidth = 1
    for (let y = 32; y < size; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke()
    }
  } else if (kind === 'brick') {
    ctx.fillStyle = '#ddd7ce'
    ctx.fillRect(0, 0, size, size)
    const rowH = 16, colW = 32
    for (let r = 0; r < size / rowH; r++) {
      const offset = (r % 2) * (colW / 2)
      for (let c = -1; c <= size / colW; c++) {
        const shade = 212 + Math.floor((rand() - .5) * 34)
        ctx.fillStyle = `rgb(${shade},${shade - 4},${shade - 8})`
        ctx.fillRect(c * colW + offset + 1, r * rowH + 1, colW - 2, rowH - 2)
      }
    }
    ctx.strokeStyle = 'rgba(70,62,55,0.28)'
    ctx.lineWidth = 1.5
    for (let y = 0; y <= size; y += rowH) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke()
    }
  } else if (kind === 'roofTile') {
    ctx.fillStyle = '#e2ddd5'
    ctx.fillRect(0, 0, size, size)
    for (let y = 0; y < size; y += 16) {
      const grad = ctx.createLinearGradient(0, y, 0, y + 16)
      grad.addColorStop(0, 'rgba(255,255,255,0.16)')
      grad.addColorStop(.75, 'rgba(180,175,168,0.05)')
      grad.addColorStop(1, 'rgba(40,35,32,0.28)')
      ctx.fillStyle = grad
      ctx.fillRect(0, y, size, 16)
    }
    ctx.strokeStyle = 'rgba(45,40,38,0.22)'
    ctx.lineWidth = 1.4
    for (let x = 0; x < size; x += 16) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke()
    }
  } else if (kind === 'concrete') {
    ctx.fillStyle = '#e5e3de'
    ctx.fillRect(0, 0, size, size)
    // Precast concrete panel seams and aggregate grain.
    ctx.strokeStyle = 'rgba(65,68,72,0.18)'
    ctx.lineWidth = 1.2
    for (let p = 64; p < size; p += 64) {
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke()
    }
    for (let i = 0; i < 4200; i++) {
      const v = rand() > .5 ? '255,255,255' : '45,48,52'
      ctx.fillStyle = `rgba(${v},${.04 + rand() * .07})`
      ctx.fillRect(rand() * size, rand() * size, 1.6, 1.6)
    }
    // Subtle weathering streaks.
    for (let i = 0; i < 36; i++) {
      ctx.fillStyle = `rgba(60,65,70,${.03 + rand() * .05})`
      ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 8, 18 + rand() * 44)
    }
  } else if (kind === 'asphalt') {
    ctx.fillStyle = '#d4d6d8'
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 6200; i++) {
      const v = rand() > .5 ? '255,255,255' : '20,24,28'
      ctx.fillStyle = `rgba(${v},${.05 + rand() * .11})`
      const s = 1 + rand() * 1.8
      ctx.fillRect(rand() * size, rand() * size, s, s)
    }
  } else if (kind === 'snowRoad') {
    // Deep windswept snowpack blanketing frozen roads, with soft drifts and faint slush ruts.
    ctx.fillStyle = '#dbe7f2'
    ctx.fillRect(0, 0, size, size)
    // Soft diagonal wind-carved snow dunes.
    for (let i = 0; i < 140; i++) {
      const bright = rand() > .4
      ctx.fillStyle = bright ? `rgba(255,255,255,${.16 + rand() * .2})` : `rgba(142,168,192,${.12 + rand() * .16})`
      ctx.beginPath()
      ctx.ellipse(rand() * size, rand() * size, 16 + rand() * 42, 5 + rand() * 14, -.35 + (rand() - .5) * .3, 0, Math.PI * 2)
      ctx.fill()
    }
    // Very faint wind-scoured icy asphalt traces peeking beneath the snowpack.
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = `rgba(92,114,134,${.06 + rand() * .08})`
      ctx.beginPath()
      ctx.ellipse(rand() * size, rand() * size, 10 + rand() * 24, 3 + rand() * 9, (rand() - .5) * .5, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = rand() > .35 ? 'rgba(255,255,255,0.2)' : 'rgba(130,158,184,0.1)'
      ctx.fillRect(rand() * size, rand() * size, 1.6, 1.6)
    }
  } else if (kind === 'metal') {
    ctx.fillStyle = '#e2e6ea'
    ctx.fillRect(0, 0, size, size)
    for (let x = 0; x < size; x += 12) {
      const g = ctx.createLinearGradient(x, 0, x + 12, 0)
      g.addColorStop(0, 'rgba(255,255,255,0.22)')
      g.addColorStop(.5, 'rgba(130,140,150,0.06)')
      g.addColorStop(1, 'rgba(30,38,46,0.22)')
      ctx.fillStyle = g
      ctx.fillRect(x, 0, 12, size)
    }
  } else if (kind === 'snow') {
    ctx.fillStyle = '#f2f7fb'
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = rand() > .45 ? 'rgba(255,255,255,0.22)' : 'rgba(165,190,214,0.12)'
      ctx.beginPath()
      ctx.ellipse(rand() * size, rand() * size, 8 + rand() * 24, 4 + rand() * 12, rand() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = rand() > .35 ? 'rgba(255,255,255,0.18)' : 'rgba(140,172,202,0.08)'
      ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5)
    }
  } else if (kind === 'ice') {
    // Translucent layered glacier ice with pale blue depth mottling and crisp stress fractures.
    const grad = ctx.createRadialGradient(size * .5, size * .5, 12, size * .5, size * .5, size * .55)
    grad.addColorStop(0, '#8ec0dc')
    grad.addColorStop(.65, '#b2d6eb')
    grad.addColorStop(1, '#dcecf6')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = rand() > .5 ? 'rgba(255,255,255,0.12)' : 'rgba(85,135,170,0.1)'
      ctx.beginPath()
      ctx.ellipse(rand() * size, rand() * size, 10 + rand() * 28, 4 + rand() * 12, rand() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    // Crisp fracture lines across the frozen pond.
    for (let i = 0; i < 18; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(240,250,255,0.68)' : 'rgba(110,160,192,0.38)'
      ctx.lineWidth = i % 3 === 0 ? 1.6 : .9
      let x = rand() * size, y = rand() * size
      ctx.beginPath(); ctx.moveTo(x, y)
      for (let s = 0; s < 5; s++) {
        x += (rand() - .5) * 48
        y += (rand() - .5) * 48
        ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
  } else if (kind === 'pondBed') {
    // Sunlit sandy shallow shelf sloping smoothly into rich pebbled emerald-teal depth.
    const grad = ctx.createRadialGradient(size * .5, size * .5, 8, size * .5, size * .5, size * .52)
    grad.addColorStop(0, '#225968')
    grad.addColorStop(.45, '#3b7d80')
    grad.addColorStop(.78, '#87ab90')
    grad.addColorStop(.94, '#c7ba98')
    grad.addColorStop(1, '#9f947c')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    // Natural river pebbles scattered across the visible submerged bed.
    for (let i = 0; i < 650; i++) {
      const px = rand() * size, py = rand() * size
      const tone = rand()
      ctx.fillStyle = tone > .65
        ? `rgba(235,222,190,${.14 + rand() * .16})`
        : tone > .3
          ? `rgba(110,130,120,${.14 + rand() * .14})`
          : `rgba(32,58,62,${.14 + rand() * .16})`
      ctx.beginPath()
      ctx.ellipse(px, py, 1.4 + rand() * 4.2, 1.1 + rand() * 3.0, rand() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const texture = Model.canvasTexture(canvas)
  texture.repeatWrap = true
  texture.anisotropy = 4
  return texture
}
