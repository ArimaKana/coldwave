import { canvasTexture } from './model'

// Local +X follows the shot. The tips and notches stay crisp even when the
// glow is reduced on small screens. Both sprites are baked once per scene.
export function makeJetTexture(cold: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.translate(0, 128)
  ctx.save()
  ctx.scale(1.25, 1)
  const glow = ctx.createRadialGradient(75, 0, 0, 75, 0, 98)
  glow.addColorStop(0, cold ? '#1dbeff' : '#ff891a')
  glow.addColorStop(.46, cold ? '#0089ff86' : '#ff4c008c')
  glow.addColorStop(1, cold ? '#0562ff00' : '#ff310000')
  ctx.fillStyle = glow
  ctx.fillRect(0, -128, 256, 256)
  ctx.restore()

  const rim = cold ? '#1faaff' : '#ff6509'
  const middle = cold ? '#86efff' : '#ffcd40'
  const flame = ctx.createLinearGradient(12, 0, 249, 0)
  flame.addColorStop(0, middle)
  flame.addColorStop(.38, rim)
  flame.addColorStop(.8, rim + 'd0')
  flame.addColorStop(1, rim + '00')
  ctx.fillStyle = flame
  ctx.beginPath()
  ctx.moveTo(2, 0)
  ctx.lineTo(24, -11)
  ctx.lineTo(10, -68)
  ctx.lineTo(47, -25)
  ctx.lineTo(99, -108)
  ctx.lineTo(79, -43)
  ctx.quadraticCurveTo(114, -51, 169, -74)
  ctx.lineTo(122, -29)
  ctx.lineTo(210, -37)
  ctx.lineTo(162, -14)
  ctx.lineTo(256, -1)
  ctx.lineTo(128, 19)
  ctx.lineTo(198, 55)
  ctx.lineTo(93, 36)
  ctx.lineTo(128, 101)
  ctx.lineTo(53, 42)
  ctx.lineTo(17, 83)
  ctx.lineTo(29, 13)
  ctx.fill()
  ctx.fillStyle = middle
  ctx.beginPath()
  ctx.moveTo(4, 0)
  ctx.lineTo(54, -19)
  ctx.lineTo(79, -61)
  ctx.lineTo(69, -23)
  ctx.lineTo(138, -49)
  ctx.lineTo(98, -13)
  ctx.lineTo(236, 0)
  ctx.lineTo(107, 10)
  ctx.lineTo(146, 34)
  ctx.lineTo(74, 21)
  ctx.lineTo(102, 64)
  ctx.lineTo(46, 19)
  ctx.fill()
  ctx.fillStyle = '#fffff4'
  ctx.beginPath()
  ctx.moveTo(9, 0)
  ctx.lineTo(52, -15)
  ctx.lineTo(119, -24)
  ctx.lineTo(80, -7)
  ctx.lineTo(210, 0)
  ctx.lineTo(88, 8)
  ctx.lineTo(98, 19)
  ctx.lineTo(52, 12)
  ctx.fill()
  return canvasTexture(canvas)
}

export function makeShockTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.translate(64, 64)
  const pressure = ctx.createRadialGradient(0, 0, 28, 0, 0, 62)
  pressure.addColorStop(0, '#fff0')
  pressure.addColorStop(.67, '#fff3')
  pressure.addColorStop(.84, '#ffff')
  pressure.addColorStop(.9, '#fff6')
  pressure.addColorStop(1, '#fff0')
  ctx.fillStyle = pressure
  ctx.beginPath()
  ctx.arc(0, 0, 62, 0, 2 * Math.PI)
  ctx.fill()
  return canvasTexture(canvas)
}
