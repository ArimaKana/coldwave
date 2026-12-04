import * as Model from './model'
import { material } from './models'
import {
  apartmentBuilding,
  bench,
  blockBase,
  flowerBed,
  meshBox,
  meshCylinder,
  meshSphere,
  placeTree,
  pondDiscGeometry,
  pondRimMesh,
  recordBuilding,
  snowCap,
  snowDrift,
  type TownBuildContext,
  vehicle,
  windowUnit,
} from './townPrimitives'

/** Revolved hyperbolic shell for realistic thermal power plant cooling towers. */
function hyperbolicTowerGeometry(height: number, baseR: number, waistR: number, topR: number, radialSegs = 20, rings = 8) {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (let r = 0; r <= rings; r++) {
    const t = r / rings
    const y = t * height
    const u = (t - .72) / .72
    const radius = t <= .72
      ? waistR + (baseR - waistR) * u * u
      : waistR + (topR - waistR) * Math.pow((t - .72) / .28, 2)
    for (let s = 0; s <= radialSegs; s++) {
      const a = s / radialSegs * Math.PI * 2
      positions.push(Math.cos(a) * radius, y, Math.sin(a) * radius)
      uvs.push(s / radialSegs * 3, t * 2)
    }
  }
  const stride = radialSegs + 1
  for (let r = 0; r < rings; r++) for (let s = 0; s < radialSegs; s++) {
    const a = r * stride + s, b = a + 1, c = a + stride, d = c + 1
    indices.push(a, c, b, b, c, d)
  }
  const geo = new Model.Geometry()
  geo.setAttribute('position', Model.floats(positions, 3))
  geo.setAttribute('uv', Model.floats(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** NW Block (0,0): x in [-36, -12], z in [-36, -12] — County Thermal Power Plant. */
export function buildPowerPlant(parent: Model.Node, y: number, ctx: TownBuildContext) {
  const p = ctx.palette
  const group = new Model.Group()
  group.name = 'district-power-plant'
  const yard = p.arch('concrete', p.winter ? '#cddce7' : '#aaa79d', .92, .02, .016)
  blockBase(group, -24, -24, 24, 24, y, yard, p)
  const gy = y + .11

  const wallMat = p.arch('concrete', p.winter ? '#74828d' : '#bcb7a9', .88, .02, .018)
  meshBox(group, -24, gy + .42, -35.4, 22.8, .84, .22, wallMat)
  meshBox(group, -35.4, gy + .42, -24, .22, .84, 22.8, wallMat)
  meshBox(group, -12.6, gy + .42, -24, .22, .84, 22.8, wallMat)
  meshBox(group, -31.2, gy + .42, -12.6, 8.6, .84, .22, wallMat)
  meshBox(group, -16.8, gy + .42, -12.6, 8.6, .84, .22, wallMat)
  for (const gx of [-26.8, -21.2]) meshBox(group, gx, gy + .65, -12.6, .42, 1.3, .42, p.arch('concrete', p.winter ? '#64727d' : '#c98a3f', .8, .05, .012))

  // Twin hyperbolic cooling towers with precast concrete panel texture.
  const towerShell = hyperbolicTowerGeometry(9.0, 3.25, 1.98, 2.28)
  const towerMat = p.arch('concrete', p.winter ? '#95a7b5' : '#cfc9bc', .88, .02, .022)
  const rimBandMat = p.arch('plaster', p.winter ? '#7f5459' : '#c85848', .82, .02, .012)
  const throatMat = material('#1e262c')
  const strutMat = p.arch('concrete', p.winter ? '#5f6f7b' : '#858077', .9, .05, .016)
  const steamMat = new Model.Surface({ color: '#f5fafd', roughness: .96, transparent: true, opacity: .88 })
  for (const [tx, tz, idx] of [[-30.2, -29.6, 0], [-22.4, -30.2, 1]] as const) {
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2
      const stilt = meshBox(group, tx + Math.cos(a) * 3.1, gy + .55, tz + Math.sin(a) * 3.1, .18, 1.25, .18, strutMat)
      stilt.rotation.z = Math.cos(a) * .28
      stilt.rotation.x = -Math.sin(a) * .28
    }
    const shell = new Model.Mesh(towerShell, towerMat)
    shell.position.set(tx, gy + .95, tz)
    shell.castShadow = true
    shell.receiveShadow = true
    group.add(shell)
    meshCylinder(group, tx, gy + 9.25, tz, 2.24, 2.18, .55, 18, rimBandMat)
    meshCylinder(group, tx, gy + 9.7, tz, 2.08, 2.08, .22, 16, throatMat)
    if (!p.winter) {
      const puffs: [number, number, number, number, number, number][] = [
        [tx + .1, gy + 10.7, tz - .1, 1.65, 1.15, 1.55],
        [tx + .75, gy + 12.1, tz - .55, 1.95, 1.28, 1.75],
        [tx + 1.65, gy + 13.5, tz - 1.05, 1.55 + idx * .2, 1.05, 1.45],
      ]
      puffs.forEach(([px, py, pz, sx, sy, sz], pi) => {
        const puff = new Model.Group()
        puff.position.set(px, py, pz)
        meshSphere(puff, 0, 0, 0, sx, sy, sz, steamMat, 9, 6)
        group.add(puff)
        ctx.steamPuffs.push({ node: puff, baseX: px, baseY: py, phase: idx * 2.1 + pi * 1.4 })
      })
    } else {
      const snowRim = new Model.Mesh(Model.torus(2.22, .22, 6, 18), p.snow)
      snowRim.position.set(tx, gy + 9.95, tz)
      snowRim.rotation.x = Math.PI / 2
      group.add(snowRim)
      snowDrift(group, tx + 2.4, gy, tz + 2.4, 2.1, .75, 1.6, p, idx * .7)
    }
  }

  // Twin red-and-white striped smokestacks.
  const redBand = p.arch('concrete', p.winter ? '#7c4c52' : '#cf4c3e', .84, .02, .016)
  const whiteBand = p.arch('concrete', p.winter ? '#b9cad7' : '#ece7da', .84, .02, .016)
  for (const [sx, sz, sh] of [[-15.8, -31.2, 14.4], [-14.2, -26.8, 11.8]] as const) {
    meshCylinder(group, sx, gy + .7, sz, 1.15, 1.42, 1.4, 14, strutMat)
    const segs = 6
    const segH = (sh - 1.4) / segs
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs
      const r0 = 1.12 - t0 * .52, r1 = 1.12 - t1 * .52
      meshCylinder(group, sx, gy + 1.4 + (i + .5) * segH, sz, r1, r0, segH + .03, 14, i % 2 === 0 ? whiteBand : redBand)
    }
    if (!p.winter && sh > 13) {
      for (const [dx, dy, dz, r, phase] of [[.2, .6, -.15, .82, 4.1], [.95, 1.65, -.55, 1.12, 5.4]] as const) {
        const puff = new Model.Group()
        puff.position.set(sx + dx, gy + sh + dy, sz + dz)
        meshSphere(puff, 0, 0, 0, r, r * .75, r, steamMat, 7, 5)
        group.add(puff)
        ctx.steamPuffs.push({ node: puff, baseX: sx + dx, baseY: gy + sh + dy, phase })
      }
    } else if (p.winter) {
      snowCap(group, sx, gy + sh, sz, 1.1, 1.1, p, .22)
    }
  }

  // Main turbine & boiler hall with corrugated metal siding + overhead steel ducts.
  const hallWall = p.arch('metal', p.winter ? '#647583' : '#899298', .48, .34, .022)
  const hallRoof = p.arch('metal', p.winter ? '#b9cad7' : '#586670', .52, .3, .02)
  const hallAccent = p.arch('metal', p.winter ? '#53626e' : '#cc883d', .5, .25, .014)
  meshBox(group, -20.2, gy + 2.4, -21.2, 10.6, 4.8, 6.4, hallWall)
  meshBox(group, -20.2, gy + 4.92, -21.2, 11.0, .26, 6.8, hallRoof)
  meshBox(group, -20.2, gy + 5.6, -21.2, 8.2, 1.15, 2.4, hallWall)
  meshBox(group, -20.2, gy + 6.24, -21.2, 8.5, .18, 2.65, hallRoof)
  meshBox(group, -20.2, gy + 4.1, -17.95, 10.7, .35, .16, hallAccent)
  snowCap(group, -20.2, gy + 5.05, -21.2, 10.7, 6.5, p, .28)
  snowCap(group, -20.2, gy + 6.33, -21.2, 8.3, 2.5, p, .24)

  const hallWindow = p.winter ? p.darkPane : p.glow('#ffce75', .88)
  for (let i = 0; i < 5; i++) {
    meshBox(group, -24.0 + i * 1.9, gy + 2.45, -17.95, 1.24, 2.3, .1, strutMat)
    meshBox(group, -24.0 + i * 1.9, gy + 2.45, -17.91, 1.06, 2.1, .1, hallWindow)
  }
  for (let i = 0; i < 3; i++) {
    meshBox(group, -14.85, gy + 2.45, -23.0 + i * 1.8, .1, 2.3, 1.14, strutMat)
    meshBox(group, -14.81, gy + 2.45, -23.0 + i * 1.8, .1, 2.1, .96, hallWindow)
  }
  const pipe = p.arch('metal', p.winter ? '#6a7985' : '#737e85', .38, .45, .014)
  const duct1 = meshCylinder(group, -17.0, gy + 3.4, -26.2, .52, .52, 6.0, 10, pipe)
  duct1.rotation.x = Math.PI / 2
  const duct2 = meshCylinder(group, -23.0, gy + 2.6, -26.2, .45, .45, 5.2, 10, pipe)
  duct2.rotation.x = Math.PI / 2

  // Coal yard & angled conveyor chute.
  const coal = p.arch('asphalt', p.winter ? '#3d4750' : '#262b2f', .96, .04, .03)
  meshBox(group, -30.5, gy + .45, -18.5, 6.8, .9, 5.6, wallMat)
  meshBox(group, -30.5, gy + .52, -18.5, 6.2, .85, 5.0, coal)
  for (const [cx, cz, sx, sy, sz] of [[-31.6, -19.2, 2.1, 1.3, 1.8], [-29.3, -18.4, 2.3, 1.48, 2.0], [-30.6, -17.3, 1.7, 1.05, 1.5]] as const) {
    const mound = new Model.Mesh(Model.pebble(1, 1), coal)
    mound.position.set(cx, gy + .72, cz)
    mound.scale.set(sx, sy, sz)
    mound.castShadow = true
    mound.receiveShadow = true
    group.add(mound)
    if (p.winter) {
      const cap = new Model.Mesh(Model.pebble(1, 1), p.snow)
      cap.position.set(cx, gy + .82 + sy * .22, cz)
      cap.scale.set(sx * .94, sy * .78, sz * .94)
      cap.receiveShadow = true
      group.add(cap)
    }
  }
  const conveyor = meshBox(group, -26.8, gy + 2.4, -19.8, 5.2, .68, .85, pipe)
  conveyor.rotation.z = .36
  snowCap(group, -26.8, gy + 2.75, -19.8, 4.4, .82, p, .14)

  // Electrical substation & transformers.
  const pad = p.concrete
  const transMat = p.arch('metal', p.winter ? '#51606d' : '#536c75', .42, .42, .016)
  meshBox(group, -15.8, gy + .1, -15.4, 5.2, .2, 4.2, pad)
  for (const tx of [-17.1, -14.5]) {
    meshBox(group, tx, gy + .9, -15.4, 1.65, 1.4, 1.85, transMat)
    snowCap(group, tx, gy + 1.6, -15.4, 1.6, 1.8, p, .16)
    for (const dx of [-.45, 0, .45]) {
      meshCylinder(group, tx + dx, gy + 1.88, -15.4, .09, .13, .62, 6, p.gloss('#b4a48e', .25, .1, .5))
    }
  }
  for (const px of [-17.9, -13.7]) meshBox(group, px, gy + 2.0, -13.9, .18, 3.8, .18, pipe)
  const crossBeam = meshBox(group, -15.8, gy + 3.65, -13.9, 4.6, .18, .18, pipe)
  if (p.winter) crossBeam.rotation.z = .08
  meshBox(group, -13.8, gy + 1.25, -16.9, .26, .26, .26, p.winter ? material('#3c4852') : p.glow('#5de67c', 1.2))
  snowDrift(group, -24.0, gy, -14.5, 2.2, .52, 1.1, p, .2)
  parent.add(group)
}

/** North Block (1,0): x in [-4, 12], z in [-36, -12] — North Residential Compound. */
export function buildNorthResidential(parent: Model.Node, y: number, ctx: TownBuildContext) {
  const p = ctx.palette
  const group = new Model.Group()
  group.name = 'district-north-residential'
  blockBase(group, 4, -24, 16, 24, y, p.lawn, p)
  const gy = y + .11

  meshBox(group, 4, gy + .02, -24, 2.1, .05, 22.6, p.sidewalk)
  meshBox(group, 4, gy + .02, -24.6, 14.6, .05, 1.9, p.sidewalk)

  apartmentBuilding(
    group, ctx, 'apt-north-1', 4.4, gy, -30.6, 11.0, 4.5, 6,
    p.winter ? '#788692' : '#d8b792',
    p.winter ? '#99a9b6' : '#eee6d6',
    { variant: 0 },
  )
  apartmentBuilding(
    group, ctx, 'apt-north-2', 5.8, gy, -19.2, 9.2, 4.4, 5,
    p.winter ? '#6e7e8a' : '#c9a68f',
    p.winter ? '#90a1ad' : '#eae2d3',
    { variant: 2, shelterUnit: true },
  )

  const shedRoof = p.arch('metal', p.winter ? '#607a8e' : '#468bb5', .44, .34, .018)
  const shedPost = p.gloss(p.winter ? '#4f5d68' : '#737b7e', .45, .4, .1)
  meshBox(group, -1.6, gy + .06, -19.2, 2.8, .12, 4.4, p.concrete)
  for (const dx of [-1.15, 1.15]) for (const dz of [-1.9, 1.9]) {
    meshBox(group, -1.6 + dx, gy + .78, -19.2 + dz, .1, 1.38, .1, shedPost)
  }
  const roof = meshBox(group, -1.6, gy + 1.54, -19.2, 3.1, .14, 4.7, shedRoof)
  roof.rotation.z = -.12
  snowCap(group, -1.6, gy + 1.65, -19.2, 3.0, 4.6, p, .16)
  recordBuilding(ctx, 'bike-shed', -1.6, -19.2, 3.2, 4.8)

  flowerBed(group, 4.0, gy, -24.6, 2.8, 1.2, p, 1)
  bench(group, .8, gy, -25.4, p, 0)
  bench(group, 7.8, gy, -25.4, p, 0)

  // Verified clear courtyard trees (zero building overlap).
  placeTree(group, ctx, -1.9, gy, -24.6, 2.7, 'green', 1)
  placeTree(group, ctx, 10.3, gy, -24.6, 2.8, 'green', 2)
  placeTree(group, ctx, -1.8, gy, -13.9, 2.7, 'pink', 3)
  placeTree(group, ctx, 9.8, gy, -13.9, 2.6, 'green', 4)

  ctx.meadowZones.push({
    x0: -3.2, z0: -35.2, w: 14.4, d: 22.4, scale: .75,
    skip: (mx, mz) =>
      (Math.abs(mx - 4) < 1.35 || Math.abs(mz + 24.6) < 1.25)
      || (mx > -1.8 && mx < 10.6 && mz > -33.6 && mz < -27.2)
      || (mx > .6 && mx < 11.0 && mz > -22.2 && mz < -15.8)
      || (mx > -3.4 && mx < .2 && mz > -21.8 && mz < -16.6),
  })
  ctx.flowerSpots.push([-1.2, -14.8], [8.2, -14.6])
  snowDrift(group, 2.2, gy, -14.2, 1.7, .44, 1.0, p, .5)
  parent.add(group)
}

/** NE Block (2,0): x in [20, 36], z in [-36, -12] — County People's Hospital. */
export function buildHospital(parent: Model.Node, y: number, ctx: TownBuildContext) {
  const p = ctx.palette
  const group = new Model.Group()
  group.name = 'district-hospital'
  blockBase(group, 28, -24, 16, 24, y, p.lawn, p)
  const gy = y + .11

  meshBox(group, 28, gy + .03, -17.4, 13.8, .06, 9.2, p.sidewalk)
  meshBox(group, 28, gy + .055, -17.4, 9.8, .04, 5.6, p.arch('asphalt', p.winter ? '#8fa1af' : '#a7a59e', .9, 0, .014))

  const white = p.arch('plaster', p.winter ? '#9aaab8' : '#f2f4f0', .82, .02, .012)
  const blueBand = p.arch('metal', p.winter ? '#567288' : '#4394bc', .45, .22, .012)
  const redCross = p.winter ? p.arch('plaster', '#854a50', .8, 0, .01) : p.glow('#e34440', .58)

  const bw = 12.0, bd = 6.0, bh = 5.6
  meshBox(group, 28, gy + .14, -28.2, bw + .6, .28, bd + .6, p.concrete)
  meshBox(group, 28, gy + bh / 2 + .28, -28.2, bw, bh, bd, white)
  for (const bandY of [1.45, 2.85, 4.25, 5.62]) {
    meshBox(group, 28, gy + bandY, -28.2, bw + .16, .24, bd + .16, blueBand)
  }
  for (let fl = 0; fl < 4; fl++) {
    const wy = gy + .95 + fl * 1.35
    for (let c = 0; c < 6; c++) {
      const wx = 23.3 + c * 1.88
      const pane = !p.winter && (fl + c) % 3 !== 0 ? p.glow('#e5f4fa', .65) : p.darkPane
      windowUnit(group, wx, wy, -25.16, pane, p, p.winter && fl === 0 && c === 1, 1.02, .72)
    }
    for (let c = 0; c < 3; c++) {
      const side = new Model.Group()
      side.position.set(34.04, 0, -30.2 + c * 2.0)
      side.rotation.y = Math.PI / 2
      windowUnit(side, 0, wy, 0, !p.winter ? p.glow('#e5f4fa', .55) : p.darkPane, p, false, 1.0, .72)
      group.add(side)
    }
  }

  meshBox(group, 28, gy + bh + .4, -28.2, bw + .34, .22, bd + .34, p.concrete)
  snowCap(group, 28, gy + bh + .52, -28.2, bw - .1, bd - .1, p, .22)
  meshBox(group, 28, gy + bh + 1.25, -25.15, 4.6, 1.45, .32, white)
  meshBox(group, 28, gy + bh + 1.25, -24.96, 1.15, .34, .12, redCross)
  meshBox(group, 28, gy + bh + 1.25, -24.96, .34, 1.15, .12, redCross)
  meshCylinder(group, 28, gy + bh + .76, -28.4, 2.05, 2.05, .08, 16, white)
  meshBox(group, 28, gy + bh + .82, -28.4, 2.1, .08, .58, redCross)
  meshBox(group, 28, gy + bh + .82, -28.4, .58, .08, 2.1, redCross)
  recordBuilding(ctx, 'hospital-main', 28, -28.2, bw + .6, bd + .6)

  meshBox(group, 28, gy + 1.85, -23.6, 4.8, .28, 3.0, blueBand)
  for (const px of [25.8, 30.2]) meshBox(group, px, gy + .92, -22.3, .26, 1.84, .26, white)
  meshBox(group, 28, gy + .9, -25.1, 2.1, 1.6, .16, p.winter ? p.darkPane : p.glow('#d8f3fa', .85))
  snowCap(group, 28, gy + 2.0, -23.6, 4.7, 2.9, p, .18)
  vehicle(group, 28.0, gy + .08, -19.2, p, 'ambulance', 0, Math.PI / 2)

  meshBox(group, 22.8, gy + .85, -14.0, 2.0, 1.65, 1.8, white)
  meshBox(group, 22.8, gy + 1.78, -14.0, 2.3, .22, 2.1, blueBand)
  snowCap(group, 22.8, gy + 1.9, -14.0, 2.2, 2.0, p, .14)
  recordBuilding(ctx, 'hospital-guard', 22.8, -14.0, 2.4, 2.2)

  flowerBed(group, 28.2, gy + .05, -14.0, 4.2, 1.2, p, 2)
  placeTree(group, ctx, 21.9, gy, -21.2, 2.8, 'green', 5)
  placeTree(group, ctx, 34.1, gy, -21.2, 2.9, 'green', 6)
  placeTree(group, ctx, 34.0, gy, -14.1, 2.6, 'pink', 7)

  ctx.meadowZones.push(
    { x0: 20.8, z0: -35.2, w: 14.4, d: 3.4, scale: .75 },
    { x0: 20.8, z0: -24.5, w: 3.6, d: 2.6, scale: .75 },
    { x0: 31.6, z0: -24.5, w: 3.6, d: 2.6, scale: .75 },
  )
  ctx.flowerSpots.push([21.8, -23.2], [33.8, -23.0])
  snowDrift(group, 25.0, gy, -15.5, 1.8, .42, 1.1, p, -.3)
  parent.add(group)
}

/** West Block (0,1): x in [-36, -12], z in [-4, 12] — County People's Park. */
export function buildPark(parent: Model.Node, y: number, ctx: TownBuildContext) {
  const p = ctx.palette
  const group = new Model.Group()
  group.name = 'district-park'
  blockBase(group, -24, 4, 24, 16, y, p.lawn, p)
  const gy = y + .11

  const path = p.arch('concrete', p.winter ? '#b5c8d6' : '#ddd3be', .88, 0, .016)
  meshBox(group, -24, gy + .03, 4.0, 22.4, .06, 1.65, path)
  meshBox(group, -19.2, gy + .03, 4.0, 1.55, .06, 14.4, path)
  meshBox(group, -32.6, gy + .03, 4.0, 1.45, .06, 14.4, path)

  // Seamless single-contour waisted park pond with bowled bed (strictly above lawn), river stones & crystal-clear water.
  const stoneRim = p.arch('concrete', p.winter ? '#8798a6' : '#b8b1a1', .86, 0, .02)
  const pondX = -25.6, pondZ = 4.0, pondRx = 5.45, pondRz = 3.25, pondPinch = .3
  pondRimMesh(group, pondX, gy + .02, pondZ, pondRx, pondRz, .42, .32, stoneRim, 44, pondPinch)
  const bed = new Model.Mesh(pondDiscGeometry(pondRx + .04, pondRz + .04, 44, 6, pondPinch, .16), p.pondBed)
  bed.position.set(pondX, gy + .2, pondZ)
  bed.receiveShadow = true
  group.add(bed)
  const waterMesh = new Model.Mesh(pondDiscGeometry(pondRx, pondRz, 44, 12, pondPinch), p.winter ? p.ice : p.water)
  waterMesh.position.set(pondX, gy + .28, pondZ)
  waterMesh.renderOrder = 3
  waterMesh.receiveShadow = true
  group.add(waterMesh)
  // Submerged smooth river stones resting on the bowled floor, clearly visible through the translucent water.
  const rockLight = p.arch('concrete', p.winter ? '#516676' : '#b5ae96', .86, 0, .018)
  const rockDark = p.arch('concrete', p.winter ? '#3f5260' : '#657a75', .88, 0, .02)
  const pondStones: [number, number, number, number, boolean][] = [
    [-29.5, 3.0, .42, .16, true], [-28.6, 5.2, .48, .15, false], [-27.2, 2.3, .36, .14, true],
    [-23.8, 2.5, .44, .15, false], [-22.1, 3.3, .4, .16, true], [-21.6, 5.0, .38, .16, false],
    [-26.8, 5.5, .32, .14, true], [-24.1, 5.4, .34, .14, false],
  ]
  for (const [rx, rz, sc, ry, light] of pondStones) {
    const rock = new Model.Mesh(Model.pebble(1, 1), light ? rockLight : rockDark)
    rock.position.set(rx, gy + ry, rz)
    rock.scale.set(sc * 1.25, sc * .42, sc * .95)
    rock.rotation.y = rx * 1.7 + rz
    rock.receiveShadow = true
    group.add(rock)
  }
  if (!p.winter) {
    const weedMat = material('#2c6a56')
    for (const [wx, wz] of [[-28.9, 4.1], [-27.8, 2.6], [-23.1, 4.8], [-22.5, 2.9]] as const) {
      meshSphere(group, wx, gy + .12, wz, .44, .09, .36, weedMat, 6, 4)
    }
    const padMat = material('#4a9548')
    const lotusMat = material('#f29fb8')
    for (const [px, pz, r] of [[-29.2, 2.7, .4], [-28.5, 5.2, .36], [-22.5, 3.0, .38], [-21.9, 5.2, .32]] as const) {
      meshCylinder(group, px, gy + .3, pz, r, r, .03, 10, padMat)
      meshSphere(group, px, gy + .36, pz, .14, .1, .14, lotusMat, 6, 4)
    }
  } else {
    snowDrift(group, -30.6, gy + .18, 1.5, 1.4, .45, 1.0, p, .3)
    snowDrift(group, -21.2, gy + .18, 6.2, 1.45, .44, 1.0, p, -.5)
  }

  const bridgeX = -25.6, bridgeZ = 4.0
  const wood = p.arch('plaster', p.winter ? '#646264' : '#9c6840', .78, 0, .016)
  const redRail = p.arch('plaster', p.winter ? '#755358' : '#b84b3e', .74, .04, .012)
  meshBox(group, bridgeX, gy + .56, bridgeZ, 1.75, .14, 4.4, wood)
  for (const side of [-1, 1]) {
    const ramp = meshBox(group, bridgeX, gy + .35, bridgeZ + side * 2.55, 1.75, .14, 1.2, wood)
    ramp.rotation.x = side * .32
    meshBox(group, bridgeX + side * .82, gy + .98, bridgeZ, .08, .08, 4.6, redRail)
    for (const pz of [-2.0, -.7, .7, 2.0]) meshBox(group, bridgeX + side * .82, gy + .76, bridgeZ + pz, .07, .48, .07, redRail)
  }
  snowCap(group, bridgeX, gy + .63, bridgeZ, 1.6, 4.2, p, .12)

  // Traditional county-park pavilion (凉亭).
  const pavX = -16.0, pavZ = 1.4
  const pillar = p.gloss(p.winter ? '#7e4d52' : '#be443a', .42, .08, .25)
  const tile = p.arch('roofTile', p.winter ? '#5c6e7d' : '#3a525e', .76, .06, .024)
  meshCylinder(group, pavX, gy + .18, pavZ, 2.25, 2.45, .36, 8, stoneRim)
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4
    meshCylinder(group, pavX + Math.cos(a) * 1.48, gy + 1.38, pavZ + Math.sin(a) * 1.48, .11, .13, 2.1, 8, pillar)
  }
  const lowerRoof = meshCylinder(group, pavX, gy + 2.75, pavZ, 1.12, 2.75, .82, 4, tile)
  lowerRoof.rotation.y = Math.PI / 4
  const upperRoof = meshCylinder(group, pavX, gy + 3.45, pavZ, .14, 1.38, .76, 4, tile)
  upperRoof.rotation.y = Math.PI / 4
  meshSphere(group, pavX, gy + 3.94, pavZ, .18, .22, .18, p.gloss(p.winter ? '#a8b7c2' : '#e2ba55', .25, .6, .4), 7, 5)
  if (!p.winter) {
    meshSphere(group, pavX, gy + 2.05, pavZ, .24, .32, .24, p.glow('#ff884c', 1.1), 8, 6)
  } else {
    const snowRoof = meshCylinder(group, pavX, gy + 2.96, pavZ, 1.08, 2.68, .66, 4, p.snow)
    snowRoof.rotation.y = Math.PI / 4
    const snowTop = meshCylinder(group, pavX, gy + 3.6, pavZ, .16, 1.34, .64, 4, p.snow)
    snowTop.rotation.y = Math.PI / 4
  }
  recordBuilding(ctx, 'park-pavilion', pavX, pavZ, 4.0, 4.0)

  const parkTrees: [number, number, number, 'green' | 'pink'][] = [
    [-34.3, -2.0, 3.2, 'green'], [-29.6, -2.0, 2.8, 'pink'], [-22.4, -2.0, 3.1, 'green'], [-13.5, -2.1, 2.6, 'pink'],
    [-34.3, 10.0, 3.2, 'green'], [-28.8, 10.0, 2.9, 'pink'], [-22.4, 10.0, 3.1, 'green'], [-13.8, 9.8, 2.8, 'pink'],
    [-13.8, 6.2, 2.6, 'green'],
  ]
  parkTrees.forEach(([tx, tz, h, kind], i) => placeTree(group, ctx, tx, gy, tz, h, kind, i + 10))

  flowerBed(group, -16.6, gy, 7.6, 3.0, 1.4, p, 0)
  flowerBed(group, -25.6, gy, -1.9, 3.2, 1.1, p, 3)
  bench(group, -25.6, gy + .06, 9.5, p, 0)
  bench(group, -19.2, gy + .06, 6.4, p, Math.PI / 2)

  ctx.meadowZones.push({
    x0: -35.2, z0: -3.2, w: 22.4, d: 14.4, scale: .92,
    skip: (mx, mz) =>
      Math.abs(mz - 4.0) < 1.15
      || Math.abs(mx + 19.2) < 1.1
      || Math.abs(mx + 32.6) < 1.05
      || Math.hypot((mx - pondX) / (pondRx + .75), (mz - pondZ) / (pondRz + .75)) < 1
      || Math.hypot(mx + 16.0, mz - 1.4) < 2.8
      || (mx > -18.4 && mx < -14.8 && mz > 6.6 && mz < 8.6)
      || (mx > -27.5 && mx < -23.7 && mz > -2.7 && mz < -1.1),
  })
  ctx.flowerSpots.push([-34.1, 1.4], [-34.0, 7.2], [-27.6, 9.4], [-21.4, -1.6], [-15.0, 9.6], [-21.2, 9.2])
  snowDrift(group, -30.5, gy, 8.2, 2.2, .52, 1.4, p, .6)
  snowDrift(group, -16.5, gy, 9.6, 2.0, .48, 1.3, p, -.4)
  parent.add(group)
}

