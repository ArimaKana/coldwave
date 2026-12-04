import { afterEach, describe, expect, it } from 'vitest'
import { disposeGeometryTemplates, roundedBoxGeometry } from './geometry'

afterEach(disposeGeometryTemplates)

describe('owned copies of cached bevel geometry', () => {
  it('keeps model transforms and disposal from corrupting later instances', () => {
    const first = roundedBoxGeometry(2, 1, .5, 2, .08)
    const original = first.attributes.position!.array.slice()
    first.translate(10, 0, 0)
    const next = roundedBoxGeometry(2, 1, .5, 2, .08)
    expect(next.attributes.position!.array).toEqual(original)
    expect(next.attributes.position!.array).not.toBe(first.attributes.position!.array)
    next.computeBoundingBox()
    expect(next.boundingBox!.min.x).toBeCloseTo(-1)
    expect(next.boundingBox!.max.x).toBeCloseTo(1)
  })
})
