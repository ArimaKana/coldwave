import * as Model from './model'

export type ScreenProgram = 'television' | 'arcade' | 'cinema' | 'fitness' | 'gaming' | 'gamingSide'

export function createScreenTexture(program: ScreenProgram) {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 160
  const c = canvas.getContext('2d')!
  c.fillStyle = '#10182a'; c.fillRect(0, 0, 256, 160)
  if (program === 'arcade') {
    for (let i = 0; i < 45; i++) { c.fillStyle = i % 3 ? '#89adc4' : '#edd59a'; c.fillRect((i * 73) % 256, (i * 37) % 160, 2, 2) }
    c.fillStyle = '#ddfaaf'; c.font = 'bold 13px monospace'; c.fillText('HIGH SCORE  028400', 14, 20)
    const alien = ['00100100', '01111110', '11011011', '11111111', '10100101', '00111100']
    for (let row = 0; row < 2; row++) for (let col = 0; col < 4; col++) {
      c.fillStyle = row ? '#c36c99' : '#6bc6b6'
      alien.forEach((pixels, y) => [...pixels].forEach((p, x) => { if (p === '1') c.fillRect(23 + col * 56 + x * 3, 39 + row * 28 + y * 3, 3, 3) }))
    }
    c.fillStyle = '#f1dfb3'; c.fillRect(118, 123, 20, 6); c.fillRect(124, 113, 8, 17)
    c.fillStyle = '#dc9654'; c.fillRect(126, 98, 4, 10); c.fillRect(124, 133, 8, 7)
  } else if (program === 'gaming') {
    const bg = c.createLinearGradient(0, 0, 0, 140)
    bg.addColorStop(0, '#140f2d'); bg.addColorStop(.52, '#3c1e5b'); bg.addColorStop(1, '#12182d')
    c.fillStyle = bg; c.fillRect(0, 0, 256, 160)
    // Neon sunset & perspective cyber grid arena.
    const sun = c.createLinearGradient(0, 26, 0, 82)
    sun.addColorStop(0, '#ffdf7e'); sun.addColorStop(1, '#ff5c8a')
    c.fillStyle = sun; c.beginPath(); c.arc(128, 62, 28, 0, Math.PI * 2); c.fill()
    c.fillStyle = '#1b1138'
    for (let y = 58; y < 90; y += 6) c.fillRect(96, y, 64, 2)
    c.strokeStyle = '#4de8f0'; c.lineWidth = 1.5
    for (let y = 92; y <= 146; y += 10) { c.beginPath(); c.moveTo(0, y); c.lineTo(256, y); c.stroke() }
    for (let i = -5; i <= 5; i++) { c.beginPath(); c.moveTo(128 + i * 16, 92); c.lineTo(128 + i * 52, 152); c.stroke() }
    // HUD bars, radar and FPS readout.
    c.fillStyle = '#0c1222cc'; c.fillRect(10, 10, 88, 22); c.fillRect(194, 10, 52, 42)
    c.fillStyle = '#5cf2c2'; c.fillRect(16, 16, 62, 5)
    c.fillStyle = '#60b8ff'; c.fillRect(16, 24, 48, 4)
    c.strokeStyle = '#67e8f9'; c.strokeRect(198, 14, 44, 34)
    c.fillStyle = '#ff6b9d'; c.fillRect(216, 28, 4, 4); c.fillStyle = '#7dffb3'; c.fillRect(225, 22, 4, 4)
    c.fillStyle = '#a5f3fc'; c.font = 'bold 10px monospace'; c.fillText('144 FPS', 102, 20)
    // Crosshair & bottom skill bar.
    c.strokeStyle = '#ff98b8'; c.lineWidth = 1.5
    c.beginPath(); c.arc(128, 86, 8, 0, Math.PI * 2); c.stroke()
    c.fillStyle = '#0d1324e0'; c.fillRect(58, 134, 140, 20)
    for (let i = 0; i < 5; i++) {
      c.fillStyle = ['#ff6b9d', '#4de8f0', '#b784ff', '#ffd166', '#5cf2c2'][i]!
      c.fillRect(66 + i * 26, 138, 18, 12)
    }
  } else if (program === 'gamingSide') {
    c.fillStyle = '#111626'; c.fillRect(0, 0, 256, 160)
    c.fillStyle = '#1c243a'; c.fillRect(10, 10, 236, 44); c.fillRect(10, 62, 236, 88)
    c.fillStyle = '#67e8f9'; c.font = 'bold 13px monospace'; c.fillText('GPU 58°C  ·  98%', 20, 30)
    c.fillStyle = '#c084fc'; c.fillRect(20, 38, 186, 7)
    // Chat messages & audio spectrum equalizer.
    const widths = [148, 112, 168, 96, 132]
    widths.forEach((w, i) => {
      c.fillStyle = ['#67e8f9', '#f472b6', '#a78bfa', '#5cf2c2', '#fbbf24'][i]!
      c.fillRect(20, 72 + i * 14, 12, 8)
      c.fillStyle = '#cbd5e1'; c.fillRect(38, 72 + i * 14, w, 8)
    })
  } else if (program === 'fitness') {
    c.fillStyle = '#172a30'; c.fillRect(8, 8, 240, 144)
    c.fillStyle = '#9be1ba'; c.font = 'bold 34px monospace'; c.fillText('6.0', 18, 55)
    c.font = '14px monospace'; c.fillText('KM/H    20:00', 18, 78)
    c.strokeStyle = '#c5a66c'; c.lineWidth = 3; c.beginPath()
    for (let x = 16; x <= 238; x += 8) { const y = 118 + Math.sin(x * .07) * 12; if (x === 16) c.moveTo(x, y); else c.lineTo(x, y) }
    c.stroke()
  } else {
    const sky = c.createLinearGradient(0, 15, 0, 140)
    sky.addColorStop(0, '#3a526e'); sky.addColorStop(.6, '#cd8a7b'); sky.addColorStop(1, '#f0c58b')
    c.fillStyle = sky; c.fillRect(0, 16, 256, 128)
    c.fillStyle = '#ffe6ac'; c.beginPath(); c.arc(179, 54, 20, 0, Math.PI * 2); c.fill()
    for (const [offset, color] of [[0, '#4e6772'], [26, '#314c56'], [48, '#1f3c43']] as const) {
      c.fillStyle = color; c.beginPath(); c.moveTo(0, 144)
      for (let x = 0; x <= 272; x += 32) c.lineTo(x, 88 + offset + Math.sin(x * .044 + offset) * 24)
      c.lineTo(256, 144); c.closePath(); c.fill()
    }
    c.fillStyle = '#d5bc8e'; c.beginPath(); c.moveTo(101, 144); c.lineTo(142, 100); c.lineTo(153, 144); c.fill()
    c.fillStyle = '#e4d9bb'; c.font = '9px monospace'; c.fillText(program === 'cinema' ? 'HOME CINEMA   /   OLD WORLD' : 'PLAY  >   MEMORIES OF SUMMER', 12, 12)
  }
  // Fine scanlines soften the low-resolution footage on the miniature screens.
  c.fillStyle = '#00000017'
  for (let y = 0; y < 160; y += 3) c.fillRect(0, y, 256, 1)
  const texture = Model.canvasTexture(canvas)

  return texture
}