/** Center Block (1,1): x in [-4, 12], z in [-4, 12] — Town Square & Underground Shelter Entrance. */
export function buildTownSquare(parent: Model.Node, y: number, ctx: TownBuildContext) {
  const p = ctx.palette
  const group = new Model.Group()
  group.name = 'district-town-square'
  const plaza = p.arch('concrete', p.winter ? '#c7d8e5' : '#d8d0c0', .86, .02, .016)
  blockBase(group, 4, 4, 16, 16, y, plaza, p)
  const gy = y + .11

  // Plaza timber pergola & stone chess-table rest corner (replaces abstract hatch slab).
  const px0 = -.8, pz0 = -1.1
  const timber = p.arch('plaster', p.winter ? '#64666b' : '#8f623d', .8, 0, .016)
  const steel = p.arch('metal', '#3a464e', .42, .45, .016)
  meshBox(group, px0, gy + .08, pz0, 4.2, .16, 3.6, p.concrete)
  for (const dx of [-1.75, 1.75]) for (const dz of [-1.45, 1.45]) {
    meshBox(group, px0 + dx, gy + 1.18, pz0 + dz, .18, 2.15, .18, timber)
  }
  for (const dz of [-1.45, 1.45]) meshBox(group, px0, gy + 2.28, pz0 + dz, 3.9, .14, .18, timber)
  for (let i = -3; i <= 3; i++) {
    meshBox(group, px0 + i * .54, gy + 2.42, pz0, .12, .12, 3.3, timber)
  }
  if (!p.winter) {
    // Climbing green foliage draping over the sunny trellis beams + colorful blooms.
    const vineMat = material('#4d9448')
    for (const [vx, vz, sx, sz] of [[-1.1, -.6, 1.2, 1.1], [.7, .5, 1.35, 1.05], [-.1, -.1, 1.1, .95]] as const) {
      meshSphere(group, px0 + vx, gy + 2.54, pz0 + vz, sx, .22, sz, vineMat, 7, 5)
    }
    meshSphere(group, px0 - .9, gy + 2.66, pz0 - .4, .22, .14, .22, material('#f0829c'), 6, 4)
    meshSphere(group, px0 + .85, gy + 2.66, pz0 + .45, .22, .14, .22, material('#f3cb5c'), 6, 4)
  } else {
    snowCap(group, px0, gy + 2.48, pz0, 3.85, 3.25, p, .16)
  }
  // Round stone chess table & four stools underneath the pergola.
  const stone = p.arch('concrete', p.winter ? '#9fb0be' : '#d5cfc2', .85, 0, .012)
  meshCylinder(group, px0, gy + .42, pz0, .18, .24, .68, 8, stone)
  meshCylinder(group, px0, gy + .78, pz0, .72, .72, .1, 12, stone)
  snowCap(group, px0, gy + .83, pz0, 1.15, 1.15, p, .1)
  for (const [sx, sz] of [[-.95, 0], [.95, 0], [0, -.92], [0, .92]] as const) {
    meshCylinder(group, px0 + sx, gy + .32, pz0 + sz, .24, .22, .48, 8, stone)
  }
  recordBuilding(ctx, 'square-pergola', px0, pz0, 4.4, 3.8)

  // Square Fountain with recessed bowled stone basin, shimmering caustics, crystal-clear water & arched streams.
  const fx = 6.8, fz = .2
  pondRimMesh(group, fx, gy, fz, 2.1, 2.1, .38, .44, p.concrete, 24)
  const fBed = new Model.Mesh(pondDiscGeometry(2.12, 2.12, 24, 4, 0, .14), p.pondBed)
  fBed.position.set(fx, gy + .22, fz)
  fBed.receiveShadow = true
  group.add(fBed)
  const fWater = new Model.Mesh(pondDiscGeometry(2.08, 2.08, 24, 6), p.winter ? p.ice : p.water)
  fWater.position.set(fx, gy + .38, fz)
  fWater.renderOrder = 3
  group.add(fWater)
  meshCylinder(group, fx, gy + .86, fz, .42, .58, 1.05, 10, p.concrete)
  if (!p.winter) {
    const jetMat = new Model.Surface({ color: '#c6eefb', emissive: '#6cc8e8', emissiveIntensity: .35, roughness: .12, transparent: true, opacity: .78 })
    meshCylinder(group, fx, gy + 1.65, fz, .12, .26, .85, 8, jetMat)
    meshSphere(group, fx, gy + 2.14, fz, .4, .24, .4, jetMat, 8, 5)
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4
      const dx = Math.cos(a), dz = Math.sin(a)
      const curve = [
        new Model.Vector3(fx + dx * .14, gy + 2.05, fz + dz * .14),
        new Model.Vector3(fx + dx * .68, gy + 1.92, fz + dz * .68),
        new Model.Vector3(fx + dx * 1.18, gy + 1.18, fz + dz * 1.18),
        new Model.Vector3(fx + dx * 1.42, gy + .38, fz + dz * 1.42),
      ]
      const arc = new Model.Mesh(Model.tube(curve, 12, .055, 6), jetMat)
      arc.renderOrder = 3
      group.add(arc)
    }
  } else {
    meshCylinder(group, fx, gy + 1.55, fz, .08, .44, .85, 7, p.ice)
    snowDrift(group, fx + 1.1, gy + .36, fz + .7, 1.0, .36, .85, p, .4)
  }
  recordBuilding(ctx, 'square-fountain', fx, fz, 4.9, 4.9)

  const cx = 10.1, cz = -1.8
  meshBox(group, cx, gy + 1.65, cz, .65, 3.3, .65, p.concrete)
  meshBox(group, cx, gy + 3.45, cz, .92, .92, .92, p.arch('brick', p.winter ? '#647583' : '#b7624c', .8, .02, .016))
  meshCylinder(group, cx, gy + 3.45, cz + .48, .3, .3, .05, 10, p.winter ? material('#b5c5d1') : p.glow('#fff4d4', .6)).rotation.x = Math.PI / 2

  const courtMat = p.arch('asphalt', p.winter ? '#cfe0ec' : '#569475', .88, 0, .012)
  const lineMat = material(p.winter ? '#9eb4c4' : '#f2ede2')
  meshBox(group, 6.2, gy + .04, 6.8, 8.2, .06, 5.8, courtMat)
  meshBox(group, 6.2, gy + .08, 6.8, 7.6, .025, .09, lineMat)
  meshBox(group, 6.2, gy + .08, 4.05, 7.6, .025, .09, lineMat)
  meshBox(group, 6.2, gy + .08, 9.55, 7.6, .025, .09, lineMat)
  for (const lx of [2.4, 10.0]) meshBox(group, lx, gy + .08, 6.8, .09, .025, 5.6, lineMat)
  meshCylinder(group, 9.7, gy + 1.4, 4.5, .055, .075, 2.8, 8, steel)
  meshBox(group, 9.7, gy + 2.65, 4.78, 1.38, .82, .1, p.gloss(p.winter ? '#92a4b2' : '#f0ece1', .3, .05, .3))
  const hoop = new Model.Mesh(Model.torus(.28, .035, 6, 16), material('#d1653c'))
  hoop.position.set(9.7, gy + 2.42, 5.02)
  hoop.rotation.x = Math.PI / 2
  group.add(hoop)

  meshBox(group, -1.6, gy + .04, 6.8, 3.2, .06, 6.4, p.lawn)
  meshBox(group, -1.6, gy + .92, 4.0, 2.0, .95, .14, p.arch('metal', p.winter ? '#745155' : '#c7483e', .48, .22, .01))
  meshBox(group, -1.6, gy + .92, 4.09, 1.68, .66, .04, material(p.winter ? '#a6b6c2' : '#f2ebd9'))
  for (const px of [-2.45, -.75]) meshBox(group, px, gy + .55, 4.0, .09, 1.1, .09, steel)
  snowCap(group, -1.6, gy + 1.42, 4.0, 2.15, .36, p, .12)

  placeTree(group, ctx, -1.8, gy + .05, 9.2, 2.6, 'pink', 21)
  placeTree(group, ctx, 3.1, gy, -2.1, 2.4, 'green', 22)
  bench(group, -1.6, gy + .06, 6.8, p, Math.PI / 2)
  bench(group, 6.2, gy + .04, 10.6, p, Math.PI)
  ctx.meadowZones.push({ x0: -3.0, z0: 4.5, w: 2.8, d: 5.3, scale: .72, skip: (mx, mz) => Math.abs(mx + 1.6) < .5 && Math.abs(mz - 6.8) < 1.1 })
  ctx.flowerSpots.push([-1.8, 5.4], [-1.6, 8.2])
  snowDrift(group, 3.2, gy, 8.8, 1.8, .42, 1.1, p, .3)
  parent.add(group)
}

