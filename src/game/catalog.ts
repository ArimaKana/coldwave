import type { BuildingDefinition, EquipmentDefinition, ExpeditionItem, InventoryItem, ResourceDefinition, Profession } from './types'
import { MAX_HEATING_SAVING_RATIO, PROFESSION_RULES } from './professions'
import { AMMO_DEFS, AMMO_IDS, FIREARMS, FIREARM_IDS } from './firearms'

export const GRID_WIDTH = 8
export const GRID_DEPTH = 8
export const MAX_BASEMENT_FLOORS = 3
export const WORLD_COLUMNS = 9
export const WORLD_ROWS = 9
export const WORLD_ROOM_CAPACITY = WORLD_COLUMNS * WORLD_ROWS
// The starter cabin keeps its saved coordinates at the centre of the board.
export const WORLD_MIN_X = -Math.floor(WORLD_COLUMNS / 2)
export const WORLD_MAX_X = WORLD_MIN_X + WORLD_COLUMNS - 1
export const WORLD_MIN_Z = -Math.floor(WORLD_ROWS / 2)
export const WORLD_MAX_Z = WORLD_MIN_Z + WORLD_ROWS - 1
// Keep an established home's quality stable when new collections are added.
// Players can reach full comfort with different combinations of furnishings.
export const COMFORT_TARGET = 65
export const DIRECTIONS = [
  { id: 'north' as const, name: '北侧', letter: 'N' },
  { id: 'east' as const, name: '东侧', letter: 'E' },
  { id: 'south' as const, name: '南侧', letter: 'S' },
  { id: 'west' as const, name: '西侧', letter: 'W' },
]
export const RESOURCE_DEFS: ResourceDefinition[] = [
  { id: 'food', name: '食材', unit: '份', pack: 20, price: 100, description: '长保质期罐头与压缩饼干。', icon: 'food', color: '#b8c789' },
  { id: 'water', name: '水', unit: '升', pack: 30, price: 80, description: '灾后每人每天需要 3 升。', icon: 'water', color: '#8db7c5' },
  { id: 'fuel', name: '燃料', unit: '份', pack: 20, price: 140, description: '用于暖炉供暖与蒸汽发电机发电。', icon: 'fuel', color: '#dfac7b' },
  { id: 'materials', name: '材料', unit: '份', pack: 20, price: 120, description: '房屋加固与设施建造的基础。', icon: 'materials', color: '#bdab91' },
  { id: 'medicine', name: '药品', unit: '份', pack: 5, price: 100, description: '每次治疗消耗 1 份，恢复 22 健康。', icon: 'medicine', color: '#b4a6c2' },
]

export function emptyEquipment(): Record<ExpeditionItem, number> {
  return { shotgun: 0, pistol: 0, rifle: 0, axe: 0, drone: 0, wheelbot: 0, shotgunAmmo: 0, pistolAmmo: 0, rifleAmmo: 0, firstAid: 0, bodyArmor: 0, defibrillator: 0 }
}

export const FIRE_AXE = {
  id: 'axe', name: '消防斧', unit: '把', pack: 1, limit: 1, price: 160,
  description: '近战挥砍，可扫中身前多个目标。', icon: 'axe', color: '#c98266',
} satisfies EquipmentDefinition

export const RECON_DRONE = {
  id: 'drone', name: '侦察无人机', unit: '架', pack: 1, limit: 1, price: 680,
  description: '手动探索随行高空侦察，无视掩体开拓战争迷雾，并提供轻型电弧火力支援。', icon: 'drone', color: '#7cd8ee',
} satisfies EquipmentDefinition

export const WHEEL_BOT = {
  id: 'wheelbot', name: '轮足机器人', unit: '台', pack: 1, limit: 1, price: 860,
  description: '手动探索随行全地形武装机器人，自动以双联机枪提供火力支援并扩展前沿视野；护甲耗尽即报废，需重新购买。', icon: 'wheelbot', color: '#e6b26b',
} satisfies EquipmentDefinition

