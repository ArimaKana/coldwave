import { Color, Vector3 } from '@galacean/engine-math'

const size = 32
let cached: ReturnType<typeof bakeRoomLight> | undefined

/** The shelter and thumbnail studios share the authored warm room reflection. */
export function roomLight() {
  return cached ??= bakeRoomLight()
}

function bakeRoomLight() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height)
  gradient.addColorStop(0, '#c1afa0')
  gradient.addColorStop(.4, '#ad8b76')
  gradient.addColorStop(.65, '#78605a')
  gradient.addColorStop(1, '#38313a')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.shadowColor = '#ffe0b9'
  ctx.shadowBlur = 24
  ctx.fillStyle = '#ffe1bc'
  for (const x of [58, 238, 418]) ctx.fillRect(x, 52, 42, 22)
  const panorama = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  const linear = Array.from({ length: 256 }, (_, i) => Color.gammaToLinearSpace(i / 255))
  const sky = new Vector3(), ground = new Vector3()
  let skyWeight = 0, groundWeight = 0
  const dir = new Vector3()
  // WebGL's cube face order and orientation.
  const directions: ((s: number, t: number) => Vector3)[] = [
    (s, t) => dir.set(1, -t, -s), (s, t) => dir.set(-1, -t, s),
    (s, t) => dir.set(s, 1, t), (s, t) => dir.set(s, -1, -t),
    (s, t) => dir.set(s, -t, 1), (s, t) => dir.set(-s, -t, -1),
  ]
  const faces = directions.map(direction => {
    const pixels = new Uint8Array(size * size * 4)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const s = (x + .5) * 2 / size - 1, t = (y + .5) * 2 / size - 1
      const { x: dx, y: dy, z: dz } = direction(s, t)
      const lenSq = 1 + s * s + t * t
      const u = Math.floor((.5 + Math.atan2(dz, dx) / (2 * Math.PI)) * canvas.width) % canvas.width
      const v = Math.min(canvas.height - 1, Math.floor(Math.acos(dy / Math.sqrt(lenSq)) * canvas.height / Math.PI))
      const i = (v * canvas.width + u) * 4
      const r = panorama[i]!, g = panorama[i + 1]!, b = panorama[i + 2]!
      const dest = (y * size + x) * 4
      pixels[dest] = r
      pixels[dest + 1] = g
      pixels[dest + 2] = b
      pixels[dest + 3] = 255

      // Cosine times the solid angle of this texel gives diffuse irradiance / pi.
      const weight = Math.abs(dy) / (lenSq * lenSq)
      const sum = dy > 0 ? sky : ground
      if (dy > 0) skyWeight += weight
      else groundWeight += weight
      sum.set(sum.x + linear[r]! * weight, sum.y + linear[g]! * weight, sum.z + linear[b]! * weight)
    }
    return pixels
  })
  return { size, faces, sky: sky.scale(.7 / skyWeight), ground: ground.scale(.7 / groundWeight) }
}