/** East Block (2,1): x in [20, 36], z in [-4, 12] — County Shopping Mall. */
export function buildShoppingMall(parent: Model.Node, y: number, ctx: TownBuildContext) {
  const p = ctx.palette
  const group = new Model.Group()
  group.name = 'district-mall'
  const plaza = p.arch('concrete', p.winter ? '#c2d4e2' : '#e0d8c8', .85, .02, .014)
  blockBase(group, 28, 4, 16, 16, y, plaza, p)
  const gy = y + .11

  const stone = p.arch('plaster', p.winter ? '#7e8f9c' : '#ede4d3', .8, .03, .014)
  const coral = p.arch('metal', p.winter ? '#6a656e' : '#d66950', .48, .22, .012)
  const accent = p.arch('metal', p.winter ? '#516676' : '#3a979a', .44, .28, .012)
  const atriumGlass = p.winter ? p.darkPane : p.glow('#ffe1a3', .8)
  const skylight = p.gloss(p.winter ? '#4c667a' : '#7ecbe0', .12, .25, .8)

  const mx = 28.8, mz = 2.0
  meshBox(group, mx, gy + 1.72, mz, 11.4, 3.44, 9.4, stone)
  meshBox(group, mx, gy + 3.48, mz, 11.9, .26, 9.9, coral)
  snowCap(group, mx, gy + 3.62, mz, 11.4, 9.4, p, .22)
  meshBox(group, mx + .4, gy + 4.45, mz - .4, 8.2, 1.75, 6.4, stone)
  meshBox(group, mx + .4, gy + 5.38, mz - .4, 8.6, .22, 6.8, accent)
  meshBox(group, mx + .4, gy + 5.64, mz - .4, 5.6, .34, 4.0, skylight)
  snowCap(group, mx + .4, gy + 5.48, mz - .4, 8.2, 6.4, p, .16)
  snowCap(group, mx + .4, gy + 5.82, mz - .4, 5.4, 3.8, p, .2)
  recordBuilding(ctx, 'mall-main', mx, mz, 11.8, 10.2)

  meshBox(group, mx, gy + 1.85, mz + 4.74, 8.6, 2.75, .14, atriumGlass)
  meshBox(group, mx + 5.74, gy + 1.85, mz, .14, 2.65, 6.8, atriumGlass)
  meshBox(group, mx - 5.74, gy + 1.85, mz, .14, 2.55, 6.2, atriumGlass)
  const mullion = p.gloss(p.winter ? '#43515d' : '#576168', .36, .48, .25)
  for (const dx of [-3.2, -1.1, 1.1, 3.2]) meshBox(group, mx + dx, gy + 1.85, mz + 4.82, .12, 2.8, .08, mullion)
  for (const dz of [-2.2, 0, 2.2]) meshBox(group, mx + 5.82, gy + 1.85, mz + dz, .08, 2.7, .12, mullion)

  meshBox(group, mx, gy + 1.48, mz + 5.35, 5.6, .22, 1.4, accent)
  snowCap(group, mx, gy + 1.6, mz + 5.35, 5.4, 1.3, p, .18)
  const signColors = p.winter
    ? [material('#4c5a66'), material('#575d66'), material('#485b66')]
    : [p.glow('#ff7058', 1.1), p.glow('#ffc54c', 1.1), p.glow('#49d4c4', 1.0)]
  const signFrame = p.gloss(p.winter ? '#42505c' : '#525d66', .4, .45, .2)
  const mainFrame = meshBox(group, mx, gy + 4.3, mz + 4.65, 7.0, 1.45, .28, signFrame)
  const mainSign = meshBox(group, mx, gy + 4.3, mz + 4.78, 6.5, 1.1, .16, signColors[0]!)
  if (p.winter) { mainFrame.rotation.z = -.06; mainSign.rotation.z = -.06 }
  meshBox(group, mx + 5.74, gy + 4.15, mz - 1.4, .28, 1.15, 3.6, signFrame)
  meshBox(group, mx + 5.84, gy + 4.15, mz - 1.4, .14, .88, 3.2, signColors[1]!)
  meshBox(group, mx + 5.74, gy + 4.15, mz + 2.2, .28, 1.15, 2.8, signFrame)
  meshBox(group, mx + 5.84, gy + 4.15, mz + 2.2, .14, .88, 2.4, signColors[2]!)
  meshBox(group, mx - 5.78, gy + 4.1, mz, .22, 1.1, 4.8, signColors[1]!)
  if (p.winter) {
    for (const bx of [mx - 1.2, mx + 1.2]) {
      const board = meshBox(group, bx, gy + .85, mz + 4.92, 1.8, .16, .08, p.arch('plaster', '#685646', .9, 0, .015))
      board.rotation.z = bx < mx ? .18 : -.16
    }
  }

  if (!p.winter) {
    const umbrellaColors = ['#ef6c57', '#f0b846', '#4ba5bf']
    for (let i = 0; i < 3; i++) {
      const ux = 24.4 + i * 2.8, uz = 9.4
      meshCylinder(group, ux, gy + .72, uz, .04, .05, 1.4, 6, mullion)
      meshCylinder(group, ux, gy + 1.46, uz, .12, 1.0, .36, 8, p.arch('plaster', umbrellaColors[i]!, .78, 0, .01))
      meshCylinder(group, ux, gy + .46, uz, .42, .42, .08, 8, stone)
    }
    flowerBed(group, 21.6, gy, 2.0, 1.2, 4.8, p, 4)
  } else {
    snowDrift(group, 24.8, gy, 9.2, 2.2, .52, 1.4, p, .3)
    snowDrift(group, 30.8, gy, 9.5, 1.9, .48, 1.2, p, -.4)
  }
  meshBox(group, 33.4, gy + .84, 9.4, 2.2, 1.65, 1.9, stone)
  meshBox(group, 33.4, gy + 1.76, 9.4, 2.5, .24, 2.2, coral)
  snowCap(group, 33.4, gy + 1.88, 9.4, 2.4, 2.1, p, .16)
  recordBuilding(ctx, 'mall-kiosk', 33.4, 9.4, 2.5, 2.2)

  placeTree(group, ctx, 21.8, gy, 9.7, 2.7, 'pink', 30)
  parent.add(group)
}

