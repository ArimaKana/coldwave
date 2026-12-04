import * as Model from './model'
import type { BuildingKind } from '../game/types'
import { DEFAULT_FURNITURE_MATERIAL, type MaterialSurfaceFinish, resolveFurnitureMaterial } from '../game/furnitureMaterials'
import { batchStaticMeshes } from './batch'
import { Aquarium } from './aquarium'
import { addLifestyleFurniture } from './lifestyle'
import { addSteamGenerator } from './generator'
import { addEntertainmentFurniture } from './entertainment'
import { addPetFacilities } from './petFacilities'
import { book, ellipsoid, interiorMaterial, mug, pipe, ring, round, seam, softBox, unlitMaterial, type Finish } from './interior'

function addOriginalFurniture(root: Model.Group, kind: BuildingKind) {
  let center: [number, number] = [0, 0]
  if (kind === 'kitchen') {
    center = [-2, -3.5]
  // Raised cabinet fronts, stone worktop and a real curved copper faucet.
  softBox(root, 'panel', -2, .96, -3.5, 1.95, .96, .86, .04)
  softBox(root, 'stone', -2, 1.49, -3.5, 2.05, .12, .97, .04)
  for (const x of [-2.48, -1.52]) {
    softBox(root, 'paint', x, .99, -3.046, .9, .8, .055, .025)
    softBox(root, 'panel', x, .99, -3.01, .72, .61, .025, .018)
    softBox(root, 'paint', x, .99, -2.99, .64, .53, .018, .015)
    softBox(root, 'brass', x + .26, 1.12, -2.957, .14, .03, .045, .012)
  }
  softBox(root, 'iron', -2.3, 1.555, -3.5, .78, .015, .58, .055)
  softBox(root, 'glass', -2.3, 1.563, -3.5, .61, .008, .41, .04, '#52626c')
  for (const z of [-3.8, -3.2]) softBox(root, 'copper', -2.3, 1.567, z, .8, .023, .025, .01)
  for (const x of [-2.7, -1.9]) softBox(root, 'copper', x, 1.567, -3.5, .025, .023, .62, .01)
  pipe(root, 'copper', [[-2.3,1.56,-3.81],[-2.3,1.95,-3.81],[-2.3,2.03,-3.63],[-2.3,1.88,-3.5]], .028)
  round(root, 'brass', -2.55, 1.6, -3.78, .05, .05, .1)
  for (const x of [-1.55, -1.28]) {
    round(root, 'ceramic', x, 1.7, -3.64, .095, .1, .26, x === -1.55 ? '#982a3a' : '#e7c6a4')
    round(root, 'walnut', x, 1.845, -3.64, .104, .104, .035)
  }
  mug(root, -1.45, 1.56, -3.22, '#a3303e')

  }
  if (kind === 'sofa') {
    center = [-3.5, 2]
  // Oxblood leather sofa: separate padded cushions, seams, buttons and brass feet.
  for (const x of [-3.8,-3.16]) for (const z of [1.25,2.75]) round(root, 'brass', x, .59, z, .045, .065, .2)
  softBox(root, 'panel', -3.49, .76, 2, .98, .34, 1.83, .08)
  softBox(root, 'leather', -3.88, 1.14, 2, .24, .95, 1.85, .1)
  for (const z of [1.22,2.78]) {
    softBox(root, 'leather', -3.5, 1.06, z, 1, .61, .23, .1)
    seam(root, 'leather', [[-3.91,1.34,z],[-3.55,1.37,z],[-3.1,1.34,z]], .008, '#ce7164')
  }
  for (const z of [1.63,2.37]) {
    softBox(root, 'leather', -3.43, .995, z, .76, .24, .68, .09, '#aa3544')
    softBox(root, 'leather', -3.71, 1.3, z, .2, .48, .65, .08, '#a83140')
    for (const yy of [1.2,1.4]) for (const zz of [z-.16,z+.16]) ellipsoid(root, 'panel', -3.594, yy, zz, .012,.022,.022)
    seam(root, 'leather', [[-3.79,1.1,z-.3],[-3.12,1.1,z-.3],[-3.1,1.1,z+.3],[-3.79,1.1,z+.3]], .007, '#d18272')
  }
  const pillow = softBox(root, 'linen', -3.46, 1.23, 1.48, .38,.32,.32,.09)
  pillow.rotation.set(.1,.18,-.22)
  softBox(root, 'velvet', -3.29, 1.13, 2.46, .51,.065,.4,.025, '#ca7669')
  for (let i=0;i<7;i++) softBox(root, 'linen', -3.04, .99, 2.31+i*.045, .035,.3,.012,.005)

  }
  if (kind === 'rug') {
  // Woven Persian-style rug with bound edges and individual fringe threads.
  softBox(root, 'rug', 0,.494,0,3.85,.026,3.85,.008)
  for (const z of [-1.96,1.96]) for(let i=0;i<42;i++) softBox(root, 'linen', -1.83+i*.089,.497,z,.023,.008,.105,.003)
  }
  if (kind === 'table') {
  softBox(root, 'walnut', 0,1.23,0,1.87,.15,1.65,.065)
  softBox(root, 'walnut', 0,1.306,0,1.73,.018,1.51,.015,'#90503b')
  for (const x of [-.72,.72]) for (const z of [-.63,.63]) {
    softBox(root, 'walnut', x,.85,z,.12,.72,.12,.025)
    round(root, 'brass', x,.54,z,.067,.067,.1)
  }
  for (const z of [-.65,.65]) softBox(root, 'panel', 0,1.1,z,1.52,.15,.065,.015)
  book(root,-.18,1.37,.15,.57,.7,'#8f2638')
  book(root,-.13,1.47,.13,.49,.65,'#b87d55')
  mug(root,-.57,1.32,-.43)
  }
  if (kind === 'radio') {
    center = [.53, -.4]
  softBox(root, 'paint', .53,1.53,-.4,.55,.4,.28,.055)
  softBox(root, 'iron', .45,1.53,-.245,.27,.25,.016,.02)
  for(let i=0;i<8;i++) softBox(root,'brass',.45,1.425+i*.03,-.232,.23,.006,.008,.002)
  for(const y of [1.44,1.61]) {
    const knob = round(root,'brass',.7,y,-.22,.036,.036,.035); knob.rotation.x=Math.PI/2
  }
  softBox(root,'bulb',.53,1.688,-.244,.3,.04,.012,.006)
  pipe(root,'brass',[[.69,1.73,-.42],[.75,2.18,-.45]],.01)

  }
  if (kind === 'floorlamp') {
    center = [-3.3, -1.4]
  round(root,'iron',-3.3,.52,-1.4,.28,.31,.07)
  round(root,'brass',-3.3,1.52,-1.4,.027,.04,2)
  round(root,'velvet',-3.3,2.58,-1.4,.23,.42,.42,'#9b3b3e')
  for(const y of [2.36,2.79]) { const trim=ring(root,'brass',-3.3,y,-1.4,y<2.5?.42:.23,.018);trim.rotation.x=Math.PI/2 }
  ellipsoid(root,'bulb',-3.3,2.4,-1.4,.13,.14,.13)
  }
  for (const child of root.children) child.position.subtract(new Model.Vector3(center[0], .49, center[1]))
  if (kind === 'radio') {
    softBox(root, 'panel', 0,.43,0,.8,.8,.74,.035)
    softBox(root, 'walnut', 0,.85,0,.9,.08,.8,.025)
    for(const x of [-.2,.2]) {
      softBox(root,'paint',x,.45,.38,.35,.64,.04,.015)
      round(root,'brass',x,.58,.42,.025,.025,.035).rotation.x=Math.PI/2
    }
  }
}

