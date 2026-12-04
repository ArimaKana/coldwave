export const FIREARMS = {
  shotgun: {
    name: '猎枪', description: '12G 泵动式，近距五弹丸散射。', price: 480, color: '#c6b394',
    ammo: 'shotgunAmmo', magSize: 6, reloadTime: 1.25,
    cooldown: .64, range: 10.5, recoil: 1,
    pellets: [
      { offset: -.14, damage: 12 }, { offset: -.07, damage: 16 }, { offset: 0, damage: 24 },
      { offset: .07, damage: 16 }, { offset: .14, damage: 12 },
    ],
  },
  pistol: {
    name: '巡夜手枪', description: '轻快单发，两次射击间隔短。', price: 240, color: '#8bc7c2',
    ammo: 'pistolAmmo', magSize: 10, reloadTime: .85,
    cooldown: .26, range: 9, recoil: .35,
    pellets: [{ offset: 0, damage: 28 }],
  },
  rifle: {
    name: '雪原步枪', description: '远距单发，伤害高，按住可连续开火。', price: 720, color: '#96b8dc',
    ammo: 'rifleAmmo', magSize: 5, reloadTime: 1.15,
    cooldown: .5, range: 16, recoil: .85,
    pellets: [{ offset: 0, damage: 60 }],
  },
} as const

export type FirearmId = keyof typeof FIREARMS
export const FIREARM_IDS = Object.keys(FIREARMS) as FirearmId[]

export const MAX_CARRIED_MAGAZINES = 6

export const AMMO_DEFS = {
  shotgunAmmo: {
    name: '霰弹弹夹', caliber: '12G 鹿弹', firearm: 'shotgun' as FirearmId,
    magSize: FIREARMS.shotgun.magSize, price: 120, color: '#dc8c68',
    description: `12G 鹿弹，猎枪专用。每夹 6 发，单次手动探索最多携带 ${MAX_CARRIED_MAGAZINES} 夹；自动探索遇袭减伤消耗 1 夹。`,
  },
  pistolAmmo: {
    name: '手枪弹夹', caliber: '9mm 轻弹', firearm: 'pistol' as FirearmId,
    magSize: FIREARMS.pistol.magSize, price: 90, color: '#7ec8bd',
    description: `9mm 轻弹，巡夜手枪专用。每夹 10 发，换弹轻快，单次手动探索最多携带 ${MAX_CARRIED_MAGAZINES} 夹；自动探索遇袭减伤消耗 1 夹。`,
  },
  rifleAmmo: {
    name: '步枪弹夹', caliber: '7.62mm 重弹', firearm: 'rifle' as FirearmId,
    magSize: FIREARMS.rifle.magSize, price: 150, color: '#8cb6e0',
    description: `7.62mm 重弹，雪原步枪专用。每夹 5 发，远程穿透力强，单次手动探索最多携带 ${MAX_CARRIED_MAGAZINES} 夹；自动探索遇袭减伤消耗 1 夹。`,
  },
} as const

export type AmmoId = keyof typeof AMMO_DEFS
export const AMMO_IDS = Object.keys(AMMO_DEFS) as AmmoId[]

export function isFirearm(id: string): id is FirearmId {
  return Object.hasOwn(FIREARMS, id)
}

export function isAmmo(id: string): id is AmmoId {
  return Object.hasOwn(AMMO_DEFS, id)
}

export function firearmAmmo(id: FirearmId): AmmoId {
  return FIREARMS[id].ammo
}

export function stockedFirearm(equipment: Record<FirearmId, number>) {
  return FIREARM_IDS.find(id => equipment[id] > 0)
}

export function armedFirearm(equipment: Record<FirearmId | AmmoId, number>) {
  return FIREARM_IDS.find(id => equipment[id] > 0 && equipment[FIREARMS[id].ammo] > 0)
}
