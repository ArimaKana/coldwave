// A tap is valid only if the entire gesture stayed still and used one pointer.
export class PointerGesture {
  private pointers = new Map<number, { x: number; y: number }>()
  private dragged = false
  private pendingTap = false

  get active() { return this.pointers.size > 0 }
  get moved() { return this.dragged }
  tracks(id: number) { return this.pointers.has(id) }

  start(id: number, x: number, y: number) {
    this.pendingTap = false
    if (!this.active) this.dragged = false
    this.pointers.set(id, { x, y })
    if (this.pointers.size > 1) this.dragged = true
  }

  move(id: number, x: number, y: number) {
    const origin = this.pointers.get(id)
    if (origin && Math.hypot(x - origin.x, y - origin.y) > 7) this.dragged = true
  }

  end(id: number, x: number, y: number) {
    this.move(id, x, y)
    const tapped = this.pointers.has(id) && this.pointers.size === 1 && !this.dragged
    this.pointers.delete(id)
    this.pendingTap = tapped
    return tapped
  }

  // Activate on the browser's final click, after pointerup and pointer capture end.
  consumeTap() { const tapped = this.pendingTap; this.pendingTap = false; return tapped }

  cancel(id: number) { this.pendingTap = false; this.dragged = true; this.pointers.delete(id) }
  reset() { this.pendingTap = false; this.dragged = false; this.pointers.clear() }
}