/** SW Block (0,2): x in [-36, -12], z in [20, 36] — South Residential + Ground-Floor Street Shops. */
export function buildSouthResidential(parent: Model.Node, y: number, ctx: TownBuildContext) {
  const p = ctx.palette
  const group = new Model.Group()
  group.name = 'district-south-residential'
  blockBase(group, -24, 28, 24, 16, y, p.lawn, p)
  const gy = y + .11

  meshBox(group, -24, gy + .025, 28, 22.4, .05, 4.4, p.sidewalk)
  meshBox(group, -24, gy + .025, 28, 2.4, .05, 14.4, p.sidewalk)

  apartmentBuilding(
    group, ctx, 'apt-south-1', -29.6, gy, 25.2, 9.4, 4.4, 4,
    p.winter ? '#768591' : '#e0bb96',
    p.winter ? '#98a8b5' : '#f0e8d8',
    { streetShops: true, variant: 1 },
  )
  apartmentBuilding(
    group, ctx, 'apt-south-2', -18.2, gy, 25.8, 9.2, 4.4, 3,
    p.winter ? '#6e7e8b' : '#bccab8',
    p.winter ? '#91a2af' : '#ebe6d6',
    { streetShops: true, variant: 3 },
  )

  placeTree(group, ctx, -33.6, gy, 33.3, 2.7, 'green', 41)
  placeTree(group, ctx, -24.0, gy, 33.3, 2.8, 'green', 42)
  placeTree(group, ctx, -14.2, gy, 33.3, 2.6, 'pink', 43)
  bench(group, -29.6, gy + .06, 33.0, p, Math.PI)
  bench(group, -18.2, gy + .06, 33.0, p, Math.PI)
  vehicle(group, -29.6, gy + .06, 30.2, p, 'sedan', 1, Math.PI / 2)
  vehicle(group, -17.6, gy + .06, 30.5, p, 'sedan', 3, Math.PI / 2)

  ctx.meadowZones.push(
    { x0: -35.2, z0: 30.4, w: 22.4, d: 4.6, scale: .75, skip: (mx, mz) => Math.abs(mx + 24) < 1.4 || (mz < 31.4 && (Math.abs(mx + 29.6) < 2 || Math.abs(mx + 17.6) < 2)) },
    { x0: -35.2, z0: 20.8, w: 22.4, d: 2.0, scale: .7, skip: mx => Math.abs(mx + 24) < 1.4 },
  )
  ctx.flowerSpots.push([-31.8, 33.2], [-16.2, 33.2])
  snowDrift(group, -24.0, gy, 22.0, 2.0, .46, 1.0, p, -.2)
  parent.add(group)
}

