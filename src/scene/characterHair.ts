import * as Model from './model'
import type { Hairstyle } from '../game/types'
import { gridGeometry, smooth, smoothRingSeam, TAU, type Point3 } from './characterSculpt'

const RAD = Math.PI / 180
const HAIR = { x: 0.515, y: 0.49, z: 0.445, y0: 0.038, z0: -0.025 }
const clay = new Model.Surface()
const tie = new Model.Surface()

// The Moyao hair sculptures share geometry across colors and use vertex shading for the sculpted locks.
function setShade(geometry: Model.Geometry, i: number, offset: number, shade: number) {
  const light = 255 * Model.clamp((1 + offset * 4) * shade, 0, 1)
  geometry.attributes.color.setXYZ(i, light, light, light)
}

function part(group: Model.Group, geometry: Model.Geometry, lightness: number, isTie = false) {
  const count = geometry.attributes.position.count
  geometry.setAttribute('color', new Model.Attribute(new Uint8Array(count * 4).fill(255), 4, true))
  for (let i = 0; i < count; i++) setShade(geometry, i, lightness, 1)
  const mesh = new Model.Mesh(geometry, isTie ? tie : clay)
  group.add(mesh)
  return mesh
}

function patch(group: Model.Group, color: number, point: (u: number, v: number) => Point3, columns: number, rows: number) {
  return part(group, gridGeometry(columns, rows, point), color)
}

function orient(mesh: Model.Mesh, from: Model.Vector3, to: Model.Vector3) {
  const orientation = new Model.Quaternion()
  Model.rotateBetween(from, to, orientation)
  mesh.setOrientation(orientation)
}

function sampleFringe(points: Model.Vector2[], t: number) {
  const segments = Math.floor((points.length - 1) / 3), progress = t * segments
  const i = Math.min(Math.floor(progress), segments - 1), u = progress - i, v = 1 - u
  const [a, b, c, d] = points.slice(i * 3, i * 3 + 4)
  const component = (key: 'x' | 'y') => v ** 3 * a[key] + 3 * v * v * u * b[key] + 3 * v * u * u * c[key] + u ** 3 * d[key]
  return new Model.Vector2(component('x'), component('y'))
}

function sampleLock(points: Point3[], t: number) {
  const progress = Model.clamp(t, 0, 1) * (points.length - 1)
  const i = Math.min(Math.floor(progress), points.length - 2), u = progress - i
  const a = points[Math.max(0, i - 1)], b = points[i], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)]
  const components = b.map((value, axis) =>
    (2 * u ** 3 - 3 * u * u + 1) * value + (-2 * u ** 3 + 3 * u * u) * c[axis]
    + (u ** 3 - 2 * u * u + u) * (c[axis] - a[axis]) / 2 + (u ** 3 - u * u) * (d[axis] - value) / 2)
  return new Model.Vector3(components[0], components[1], components[2])
}

