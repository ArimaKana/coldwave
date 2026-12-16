import { EXTRACTION_POINT, type RaidRect, type RaidState } from '../game/raid'
import * as Model from './model'
import { batchStaticMeshes } from './batch'
import type { RaidPalette } from './raidModels'

const TAU = Math.PI * 2

/** Equipment stays on the existing cover footprints. The two turbine rotors
 * are batched separately from the fixed housing and spin in local space. */
export function installMachinery(root: Model.Group, moving: Model.Group, state: RaidState, p: RaidPalette) {
  const amber = p.glow('#ff973e'), white = p.glow('#fff3c7'), ice = p.glow('#76f5fa')
  const bronze = p.surface('#ba6636', .45, .32), housing = p.surface('#27505a', .44, .38)
  const rotors: Model.Group[] = []
  const plates: Model.TextureSource[] = []
  const lamps: { x: number; y: number; z: number; cool: boolean; radius: number }[] = []
  const cache = state.containers.find(c => c.bossCache)
  function mesh(at: Model.Group, g: Model.Geometry, m: Model.Surface, x: number, y: number, z: number) {
    const obj = new Model.Mesh(g, m)
    obj.position.set(x, y, z)
    obj.castShadow = obj.receiveShadow = !(m instanceof Model.Unlit)
    at.add(obj)
    return obj
  }
  function box(at: Model.Group, mat: Model.Surface, x: number, y: number, z: number, w: number, h: number, d: number) {
    return mesh(at, Model.box(w, h, d), mat, x, y, z)
  }
  function sign(at: Model.Group, title: string, w: number, y: number, z: number) {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 96
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#12272b'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.strokeStyle = '#b47a33'
    ctx.lineWidth = 5
    ctx.strokeRect(4, 4, 504, 88)
    ctx.fillStyle = '#ffbe5d'
    for (const x of [23, 445]) for (let j = 0; j < 3; j++) {
      ctx.save()
      ctx.translate(x + 12 * j, 30)
      ctx.transform(1, 0, -.3, 1, 0, 0)
      ctx.fillRect(10, 0, 7, 39)
      ctx.restore()
    }
    ctx.fillStyle = '#ffeabc'
    ctx.textAlign = 'center'
    ctx.font = '900 61px "Microsoft YaHei", sans-serif'
    ctx.fillText(title, 256, 70, 354)
    const map = Model.canvasTexture(c)
    plates.push(map)
    mesh(at, Model.plane(w, w * .1875), p.unlit(title, { color: '#ffffff', map, fog: true }), 0, y, z)
  }
  function turbine(x: number, z: number, angle: number, scale: number, station: boolean) {
    const at = new Model.Group()
    at.position.set(x, 0, z)
    at.rotation.y = angle
    at.scale.fill(scale)
    root.add(at)
    const disc = (parent: Model.Group, m: Model.Surface, r: number, height: number, depth: number) => {
      const disk = mesh(parent, Model.cylinder(r, r, .09, 32), m, 0, height, depth)
      disk.rotation.x = Math.PI / 2
    }
    box(at, p.darkMetal, 0, 1.43, 0, 4, 2.86, 1.4)
    box(at, housing, 0, 1.47, .69, 3.87, 2.5, .19)
    box(at, p.metal, 0, .17, .75, 4.15, .27, .37)
    box(at, bronze, 0, 2.77, 0, 4.22, .19, 1.6)
    box(at, p.snow, 0, 2.89, -.1, 4.1, .08, 1.25)
    for (const i of [-1, 1]) {
      const u = 1.63 * i
      box(at, p.rubber, u, 1.4, .84, .53, 2.44, .22)
      box(at, p.gold, i * 1.96, 1.36, .87, .09, 2.44, .22)
      box(at, white, u, 2.4, .97, .36, .17, .04)
      for (let k = 0; k < 9; k++) {
        box(at, k < 3 ? white : amber, u, .54 + .18 * k, .964, .4, .115, .032)
        box(at, bronze, u, .48 + .18 * k, .985, .45, .04, .08)
      }
      for (let k = 0; k < 2; k++) {
        const px = (2.08 + k * .24) * i
        mesh(at, Model.cylinder(.115, .115, 2.65 + k * .5, 10), k ? bronze : p.metal, px, 1.4, .17)
        for (const y of [.4, 1.95, 2.55]) mesh(at, Model.cylinder(.145, .145, .1, 10), p.brass, px, y, .17)
      }
    }
    disc(at, p.darkMetal, 1.28, 1.47, .88)
    disc(at, amber, 1.15, 1.47, .95)
    for (const [r, t, mat] of [[1.2, .077, p.brass], [1.09, .032, white], [.84, .02, p.gold], [.4, .048, bronze]] as const) {
      mesh(at, Model.torus(r, t, 6, 48), mat, 0, 1.47, 1.12)
    }
    const mount = new Model.Group()
    mount.position.copyFrom(at.position)
    mount.rotation.y = angle
    mount.scale.fill(scale)
    moving.add(mount)
    const rotor = new Model.Group()
    rotor.position.set(0, 1.47, 1.055)
    mount.add(rotor)
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU
      const fan = box(rotor, p.darkMetal, .67 * Math.cos(a), .67 * Math.sin(a), 0, .86, .235, .067)
      fan.rotation.z = a + .28
      box(rotor, p.gold, .96 * Math.cos(a), .96 * Math.sin(a), .04, .1, .085, .035).rotation.z = a
    }
    batchStaticMeshes(rotor)
    rotor.traverse(obj => { if (obj instanceof Model.Mesh) obj.userData.raidCover = true })
    rotors.push(rotor)
    disc(at, bronze, .36, 1.47, 1.1)
    disc(at, white, .22, 1.47, 1.17)
    for (const i of [-1, 1]) box(at, p.darkMetal, i * 1.12, 3.08, .28, .09, .63, .08)
    sign(at, station ? '避难所  /  返程' : state.location.name + '  /  禁区', 3.1, 3.2, .37)
    lamps.push({ x: x + Math.sin(angle) * scale, y: 1.4 * scale, z: z + Math.cos(angle) * scale, cool: false, radius: station ? 5 : 4.5 })
  }
  turbine(-1.28, EXTRACTION_POINT.z + .5, Math.PI / 2, 1.02, true)
  // The lift is set into a service trench beyond the west rail.
  for (const side of [-1, 1]) {
    const entrance = EXTRACTION_POINT.z + side * 6.22
    box(root, p.darkMetal, -1.75, 1.04, entrance, 1.3, 2.1, 7.24)
    for (let i = 0; i < 6; i++) {
      const z = entrance + i * 1.14 - 2.85
      box(root, housing, -1.04, 1.05, z, .18, 1.88, 1)
      box(root, p.rubber, -.91, 1.41, z, .1, .59, .96)
      box(root, i % 3 ? ice : white, -.84, 1.41, z, .06, .38, .88)
      box(root, p.darkMetal, -.79, 1.42, z, .12, .5, .06)
      box(root, bronze, -.83, .41, z, .18, .095, 1.13)
      box(root, p.metal, -1.74, 2.12, z, 1.6, .07, 1.12)
    }
    lamps.push({ x: .02, z: entrance, cool: true, y: 1.45, radius: 4 })
  }
  if (cache) {
    const gap = (o: RaidRect) => Math.hypot(o.x - cache.x, o.z - cache.z)
    const solid = state.obstacles.filter(o => ['wall', 'container', 'crate', 'locker'].includes(o.kind) &&
      o.x + o.z < cache.x + cache.z && Math.max(o.w, o.d) >= 2.3 && gap(o) < 8)
      .sort((a, b) => gap(a) - gap(b))[0]
    if (solid) {
      const along = solid.w >= solid.d
      const scale = Math.min(1, Math.max(solid.w, solid.d) / 4)
      const edge = (along ? solid.d : solid.w) * .5 - scale * .65
      turbine(solid.x + (along ? 0 : edge), solid.z + (along ? edge : 0), along ? 0 : Math.PI / 2, scale, false)
    }
  }
  for (const [index, o] of state.obstacles.entries()) {
    const { x, z, w, d, h, kind } = o
    const along = w >= d
    const at = new Model.Group()
    at.position.set(x, 0, z)
    at.rotation.y = along ? 0 : Math.PI / 2
    const span = Math.max(w, d), thick = Math.min(w, d)
    const lamp = (dx: number, y: number, dz: number, cool: boolean, radius: number) =>
      lamps.push({ x: x + (along ? dx : dz), y, z: z + (along ? dz : -dx), cool, radius })
    if (kind === 'ruin' && thick > 1.8) {
      const y = h * .94 + .11
      const count = Math.ceil(span / 4.5)
      for (let i = 0; i < count; i++) {
        const u = (i + .5) * span / count - span * .5
        box(at, housing, u, y + .035, 0, span / count - .046, .085, thick * .83)
        box(at, p.darkMetal, u, y + .12, 0, 1.92, .15, 1.22)
        for (let k = 0; k < 10; k++) {
          box(at, p.metal, u - .82 + k * .18, y + .21, 0, .065, .065, 1.1)
        }
        for (const side of [-1, 1]) {
          box(at, p.rubber, u, y + .17, side * (thick * .5 - .56), .24, .25, .66)
          box(at, amber, u, y + .31, side * (thick * .5 - .56), .095, .036, .48)
          box(at, p.darkMetal, u, 1.3, side * (thick * .5 + .04), span / count - .14, 1.65, .12)
          box(at, bronze, u, 1.86, side * (thick * .5 + .12), span / count - .2, .075, .12)
          box(at, ice, u, 1.57, side * (thick * .5 + .12), 1.6, .08, .12)
        }
      }
      for (const side of [-1, 1]) {
        for (const r of [.38, .69]) {
          mesh(at, Model.cylinder(.092, .092, span, 8), r > .5 ? p.metal : bronze,
            0, y + .19, side * (thick * .5 - r)).rotation.z = Math.PI / 2
        }
      }
    } else if ((kind === 'wall' || kind === 'fence') && span > 2.3) {
      const cool = index % 3 !== 1
      const front = thick / 2 + .055
      box(at, p.darkMetal, 0, h * .61, front, span - .4, h * .45, .065)
      box(at, bronze, 0, h * .28, front, span - .22, .075, .09)
      for (let u = -span / 2 + .7; u < span / 2 - .38; u += 1.05) {
        box(at, housing, u, h * .61, front + .05, .88, h * .36, .09)
        for (let i = 0; i < 3; i++) box(at, p.darkMetal, u, h * .51 + i * .1, front + .1, .69, .045, .045)
      }
      for (const side of [-1, 1]) {
        box(at, p.darkMetal, 0, h + .15, side * thick * .23, span - .1, .09, .12)
        box(at, cool ? ice : amber, 0, h + .21, side * thick * .23, Math.min(2.48, span * .65), .035, .07)
      }
      box(at, cool ? ice : amber, 0, h * .73, front + .115, Math.min(2.45, span * .6), .085, .05)
      lamp(0, h * .72, front + .16, cool, 3.3)
    } else if (['checkout', 'shelf', 'fridge', 'locker', 'generator', 'container', 'cabinet', 'firetruck', 'bed'].includes(kind)) {
      const cool = kind === 'checkout' || kind === 'fridge' || kind === 'bed' || index % 3 === 0
      const strip = cool ? ice : amber
      const front = thick / 2 + .036
      for (const side of [1, -1]) {
        box(at, p.darkMetal, 0, h + .025, side * (front - .07), span, .12, .14)
        box(at, strip, 0, h + .082, side * front, span * .81, .055, .054)
        for (const end of [1, -1]) box(at, bronze, end * span * .455, h * .5, side * front, .084, h, .066)
      }
      box(at, strip, 0, .18, front, span * .75, .055, .068)
      if (kind === 'checkout') {
        for (let i = 0; i < 5; i++) box(at, i % 2 ? p.wood : p.sand, -span * .32 + .34 * i, h + .12, .12, .25, .23 + (i % 3) * .1, .28)
        box(at, p.darkMetal, -span * .36, h + .57, -.4, .074, 1.2, .09)
        box(at, p.darkMetal, -span * .36, h + 1.06, -.4, .91, .45, .15)
        for (let k = 0; k < 4; k++) box(at, amber, -span * .36 - .24 + .16 * k, h + 1.06, -.31, .096, .25, .055).rotation.z = -.36
      }
      lamp(0, h, front, cool, 3.25)
    } else if (kind === 'car') {
      for (const sign of [-1, 1]) {
        box(at, white, -span * .5, .53, sign * thick * .33, .12, .14, .28)
        box(at, amber, span * .5, .53, sign * thick * .33, .12, .13, .31)
      }
      lamp(-span * .5, .52, 0, false, 3.35)
    } else continue
    root.add(at)
  }
  // Slow curls of condensation from the service pipes. A single draw call
  // moves the plumes, including the ones illuminated by the two turbines.
  const mist = document.createElement('canvas')
  mist.width = mist.height = 128
  const ctx = mist.getContext('2d')!
  for (let i = 0; i < 23; i++) {
    const x = 62 + Math.sin(i * 71) * 25, y = 64 + Math.cos(i * 83) * 28
    const falloff = ctx.createRadialGradient(x, y, 0, x, y, 16 + i % 7 * 2)
    falloff.addColorStop(0, '#ffffff5f')
    falloff.addColorStop(1, '#ffffff00')
    ctx.fillStyle = falloff
    ctx.fillRect(0, 0, 128, 128)
  }
  const map = Model.canvasTexture(mist)
  plates.push(map)
  const vents = lamps.filter(l => l.radius >= 4 || l.cool && l.y > 1 && l.radius >= 3.25)
  const steam = new Model.Instances(Model.plane(1, 1), p.unlit('steam', {
    color: '#d2e7e8', map, transparent: true, depthWrite: false, additive: true, opacity: .18,
  }), vents.length * 4)
  steam.dynamic = steam.alwaysVisible = true
  steam.castShadow = false
  const puff = new Model.Node()
  puff.rotation.y = Math.PI / 4
  moving.add(steam)
  return {
    lamps,
    update(time: number) {
      for (const rotor of rotors) rotor.rotation.z = -time * 1.35
      let count = 0
      for (const [i, vent] of vents.entries()) {
        if (Math.hypot(vent.x - state.player.x, vent.z - state.player.z) > 9) continue
        for (let j = 0; j < 4; j++) {
          const t = (time * .47 + j * .25 + i * .33) % 1
          const side = vent.cool ? -.25 : 1.22
          puff.position.set(vent.x + t * .68 + Math.sin(time * 2 + i + t * 5) * .21,
            (vent.cool ? .05 : 1.64) + t * 2.6, vent.z + side + .22 * t)
          puff.scale.fill(Math.sin(t * Math.PI) * (1.05 + t * 1.55))
          puff.rotation.z = t * 1.34 + i
          steam.setMatrixAt(count++, puff.readMatrix())
        }
      }
      steam.count = count
      steam.visible = count > 0
      steam.version++
    },
    dispose() { for (const plate of plates) plate.dispose() },
  }
}
