import type { Profession } from './types'

const ROLE_LINES: Record<Profession | 'player', string[]> = {
  player: [
    '这一次，我想多留几盏灯给门外的人。',
    '上次我没来得及准备。这次还有机会。',
    '先看看还有什么能补上。',
    '每天多做一点，心里就踏实一点。',
  ],
  engineer: [
    '有异响就告诉我，别等机器彻底停了。',
    '零件用坏了先留着，说不定还能拆出有用的。',
  ],
  doctor: [
    '手指发麻就来找我，别硬撑。',
    '这几天忙归忙，睡觉的时间还是得留出来。',
  ],
  farmer: [
    '种子得分开收，一批没发芽，还有下一批。',
    '等第一茬菜长出来，咱们就煮一锅汤。',
  ],
  scout: [
    '出门前先看看天，回来的路也得记牢。',
    '我在想，下次出门能不能绕条近一点的路。',
  ],
}

const BEFORE_WINTER = [
  '趁外头还能走，多备一点总没错。',
  '今晚想再看看天，以后还能不能看见星星呢？',
  '日子过得真快。我得再检查一遍清单。',
]

const DURING_WINTER = [
  '听，外面的风好像小了一点。',
  '外面再冷，回来能说上几句话就好。',
  '老实说，我现在有点想念下雨的声音。',
]

export function pickResidentLine(role: Profession | 'player', winter: boolean, previous?: string) {
  const lines = [...ROLE_LINES[role], ...(winter ? DURING_WINTER : BEFORE_WINTER)].filter(line => line !== previous)
  return lines[Math.floor(Math.random() * lines.length)]!
}
