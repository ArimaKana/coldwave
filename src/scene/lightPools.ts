import * as Model from './model'

interface GroundLight { kind: string; position: Model.Vector3; range: number }

// All powered lamps retain a pool of warm light, including rooms beyond the
// small real-time point-light budget. One transparent mesh covers the board;
// clip each pool to its room, so an adjacent dark room does not appear powered.
export function createLightPools() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(.35, '#ffffff80'); gradient.addColorStop(1, '#ffffff00')
  context.fillStyle = gradient; context.fillRect(0, 0, 64, 64)
  const texture = Model.canvasTexture(canvas)
  const material = new Model.Unlit({ map: texture, color: '#ffc488', transparent: true, opacity: .16, depthWrite: false, additive: true, fog: false, doubleSided: true })
  const mesh = new Model.Mesh(new Model.Geometry(), material)
  mesh.name = 'powered-room-light-pools'; mesh.visible = false
  let signature = ''
  return {
    mesh,
    update(sources: GroundLight[], winter: boolean) {
      const lamps = sources.filter(source => source.kind !== 'stove')
      const next = JSON.stringify([winter, lamps.map(lamp => [lamp.position.x, lamp.position.z, lamp.range])])
      if (next === signature) return
      signature = next
      const positions: number[] = [], uv: number[] = [], indices: number[] = []
      for (const lamp of lamps) {
        const x = lamp.position.x, z = lamp.position.z, radius = lamp.range * .45
        const roomX = Math.floor((x + 4) / 8) * 8, roomZ = Math.floor((z + 4) / 8) * 8
        const left = Math.max(x - radius, roomX - 3.94), right = Math.min(x + radius, roomX + 3.94)
        const back = Math.max(z - radius, roomZ - 3.94), front = Math.min(z + radius, roomZ + 3.94)
        const index = positions.length / 3
        for (const [xx, zz] of [[left, back], [right, back], [right, front], [left, front]]) {
          positions.push(xx!, .513, zz!)
          uv.push((xx! - x) / (radius * 2) + .5, (zz! - z) / (radius * 2) + .5)
        }
        indices.push(index, index + 1, index + 2, index, index + 2, index + 3)
      }

      mesh.geometry = new Model.Geometry()
      mesh.geometry.setAttribute('position', Model.floats(positions, 3))
      mesh.geometry.setAttribute('uv', Model.floats(uv, 2))
      mesh.geometry.setIndex(indices)
      material.opacity = winter ? .16 : .055
      mesh.visible = lamps.length > 0
      mesh.userData.litLamps = lamps.length
    },
  }
}