export const BODY_ARMOR = {
  id: 'bodyArmor', name: '防弹衣', unit: '件', pack: 1, limit: 1, price: 300,
  description: '穿戴后减免 30% 的战斗伤害，自动探索时会自动穿戴。', icon: 'shield', color: '#8eaaa7',
} satisfies EquipmentDefinition

export const DEFIBRILLATOR = {
  id: 'defibrillator', name: '除颤仪', unit: '台', pack: 1, price: 240,
  description: '手动探索可携带 1 台。靠近倒地伙伴长按使用，消耗后恢复伙伴一半生命。', icon: 'defibrillator', color: '#e3a39b',
} satisfies EquipmentDefinition

export const EQUIPMENT_DEFS: EquipmentDefinition[] = [
  ...FIREARM_IDS.map(id => {
    const { name, description, price, color } = FIREARMS[id]
    return { id, name, description, price, color, unit: '把', pack: 1, limit: 1, icon: id }
  }),
  FIRE_AXE,
  RECON_DRONE,
  WHEEL_BOT,
  BODY_ARMOR,
  DEFIBRILLATOR,
  ...AMMO_IDS.map(id => {
    const { name, description, price, color } = AMMO_DEFS[id]
    return { id, name, description, price, color, unit: '夹', pack: 1, icon: id }
  }),
  { id: 'firstAid', name: '急救包', unit: '包', pack: 3, price: 150, description: '自动探索遇袭时减伤；手动探索可主动使用，恢复 38 健康。', icon: 'firstAid', color: '#b3c6b0' },
]

export function inventoryItemDefinition(id: InventoryItem) {
  return RESOURCE_DEFS.find(item => item.id === id) ?? EQUIPMENT_DEFS.find(item => item.id === id)
}

export const FLOOR_HEATING = {
  id: 'floorHeating', name: '全屋地暖', price: 1200, materials: 40, unlockAfterDays: 40, temperature: 22,
  description: '一次铺设覆盖整个避难所，包括后续扩建的房间。', effect: '全屋恒温 22°C',
} as const