const PROFILE = {
  swept: (t: number) => Math.pow(Math.sin(Math.PI * t), 0.70) * (1.22 - t * 0.5),
  leaf: (t: number) => (0.4 + 0.6 * smooth(0, 0.28, t)) * Math.pow(1 - t ** 2.4, 0.78),
  blunt: (t: number) => (0.35 + 0.65 * smooth(0, 0.38, t)) * Math.sqrt(1 - smooth(0.90, 1, t)),
  plume: (t: number) => (0.50 + 0.50 * smooth(0, 0.22, t)) * (1 - 0.40 * smooth(0.54, 0.87, t)) * Math.sqrt(1 - smooth(0.78, 1, t)),
}
// 每绺发束沿弧线从头皮鼓起，再逐渐收细。正面刘海沿画面横向展开。
function lockGeometry(points: Point3[], width: number, depth: number, shape: keyof typeof PROFILE, facing?: Model.Vector3) {
  const sample = (t: number) => sampleLock(points, t)
  const n = 24, m = 14, pos: number[] = [], uv: number[] = [], idx: number[] = []
  const O = new Model.Vector3(), B = new Model.Vector3()
  for (let i = 0; i <= n; i++) {
    const t = i / n, k = Math.max(PROFILE[shape](t), 0.012)
    const P = sample(t), D = sample(t + .001).subtract(sample(t - .001)).normalize()
    O.copyFrom(facing ?? P).addScaledVector(D, -Model.Vector3.dot(O, D)).normalize()
    Model.Vector3.cross(D, O, B); B.normalize()
    const hw = width * k, hd = depth * k
    for (let j = 0; j <= m; j++) {
      const a = j / m * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
      const dd = s > 0 ? hd : hd * 0.72
      pos.push(P.x + B.x * hw * c + O.x * dd * s, P.y + B.y * hw * c + O.y * dd * s, P.z + B.z * hw * c + O.z * dd * s)
      uv.push(j / m * 2, t * 4)
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = i * (m + 1) + j, b = a + 1, c = a + m + 1, d = c + 1
    idx.push(a, c, b, b, c, d)
  }
  for (const row of [0,n]) {
    const tip = sample(row/n), center = pos.length/3
    pos.push(tip.x, tip.y, tip.z); uv.push(0.5,4*row/n)
    for (let j=0; j<m; j++) {
      const a=row*(m+1)+j
      if (row===0) idx.push(center,a,a+1)
      else idx.push(center,a+1,a)
    }
  }
  const g = new Model.Geometry()
  g.setAttribute('position', Model.floats(pos, 3))
  g.setAttribute('uv', Model.floats(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  smoothRingSeam(g, m, n)
  return g
}
const hp = (az: number, el: number, k = 1.04): Point3 => [
  HAIR.x * k * Math.cos(el * RAD) * Math.sin(az * RAD),
  HAIR.y * k * Math.sin(el * RAD) + HAIR.y0,
  HAIR.z * k * Math.cos(el * RAD) * Math.cos(az * RAD) + HAIR.z0,
]
function lock(parent: Model.Group, color: number, points: Point3[], width: number, depth: number, shape: keyof typeof PROFILE = 'leaf', facing?: Model.Vector3) {
  const geo = lockGeometry(points, width, depth, shape, facing)
  const strand = part(parent, geo, color)
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    const crown = Math.sin(uv.getX(i) * Math.PI), t = uv.getY(i) / 4
    const shade = (0.74 + 0.26 * smooth(-0.20, 0.80, crown)) * (0.84 + 0.16 * smooth(0, 0.32, t))
    setShade(geo, i, color, shade)
  }
  return strand
}
// 贴合头骨的发壳：发际线是方位角的平滑函数，额头高、鬓角低、后颈最低。
function shell(parent: Model.Group, color: number, o: { front?: number; side?: number; back?: number; k: number; hairline?: (az: number) => number }) {
  const cols = 40, rows = 12, pos: number[] = [], uv: number[] = [], idx: number[] = []
  const front = o.front ?? 30, side = o.side ?? 5, back = o.back ?? -38
  for (let c = 0; c <= cols; c++) {
    const az = c / cols * 360, a = Math.abs(az > 180 ? az - 360 : az)
    const line = o.hairline ? o.hairline(az > 180 ? az - 360 : az)
      : front - (front - side) * smooth(35, 90, a) - (side - back) * smooth(88, 150, a)
    for (let r = 0; r <= rows; r++) {
      const p = hp(az, 90 - (90 - line) * r / rows, o.k)
      pos.push(p[0], p[1], p[2]); uv.push(c / cols * 4, r / rows * 2)
    }
  }
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const a = c * (rows + 1) + r, b = a + rows + 1
    idx.push(a, a + 1, b, b, a + 1, b + 1)
  }
  const g = new Model.Geometry()
  g.setAttribute('position', Model.floats(pos, 3))
  g.setAttribute('uv', Model.floats(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  return part(parent, g, color)
}
// 这款发型的轮廓取自参考图。两条贝塞尔边线从发根走向同一发梢，
// 环形截面在边线之间鼓起；深度从头顶绕到额前，侧面与后脑仍是完整的体积。
const sculptView = new Model.Quaternion()
Model.eulerQuaternion(new Model.Vector3(0, 0.21, 0.205), sculptView)
sculptView.invert()
const sculptMatrix = new Model.Matrix()
Model.Matrix.rotationQuaternion(sculptView, sculptMatrix)

function fringeClump(parent: Model.Group, color: number, edges: number[][][], depths: number[], fullness: number) {
  const curves = edges.map(edge => edge.map(([x, y]) => new Model.Vector2((x - 244) / 300, (207 - y) / 300)))
  const cols = 14, rows = 18
  const sections = Array.from({ length: rows + 1 }, (_, row) => {
    const t = row / rows
    const [left, right] = curves.map(points => sampleFringe(points, t))
    const depth=(1-t)**2*depths[0]+2*(1-t)*t*depths[1]+t**2*depths[2]
    const bulge=fullness*Math.tanh(0.625*Model.Vector2.distance(left, right)/fullness)
    return {left,right,depth,bulge}
  })
  const geo = gridGeometry(cols, rows, (u, t) => {
    const {left,right,depth,bulge}=sections[Math.round(t*rows)]
    const a = TAU*u, across=(1+Math.cos(a))/2
    const x=Model.lerp(left.x,right.x,across), y=Model.lerp(left.y,right.y,across)
    let z=depth
    if (depths[0] >= 0) {
      const skull = 1 - (x / 0.527) ** 2 - ((y - 0.025) / 0.514) ** 2
      z = Math.max(z, 0.446 * Math.sqrt(Math.max(0, skull)))
    }
    return [x,y,z+Math.sin(a)*bulge]
  })
  // 边线按可见轮廓描绘，左右发束的走向相反。
  if (geo.attributes.normal.getZ((rows / 2) * (cols + 1) + cols / 4) < 0) {
    const index = geo.index!
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
    geo.computeVertexNormals()
  }
  smoothRingSeam(geo, cols, rows)
  geo.applyMatrix4(sculptMatrix)
  part(parent, geo, color)
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    const crown = Math.sin(TAU * uv.getX(i)), t = uv.getY(i)
    const shade = (0.68 + 0.32 * smooth(-0.2, 0.85, crown)) * (0.86 + 0.14 * smooth(0, 0.28, t))
    setShade(geo, i, color, shade)
  }
}
const HAIR_FRONT = new Model.Vector3(0, 0.10, 1)

// 齐肩和长发的后片是完整的发量，底缘向里卷回。纵向浅槽区分大束头发。
function hairCurtain(h: Model.Group, color: number, long: boolean) {
  // 只有前额需要发根衬底。后脑由后片本身包住，侧发和后片在头顶接合。
  patch(h,color,(u,v) => {
    const az = (u-0.5)*204
    const edge = (long ? 44 : 31) * (1-smooth(28,79,Math.abs(az))) - 11*smooth(68,102,Math.abs(az))
    return hp(az,edge+(90-edge)*v,1.032)
  }, 32, 12)
  // 高度、横向半径、前后半径、前方开口的半角
  const rows = long ? [
    [0.533,0.012,0.01,13],[0.512,0.19,0.17,16],[0.43,0.36,0.32,24],[0.30,0.46,0.38,37],
    [0.12,0.536,0.431,56],[-0.04,0.55,0.423,61],[-0.21,0.512,0.405,60],[-0.37,0.53,0.39,57],
    [-0.53,0.593,0.37,51],[-0.69,0.585,0.355,52],[-0.79,0.541,0.329,57],[-0.84,0.482,0.29,61],[-0.805,0.428,0.23,63],
  ] : [
    [0.523,0.012,0.01,15],[0.505,0.18,0.16,18],[0.44,0.34,0.31,25],[0.32,0.455,0.385,36],
    [0.15,0.527,0.438,49],[-0.035,0.556,0.449,54],[-0.205,0.571,0.439,53],[-0.306,0.566,0.422,51],
    [-0.388,0.531,0.387,49],[-0.430,0.475,0.337,49],[-0.424,0.422,0.282,52],[-0.380,0.393,0.243,56],
  ]
  function point(u: number, v: number, inset = 0): Point3 {
    const step = (1 - v) * (rows.length - 1), k = Math.min(Math.floor(step), rows.length - 2), mix = step - k
    const [y, rx, rz, gap] = rows[k].map((value, i) => Model.lerp(value, rows[k+1][i], mix))
    const a = gap * RAD + u * (TAU - 2 * gap * RAD)
    const flow = long ? 0.58 * Math.sin(v * TAU + a) : 0.48 * v
    const strand = Math.cos(a * (long ? 11 : 13) + flow)
    const flute = 0.018 * smooth(0, 0.17, rx) * strand
    const hem = (long ? 0.055 : 0.016) * Math.cos(5 * a) * (1 - smooth(0, 0.42, v))
    const earRoom = long ? 0 : 0.026 * smooth(-0.36,-0.22,y) * (1-smooth(-0.11,0.05,y))
    return [(rx + flute + earRoom - inset) * Math.sin(a), y + hem, (rz + flute - inset) * Math.cos(a) - 0.027]
  }
  patch(h, color, (u, v) => point(u, v), 48, rows.length - 1)
  patch(h, color - 0.036, (u,v) => point(1-u,v,0.051), 48, rows.length - 1)
  patch(h, color, (u,v) => point(u,0,0.051*v), 48, 2)
  for (const edge of [0, 1]) {
    patch(h, color - 0.015, (u, v) => point(edge, v, (edge ? 1-u : u) * 0.055), 2, rows.length - 1)
  }
}

// 扎发的颞部发束从发际向后梳起，围绕发圈逐渐汇拢。
function gatheredHair(h: Model.Group, color: number) {
  const crown = gridGeometry(48, 20, (u,v) => {
    const az = 360*u-180, side = Math.abs(az)
    const edge = 37 - 48*smooth(29,87,side) - 29*smooth(87,155,side)
    const el = edge + (90-edge)*v
    const flow = Math.cos(9*el*RAD + 2.6*(1-Math.cos(az*RAD)))
    const flute = Math.sin(Math.PI*v) * smooth(29,85,side) * flow
    return hp(az,el,1.064+0.020*flute)
  })
  smoothRingSeam(crown, 48, 20)
  part(h,crown,color)
  for (const s of [-1,1]) for (const el of [-22,5,32]) {
    lock(h,color,[hp(s*73,el+8,1.046),hp(s*99,el+10,1.070),hp(s*130,el+18,1.074),hp(s*163,el+31,1.053)],0.088,0.030,'swept')
  }
}
function sweptBangs(h: Model.Group, color: number, short = false) {
  const d = short ? 18 : 0
  const sweep = (root: number[], outside: number[][], inside: number[][], tip: number[], depths: number[], fullness: number) => {
    const edge = (control: number[][]) => [root, ...control, tip]
    fringeClump(h, color, [edge(outside), edge(inside)], depths, fullness)
  }
  sweep([278,57], [[220,32],[155,98]], [[291,84],[227,178]], [151,195-d], [0.05,0.418,0.348], 0.085)
  sweep([279,57], [[249,50],[208,120]], [[306,63],[270,159]], [202,181-d], [0.09,0.434,0.40], 0.076)
  sweep([279,57], [[285,85],[310,152]], [[338,35],[368,112]], [375,162-d], [0.05,0.355,0.25], 0.076)
  for (const s of [-1,1]) {
    lock(h, color, [hp(s*51,48,1.075),hp(s*63,27,1.09),hp(s*65,4,1.09),hp(s*62,short?-13:-20,1.055)], 0.076,0.060,'swept')
  }
}
function hairTie(h: Model.Group, anchor: Point3, axis: Model.Vector3) {
  const band = part(h, Model.torus(0.104,0.034,8,20), 0, true)
  band.position.set(...anchor)
  orient(band, new Model.Vector3(0, 0, 1), axis)
}
function tiedTail(h: Model.Group, color: number, s: number, high: boolean) {
  const points: Point3[] = high ? [
    [0.36,0.42,-0.18],[0.53,0.52,-0.29],[0.738,0.49,-0.33],[0.861,0.31,-0.33],
    [0.852,0.105,-0.30],[0.786,-0.084,-0.25],[0.867,-0.271,-0.22],[0.844,-0.465,-0.19],[0.724,-0.53,-0.17],[0.639,-0.469,-0.16],
  ] : [
    [s*0.475,0.247,-0.146],[s*0.592,0.286,-0.174],[s*0.703,0.203,-0.188],[s*0.758,0.018,-0.185],
    [s*0.710,-0.198,-0.166],[s*0.774,-0.355,-0.145],[s*0.767,-0.491,-0.12],[s*0.657,-0.546,-0.102],[s*0.611,-0.480,-0.09],
  ]
  const facing = new Model.Vector3(high ? 0.37 : s*0.21,0,1)
  facing.normalize()
  lock(h, color, points, high ? 0.17 : 0.138, high ? 0.129 : 0.110, 'plume', facing)
  const sweep = points.map(([x,y,z], i): Point3 => {
    const bow = Math.sin(Math.PI*i/(points.length-1))
    return [x - s*0.058*bow, y+0.021*bow, z+0.076*bow]
  })
  lock(h, color + 0.009, sweep, high ? 0.082 : 0.067,0.065,'plume',facing)
  const anchor = new Model.Vector3(...points[0]).lerp(new Model.Vector3(...points[1]),0.44)
  const axis = new Model.Vector3(...points[1]).subtract(new Model.Vector3(...points[0]))
  axis.normalize()
  const root = high ? new Model.Vector3(0.20,0.30,-0.16) : new Model.Vector3(s*0.38,0.17,-0.10)
  const join = anchor.clone().subtract(root), middle = root.clone().addScaledVector(join,0.56)
  const knot = part(h, Model.sphere(1, 14, 10), color)
  knot.position.copyFrom(middle)
  knot.scale.set(0.109, join.length() * 0.60 + 0.045, 0.107)
  join.normalize()
  orient(knot, new Model.Vector3(0, 1, 0), join)
  hairTie(h, anchor.toArray(), axis)
}
const HAIR_STYLES: Record<Hairstyle, (group: Model.Group, shade: number) => void> = {
  swept(h, color) {
    const hairline = [[-180,-44],[-104,-33],[-79,-16],[-57,2],[-40,12],[-27,23],[-14,24],[-2,22],
      [13,34],[27,46],[39,34],[57,12],[78,-12],[105,-32],[180,-44]]
    shell(h, color - 0.018, { k: 1.054, hairline: az => {
      const i = Math.max(1, hairline.findIndex(([angle]) => angle >= az))
      const [a, h0] = hairline[i - 1], [b, h1] = hairline[i]
      return Model.lerp(h0, h1, smooth(a, b, az))
    } })
    for (const az of [123, 153, 183, 213, 243]) {
      lock(h, color - 0.017, [hp(az - 14, 73), hp(az, 37, 1.05),
        hp(az + 9, -6, 1.08), hp(az + 12, -48, 1.12)], 0.149, 0.067, 'swept')
    }
    const tuft = (left: number[][], right: number[][], depths: number[], fullness: number, shade = 0) =>
      fringeClump(h, color + shade, [left, right], depths, fullness)
    // 耳后低层和两侧向外翻起的短发。
    tuft([[166,146],[117,149],[90,193],[83,222],[76,239],[76,261],[78,280]],
      [[166,146],[178,168],[153,215],[133,240],[112,269],[92,287],[78,280]], [-0.10,-0.12,-0.07], 0.076,-0.026)
    tuft([[125,187],[106,223],[111,265],[125,292],[139,321],[153,341],[166,345]],
      [[125,187],[157,204],[179,261],[183,290],[187,312],[180,339],[166,345]], [-0.23,-0.26,-0.20], 0.081,-0.030)
    tuft([[353,106],[381,119],[403,150],[405,180],[410,202],[391,220],[382,231]],
      [[353,106],[346,133],[355,167],[364,188],[374,205],[379,222],[382,231]], [0.02,0.14,0.16], 0.066,-0.023)
    tuft([[170,100],[114,111],[88,154],[77,191],[67,219],[56,235],[48,238]],
      [[170,100],[170,162],[141,209],[114,233],[90,254],[56,271],[48,238]], [-0.08,-0.095,-0.06], 0.086,-0.012)
    tuft([[213,57],[159,53],[118,83],[100,114],[81,146],[64,164],[43,166]],
      [[213,57],[206,98],[162,145],[129,172],[91,204],[50,207],[43,166]], [-0.08,-0.13,-0.09], 0.091)
    tuft([[260,55],[307,31],[352,58],[374,91],[392,118],[397,131],[418,137]],
      [[260,55],[274,97],[324,131],[351,146],[381,166],[412,169],[418,137]], [-0.07,-0.075,-0.053], 0.090,-0.007)
    tuft([[151,132],[111,141],[94,190],[101,228],[106,257],[127,280],[142,286]],
      [[151,132],[167,154],[155,196],[143,224],[139,246],[137,269],[142,286]], [0.10,0.235,0.192], 0.072,-0.009)
    tuft([[233,50],[173,51],[118,96],[100,147],[91,177],[89,208],[74,224]],
      [[233,50],[209,97],[167,136],[152,167],[132,207],[100,240],[74,224]], [0.010,0.249,0.123], 0.102)
    // 刘海从一处分缝分向两边，外侧长、眉间短。
    tuft([[274,53],[224,40],[170,70],[147,117],[132,148],[127,200],[147,226]],
      [[274,53],[270,94],[238,137],[201,166],[180,190],[158,218],[147,226]], [0.02,0.422,0.337], 0.085)
    tuft([[283,54],[292,78],[293,99],[306,117],[325,144],[352,166],[375,174]],
      [[283,54],[323,37],[362,78],[370,116],[376,141],[379,160],[375,174]], [0.03,0.308,0.268], 0.087,-0.004)
    tuft([[280,52],[242,50],[219,93],[226,131],[229,151],[246,175],[256,183]],
      [[280,52],[305,54],[315,90],[303,121],[296,149],[270,177],[256,183]], [0.04,0.417,0.404], 0.073)
    tuft([[270,52],[218,33],[180,61],[158,91],[144,112],[134,122],[128,134]],
      [[270,52],[260,85],[229,113],[195,133],[162,148],[136,149],[128,134]], [0.09,0.370,0.282], 0.088,0.005)
    tuft([[281,53],[250,39],[219,63],[212,98],[205,130],[214,177],[217,196]],
      [[281,53],[306,53],[311,95],[295,126],[281,155],[246,189],[217,196]], [0.085,0.460,0.425], 0.092,0.003)
    tuft([[282,55],[278,22],[246,13],[197,18],[153,22],[132,9],[118,6]],
      [[282,55],[259,67],[213,74],[178,64],[143,56],[112,28],[118,6]], [-0.055,-0.018,-0.046], 0.086,0.004)
  },
  crop(h, color) {
    shell(h, color, { k: 1.04, front: 32, side: -4, back: -31 })
    for (const az of [-143,-103,-72,76,110,147,182]) {
      lock(h, color, [hp(az-35,66,1.035),hp(az-12,43,1.075),hp(az,19,1.066),hp(az+12,-5,1.035)],0.093,0.046,'swept')
      if (Math.abs(az)>90) lock(h,color,[hp(az-22,34),hp(az-9,14,1.06),hp(az,-8,1.08),hp(az+8,-27,1.045)],0.113,0.048,'swept')
    }
    sweptBangs(h,color,true)
  },
  bob(h, color) {
    hairCurtain(h, color, false)
    for (const [az, end, w] of [[-48,6,0.130],[-22,8,0.112],[1,10,0.113],[24,11,0.101],[46,8,0.115]]) {
      lock(h, color, [hp(az*0.33+12,80),hp(az*0.75+6,57,1.08),hp(az,32,1.10),hp(az,end,1.095)],w,0.068,'blunt')
    }
    for (const s of [-1,1]) {
      lock(h, color, [hp(s*38,70,1.05),hp(s*54,38,1.09),[s*0.49,0.03,0.245],
        [s*0.514,-0.218,0.22],[s*0.485,-0.355,0.192],[s*0.407,-0.401,0.19]],0.091,0.076,'plume')
    }
  },
  long(h, color) {
    hairCurtain(h,color,true)
    for (const s of [-1,1]) {
      const edges = [
        [[244,98],[236,40],[199,34],[166,61],[124,91],[109,163],[65,205]],
        [[244,98],[219,74],[199,98],[182,141],[159,194],[95,227],[65,205]],
      ].map(edge => edge.map(([x,y]) => [244+s*(x-244),y]))
      fringeClump(h,color,edges,[0.28,0.37,0.18],0.105)
      lock(h,color,[[s*0.39,0.25,0.216],[s*0.492,0.061,0.217],[s*0.453,-0.147,0.23],
        [s*0.472,-0.296,0.253],[s*0.55,-0.458,0.271],[s*0.538,-0.629,0.273],[s*0.452,-0.802,0.25]],0.104,0.071,'plume',HAIR_FRONT)
    }
  },
  ponytail(h, color) {
    gatheredHair(h,color)
    tiedTail(h,color,1,true)
    sweptBangs(h,color)
  },
  bun(h, color) {
    gatheredHair(h,color)
    const bun = Model.sphere(1, 32, 16), pos = bun.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
      const groove = 1 + 0.082 * Math.cos(8 * Math.atan2(x,z) + 2.8*y) * (1-y*y)
      pos.setXYZ(i,x*0.245*groove,0.537+y*0.177,-0.152+z*0.200*groove)
    }
    bun.computeVertexNormals(); smoothRingSeam(bun, 32, 16)
    part(h,bun,color)
    for (let i=0; i<7; i++) {
      const points = [-0.74,-0.24,0.27,0.68,0.92].map((y): Point3 => {
        const a=i*TAU/7 + y*0.55, r=Math.sqrt(1-y*y)
        return [0.245*r*Math.sin(a),0.537+0.177*y,-0.152+0.20*r*Math.cos(a)]
      })
      lock(h,color,points,0.065,0.033,'swept')
    }
    sweptBangs(h,color)
    for (const s of [-1,1]) {
      lock(h,color,[[s*0.405,0.192,0.192],[s*0.466,0.018,0.194],[s*0.435,-0.146,0.217],
        [s*0.491,-0.275,0.22],[s*0.462,-0.367,0.241],[s*0.399,-0.422,0.246]],0.047,0.043,'plume',HAIR_FRONT)
    }
  },
  curly(h, color) {
    shell(h,color,{k:1.088,front:33,side:-7,back:-37})
    for (const s of [-1,1]) {
      lock(h,color,[hp(s*42,61),hp(s*60,42,1.075),hp(s*69,19,1.10),hp(s*73,-2,1.092),hp(s*77,-15,1.063)],0.119,0.062,'swept')
    }
    for (const [el, count, offset] of [[55,8,6],[27,10,15],[0,10,0],[-22,9,11]]) {
      for (let i=0; i<count; i++) {
        const az=(i/count*360+offset+180)%360-180
        if (Math.abs(az)<116) continue
        const a=az*RAD, base=hp(az,el,1.055), s=az>0?1:-1
        const curve=[[-0.13,0.017,-0.053],[-0.077,0.054,0.004],[-0.006,0.031,0.041],
          [0.042,-0.018,0.060],[0.104,-0.039,0.072],[0.137,-0.009,0.078],[0.132,0.031,0.071]]
        const points=curve.map(([side,y,out]): Point3 =>[base[0]+s*side*Math.cos(a)+out*Math.sin(a),
          base[1]+y,base[2]-s*side*Math.sin(a)+out*Math.cos(a)])
        lock(h,color + (i%3-1)*0.006,points,0.093,0.065,'swept',new Model.Vector3(Math.sin(a),0.15,Math.cos(a)))
      }
    }
    // 卷发参考格的眉、耳与脸颊对齐后，逐层刻出有回勾的卷尖。
    const curl = (left: number[][], right: number[][], depth: number[], width: number, shade = 0) => {
      const edges=[left,right].map(edge=>edge.map(([x,y])=>[x+28,y-7]))
      fringeClump(h,color + shade,edges,depth,width)
    }
    for (const [x,y] of [[17,197],[30,259],[60,289]]) {
      curl([[x+100,y-85],[x+62,y-96],[x+27,y-54],[x+20,y-17],[x+17,y+4],[x+4,y+15],[x,y]],
        [[x+100,y-85],[x+111,y-19],[x+71,y+21],[x+42,y+34],[x+12,y+46],[x-11,y+24],[x,y]],[-0.12,-0.062,-0.042],0.075,-0.017)
    }
    curl([[281,62],[320,41],[350,86],[355,112],[360,127],[368,130],[370,117]],
      [[281,62],[290,107],[324,144],[345,158],[373,178],[397,137],[370,117]],[-0.022,0.071,0.070],0.083,-0.010)
    curl([[333,134],[359,131],[367,152],[371,172],[373,187],[383,192],[386,177]],
      [[333,134],[329,161],[339,194],[354,209],[380,231],[405,192],[386,177]],[0.04,0.118,0.108],0.067,-0.018)
    curl([[123,158],[80,156],[69,215],[77,243],[83,268],[104,286],[118,292]],
      [[123,158],[146,179],[134,209],[123,234],[112,253],[113,278],[118,292]],[0.087,0.253,0.174],0.065,-0.019)
    curl([[339,138],[329,131],[320,154],[324,179],[325,204],[337,225],[341,250]],
      [[339,138],[360,141],[366,168],[361,193],[357,217],[349,238],[341,250]],[0.10,0.234,0.193],0.060,-0.016)
    curl([[206,64],[155,42],[105,66],[83,94],[61,122],[47,134],[45,111]],
      [[206,64],[186,113],[125,153],[84,159],[39,171],[15,133],[45,111]],[-0.022,0.09,0.01],0.085,-0.006)
    curl([[218,67],[163,49],[111,83],[88,124],[72,157],[85,227],[58,211]],
      [[218,67],[216,122],[150,139],[131,184],[116,237],[49,263],[58,211]],[0.027,0.321,0.16],0.093)
    curl([[244,65],[194,39],[155,65],[137,101],[119,135],[113,151],[99,134]],
      [[244,65],[237,107],[195,142],[176,164],[144,206],[78,170],[99,134]],[0.082,0.397,0.303],0.089,0.004)
    curl([[266,83],[274,55],[309,57],[327,83],[349,114],[337,170],[363,168]],
      [[266,83],[251,97],[258,121],[264,121],[291,92],[294,151],[304,173],[320,203],[362,211],[363,168]],[0.114,0.387,0.283],0.085)
    curl([[258,76],[228,52],[187,76],[179,108],[169,153],[201,178],[180,197]],
      [[258,76],[272,97],[253,103],[247,103],[238,124],[256,190],[180,197]],[0.136,0.449,0.411],0.098,0.006)
    curl([[262,73],[232,40],[189,36],[155,49],[129,64],[100,67],[105,42]],
      [[262,73],[241,83],[199,75],[168,88],[125,111],[61,101],[105,42]],[-0.032,0.059,0.036],0.076,0.004)
    curl([[265,79],[266,36],[233,11],[203,13],[179,12],[157,25],[157,39]],
      [[265,79],[244,61],[230,39],[203,36],[182,32],[164,39],[157,39]],[-0.052,0.006,0.040],0.071)
  },
  twintails(h, color) {
    gatheredHair(h,color)
    for (const side of [-1,1]) tiedTail(h,color,side,false)
    sweptBangs(h,color)
  },
}
const sculptures = new Map<Hairstyle, { hair: Model.Geometry; ties: Model.Geometry | null }>()

export function sculptedHair(style: Hairstyle) {
  const cached = sculptures.get(style)
  if (cached) return cached

  const group = new Model.Group()
  HAIR_STYLES[style](group, 0)
  const hair: Model.Geometry[] = [], ties: Model.Geometry[] = []
  for (const object of group.children as Model.Mesh[]) {
    const target = object.material === tie ? ties : hair
    target.push(object.geometry.applyMatrix4(object.readMatrix()))
  }
  const sculpture = { hair: Model.mergeGeometries(hair)!, ties: Model.mergeGeometries(ties) }
  sculptures.set(style, sculpture)
  return sculpture
}
