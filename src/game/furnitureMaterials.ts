import type { BuildingKind } from './types'

export type MaterialSurfaceFinish =
  | 'walnut'
  | 'floor'
  | 'panel'
  | 'paint'
  | 'velvet'
  | 'leather'
  | 'linen'
  | 'stone'
  | 'ceramic'
  | 'rug'

export interface MaterialSwap {
  finish?: MaterialSurfaceFinish
  color: string
  /** Optional lighter/secondary shade used when a piece originally had a bright accent tint. */
  accent?: string
}

export interface FurnitureMaterialOption {
  id: string
  name: string
  swatch: string
  remap?: Partial<Record<MaterialSurfaceFinish, MaterialSwap>>
}

export const DEFAULT_FURNITURE_MATERIAL = 'default'

export const FURNITURE_MATERIALS: Partial<Record<BuildingKind, readonly FurnitureMaterialOption[]>> = {
  sofa: [
    { id: 'default', name: '酒红皮面', swatch: '#982d3d' },
    {
      id: 'emerald',
      name: '墨绿丝绒',
      swatch: '#2e6652',
      remap: {
        leather: { finish: 'velvet', color: '#2a5c4b', accent: '#3d7c65' },
        velvet: { finish: 'velvet', color: '#5c937c' },
        panel: { finish: 'walnut', color: '#3b2c25' },
      },
    },
    {
      id: 'camel',
      name: '焦糖棕皮',
      swatch: '#b06d3e',
      remap: {
        leather: { finish: 'leather', color: '#a25f34', accent: '#c07b4c' },
        velvet: { finish: 'linen', color: '#d9c6ac' },
        panel: { finish: 'walnut', color: '#593322' },
      },
    },
    {
      id: 'ivory',
      name: '奶油亚麻',
      swatch: '#e0d5c3',
      remap: {
        leather: { finish: 'linen', color: '#d8ccb9', accent: '#eae0cf' },
        velvet: { finish: 'velvet', color: '#9c7c65' },
        panel: { finish: 'floor', color: '#a57a52' },
      },
    },
  ],
  table: [
    { id: 'default', name: '胡桃实木', swatch: '#6d362b' },
    {
      id: 'oak',
      name: '蜂蜜橡木',
      swatch: '#bd8d57',
      remap: {
        walnut: { finish: 'floor', color: '#b88750', accent: '#cca06a' },
        panel: { finish: 'floor', color: '#9c6e3f' },
      },
    },
    {
      id: 'marble',
      name: '白玉石面',
      swatch: '#e4ddd4',
      remap: {
        walnut: { finish: 'stone', color: '#dfd8ce', accent: '#eee8df' },
        panel: { finish: 'stone', color: '#bfb8ae' },
      },
    },
    {
      id: 'ebony',
      name: '黑檀木纹',
      swatch: '#302b30',
      remap: {
        walnut: { finish: 'walnut', color: '#2c272c', accent: '#423c42' },
        panel: { finish: 'walnut', color: '#221e22' },
      },
    },
  ],
  kitchen: [
    { id: 'default', name: '酒红烤漆', swatch: '#943542' },
    {
      id: 'sage',
      name: '鼠尾草绿',
      swatch: '#5e806b',
      remap: {
        paint: { finish: 'paint', color: '#587865' },
        panel: { finish: 'paint', color: '#425e4e' },
        stone: { finish: 'stone', color: '#ece7df' },
      },
    },
    {
      id: 'navy',
      name: '深海雾蓝',
      swatch: '#3a5570',
      remap: {
        paint: { finish: 'paint', color: '#38526b' },
        panel: { finish: 'paint', color: '#293e52' },
        stone: { finish: 'stone', color: '#d7dde2' },
      },
    },
    {
      id: 'oak',
      name: '原木奶油',
      swatch: '#c49664',
      remap: {
        paint: { finish: 'floor', color: '#be8f5d' },
        panel: { finish: 'walnut', color: '#9c7046' },
        stone: { finish: 'stone', color: '#efe7d8' },
      },
    },
  ],
  bunk: [
    { id: 'default', name: '酒红绒被', swatch: '#9d2438' },
    {
      id: 'sage',
      name: '苔绿棉麻',
      swatch: '#557d6a',
      remap: {
        velvet: { finish: 'linen', color: '#527866', accent: '#759d88' },
        walnut: { finish: 'floor', color: '#a87d50' },
        panel: { finish: 'floor', color: '#8f6841' },
      },
    },
    {
      id: 'navy',
      name: '星空深蓝',
      swatch: '#365070',
      remap: {
        velvet: { finish: 'velvet', color: '#334d6e', accent: '#567599' },
        walnut: { finish: 'walnut', color: '#422c2a' },
        panel: { finish: 'walnut', color: '#332222' },
      },
    },
    {
      id: 'cream',
      name: '暖白亚麻',
      swatch: '#ded2c0',
      remap: {
        velvet: { finish: 'linen', color: '#d6c8b2', accent: '#e7dcc9' },
        walnut: { finish: 'floor', color: '#b68958' },
        panel: { finish: 'floor', color: '#9b7247' },
      },
    },
  ],
  rug: [
    { id: 'default', name: '波斯酒红', swatch: '#8b2436' },
    {
      id: 'indigo',
      name: '靛蓝织毯',
      swatch: '#355170',
      remap: { rug: { finish: 'linen', color: '#365270' } },
    },
    {
      id: 'sage',
      name: '苔绿羊毛',
      swatch: '#527560',
      remap: { rug: { finish: 'linen', color: '#51745f' } },
    },
    {
      id: 'oat',
      name: '燕麦亚麻',
      swatch: '#ccbda5',
      remap: { rug: { finish: 'linen', color: '#cbbba2' } },
    },
  ],
  floorlamp: [
    { id: 'default', name: '酒红绒罩', swatch: '#9b3b3e' },
    {
      id: 'cream',
      name: '暖白亚麻',
      swatch: '#e8dbc6',
      remap: { velvet: { finish: 'linen', color: '#e6d8c3' } },
    },
    {
      id: 'amber',
      name: '琥珀暖棕',
      swatch: '#c97b38',
      remap: { velvet: { finish: 'velvet', color: '#c47635' } },
    },
  ],
  armchair: [
    { id: 'default', name: '酒红天鹅绒', swatch: '#932a45' },
    {
      id: 'emerald',
      name: '墨绿天鹅绒',
      swatch: '#2d6350',
      remap: { velvet: { finish: 'velvet', color: '#2b5e4c', accent: '#44826b' } },
    },
    {
      id: 'camel',
      name: '焦糖皮革',
      swatch: '#ae6a3c',
      remap: { velvet: { finish: 'leather', color: '#a56237', accent: '#c58052' } },
    },
    {
      id: 'ivory',
      name: '奶白亚麻',
      swatch: '#e0d5c3',
      remap: { velvet: { finish: 'linen', color: '#d8cbb7', accent: '#ebe1d0' } },
    },
  ],
  doublebed: [
    { id: 'default', name: '酒红锦缎', swatch: '#a52c48' },
    {
      id: 'slate',
      name: '雾蓝丝绒',
      swatch: '#42607c',
      remap: {
        velvet: { finish: 'velvet', color: '#3f5c78', accent: '#6889a6' },
        walnut: { finish: 'walnut', color: '#453536' },
      },
    },
    {
      id: 'sage',
      name: '苔绿亚麻',
      swatch: '#577a67',
      remap: {
        velvet: { finish: 'linen', color: '#567865', accent: '#80a38e' },
        walnut: { finish: 'floor', color: '#b08454' },
      },
    },
    {
      id: 'champagne',
      name: '香槟奶油',
      swatch: '#dfd2bc',
      remap: {
        velvet: { finish: 'linen', color: '#d8cab3', accent: '#ebe0cc' },
        walnut: { finish: 'floor', color: '#b58858' },
      },
    },
  ],
  desk: [
    { id: 'default', name: '胡桃红木', swatch: '#643027' },
    {
      id: 'oak',
      name: '蜂蜜橡木',
      swatch: '#ba8b55',
      remap: {
        walnut: { finish: 'floor', color: '#b88852' },
        panel: { finish: 'floor', color: '#9c7042' },
        paint: { finish: 'floor', color: '#c79b68' },
      },
    },
    {
      id: 'ebony',
      name: '黑檀烤漆',
      swatch: '#2d282e',
      remap: {
        walnut: { finish: 'walnut', color: '#2b262c' },
        panel: { finish: 'walnut', color: '#221e23' },
        paint: { finish: 'paint', color: '#38333a' },
      },
    },
    {
      id: 'ivory',
      name: '象牙白漆',
      swatch: '#e3dacb',
      remap: {
        walnut: { finish: 'paint', color: '#e0d7c8' },
        panel: { finish: 'paint', color: '#cbc1b0' },
        paint: { finish: 'paint', color: '#ebe3d5' },
      },
    },
  ],
  bookshelf: [
    { id: 'default', name: '胡桃红木', swatch: '#643027' },
    {
      id: 'oak',
      name: '蜂蜜橡木',
      swatch: '#ba8b55',
      remap: {
        walnut: { finish: 'floor', color: '#b78752' },
        panel: { finish: 'floor', color: '#9a6e41' },
      },
    },
    {
      id: 'forest',
      name: '复古墨绿',
      swatch: '#38584b',
      remap: {
        walnut: { finish: 'paint', color: '#365548' },
        panel: { finish: 'paint', color: '#284036' },
      },
    },
    {
      id: 'ivory',
      name: '象牙白漆',
      swatch: '#e4dbcc',
      remap: {
        walnut: { finish: 'paint', color: '#e1d8c9' },
        panel: { finish: 'paint', color: '#ccc3b4' },
      },
    },
  ],
  piano: [
    { id: 'default', name: '经典黑胡桃', swatch: '#38222c' },
    {
      id: 'ivory',
      name: '象牙白漆',
      swatch: '#ece4d8',
      remap: {
        walnut: { finish: 'ceramic', color: '#ebe3d6', accent: '#f3ede2' },
        paint: { finish: 'ceramic', color: '#e2d9ca' },
        velvet: { finish: 'linen', color: '#d5c7b2' },
      },
    },
    {
      id: 'cherry',
      name: '樱桃红木',
      swatch: '#8c3d35',
      remap: {
        walnut: { finish: 'walnut', color: '#7d342c', accent: '#94433a' },
        paint: { finish: 'walnut', color: '#6b2a24' },
      },
    },
    {
      id: 'emerald',
      name: '祖母绿漆',
      swatch: '#2d574b',
      remap: {
        walnut: { finish: 'paint', color: '#295045', accent: '#366557' },
        paint: { finish: 'paint', color: '#1f3e35' },
      },
    },
  ],
  massagechair: [
    { id: 'default', name: '经典酒红', swatch: '#8b2936' },
    {
      id: 'camel',
      name: '焦糖棕皮',
      swatch: '#ad6a3e',
      remap: {
        leather: { finish: 'leather', color: '#a56338', accent: '#c48052' },
        velvet: { finish: 'leather', color: '#b57245' },
      },
    },
    {
      id: 'navy',
      name: '深海蓝皮',
      swatch: '#35506d',
      remap: {
        leather: { finish: 'leather', color: '#334d6a', accent: '#4c6b8c' },
        velvet: { finish: 'leather', color: '#3f5b7a' },
      },
    },
    {
      id: 'ivory',
      name: '奶白皮面',
      swatch: '#e2d8c8',
      remap: {
        leather: { finish: 'leather', color: '#ddd2c1', accent: '#eee6d8' },
        velvet: { finish: 'linen', color: '#e6dccb' },
      },
    },
  ],
  gamingdesk: [
    { id: 'default', name: '暗夜紫霓', swatch: '#7b4ce2' },
    {
      id: 'cyber',
      name: '赛博青蓝',
      swatch: '#2cb5c0',
      remap: {
        paint: { finish: 'paint', color: '#29a9b5', accent: '#53d2dc' },
        leather: { finish: 'leather', color: '#222e3d', accent: '#2e3f52' },
        velvet: { finish: 'velvet', color: '#1d3646', accent: '#2f596b' },
        panel: { finish: 'panel', color: '#1e2733' },
      },
    },
    {
      id: 'crimson',
      name: '烈焰红黑',
      swatch: '#c43444',
      remap: {
        paint: { finish: 'paint', color: '#be3040', accent: '#df5160' },
        leather: { finish: 'leather', color: '#262228', accent: '#352e36' },
        velvet: { finish: 'velvet', color: '#3b212a', accent: '#622c39' },
        panel: { finish: 'panel', color: '#231f24' },
      },
    },
    {
      id: 'glacier',
      name: '冰川纯白',
      swatch: '#e5e9f0',
      remap: {
        paint: { finish: 'paint', color: '#64a2d8', accent: '#8cc0eb' },
        leather: { finish: 'leather', color: '#e2e6ee', accent: '#f1f4f9' },
        velvet: { finish: 'linen', color: '#cfd9e6', accent: '#dfe7f0' },
        panel: { finish: 'ceramic', color: '#e9ecf2' },
      },
    },
  ],
  figurecabinet: [
    { id: 'default', name: '典雅黑框', swatch: '#2c272d' },
    {
      id: 'walnut',
      name: '胡桃原木',
      swatch: '#6a382c',
      remap: {
        walnut: { finish: 'walnut', color: '#653328', accent: '#7c4335' },
        panel: { finish: 'panel', color: '#4d2724' },
      },
    },
    {
      id: 'ivory',
      name: '极简白框',
      swatch: '#e6dfd3',
      remap: {
        walnut: { finish: 'paint', color: '#e4ddd2', accent: '#efe9df' },
        panel: { finish: 'paint', color: '#cfc7bb' },
      },
    },
    {
      id: 'oak',
      name: '暖橡原木',
      swatch: '#ba8b55',
      remap: {
        walnut: { finish: 'floor', color: '#b68652', accent: '#c99c67' },
        panel: { finish: 'floor', color: '#9c7043' },
      },
    },
  ],
  clawmachine: [
    { id: 'default', name: '草莓粉红', swatch: '#d45c76' },
    {
      id: 'mint',
      name: '薄荷奶油',
      swatch: '#5ca894',
      remap: {
        paint: { finish: 'paint', color: '#58a38f', accent: '#7bc2ae' },
        panel: { finish: 'paint', color: '#e2f0ea' },
      },
    },
    {
      id: 'sky',
      name: '晴空浅蓝',
      swatch: '#558cc4',
      remap: {
        paint: { finish: 'paint', color: '#5187bf', accent: '#76a9dc' },
        panel: { finish: 'paint', color: '#e0eaf5' },
      },
    },
    {
      id: 'amber',
      name: '复古金橙',
      swatch: '#cf873c',
      remap: {
        paint: { finish: 'paint', color: '#c98038', accent: '#e09d54' },
        panel: { finish: 'paint', color: '#f2e4ce' },
      },
    },
  ],
  barcounter: [
    { id: 'default', name: '复古胡桃', swatch: '#5e2f26' },
    {
      id: 'emerald',
      name: '翡翠爵士',
      swatch: '#2c594a',
      remap: {
        walnut: { finish: 'paint', color: '#2a5648' },
        panel: { finish: 'paint', color: '#1f4136' },
        stone: { finish: 'stone', color: '#ece5d9' },
      },
    },
    {
      id: 'ebony',
      name: '暗夜黑檀',
      swatch: '#2c272d',
      remap: {
        walnut: { finish: 'walnut', color: '#2b262d' },
        panel: { finish: 'walnut', color: '#1f1b21' },
        stone: { finish: 'stone', color: '#d7dce2' },
      },
    },
    {
      id: 'oak',
      name: '暖橡奶油',
      swatch: '#ba8b55',
      remap: {
        walnut: { finish: 'floor', color: '#b78852' },
        panel: { finish: 'floor', color: '#9c7041' },
        stone: { finish: 'stone', color: '#f0e7d8' },
      },
    },
  ],
  catcondo: [
    { id: 'default', name: '燕麦原木', swatch: '#e6d7c3' },
    {
      id: 'sage',
      name: '苔绿森林',
      swatch: '#658772',
      remap: {
        linen: { finish: 'linen', color: '#61826e', accent: '#7da18b' },
        walnut: { finish: 'walnut', color: '#5c3329' },
      },
    },
    {
      id: 'berry',
      name: '莓果丝绒',
      swatch: '#9e3c52',
      remap: {
        linen: { finish: 'velvet', color: '#97374d', accent: '#b7556b' },
        walnut: { finish: 'walnut', color: '#4c2627' },
      },
    },
    {
      id: 'slate',
      name: '雾蓝绒面',
      swatch: '#547291',
      remap: {
        linen: { finish: 'linen', color: '#506d8c', accent: '#708fae' },
        walnut: { finish: 'floor', color: '#b68959' },
      },
    },
  ],
  plantstand: [
    { id: 'default', name: '胡桃实木', swatch: '#643027' },
    {
      id: 'oak',
      name: '蜂蜜橡木',
      swatch: '#ba8b55',
      remap: {
        walnut: { finish: 'floor', color: '#b88852' },
        panel: { finish: 'floor', color: '#9c7042' },
      },
    },
    {
      id: 'ivory',
      name: '象牙白漆',
      swatch: '#e5dcd0',
      remap: {
        walnut: { finish: 'paint', color: '#e2d9cd' },
        panel: { finish: 'paint', color: '#cfc5b7' },
      },
    },
    {
      id: 'forest',
      name: '复古墨绿',
      swatch: '#38584b',
      remap: {
        walnut: { finish: 'paint', color: '#355447' },
        panel: { finish: 'paint', color: '#274036' },
      },
    },
  ],
  neonlamp: [
    { id: 'default', name: '暗夜紫框', swatch: '#5b4682' },
    {
      id: 'coral',
      name: '落日珊瑚',
      swatch: '#b84d5e',
      remap: {
        paint: { finish: 'paint', color: '#b44859' },
        panel: { finish: 'panel', color: '#2d1e26' },
      },
    },
    {
      id: 'teal',
      name: '赛博青框',
      swatch: '#327a82',
      remap: {
        paint: { finish: 'paint', color: '#2f767e' },
        panel: { finish: 'panel', color: '#1b282d' },
      },
    },
  ],
}

export function furnitureMaterialsFor(kind: BuildingKind): readonly FurnitureMaterialOption[] {
  return FURNITURE_MATERIALS[kind] ?? []
}

export function resolveFurnitureMaterial(kind: BuildingKind, id?: string): FurnitureMaterialOption | undefined {
  const options = furnitureMaterialsFor(kind)
  if (!options.length) return undefined
  return options.find(opt => opt.id === (id ?? DEFAULT_FURNITURE_MATERIAL)) ?? options[0]
}

export function isValidFurnitureMaterial(kind: BuildingKind, id: unknown): id is string {
  return typeof id === 'string' && furnitureMaterialsFor(kind).some(opt => opt.id === id)
}