/** South Block (1,2): x in [-4, 12], z in [20, 36] — County School & Sports Playground. */
export function buildSchool(parent: Model.Node, y: number, ctx: TownBuildContext) {
  const p = ctx.palette
  const group = new Model.Group()
  group.name = 'district-school'
  blockBase(group, 4, 28, 16, 16, y, p.sidewalk, p)
  const gy = y + .11

  const wall = p.arch('brick', p.winter ? '#8a99a6' : '#ead9be', .84, .02, .016)
  const roof = p.arch('roofTile', p.winter ? '#73585c' : '#c05240', .78, .04, .024)
  const trim = p.arch('concrete', p.winter ? '#9eb0be' : '#f4eee2', .82, .02, .01)
  const sx = 4.0, sz = 23.0, sw = 10.4, sd = 4.0, sh = 2.95
  meshBox(group, sx, gy + sh / 2, sz, sw, sh, sd, wall)
  meshBox(group, sx, gy + 1.55, sz, sw + .12, .16, sd + .12, trim)
  for (let i = 0; i < 4; i++) {
    const t = i / 4
    const rw = sw + .42 - t * 1.05
    const rd = sd + .45 - t * 1.05
    const ry = gy + sh + .16 + i * .26
    meshBox(group, sx, ry, sz, rw, .28, rd, roof)
    if (p.winter) meshBox(group, sx, ry + .14, sz, rw - .08, .12, rd - .08, p.snow)
  }
  snowCap(group, sx, gy + sh + 1.16, sz, sw - .6, sd - .65, p, .22)
  meshBox(group, sx, gy + sh + .55, sz + sd / 2 - .12, 2.4, 1.35, .5, wall)
  meshCylinder(group, sx, gy + sh + .62, sz + sd / 2 + .16, .34, .34, .06, 10, p.winter ? material('#b5c5d1') : p.glow('#fff7df', .55)).rotation.x = Math.PI / 2
  recordBuilding(ctx, 'school-main', sx, sz, sw + .6, sd + .6)

  for (let fl = 0; fl < 2; fl++) {
    const wy = gy + .85 + fl * 1.35
    for (let c = 0; c < 5; c++) {
      const wx = sx - 3.8 + c * 1.9
      const pane = !p.winter && (fl + c) % 3 !== 0 ? p.litPane : p.darkPane
      windowUnit(group, wx, wy, sz + sd / 2 + .05, pane, p, false, 1.02, .72)
    }
  }

  meshBox(group, sx, gy + .18, 26.2, 1.1, .36, 1.1, p.concrete)
  meshCylinder(group, sx, gy + 2.45, 26.2, .035, .06, 4.4, 8, p.gloss('#cfd6db', .3, .65, .3))
  if (!p.winter) meshBox(group, sx + .55, gy + 4.2, 26.2, 1.05, .62, .04, material('#d93f37'))

  const trackMat = p.arch('asphalt', p.winter ? '#d4e3ee' : '#c66a50', .88, 0, .016)
  const lineMat = material(p.winter ? '#a5b9c9' : '#f2ede1')
  meshBox(group, 4.0, gy + .04, 30.8, 12.6, .06, 7.0, trackMat)
  meshBox(group, 4.0, gy + .075, 30.8, 9.6, .05, 4.4, p.lawn)
  meshBox(group, 4.0, gy + .105, 30.8, .08, .02, 4.2, lineMat)
  const postMat = p.gloss('#e4eaee', .3, .45, .3)
  for (const gx of [-.5, 8.5]) {
    meshBox(group, gx, gy + .52, 30.0, .06, .92, .06, postMat)
    meshBox(group, gx, gy + .52, 31.6, .06, .92, .06, postMat)
    meshBox(group, gx, gy + .98, 30.8, .06, .06, 1.66, postMat)
  }

  placeTree(group, ctx, -2.5, gy, 25.5, 2.5, 'green', 51)
  placeTree(group, ctx, 10.5, gy, 25.5, 2.5, 'green', 52)
  ctx.meadowZones.push({ x0: -.6, z0: 28.7, w: 9.2, d: 4.2, scale: .45 })
  snowDrift(group, 1.2, gy + .08, 32.8, 2.1, .42, 1.3, p, .4)
  snowDrift(group, 7.6, gy + .08, 29.0, 1.9, .4, 1.1, p, -.3)
  parent.add(group)
}

