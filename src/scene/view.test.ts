import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGame } from '../game/engine'
import { plotVisibility } from '../game/layout'
import { outerWallVisible } from './cabin'
import { isCutawayPlot } from './landscape'
import { wallMountSide } from './placementPreview'
import { Vector3 } from './model'
import { OrthoView, PanControls } from './view'

function createCanvasStub(width = 800, height = 600) {
  const target = new EventTarget()
  return Object.assign(target, {
    style: { touchAction: '' },
    clientWidth: width,
    clientHeight: height,
    setPointerCapture: vi.fn(),
  }) as unknown as HTMLCanvasElement
}

function pointerEvent(type: string, init: Partial<PointerEvent> = {}) {
  return Object.assign(new Event(type), {
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    clientX: 0,
    clientY: 0,
    altKey: false,
    shiftKey: false,
    ...init,
  }) as unknown as PointerEvent
}

function createControls() {
  const camera = new OrthoView(-30, 30, 24, -24, .1, 260)
  camera.position.set(46, Math.sqrt(46 * 46 * 2), 46)
  camera.lookAt(new Vector3(0, 0, 0))
  const canvas = createCanvasStub()
  const controls = new PanControls(camera, canvas)
  controls.enableDamping = false
  controls.update()
  return { camera, canvas, controls }
}

