export const RAID_CONTROL_IDS = ['joystick', 'attack', 'dodge', 'aid', 'reload', 'switch', 'search', 'extract', 'revive'] as const

export type RaidControlId = typeof RAID_CONTROL_IDS[number]

/** Control center as a fraction of the control panel: 0 is the left/top edge and 1 the right/bottom edge. */
export interface RaidControlPoint {
  x: number
  y: number
}

export type RaidControlLayout = Partial<Record<RaidControlId, RaidControlPoint>>

export interface RaidLayoutSize {
  width: number
  height: number
}

const STORAGE_KEY = 'coldwave-raid-control-layout'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const round = (value: number) => Math.round(value * 10000) / 10000

function isControlId(value: string): value is RaidControlId {
  return (RAID_CONTROL_IDS as readonly string[]).includes(value)
}

function parsePoint(value: unknown): RaidControlPoint | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const { x, y } = value as { x?: unknown; y?: unknown }
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return
  return { x: round(clamp(x, 0, 1)), y: round(clamp(y, 0, 1)) }
}

export function sanitizeRaidControlLayout(value: unknown): RaidControlLayout {
  const layout: RaidControlLayout = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return layout
  const source = value as Record<string, unknown>
  for (const id of RAID_CONTROL_IDS) {
    const point = parsePoint(source[id])
    if (point) layout[id] = point
  }
  return layout
}

export function loadRaidControlLayout(): RaidControlLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? sanitizeRaidControlLayout(JSON.parse(raw)) : {}
  } catch { return {} }
}

/** Persists the sanitized layout and returns it for the live session. An empty layout clears storage. */
export function saveRaidControlLayout(layout: RaidControlLayout): RaidControlLayout {
  const clean = sanitizeRaidControlLayout(layout)
  try {
    if (Object.keys(clean).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(clean))
    else localStorage.removeItem(STORAGE_KEY)
  } catch { /* Keep the current session's layout when storage is unavailable. */ }
  return clean
}

/** Maps a normalized center to panel pixels, keeping the whole control inside the panel. */
export function placeRaidControl(point: RaidControlPoint, panel: RaidLayoutSize, control: RaidLayoutSize): RaidControlPoint {
  const fit = (center: number, size: number, total: number) => {
    if (!(total > 0)) return 0
    const half = Math.min(Math.max(0, size) / 2, total / 2)
    return clamp(center * total, half, total - half)
  }
  return { x: fit(point.x, control.width, panel.width), y: fit(point.y, control.height, panel.height) }
}

/** Converts a panel pixel position back into a persisted center point. */
export function normalizeRaidControlCenter(x: number, y: number, panel: RaidLayoutSize): RaidControlPoint | undefined {
  if (!(panel.width > 0) || !(panel.height > 0)) return
  return { x: round(clamp(x / panel.width, 0, 1)), y: round(clamp(y / panel.height, 0, 1)) }
}

export { isControlId }