export const BUILDINGS: BuildingDefinition[] = [
  { id: 'stove', name: '铸铁暖炉', description: '扩展热量覆盖，在极寒中守住室温。', effect: '供暖 +9°C · 燃料消耗不叠加', price: 220, materials: 8, width: 1, depth: 1, icon: 'fuel' },
  { id: 'heater', name: '电暖气', description: '静音油汀电暖气，不消耗燃料，通电即可持续制热。', effect: '240W · 供暖 +10°C · 仅耗电不耗燃料', price: 280, materials: 8, width: 1, depth: 1, icon: 'temperature', watts: 240, heat: 10 },
  { id: 'aircon', name: '立式空调', description: '大功率立式冷暖空调，不消耗燃料，强力提升全屋室温。', effect: '420W · 供暖 +18°C · 仅耗电不耗燃料', price: 520, materials: 14, width: 1, depth: 1, icon: 'temperature', watts: 420, heat: 18 },
  { id: 'bunk', name: '双层床', description: '给敲门的人，一个可以留下的理由。', effect: '居住容量 +2 人', price: 150, materials: 6, width: 2, depth: 2, icon: 'bed' },
  { id: 'locker', name: '物资储藏架', description: '提前为漫长的冬天留出空间。', effect: '仓储容量 +100', price: 120, materials: 4, width: 2, depth: 1, icon: 'stock' },
  { id: 'purifier', name: '融雪净水器', description: '融化积雪，过滤火山灰与杂质。', effect: '220W · 灾后每天 +8 饮水', price: 260, materials: 8, width: 1, depth: 1, icon: 'water', watts: 220 },
  { id: 'growbed', name: '室内种植箱', description: '人造光下的一点绿色，需要室温 ≥0°C。', effect: '360W · 灾后每天 +5 食物', price: 300, materials: 10, width: 2, depth: 2, icon: 'leaf', watts: 360 },
  { id: 'generator', name: '蒸汽发电机', description: '燃料加热锅炉推动发电，优先供应就近电器；多台可共同承担负载。', effect: '600W · 运行每天耗 3 燃料', price: 340, materials: 12, width: 2, depth: 1, icon: 'action' },
  { id: 'floorlamp', name: '绒罩落地灯', description: '酒红绒罩与黄铜灯杆，温暖一个房间。', effect: '60W · 房间照明', price: 100, materials: 4, width: 1, depth: 1, icon: 'sun', category: 'lighting', watts: 60, light: true },
  { id: 'walllamp', name: '黄铜壁灯', description: '安装在房间边缘，不占用地面通道。', effect: '25W · 房间照明 · 沿墙放置', price: 80, materials: 2, width: 1, depth: 1, icon: 'sun', category: 'lighting', layer: 'wall', watts: 25, light: true },
  { id: 'neonlamp', name: '霓虹氛围灯', description: '复古弯月与星光灯管，给地下室墙面添一抹赛博暖意。', effect: '35W · 房间照明 · 舒适 +4 · 沿墙放置', price: 240, materials: 4, width: 1, depth: 1, icon: 'sun', category: 'lighting', layer: 'wall', comfort: 4, watts: 35, light: true },
  { id: 'chandelier', name: '水晶吊灯', description: '六盏烛形灯与切面水晶，让晚餐有了仪式感。', effect: '150W · 房间照明 · 舒适 +6', price: 900, materials: 16, width: 2, depth: 2, icon: 'sun', category: 'lighting', layer: 'ceiling', comfort: 6, watts: 150, light: true, unlockAfterDays: 24 },
  { id: 'kitchen', name: '石台橱柜', description: '石材台面、铜质水龙头和红漆柜门。', effect: '舒适 +2', price: 240, materials: 8, width: 2, depth: 1, icon: 'shelter', category: 'living', comfort: 2 },
  { id: 'sofa', name: '酒红皮沙发', description: '缝线皮革、柔软靠垫和一条暖毯。', effect: '舒适 +4', price: 320, materials: 8, width: 1, depth: 2, icon: 'bed', category: 'living', comfort: 4 },
  { id: 'table', name: '胡桃木茶几', description: '桌上留着书和一杯热茶。', effect: '舒适 +2', price: 160, materials: 6, width: 2, depth: 2, icon: 'shelter', category: 'living', comfort: 2 },
  { id: 'rug', name: '波斯红毯', description: '细密织纹与流苏，可铺在家具下方。', effect: '舒适 +3 · 不阻挡通行', price: 220, materials: 4, width: 4, depth: 4, icon: 'shelter', category: 'living', layer: 'floor', comfort: 3 },
  { id: 'radio', name: '复古收音机', description: '红木矮柜上的老收音机，带来远方的声音。', effect: '40W · 舒适 +3', price: 180, materials: 4, width: 1, depth: 1, icon: 'radio', category: 'living', comfort: 3, watts: 40 },
  { id: 'armchair', name: '天鹅绒扶手椅', description: '深红绒面、滚边与黄铜椅脚。', effect: '舒适 +3', price: 360, materials: 6, width: 1, depth: 1, icon: 'bed', category: 'living', comfort: 3 },
  { id: 'bookshelf', name: '藏书柜', description: '用故事填满长夜，玻璃门后藏着整套书。', effect: '舒适 +5', price: 560, materials: 12, width: 2, depth: 1, icon: 'journal', category: 'living', comfort: 5 },
  { id: 'desk', name: '红木写字台', description: '皮革桌垫、抽屉与一封未写完的信。', effect: '舒适 +4', price: 480, materials: 10, width: 2, depth: 1, icon: 'journal', category: 'living', comfort: 4 },
  { id: 'catcondo', name: '豪华猫爬架', description: '剑麻抓柱、绒布小窝与蜷在顶层打盹的橘猫。', effect: '舒适 +5 · 无需供电', price: 340, materials: 8, width: 1, depth: 1, icon: 'shelter', category: 'living', comfort: 5 },
  { id: 'plantstand', name: '阶梯绿植架', description: '三层花架摆满龟背竹、垂藤与小盆多肉，留住室内生机。', effect: '舒适 +4 · 无需供电', price: 260, materials: 6, width: 1, depth: 1, icon: 'leaf', category: 'living', comfort: 4 },
  { id: 'doublebed', name: '锦缎大床', description: '软包床头与厚厚的锦缎被，留住安稳睡眠。', effect: '床位 +2 · 舒适 +6', price: 850, materials: 16, width: 2, depth: 2, icon: 'bed', category: 'collection', comfort: 6, unlockAfterDays: 10 },
  { id: 'figurecabinet', name: '手办展示柜', description: '三层玻璃展柜配柔光灯带，珍藏着机甲、角色与飞船模型。', effect: '45W · 舒适 +8', price: 960, materials: 16, width: 2, depth: 1, icon: 'gift', category: 'collection', comfort: 8, watts: 45, unlockAfterDays: 10 },
  { id: 'piano', name: '立式钢琴', description: '即使世界冰封，音乐仍然值得保存。', effect: '舒适 +10', price: 1600, materials: 24, width: 2, depth: 2, icon: 'radio', category: 'entertainment', comfort: 10, unlockAfterDays: 22 },
  { id: 'aquarium', name: '恒温水族箱', description: '玻璃后的水草与游鱼，重现一个小小的春天。', effect: '300W · 舒适 +8', price: 1200, materials: 18, width: 2, depth: 1, icon: 'water', category: 'collection', comfort: 8, watts: 300, unlockAfterDays: 16 },
  { id: 'barcounter', name: '精酿吧台', description: '背光酒架、吊挂高脚杯与黄铜雪克壶，为长夜倒上一杯暖意。', effect: '90W · 舒适 +8', price: 1160, materials: 18, width: 2, depth: 1, icon: 'shelter', category: 'collection', comfort: 8, watts: 90, unlockAfterDays: 16 },
  { id: 'recordplayer', name: '唱片音响柜', description: '黄铜唱臂、黑胶唱片与木质音箱。', effect: '120W · 舒适 +7', price: 980, materials: 14, width: 2, depth: 1, icon: 'radio', category: 'entertainment', comfort: 7, watts: 120, unlockAfterDays: 12 },
  { id: 'painting', name: '雪山装饰画', description: '铜框与浮雕山景，适合挂在一面安静的墙上。', effect: '舒适 +2 · 沿墙放置', price: 300, materials: 4, width: 1, depth: 1, icon: 'journal', category: 'collection', layer: 'wall', comfort: 2 },
  { id: 'chess', name: '棋盘游戏桌', description: '木棋盘和两张小凳，约好下一局再分胜负。', effect: '舒适 +4 · 无需供电', price: 260, materials: 6, width: 2, depth: 2, icon: 'people', category: 'entertainment', comfort: 4, unlockAfterDays: 3 },
  { id: 'guitar', name: '原声吉他角', description: '一把木吉他、一份旧曲谱，风声里也能有旋律。', effect: '舒适 +5 · 无需供电', price: 380, materials: 8, width: 1, depth: 1, icon: 'radio', category: 'entertainment', comfort: 5, unlockAfterDays: 5 },
  { id: 'television', name: '复古电视柜', description: '播放保存下来的老电影，沙发上又有了共同的话题。', effect: '160W · 舒适 +7', price: 680, materials: 14, width: 2, depth: 1, icon: 'radio', category: 'entertainment', comfort: 7, watts: 160, unlockAfterDays: 7 },
  { id: 'coffee', name: '咖啡吧台', description: '磨豆机、铜质咖啡机与小瓷杯，把早晨过得从容一点。', effect: '350W · 舒适 +6', price: 760, materials: 12, width: 2, depth: 1, icon: 'shelter', category: 'collection', comfort: 6, watts: 350, unlockAfterDays: 12 },
  { id: 'clawmachine', name: '抓娃娃机', description: '玻璃柜里堆满软乎乎的玩偶，谁能一爪夹中压轴大奖？', effect: '140W · 舒适 +7', price: 880, materials: 14, width: 1, depth: 1, icon: 'gift', category: 'entertainment', comfort: 7, watts: 140, unlockAfterDays: 12 },
  { id: 'arcade', name: '街机游戏柜', description: '像素飞船与红色摇杆，让大家轮流挑战最高分。', effect: '180W · 舒适 +8', price: 1100, materials: 18, width: 1, depth: 1, icon: 'action', category: 'entertainment', comfort: 8, watts: 180, unlockAfterDays: 14 },
  { id: 'gamingdesk', name: '电竞桌', description: '双联屏、侧透主机与人体工学电竞椅，在寒夜里也能组队开黑。', effect: '320W · 舒适 +9', price: 1280, materials: 20, width: 2, depth: 2, icon: 'action', category: 'entertainment', comfort: 9, watts: 320, unlockAfterDays: 14 },
  { id: 'billiards', name: '红木台球桌', description: '绒面球台、铜边球袋与整齐的球杆，给漫长冬夜一场比赛。', effect: '舒适 +9 · 无需供电', price: 1450, materials: 24, width: 3, depth: 2, icon: 'people', category: 'entertainment', comfort: 9, unlockAfterDays: 18 },
  { id: 'treadmill', name: '健身跑步机', description: '不用踏进暴雪，也能在室内保持运动的习惯。', effect: '450W · 舒适 +7', price: 1300, materials: 22, width: 1, depth: 2, icon: 'health', category: 'entertainment', comfort: 7, watts: 450, unlockAfterDays: 20 },
  { id: 'massagechair', name: '电动按摩椅', description: '厚实软包、可伸展脚托，给疲惫的身体一个温柔角落。', effect: '240W · 舒适 +8', price: 1600, materials: 26, width: 1, depth: 2, icon: 'bed', category: 'collection', comfort: 8, watts: 240, unlockAfterDays: 26 },
  { id: 'cinema', name: '家庭影院', description: '投影幕布、双人观影座与投影机，把一整面墙留给故事。', effect: '420W · 舒适 +12', price: 2200, materials: 32, width: 3, depth: 2, icon: 'radio', category: 'entertainment', comfort: 12, watts: 420, unlockAfterDays: 28 },
  { id: 'catbed', name: '恒温猫窝', description: '厚实软绒猫窝配陶瓷食水碗与逗猫毛球，让猫咪在寒夜里安心打盹。', effect: '猫生存设施 · 舒适 +4 · 无需供电', price: 260, materials: 6, width: 1, depth: 1, icon: 'paw', category: 'pets', comfort: 4 },
  { id: 'doghouse', name: '暖绒狗窝', description: '实木尖顶室内犬舍，铺着保暖绒垫并配有双食盆与磨牙骨。', effect: '狗生存设施 · 舒适 +4 · 无需供电', price: 280, materials: 8, width: 1, depth: 1, icon: 'paw', category: 'pets', comfort: 4 },
  { id: 'pandaperch', name: '竹林栖木架', description: '双层原木攀爬架配鲜竹叶吊床与苹果果盘，是小熊猫最爱的栖息角落。', effect: '小熊猫生存设施 · 舒适 +6 · 无需供电', price: 420, materials: 10, width: 2, depth: 1, icon: 'leaf', category: 'pets', comfort: 6 },
  { id: 'snaketerrarium', name: '爬虫恒温温室', description: '玻璃保温生态箱配晒背暖灯、栖木枝与躲避石洞，为蛇类维持稳定温度。', effect: '45W · 蛇生存温室 · 舒适 +5', price: 360, materials: 10, width: 1, depth: 1, icon: 'temperature', category: 'pets', comfort: 5, watts: 45 },
  { id: 'geckoterrarium', name: '雨林壁虎温室', description: '立式玻璃微气候温室，内置喷雾绿植、树皮攀岩壁与暖光顶灯。', effect: '40W · 壁虎生存温室 · 舒适 +5', price: 340, materials: 9, width: 1, depth: 1, icon: 'leaf', category: 'pets', comfort: 5, watts: 40 },
  { id: 'hedgehoghabitat', name: '刺猬恒温温室', description: '全景保温小兽箱，含静音跑轮、陶瓷暖窝与厚绒垫料，防止刺猬低温冬眠。', effect: '45W · 刺猬生存温室 · 舒适 +5', price: 340, materials: 9, width: 1, depth: 1, icon: 'temperature', category: 'pets', comfort: 5, watts: 45 },
  { id: 'hamsterhabitat', name: '生态仓鼠温室', description: '透明保温生态笼，配有跑轮、彩色管道、原木小屋与自动饮水壶。', effect: '40W · 仓鼠生存温室 · 舒适 +5', price: 300, materials: 8, width: 1, depth: 1, icon: 'paw', category: 'pets', comfort: 5, watts: 40 },
  { id: 'spa', name: '恒温按摩浴缸', description: '温热的水、细密气泡和叠好的毛巾，是熬过一个月的奖励。', effect: '600W · 舒适 +12', price: 2600, materials: 36, width: 2, depth: 2, icon: 'water', category: 'collection', comfort: 12, watts: 600, unlockAfterDays: 30 },
]

