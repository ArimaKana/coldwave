import * as Model from './model'

function streakTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  const falloff = ctx.createLinearGradient(0, 0, 0, 128)
  for (const [d, a] of [[0, 1], [.085, .99], [.14, .53], [.26, .2], [.5, .065], [1, 0]] as const) {
    for (const sign of [1, -1]) falloff.addColorStop(.5 + sign * d / 2, 'rgba(255,255,255,' + a + ')')
  }
  ctx.fillStyle = falloff
  // Taper the tail and round the hot leading edge instead of clipping the
  // sparks into little bars. Bake the profile once for the entire pool.
  for (let x = 0; x < 128; x++) {
    const t = (x + .5) / 128
    const width = (.29 + .83 * Math.sqrt(t)) * Math.min(1, Math.sqrt((1 - t) * 10))
    ctx.setTransform(1, 0, 0, width, 0, 64 * (1 - width))
    ctx.globalAlpha = Math.min(1, t * 8, (1 - t) * 17)
    ctx.fillRect(x, 0, 1, 128)
  }
  return Model.canvasTexture(c)
}

// One draw call for all the luminous trails. A streak joins two world points,
// with its short axis facing the fixed isometric camera, even during a roll.
export function createRaidStreaks(root: Model.Group, map = streakTexture()) {
  const capacity = 224
  const mat = new Model.Unlit({ map, additive: true, transparent: true, depthWrite: false, doubleSided: true })
  const mesh = new Model.Instances(Model.plane(1, 1), mat, capacity)
  mesh.colors = new Float32Array(capacity * 3)
  mesh.dynamic = mesh.alwaysVisible = true
  mesh.renderOrder = 5
  mesh.count = 0
  root.add(mesh)

  const colors = {
    white: [1.45, 1.44, 1.3], gold: [1.56, .91, .34], ember: [1.42, .43, .12],
    frost: [.28, .88, 1.4], ice: [.76, 1.26, 1.43], green: [.37, 1.28, .96],
  } as const
  type Hue = keyof typeof colors
  const pool = Array.from({ length: capacity }, () => ({
    x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, hue: 'gold' as Hue, width: 0, life: 0, age: 0,
    motion: 'fixed' as 'fixed' | 'spark' | 'wake' | 'bolt' | 'core',
  }))
  let cursor = 0
  function line(x: number, y: number, z: number, dx: number, dy: number, dz: number, hue: Hue, width: number, life: number, moving = false) {
    const s = pool[cursor]
    cursor = (cursor + 1) % capacity
    s.x = x; s.y = y; s.z = z
    s.dx = dx; s.dy = dy; s.dz = dz
    s.width = width; s.life = life; s.age = 0; s.hue = hue
    s.motion = moving ? 'spark' : 'fixed'
    return s
  }

  function trace(x: number, y: number, z: number, endX: number, endY: number, endZ: number, hue: Hue, width: number, life: number) {
    const dx = endX - x, dy = endY - y, dz = endZ - z
    const distance = Math.hypot(dx, dy, dz)
    if (distance < .08) return
    const duration = life * Math.min(1, .55 + distance * .075)
    line(x, y, z, dx, dy, dz, hue, width * .66, duration).motion = 'wake'
    line(x, y, z, dx, dy, dz, hue, width, duration * .77).motion = 'bolt'
    line(x, y, z, dx, dy, dz, 'white', width * .49, duration * .77).motion = 'core'
  }

  function spray(x: number, y: number, z: number, count: number, speed: number, hue: Hue, dx = 0, dz = 0) {
    const cold = hue === 'ice' || hue === 'green'
    for (let i = 0; i < count; i++) {
      const a = (i + Math.random()) * Math.PI * 2 / count
      const v = speed * (.44 + Math.random() * .78)
      const tint = i % 5 === 0 ? 'white' : i % 3 ? hue : cold ? 'frost' : 'ember'
      line(x, y, z, (Math.cos(a) + dx) * v, (Math.random() * .91 - .08) * v,
        (Math.sin(a) + dz) * v, tint, .2 + Math.random() * .28, .28 + Math.random() * .42, true)
    }
  }

  function lightning(x: number, z: number) {
    // The core and corona share each bend. Forks end before the main bolt.
    const sign = Math.random() > .5 ? 1 : -1
    function arc(points: number[][], fork: boolean) {
      for (let i = 1; i < points.length; i++) {
        const [u, h] = points[i - 1]
        const [v, top] = points[i]
        const d = (v - u) * sign
        const sx = x + u * sign, sz = z - u * sign
        const life = fork ? .21 : .33
        line(sx, h, sz, d, top - h, -d, 'frost', fork ? .39 : 1.02, life)
        if (!fork) line(sx, h, sz, d, top - h, -d, 'white', .38, .22)
      }
    }
    const bend = .4 + Math.random() * .35
    arc([[0, .55], [-.22, 1.68], [.17, 2.25], [-.07, 2.36], [bend, 3.86], [.21, 3.72], [.61, 5.13], [.45, 5.47], [1.1, 9.5]], false)
    arc([[.17, 2.25], [-.64, 3], [-.5, 3.15], [-1.25, 4.27], [-1.58, 5.9]], true)
    arc([[bend, 3.86], [1.04, 3.63], [1.21, 2.82], [1.79, 2.36]], true)
  }

  function update(dt: number, reducedMotion: boolean, warmingUp = false) {
    const m = mesh.matrices, rgb = mesh.colors!
    let n = 0
    for (const s of pool) {
      // A fractional frame at the end of a trace rounds to a zero-width
      // transform in the GPU buffer. Retire it before writing the instance.
      if (s.life - s.age < 1e-6) continue
      const k = 1 - s.age / s.life
      let { x, y, z, dx, dy, dz } = s
      let gain = 1, lengthScale = 1.11
      if (s.motion === 'spark') {
        const t = s.age + .033
        // Analytical drag keeps the silhouette independent of frame rate.
        const travel = (1 - Math.exp(-2.35 * t)) / 2.35
        x += dx * travel; z += dz * travel; y += dy * t - 9 * t * t
        if (y < .03) { s.age = s.life; continue }
        const shutter = .092 * k * k
        dx *= shutter * (1 - 2.35 * travel)
        dz *= shutter * (1 - 2.35 * travel)
        dy = (dy - 18 * t) * shutter
      } else if (s.motion !== 'fixed') {
        // The contact is instantaneous. Sweep the bright part over its fading
        // wake without ever extending a quad through the collision point.
        const wake = s.motion === 'wake'
        const head = wake ? 1 : Math.min(1, .57 + (1 - k) * 1.19)
        const tail = wake ? .35 * (1 - k) : head - k * (s.motion === 'core' ? .29 : .57)
        x += dx * tail; y += dy * tail; z += dz * tail
        dx *= head - tail; dy *= head - tail; dz *= head - tail
        lengthScale = 1
        gain = wake ? .55 * k : 1
      }
      s.age += dt
      // Camera forward is parallel to (1, sqrt(2), 1).
      const ux = Math.SQRT1_2 * dz - .5 * dy
      const uy = .5 * (dx - dz)
      const uz = .5 * dy - Math.SQRT1_2 * dx
      const size = s.width * Math.sqrt(k) / Math.max(.01, Math.hypot(ux, uy, uz))
      const o = n * 16
      m[o] = dx * lengthScale; m[o + 1] = dy * lengthScale; m[o + 2] = dz * lengthScale
      m[o + 4] = ux * size; m[o + 5] = uy * size; m[o + 6] = uz * size
      m[o + 8] = .5; m[o + 9] = Math.SQRT1_2; m[o + 10] = .5
      m[o + 12] = x + .5 * dx; m[o + 13] = y + .5 * dy; m[o + 14] = z + .5 * dz
      const color = colors[s.hue]
      const light = gain * Math.min(reducedMotion ? .56 : 1, 1.7 * k)
      for (let i = 0; i < 3; i++) rgb[n * 3 + i] = color[i] * light
      n++
    }
    mesh.count = n
    // Submit the empty mesh during the loading frame so Galacean links the
    // instanced trail shader before the first shot. No trail vertices are drawn.
    mesh.visible = warmingUp || n > 0
    mesh.version++
  }
  return { line, trace, spray, lightning, update, dispose() { root.remove(mesh); mat.dispose(); map.dispose() } }
}