/** SE Block (2,2): x in [20, 36], z in [20, 36] — County Fire Station, Civic Water Tower & Post Kiosk. */
export function buildCivicUtility(parent: Model.Node, y: number, ctx: TownBuildContext) {
  const p = ctx.palette
  const group = new Model.Group()
  group.name = 'district-civic-utility'
  blockBase(group, 28, 28, 16, 16, y, p.sidewalk, p)
  const gy = y + .11

  const fx = 25.4, fz = 25.0
  const white = p.arch('plaster', p.winter ? '#95a6b4' : '#f1eee6', .82, .02, .012)
  const red = p.arch('brick', p.winter ? '#7e4a50' : '#ce443a', .78, .04, .018)
  const doorMat = p.arch('metal', p.winter ? '#5e4046' : '#a9352e', .46, .32, .02)
  meshBox(group, fx, gy + 1.62, fz, 8.2, 3.24, 5.2, white)
  meshBox(group, fx, gy + 3.16, fz, 8.55, .44, 5.55, red)
  snowCap(group, fx, gy + 3.38, fz, 8.2, 5.2, p, .22)
  for (const dx of [-1.85, 1.85]) {
    meshBox(group, fx + dx, gy + 1.05, fz + 2.64, 2.6, 2.0, .14, doorMat)
    meshBox(group, fx + dx, gy + 1.65, fz + 2.72, 2.2, .35, .04, p.winter ? p.darkPane : p.litPane)
  }
  for (const dx of [-2.6, 0, 2.6]) {
    windowUnit(group, fx + dx, gy + 2.48, fz + 2.64, !p.winter ? p.litPane : p.darkPane, p, false, 1.05, .64)
  }
  meshBox(group, fx - 3.0, gy + 3.1, fz - 1.5, 2.0, 6.2, 2.0, white)
  meshBox(group, fx - 3.0, gy + 6.28, fz - 1.5, 2.28, .3, 2.28, red)
  snowCap(group, fx - 3.0, gy + 6.44, fz - 1.5, 2.15, 2.15, p, .18)
  recordBuilding(ctx, 'fire-station', fx, fz, 8.6, 5.6)
  vehicle(group, fx - 1.6, gy + .06, 30.4, p, 'fire', 0, 0)

  const wx = 32.8, wz = 24.4
  const towerConcrete = p.arch('concrete', p.winter ? '#8798a6' : '#ccc7bb', .88, .02, .02)
  const towerStripe = p.arch('metal', p.winter ? '#576f82' : '#4a8cb5', .5, .2, .012)
  meshCylinder(group, wx, gy + .22, wz, 1.65, 1.85, .44, 12, p.concrete)
  meshCylinder(group, wx, gy + 2.45, wz, .72, .95, 4.1, 12, towerConcrete)
  meshCylinder(group, wx, gy + 4.85, wz, 1.85, .82, .85, 14, towerConcrete)
  meshCylinder(group, wx, gy + 6.1, wz, 1.92, 1.88, 1.7, 14, towerConcrete)
  meshCylinder(group, wx, gy + 6.1, wz, 1.96, 1.96, .34, 14, towerStripe)
  meshCylinder(group, wx, gy + 7.28, wz, .12, 2.08, .72, 14, p.winter ? p.snow : p.arch('metal', '#5e6b74', .48, .3, .016))
  recordBuilding(ctx, 'water-tower', wx, wz, 4.0, 4.0)

  const kx = 32.0, kz = 31.8
  const postGreen = p.arch('metal', p.winter ? '#4c6d63' : '#388d5b', .46, .24, .014)
  meshBox(group, kx, gy + .04, kz, 6.2, .06, 5.2, p.lawn)
  meshBox(group, kx, gy + .88, kz, 3.0, 1.65, 2.4, white)
  meshBox(group, kx, gy + 1.82, kz, 3.35, .32, 2.75, postGreen)
  meshBox(group, kx, gy + .92, kz + 1.24, 1.6, .85, .08, p.winter ? p.darkPane : p.glow('#ffe6a8', .85))
  snowCap(group, kx, gy + 2.0, kz, 3.2, 2.6, p, .16)
  recordBuilding(ctx, 'post-kiosk', kx, kz, 3.4, 2.8)
  meshCylinder(group, kx - 2.0, gy + .52, kz + 1.2, .22, .24, .95, 8, postGreen)
  snowCap(group, kx - 2.0, gy + 1.0, kz + 1.2, .44, .44, p, .1)

  placeTree(group, ctx, 22.0, gy, 33.6, 2.6, 'green', 61)
  placeTree(group, ctx, 34.4, gy, 28.4, 2.3, 'pink', 62)
  ctx.meadowZones.push({
    x0: 29.0, z0: 29.3, w: 6.0, d: 5.0, scale: .7,
    skip: (mx, mz) => mx > 30.2 && mx < 33.8 && mz > 30.3 && mz < 33.3,
  })
  ctx.flowerSpots.push([29.7, 33.4], [34.2, 33.5])
  snowDrift(group, 27.6, gy, 32.2, 1.7, .42, 1.1, p, .5)
  parent.add(group)
}
