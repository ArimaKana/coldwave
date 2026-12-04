export interface ScreenRect { left: number; top: number; right: number; bottom: number }

function overlap(a: ScreenRect, b: ScreenRect) {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
}

/** Keep controls beside their furniture, inside the usable viewport and clear of HUD buttons. */
export function positionFurnitureActions(anchor: ScreenRect, size: { width: number; height: number }, viewport: ScreenRect, obstacles: ScreenRect[] = []) {
  if (!overlap(anchor, viewport)) return null
  const { width, height } = size
  const x = (anchor.left + anchor.right - width) / 2
  const y = (anchor.top + anchor.bottom - height) / 2
  const candidates = [
    { left: x, top: anchor.top - height - 10 },
    { left: x, top: anchor.bottom + 10 },
    { left: anchor.right + 10, top: y },
    { left: anchor.left - width - 10, top: y },
  ]
  return candidates.map((candidate, priority) => {
    const left = Math.max(viewport.left, Math.min(candidate.left, viewport.right - width))
    const top = Math.max(viewport.top, Math.min(candidate.top, viewport.bottom - height))
    const rect = { left, top, right: left + width, bottom: top + height }
    const score = overlap(rect, anchor) * 2 + obstacles.reduce((sum, obstacle) => sum + overlap(rect, obstacle), 0) * 4
      + Math.abs(left - candidate.left) + Math.abs(top - candidate.top) + priority
    return { left, top, score }
  }).sort((a, b) => a.score - b.score)[0]!
}
