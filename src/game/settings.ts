export type GraphicsQuality = 'high' | 'low'

export const GRAPHICS_PRESETS = {
  high: { maxPixelRatio: 1.5, shadows: true, tiltShift: true, grassDensity: 128, weatherParticles: 560, snowParticles: 2800, snowForeground: 180, snowVeils: 9 },
  low: { maxPixelRatio: 1, shadows: false, tiltShift: false, grassDensity: 0, weatherParticles: 180, snowParticles: 900, snowForeground: 60, snowVeils: 4 },
} satisfies Record<GraphicsQuality, object>

const QUALITY_KEY = 'coldwave-graphics-quality'
const PHONE_PROMPT_KEY = 'coldwave-phone-quality-prompted'
const RAID_AIM_ASSIST_KEY = 'coldwave-raid-aim-assist'

export function loadGraphicsQuality(): GraphicsQuality {
  try { return localStorage.getItem(QUALITY_KEY) === 'low' ? 'low' : 'high' }
  catch { return 'high' }
}

export function saveGraphicsQuality(quality: GraphicsQuality) {
  try { localStorage.setItem(QUALITY_KEY, quality) }
  catch { /* Keep the current session's setting when storage is unavailable. */ }
}

export function loadRaidAimAssist(): boolean {
  try { return localStorage.getItem(RAID_AIM_ASSIST_KEY) !== 'off' }
  catch { return true }
}

export function saveRaidAimAssist(enabled: boolean) {
  try { localStorage.setItem(RAID_AIM_ASSIST_KEY, enabled ? 'on' : 'off') }
  catch { /* Use the current selection when storage is unavailable. */ }
}

export function shouldCheckPhoneQuality(quality: GraphicsQuality): boolean {
  if (quality === 'low') return false
  try { return localStorage.getItem(PHONE_PROMPT_KEY) === null }
  catch { return true }
}

function rememberPhonePromptLocally(): boolean {
  try { localStorage.setItem(PHONE_PROMPT_KEY, '1'); return true }
  catch { return false }
}

// Each tab tries to insert the same key. Only the first committed insert may show the prompt.
async function addPhonePromptRecord(): Promise<boolean> {
  const open = indexedDB.open('coldwave-preferences', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('prompts')
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const timer = setTimeout(() => {
      open.onsuccess = () => open.result.close()
      reject(new Error('读取本机画质设置超时。'))
    }, 1500)
    open.onerror = () => { clearTimeout(timer); reject(open.error) }
    open.onsuccess = () => { clearTimeout(timer); resolve(open.result) }
  })
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const transaction = db.transaction('prompts', 'readwrite')
      transaction.objectStore('prompts').add(true, PHONE_PROMPT_KEY)
      transaction.oncomplete = () => resolve(true)
      transaction.onabort = () => {
        if (transaction.error?.name === 'ConstraintError') resolve(false)
        else reject(transaction.error)
      }
    })
  } finally { db.close() }
}

export async function claimPhoneQualityPrompt(): Promise<boolean> {
  if (!shouldCheckPhoneQuality(loadGraphicsQuality())) return false
  try {
    const first = await addPhonePromptRecord()
    rememberPhonePromptLocally()
    return first
  } catch {
    // Some embedded browsers only allow local storage.
    return shouldCheckPhoneQuality(loadGraphicsQuality()) && rememberPhonePromptLocally()
  }
}
