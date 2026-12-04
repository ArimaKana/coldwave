import type { OrthoView } from './view'
import * as Model from './model'
import { GRAPHICS_PRESETS, type GraphicsQuality } from '../game/settings'

// Soft billboard snow keeps the storm visible without a fog veil over the grid.
export function createBlizzard(quality: GraphicsQuality) {
  const root = new Model.Group()
  root.name = 'blizzard'
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, '#ffffff')
  gradient.addColorStop(.22, '#ffffffe6')
  gradient.addColorStop(.55, '#ffffff66')
  gradient.addColorStop(1, '#ffffff00')
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
  const texture = Model.canvasTexture(canvas)
  const geometry = Model.plane(1, 1)
  function layer(count: number, opacity: number, color: string, order: number, exteriorOnly = false) {
    const material = new Model.Unlit({ map: texture, color, transparent: true, opacity, depthWrite: false, exteriorOnly })
    const mesh = new Model.Instances(geometry, material, count)
    mesh.dynamic = true
    mesh.alwaysVisible = true
    mesh.renderOrder = order
    root.add(mesh)
    return mesh
  }
  const flakes = layer(GRAPHICS_PRESETS.high.snowParticles, .82, '#e5f2ff', 1)
  const foreground = layer(GRAPHICS_PRESETS.high.snowForeground, .64, '#eff8ff', 2)
  const veils = layer(GRAPHICS_PRESETS.high.snowVeils, .16, '#bdd6ec', 3, true)
  veils.visible = false
  // Uniform, repeatable distribution avoids the clumping of sine-based positions.
  const random = (i: number, salt: number) => Model.modulo(Math.sin(i * 127.1 + salt * 311.7) * 43758.5453, 1)
  const makeData = (count: number, salt: number) => Array.from({ length: count }, (_, i) => ({
    x: random(i, salt) * 1.4 - .7,
    y: random(i, salt + 1) * 1.4 - .7,
    depth: random(i, salt + 2),
    size: random(i, salt + 3),
    speed: .7 + random(i, salt + 4) * .8,
    phase: random(i, salt + 5) * Math.PI * 2,
  }))
  const flakeData = makeData(flakes.count, 1)
  const foregroundData = makeData(foreground.count, 8)
  const veilData = makeData(veils.count, 15)
  const dummy = new Model.Node()
  const wrap = (value: number) => Model.modulo(value + .7, 1.4) - .7

  function setQuality(value: GraphicsQuality) {
    const preset = GRAPHICS_PRESETS[value]
    flakes.count = preset.snowParticles
    foreground.count = preset.snowForeground
    veils.count = preset.snowVeils
  }
  setQuality(quality)

  return {
    root, flakes, foreground, veils, setQuality,
    update(dt: number, time: number, camera: OrthoView, target: Model.Vector3, viewportHeight: number) {
      const width = (camera.right - camera.left) / camera.zoom
      const height = (camera.top - camera.bottom) / camera.zoom
      const pixel = height / Math.max(1, viewportHeight)
      const gust = .5 + .5 * Math.sin(time * .85 + Math.sin(time * .31))
      const wind = .24 + gust * .22
      // Camera-aligned volumes keep the storm around the view when panning or zooming.
      // Depth testing lets the terrain and cabin occlude the distant flakes.
      root.position.copyFrom(target)
      root.setOrientation(camera.orientation)
      function updateFlakes(mesh: typeof flakes, data: typeof flakeData, near: boolean) {
        const matrices = mesh.matrices
        const aspect = height / width
        const baseAngle = Math.atan2(wind, .18)
        const scaleYMul = near ? 1.8 + gust * .8 : 1.2 + gust * .9
        for (let i = 0; i < mesh.count; i++) {
          const p = data[i]!
          const speed = p.speed * (near ? 1.45 : 1)
          p.x = wrap(p.x + dt * wind * speed * aspect)
          p.y = wrap(p.y - dt * (.18 * speed + Math.sin(time * 2 + p.phase) * .035))
          const sx = (near ? 3.2 + p.size * 4 : 1.1 + p.size * p.size * 2.8) * pixel
          const sy = sx * scaleYMul
          const rot = baseAngle + Math.sin(time + p.phase) * .16
          const c = Math.cos(rot), s = Math.sin(rot)
          const o = i * 16
          matrices[o] = c * sx
          matrices[o + 1] = s * sx
          matrices[o + 2] = 0
          matrices[o + 3] = 0
          matrices[o + 4] = -s * sy
          matrices[o + 5] = c * sy
          matrices[o + 6] = 0
          matrices[o + 7] = 0
          matrices[o + 8] = 0
          matrices[o + 9] = 0
          matrices[o + 10] = 1
          matrices[o + 11] = 0
          matrices[o + 12] = p.x * width
          matrices[o + 13] = p.y * height
          matrices[o + 14] = near ? 36 + p.depth * 14 : -12 + p.depth * 44
          matrices[o + 15] = 1
        }
        mesh.version++
      }
      updateFlakes(flakes, flakeData, false)
      updateFlakes(foreground, foregroundData, true)
      if (veils.visible && veils.count > 0) {
        veils.material.opacity = .12 + gust * .12
        for (let i = 0; i < veils.count; i++) {
          const p = veilData[i]!
          p.x = wrap(p.x + dt * wind * .65 * height / width)
          p.y = wrap(p.y - dt * .065)
          dummy.position.set(p.x * width, p.y * height, 24 + p.depth * 16)
          dummy.rotation.set(0, 0, -.32)
          dummy.scale.set(width * (1 + p.size * .7), height * (.12 + p.size * .16), 1)
          dummy.updateMatrix()
          veils.setMatrixAt(i, dummy.matrix)
        }
        veils.version++
      }
      return gust
    },
  }
}
