import { OrthoView } from './view'
import { describe, expect, it } from 'vitest'
import { Billboard, Vector2 } from './model'
import { hitExpansionMarker } from './expansionHit'

describe('expansion marker touch targets', () => {
  const camera = new OrthoView(-10, 10, 10, -10, .1, 100)
  camera.position.set(0, 0, 20)
  camera.updateProjectionMatrix()
  const marker = new Billboard()
  marker.userData.expansionRoom = { x: -1, z: 0 }

  it.each([1, 3])('accepts a near-edge tap at zoom %s without depending on sprite size', zoom => {
    camera.zoom = zoom
    camera.updateProjectionMatrix()
    marker.scale.fill(.1)
    expect(hitExpansionMarker([marker], camera, new Vector2(20 / 200, 0), 400, 800)).toEqual({ x: -1, z: 0 })
    expect(hitExpansionMarker([marker], camera, new Vector2(24 / 200, 0), 400, 800)).toBeUndefined()
  })

  it('ignores hidden and offscreen controls', () => {
    const hidden = marker.clone()
    hidden.visible = false
    const offscreen = marker.clone()
    offscreen.position.set(100, 0, 0)
    expect(hitExpansionMarker([hidden, offscreen], camera, new Vector2(), 400, 800)).toBeUndefined()
  })

  it('chooses the nearest control when touch areas overlap', () => {
    const nearby = marker.clone()
    nearby.position.set(.1, 0, 0)
    nearby.userData.expansionRoom = { x: 0, z: -1 }
    expect(hitExpansionMarker([nearby, marker], camera, new Vector2(), 400, 800)).toEqual({ x: -1, z: 0 })
  })
})
