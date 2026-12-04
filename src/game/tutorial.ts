export const TUTORIAL_STEPS = [
  {
    target: 'focus', icon: 'focus', title: '先熟悉你的地下室',
    description: '你负责物资和建造，人物会自动走动、交谈和休息。点击地面不会控制人物。',
    items: [
      { icon: 'move', title: '用鼠标', text: '按住左键拖动平移，按住右键拖动旋转视角，滚动滚轮缩放。' },
      { icon: 'compass', title: '用触屏', text: '单指拖动平移，双指缩放、平移或旋转；点右下角旋转按钮可单指拖动旋转。' },
      { icon: 'focus', title: '找不到地下室？', text: '点击高亮的定位按钮，就能回到初始地下室。' },
    ],
    hint: '不用着急，查看场景和阅读指引都不会推进时间。',
  },
  {
    target: 'shop', icon: 'shop', title: '先为寒潮备好物资',
    description: '从底部「商店」购买补给，回响就是你的采购资金。',
    items: [
      { icon: 'stock', title: '先看储备，再采购', text: '准备食物、饮水和燃料；建造需要建材，治疗需要药品。' },
      { icon: 'credits', title: '采购不消耗行动', text: '每次按整包购买，留意余额和剩余仓容。' },
      { icon: 'stock', title: '物资都在这里', text: '点击顶部物资数字或底部「仓库」，查看数量与容量。' },
    ],
    hint: '前 7 天是备灾期，寒潮到来后商店物资会涨价。',
  },
  {
    target: 'build', icon: 'build', title: '把地下室布置成避难所',
    description: '打开「建造」选一件家具。触屏轻点地板试摆，点家具上方的「确认」才扣费建造。鼠标点击室内空格即可放置。',
    items: [
      { icon: 'rotate', title: '调整摆放', text: '拖预览移动家具，拖地板平移镜头。点「旋转」或按 R 转向，壁挂家具自动朝向室内。' },
      { icon: 'move', title: '已有家具也能调整', text: '点击家具查看效果，再选择移动、旋转、回收或开关电源。' },
      { icon: 'plus', title: '需要更多空间？', text: '点击房间旁的「＋」，查看费用并确认扩建；记得为新房间添灯。' },
    ],
    hint: '备灾时记得准备蒸汽发电机，寒潮后可用发电机供电，探索并重启发电厂后可接回电网。',
  },
  {
    target: 'status', icon: 'shelter', title: '留意家的温度和状态',
    description: '顶部状态区显示供电、健康和室温。点击它，可以查看完整的避难所详情。',
    items: [
      { icon: 'temperature', title: '保持温暖', text: '建造暖炉并备足燃料；在建造栏升级墙体保温，避免寒潮中的室温过低。' },
      { icon: 'action', title: '让设备正常工作', text: '留意供电和燃料。缺电的电器不会生产，灯具通电后可照亮房间。' },
      { icon: 'people', title: '为来客留个位置', text: '床位决定可接纳的人数，底部「幸存者」可以查看家中的居民。' },
    ],
    hint: '第 8 天市政断电。暖炉和蒸汽发电消耗燃料，成功探索发电厂 5 次可占领并重启供电。',
  },
  {
    target: 'actions', icon: 'action', title: '安排好每天的行动',
    description: '备灾期点击地面招工标记就能打工赚回响。点击「行动」或顶部行动数字也能选班次、休息或治疗。',
    items: [
      { icon: 'compass', title: '寒潮后外出探索', text: '第 8 天起可探索七个地表区域。自动探索直接结算，手动探索基础时限 2 分钟。备战时每多花 1 行动可延长 1 分钟，请在时限内返回出发点撤离。' },
      { icon: 'build', title: '也要留些时间建造', text: '普通模式下，建造、扩建和升级保温各消耗 1 行动。' },
      { icon: 'move', title: '调整布局可以慢慢来', text: '采购、移动、旋转和回收家具都不消耗行动。' },
    ],
    hint: '每天基础 5 行动，每收留 3 位幸存者增加 1 点，当天即可使用。每天恢复至新上限，未用完的行动不累积。',
  },
  {
    target: 'advance', icon: 'moon', title: '准备好了，再迎接明天',
    description: '点击「结束这一天」，查看预计消耗，再确认进入下一天。只有确认后，时间才会推进。',
    items: [
      { icon: 'stock', title: '结束前检查一下', text: '留意剩余行动、物资、室温和照明；还没准备好就返回继续安排。' },
      { icon: 'snow', title: '用好最初的 7 天', text: '第 8 天寒潮到来。提前储备燃料，准备供暖、保温和发电设备。' },
      { icon: 'journal', title: '你的旅程会被记住', text: '进度会自动保存，发生过的事可以在「日志」回看。' },
    ],
    hint: '先逛逛商店，再安排今天的建造。为自己留一盏灯。',
  },
] as const

export const TUTORIAL_KEY = 'coldwave-tutorial-v1'
export type TutorialProgress = number | null

// Only an actually restored, started save identifies a returning player.
// New cheat games also start immediately, but still need first-play guidance.
// Keep this separate from game saves so restarting does not repeat onboarding.
export function loadTutorialProgress(hasStartedSave: boolean): TutorialProgress {
  try {
    const raw = localStorage.getItem(TUTORIAL_KEY)
    if (raw === 'done') return null
    if (raw !== null && /^\d+$/.test(raw)) {
      const step = Number(raw)
      if (Number.isInteger(step) && step >= 0 && step < TUTORIAL_STEPS.length) return step
    }
  } catch { /* The current session can still show the guide without storage. */ }
  return hasStartedSave ? null : 0
}

export function saveTutorialProgress(progress: TutorialProgress) {
  try { localStorage.setItem(TUTORIAL_KEY, progress === null ? 'done' : String(progress)) }
  catch { /* Keep playing when browser storage is unavailable. */ }
}

const RAID_GUIDE_KEY = 'coldwave-raid-guide-v1'
let raidGuideReadThisSession = false

export function hasReadRaidGuide(): boolean {
  if (raidGuideReadThisSession) return true
  try { return localStorage.getItem(RAID_GUIDE_KEY) === 'done' }
  catch { return false }
}

export function markRaidGuideRead() {
  raidGuideReadThisSession = true
  try { localStorage.setItem(RAID_GUIDE_KEY, 'done') }
  catch { /* The session flag still covers subsequent raids in this tab. */ }
}