const furnitureTemplates = new Map<string, Model.Group>()

// Keep transforms and animated parts independent while sharing finished, immutable mesh buffers.
function copyFurniture(node: Model.Node): Model.Node {
  const copy = node instanceof Model.Mesh ? new Model.Mesh(node.geometry, node.material) : new Model.Group()
  copy.name = node.name
  copy.position.copyFrom(node.position)
  copy.rotation.copyFrom(node.rotation)
  copy.scale.copyFrom(node.scale)
  if (node.useQuaternion) copy.setOrientation(node.orientation)
  copy.visible = node.visible
  copy.castShadow = node.castShadow
  copy.receiveShadow = node.receiveShadow
  copy.renderOrder = node.renderOrder
  Object.assign(copy.userData, node.userData)
  for (const child of node.children) copy.add(copyFurniture(child))
  return copy
}

export function clearFurnitureTemplates() {
  furnitureTemplates.clear()
}

export function createFacility(kind: BuildingKind, powered = true, materialId?: string) {
  // Each aquarium owns its schools of fish and their mutable instance buffers.
  if (kind === 'aquarium') return buildFacility(kind, powered, materialId)
  const resolved = resolveFurnitureMaterial(kind, materialId)?.id ?? DEFAULT_FURNITURE_MATERIAL
  const key = `${kind}/${powered}/${resolved}`
  let template = furnitureTemplates.get(key)
  if (!template) {
    template = buildFacility(kind, powered, resolved)
    furnitureTemplates.set(key, template)
  }
  return copyFurniture(template)
}