export const FURNITURE_CATEGORIES = [
  { id: 'survival', name: '生存设施' }, { id: 'lighting', name: '灯具' },
  { id: 'living', name: '生活家具' }, { id: 'pets', name: '宠物设施' }, { id: 'entertainment', name: '娱乐休闲' }, { id: 'collection', name: '品质收藏' },
] as const

// These used to be baked into the cabin mesh. They now share the same ownership,
// placement and recycling rules as furniture bought from the catalogue.
export const STARTER_FURNITURE = [
  { kind: 'kitchen', x: 1, z: 0 }, { kind: 'sofa', x: 0, z: 5 },
  { kind: 'table', x: 3, z: 3 }, { kind: 'rug', x: 2, z: 2 },
  { kind: 'floorlamp', x: 0, z: 2 }, { kind: 'radio', x: 5, z: 2 },
  { kind: 'walllamp', x: 1, z: 0 }, { kind: 'walllamp', x: 0, z: 6 },
  { kind: 'painting', x: 6, z: 0 }, { kind: 'painting', x: 0, z: 1 },
] satisfies { kind: BuildingDefinition['id']; x: number; z: number }[]

export function starterFurniture() {
  return STARTER_FURNITURE.map((b, i) => ({ ...b, uid: `furnished-${i}`, rotated: false }))
}

export const PROFESSIONS: Record<Profession, { name: string; effect: string; icon: string }> = {
  engineer: {
    name: '工程师', icon: 'build',
    effect: `每人每天节省 ${PROFESSION_RULES.engineer.perPerson} 供暖燃料，合计最多节省基础供暖消耗的 ${MAX_HEATING_SAVING_RATIO * 100}%`,
  },
  doctor: {
    name: '医生', icon: 'medicine',
    effect: `食物、饮水充足且室温 ≥8°C 时，每人每天额外恢复 ${PROFESSION_RULES.doctor.perPerson} 健康，合计最多 +${PROFESSION_RULES.doctor.maxBonus}`,
  },
  farmer: {
    name: '种植师', icon: 'leaf',
    effect: `种植箱通电且室温 ≥0°C 时，每人每天食物总产量 +${PROFESSION_RULES.farmer.perPerson}，不设人数上限`,
  },
  scout: {
    name: '搜寻者', icon: 'compass',
    effect: `每人每次搜寻额外获得 ${PROFESSION_RULES.scout.perPerson} 份物资，不设人数上限`,
  },
}
