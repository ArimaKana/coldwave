import type { Position } from '../game/types'
import { PointerGesture } from './pointerGesture'

export type PlacementPhase = 'none' | 'review' | 'armed' | 'dragging'

/** Owns only the pending placement. The game engine receives a tile on confirmation. */
export class TouchPlacement {
  tile: Position | null = null
  phase: PlacementPhase = 'none'
  private gesture = new PointerGesture()
  private first: { id: number; floor: Position | null; inside: boolean; hit: boolean; origin: Position | null } | null = null
  private multiple = false

  tracks(id: number) { return this.gesture.tracks(id) }
  get active() { return this.gesture.active }

  start(id: number, x: number, y: number, floor: Position | null, inside: boolean, hit: boolean) {
    if (!this.active) {
      this.first = { id, floor, inside, hit, origin: this.tile }
      this.multiple = false
    } else this.multiple = true
    this.gesture.start(id, x, y)
  }

  /** True when the camera should leave this movement to the placement interaction. */
  move(id: number, x: number, y: number, floor: Position | null) {
    this.gesture.move(id, x, y)
    if (this.phase !== 'dragging' && this.multiple) return false
    if (!this.gesture.moved) return true
    const first = this.first
    if (!first || first.id !== id) return this.phase === 'dragging'
    if (!first.origin || !first.floor) return false
    if (!first.hit && this.phase !== 'armed' && this.phase !== 'dragging') return false
    this.phase = 'dragging'
    if (floor) {
      const next = { x: first.origin.x + Math.round(floor.x - first.floor.x), z: first.origin.z + Math.round(floor.z - first.floor.z) }
      if (next.x !== this.tile?.x || next.z !== this.tile?.z) this.tile = next
    }
    return true
  }

  end(id: number, x: number, y: number, floor: Position | null, inside: boolean) {
    this.move(id, x, y, floor)
    const tap = this.gesture.end(id, x, y)
    const first = this.first
    if (first?.id === id) {
      if (tap && (first.hit || (first.inside && inside && floor))) {
        if (!first.hit && floor) this.tile = { x: Math.floor(floor.x), z: Math.floor(floor.z) }
        this.phase = 'review'
      }
      this.first = null
    }
    if (!this.active && this.phase === 'dragging') this.phase = 'review'
  }

  arm() { if (this.phase === 'review') this.phase = 'armed' }
  interrupt() {
    this.gesture.reset()
    this.first = null
    this.multiple = false
    this.phase = this.tile ? 'review' : 'none'
  }
  clear() { this.tile = null; this.interrupt() }
}