function applyMaterialVariant(group: Model.Group, kind: BuildingKind, materialId?: string) {
  const remap = resolveFurnitureMaterial(kind, materialId)?.remap
  if (!remap) return
  group.traverse(object => {
    if (!(object instanceof Model.Mesh)) return
    const match = /^interior-([a-z]+):(.*)$/.exec(object.material.name)
    if (!match) return
    const sourceFinish = match[1] as MaterialSurfaceFinish
    const originalTint = match[2] ?? ''
    const swap = remap[sourceFinish]
    if (!swap) return
    const nextFinish = (swap.finish ?? sourceFinish) as Finish
    const nextColor = originalTint && swap.accent ? swap.accent : swap.color
    object.material = interiorMaterial(nextFinish, nextColor)
  })
}

function buildFacility(kind: BuildingKind, powered: boolean, materialId?: string) {
  const group = kind === 'aquarium' ? new Aquarium(powered) : new Model.Group()
  if (kind !== 'aquarium') {
    addOriginalFurniture(group, kind)
    addLifestyleFurniture(group, kind)
    addEntertainmentFurniture(group, kind)
    addPetFacilities(group, kind)
  }
  if (kind === 'stove') {
    softBox(group,'stone',0,.04,0,.96,.08,.91,.03,'#594345')
    for(const x of [-.26,.26]) for(const z of [-.24,.24]) softBox(group,'iron',x,.19,z,.075,.27,.09,.015)
    softBox(group,'iron',0,.63,0,.75,.76,.7,.07)
    softBox(group,'paint',0,.64,0,.69,.66,.66,.055,'#7e2838')
    softBox(group,'iron',0,1.02,0,.83,.09,.76,.03)
    softBox(group,'brass',0,.65,.349,.56,.51,.032,.06)
    softBox(group,'iron',0,.65,.37,.49,.44,.025,.06)
    softBox(group,'ember',0,.55,.388,.37,.2,.008,.02,'#b5481e')
    for(const x of [-.12,0,.12]) {
      ellipsoid(group,'ember',x,.62,.405,.05,.13+(x===0?.045:0),.018)
      ellipsoid(group,'bulb',x,.57,.425,.025,.065,.008)
    }
    for(const x of [-.19,-.095,0,.095,.19]) softBox(group,'iron',x,.62,.44,.018,.32,.025,.004)
    softBox(group,'brass',.285,.68,.399,.035,.15,.06,.012)
    for(const x of [-.28,.28]) for(const y of [.4,.88]) ellipsoid(group,'brass',x,y,.35,.019,.019,.014)
    round(group,'iron',0,1.96,-.13,.105,.105,1.86)
    for(const y of [1.12,1.74,2.36,2.86]) round(group,'brass',0,y,-.13,.12,.12,.045)
    round(group,'iron',0,2.92,-.13,.18,.18,.09)
    round(group,'copper',.15,1.16,.1,.13,.17,.21)
    const handle=ring(group,'iron',.15,1.32,.1,.13,.018);handle.rotation.y=Math.PI/2
  }
  if (kind === 'heater') {
    // Oil-filled electric radiator: finned cream-ceramic body, brass accents, casters and warm glowing indicator.
    for (const x of [-.34, .34]) {
      softBox(group, 'iron', x, .07, 0, .06, .04, .42, .01)
      for (const z of [-.17, .17]) round(group, 'iron', x, .035, z, .035, .035, .05)
    }
    // Seven vertical radiator fins.
    for (let i = 0; i < 7; i++) {
      const fx = -.33 + i * .09
      softBox(group, 'ceramic', fx, .46, 0, .052, .68, .28, .022, '#ebe2d4')
      softBox(group, 'iron', fx, .46, 0, .064, .04, .18, .008)
    }
    // Right-hand control column with thermostat dials and warm operating glow.
    softBox(group, 'ceramic', .34, .46, 0, .14, .7, .29, .025, '#ded4c4')
    softBox(group, 'iron', .34, .56, .145, .1, .36, .02, .008)
    for (const y of [.52, .63]) {
      const dial = round(group, 'brass', .34, y, .165, .03, .03, .025)
      dial.rotation.x = Math.PI / 2
    }
    softBox(group, 'ember', .34, .42, .16, .06, .05, .016, .006)
    // Subtle warm radiant strip along the inner radiator vents when powered.
    for (let i = 0; i < 6; i++) {
      softBox(group, 'ember', -.285 + i * .09, .44, .11, .025, .42, .02, .006, '#e8762c')
    }
    pipe(group, 'brass', [[-.32, .81, 0], [-.32, .91, 0], [.32, .91, 0], [.32, .81, 0]], .016)
  }
  if (kind === 'aircon') {
    // Tall standing floor air conditioner: pearl-white tower, brass trim, louver grille and warm-mode LED display.
    softBox(group, 'iron', 0, .05, 0, .72, .1, .58, .02)
    softBox(group, 'ceramic', 0, .99, 0, .64, 1.8, .5, .06, '#eee8de')
    for (const x of [-.325, .325]) softBox(group, 'brass', x, .99, .14, .018, 1.72, .05, .008)
    // Upper recessed warm-air louver outlet.
    softBox(group, 'iron', 0, 1.5, .24, .48, .54, .04, .016)
    for (let i = 0; i < 7; i++) {
      const vane = softBox(group, 'ceramic', 0, 1.3 + i * .066, .265, .43, .018, .045, .004, '#dcd5c8')
      vane.rotation.x = .28
    }
    // Central glossy LED status panel with glowing warm-heating indicator ring & readout bar.
    softBox(group, 'glass', 0, 1.04, .248, .38, .22, .02, .012, '#1f2830')
    softBox(group, 'ember', -.08, 1.04, .262, .11, .055, .01, .004)
    softBox(group, 'bulb', .09, 1.04, .262, .07, .07, .01, .006)
    // Lower intake grille.
    softBox(group, 'iron', 0, .44, .245, .46, .52, .03, .012)
    for (let i = 0; i < 8; i++) {
      softBox(group, 'ceramic', 0, .23 + i * .06, .262, .42, .018, .02, .004, '#d9d2c5')
    }
  }
  if (kind === 'bunk') {
    for(const x of [-.7,.7]) for(const z of [-.74,.74]) {
      softBox(group,'walnut',x,.97,z,.095,1.94,.095,.024)
      ellipsoid(group,'brass',x,1.97,z,.07,.07,.07)
    }
    for(const y of [.34,1.3]) {
      softBox(group,'panel',0,y,0,1.54,.14,1.64,.03)
      softBox(group,'linen',0,y+.13,0,1.39,.18,1.5,.08)
      softBox(group,'velvet',0,y+.245,.23,1.42,.14,1.03,.05)
      softBox(group,'linen',0,y+.27,-.4,.93,.18,.42,.085)
      softBox(group,'velvet',0,y+.32,-.2,1.41,.065,.22,.02,'#bf6060')
      for(const x of [-.52,-.26,0,.26,.52]) seam(group,'velvet',[[x,y+.32,-.05],[x,y+.33,.35],[x,y+.32,.7]],.007,'#ce7e71')
      for(const z of [.13,.4,.65]) seam(group,'velvet',[[-.65,y+.32,z],[0,y+.33,z],[.65,y+.32,z]],.007,'#ce7e71')
      for(const z of [-.75,.75]) for(const yy of [y+.42,y+.58]) {
        // The upper foot rail leaves an opening aligned with the inward-facing ladder.
        const entry=y>1&&z>0
        softBox(group,'walnut',entry?.28:0,yy,z,entry?.84:1.4,.065,.06,.018)
      }
    }
    softBox(group,'walnut',-.14,1.76,.75,.06,.43,.06,.018)
    const ladder=new Model.Group()
    ladder.position.set(-.42,-.012,.95)
    ladder.rotation.x=-.08
    for(const x of [-.19,.19]) {
      round(ladder,'brass',x,.95,0,.024,.024,1.9)
      round(ladder,'iron',x,.025,0,.035,.035,.05)
    }
    for(let i=0;i<6;i++) softBox(ladder,'walnut',0,.18+i*.285,0,.43,.06,.1,.017)
    // Bake the slight lean into the meshes so the facility still batches as one group.
    ladder.updateMatrix()
    for(const child of [...ladder.children]) {child.applyMatrix4(ladder.matrix);group.add(child)}
  }
  if (kind === 'locker') {
    for(const x of [-.84,.84]) for(const z of [-.35,.35]) softBox(group,'iron',x,.98,z,.07,1.96,.07,.015)
    for(const y of [.12,.73,1.34,1.94]) softBox(group,'walnut',0,y,0,1.81,.09,.83,.023)
    for(let row=0;row<3;row++) for(let col=0;col<3;col++) {
      const x=-.56+col*.55, y=.38+row*.61
      softBox(group,row===2?'linen':'paint',x,y,0,.46,.4,.63,.035,['#85313f','#b86c55','#cdb28c'][(row+col)%3])
      softBox(group,'panel',x,y-.08,.328,.22,.055,.016,.014)
      softBox(group,'brass',x,y+.08,.328,.2,.105,.015,.012)
      softBox(group,'paper',x,y+.08,.341,.15,.062,.008,.004)
      for(const xx of [x-.19,x+.19]) softBox(group,'brass',xx,y-.15,.32,.035,.06,.015,.004)
    }
  }
  if (kind === 'purifier') {
    softBox(group,'paint',0,.16,0,.86,.28,.79,.055)
    round(group,'copper',-.1,.91,0,.275,.275,1.24)
    for(const y of [.32,.55,1.28,1.53]) round(group,'brass',-.1,y,0,.29,.29,.055)
    ellipsoid(group,'copper',-.1,1.55,0,.28,.12,.28)
    round(group,'iron',.31,.82,-.08,.087,.087,.93)
    pipe(group,'copper',[[-.1,1.68,0],[.02,1.78,0],[.31,1.65,-.08],[.31,1.27,-.08]],.03)
    pipe(group,'brass',[[.31,.62,-.08],[.31,.62,.3],[.18,.62,.38],[.18,.53,.38]],.024)
    const gauge=round(group,'brass',-.1,1.17,.285,.107,.107,.045);gauge.rotation.x=Math.PI/2
    const face=round(group,'paper',-.1,1.17,.312,.086,.086,.008);face.rotation.x=Math.PI/2
    const needle=softBox(group,'paint',-.08,1.19,.32,.012,.09,.008,.002);needle.rotation.z=-.55
    const valve=ring(group,'paint',.31,.78,.31,.09,.016);valve.rotation.y=.3
    softBox(group,'iron',0,.1,.43,.68,.06,.12,.014)
    for(let i=0;i<8;i++) softBox(group,'brass',-.28+i*.08,.14,.43,.013,.012,.1,.003)
  }
  if (kind === 'growbed') {
    softBox(group,'panel',0,.4,0,1.8,.7,1.8,.06)
    softBox(group,'paint',0,.55,.91,1.63,.27,.035,.02)
    softBox(group,'walnut',0,.76,0,1.68,.07,1.68,.035,'#34251f')
    for(const x of [-.87,.87]) for(const z of [-.87,.87]) softBox(group,'brass',x,.41,z,.045,.63,.045,.01)
    for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) {
      const cx=x*.49,cz=z*.49
      round(group,'leaf',cx,.91,cz,.018,.025,.28)
      for(let i=0;i<5;i++) {
        const angle=i*Math.PI*2/5
        const leaf=ellipsoid(group,'leaf',cx+Math.cos(angle)*.09,.99+(i%2)*.06,cz+Math.sin(angle)*.09,.09,.025,.2,i%2?'#729454':'#4e7546')
        leaf.rotation.set(.22,angle,.35)
      }
    }
    for(const x of [-.81,.81]) round(group,'copper',x,1.3,0,.024,.024,1.3)
    softBox(group,'paint',0,1.97,0,1.81,.13,.31,.04)
    softBox(group,'bulb',0,1.89,0,1.54,.025,.22,.008)
  }
  if (kind === 'generator') addSteamGenerator(group)
  applyMaterialVariant(group, kind, materialId)
  batchStaticMeshes(group)
  group.traverse(object => {
    if (object.userData.requiresPower) object.visible = powered
    if (!(object instanceof Model.Mesh)) return
    object.renderOrder = 2
    if (!powered && object.material instanceof Model.Surface && /^interior-(bulb|ember|screen):/.test(object.material.name)) object.material = unlitMaterial(object.material)
  })
  return group
}