describe('camera drag rotation and dynamic cutaway', () => {
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('orbits horizontally on right-click drag while keeping elevation fixed', () => {
    const { camera, canvas, controls } = createControls()
    const radiusBefore = Vector3.distance(camera.position, controls.target)
    const yBefore = camera.position.y
    const yawBefore = Math.atan2(camera.position.x, camera.position.z)

    canvas.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, button: 2, clientX: 400, clientY: 300 }))
    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, button: -1, clientX: 520, clientY: 340 }))
    controls.update()

    expect(controls.target.x).toBeCloseTo(0)
    expect(controls.target.z).toBeCloseTo(0)
    expect(Vector3.distance(camera.position, controls.target)).toBeCloseTo(radiusBefore, 4)
    const yawAfter = Math.atan2(camera.position.x, camera.position.z)
    expect(yawAfter).toBeLessThan(yawBefore)
    expect(camera.position.y).toBeCloseTo(yBefore, 6)

    // Vertical drags do not change camera elevation or yaw.
    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, button: -1, clientX: 520, clientY: 5000 }))
    controls.update()
    expect(camera.position.y).toBeCloseTo(yBefore, 6)
    expect(Math.atan2(camera.position.x, camera.position.z)).toBeCloseTo(yawAfter, 6)

    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, button: -1, clientX: 520, clientY: -5000 }))
    controls.update()
    expect(camera.position.y).toBeCloseTo(yBefore, 6)
    expect(Math.atan2(camera.position.x, camera.position.z)).toBeCloseTo(yawAfter, 6)
    controls.dispose()
  })

  it('switches left-drag between pan and rotate via dragMode and keeps right-drag as the opposite action', () => {
    const { camera, canvas, controls } = createControls()
    canvas.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, button: 0, clientX: 200, clientY: 200 }))
    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, button: -1, clientX: 280, clientY: 200 }))
    canvas.dispatchEvent(pointerEvent('pointerup', { pointerId: 1, button: 0, clientX: 280, clientY: 200 }))
    controls.update()
    expect(Math.hypot(controls.target.x, controls.target.z)).toBeGreaterThan(0.5)

    const targetAfterPan = controls.target.clone()
    const yawBefore = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z)
    controls.dragMode = 'rotate'
    canvas.dispatchEvent(pointerEvent('pointerdown', { pointerId: 2, button: 0, clientX: 200, clientY: 200 }))
    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 2, button: -1, clientX: 300, clientY: 200 }))
    canvas.dispatchEvent(pointerEvent('pointerup', { pointerId: 2, button: 0, clientX: 300, clientY: 200 }))
    controls.update()
    expect(Vector3.distance(controls.target, targetAfterPan)).toBeCloseTo(0, 5)
    const yawAfter = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z)
    expect(yawAfter).toBeLessThan(yawBefore)

    // Right-drag in rotate mode pans instead of orbiting.
    canvas.dispatchEvent(pointerEvent('pointerdown', { pointerId: 3, button: 2, clientX: 200, clientY: 200 }))
    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 3, button: -1, clientX: 280, clientY: 200 }))
    canvas.dispatchEvent(pointerEvent('pointerup', { pointerId: 3, button: 2, clientX: 280, clientY: 200 }))
    controls.update()
    expect(Vector3.distance(controls.target, targetAfterPan)).toBeGreaterThan(0.5)
    controls.dispose()
  })

  it('rotates on intentional two-finger twist without twisting during pure pinch zoom', () => {
    const { camera, canvas, controls } = createControls()
    const yawStart = Math.atan2(camera.position.x, camera.position.z)

    // Pure outward pinch stays at the same yaw while zooming in.
    canvas.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 350, clientY: 300 }))
    canvas.dispatchEvent(pointerEvent('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 450, clientY: 300 }))
    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 520, clientY: 300 }))
    controls.update()
    expect(camera.zoom).toBeGreaterThan(1)
    expect(Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z)).toBeCloseTo(yawStart, 4)

    // Twisting finger 2 clockwise around finger 1 past the deadzone rotates yaw.
    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 490, clientY: 420 }))
    controls.update()
    expect(Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z)).toBeGreaterThan(yawStart)
    controls.dispose()
  })

  it('shows full outer walls on the two back sides and cutaway stubs on the two front sides in every quadrant', () => {
    const cases: { offset: [number, number]; full: string[]; stub: string[] }[] = [
      { offset: [46, 46], full: ['north', 'west'], stub: ['south', 'east'] },
      { offset: [-46, 46], full: ['north', 'east'], stub: ['south', 'west'] },
      { offset: [-46, -46], full: ['south', 'east'], stub: ['north', 'west'] },
      { offset: [46, -46], full: ['south', 'west'], stub: ['north', 'east'] },
    ]
    for (const { offset: [ox, oz], full, stub } of cases) {
      for (const side of ['north', 'east', 'south', 'west'] as const) {
        expect(outerWallVisible(side, 'full', ox, oz)).toBe(full.includes(side))
        expect(outerWallVisible(side, 'stub', ox, oz)).toBe(stub.includes(side))
      }
    }
  })

  it('cuts away the three soil plots on the camera-facing corner around the room in every quadrant', () => {
    const visibility = plotVisibility(createGame())
    const cutPlots = (ox: number, oz: number) => visibility.clearings
      .filter(room => isCutawayPlot(visibility.at, room.x, room.z, ox, oz))
      .map(room => `${room.x},${room.z}`)
      .sort()

    expect(cutPlots(46, 46)).toEqual(['0,1', '1,0', '1,1'])
    expect(cutPlots(-46, 46)).toEqual(['-1,0', '-1,1', '0,1'])
    expect(cutPlots(-46, -46)).toEqual(['-1,-1', '-1,0', '0,-1'])
    expect(cutPlots(46, -46)).toEqual(['0,-1', '1,-1', '1,0'])
  })

  it('maps wall-mounted items to their attached room wall for front-wall hiding', () => {
    expect(wallMountSide({ kind: 'painting', x: 3, z: 0 })).toBe('north')
    expect(wallMountSide({ kind: 'walllamp', x: 0, z: 4 })).toBe('west')
    expect(wallMountSide({ kind: 'painting', x: 5, z: 7 })).toBe('south')
    expect(wallMountSide({ kind: 'neonlamp', x: 7, z: 2 })).toBe('east')
    expect(wallMountSide({ kind: 'sofa', x: 0, z: 0 })).toBeNull()
  })
})
