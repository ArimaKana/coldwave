import { createViewport } from './viewport'
import { Tint, Vector3 } from '../model'
import { OrthoView } from '../view'

let queue: Promise<unknown> = Promise.resolve()

/** Serialize offscreen work so portraits and the furniture catalog share one context budget. */
export function withStudio<T>(width: number, height: number, shoot: (studio: Awaited<ReturnType<typeof createViewport>>, camera: OrthoView) => Promise<T>) {
  async function run() {
    const studio = await createViewport(true)
    try {
      studio.setSize(width, height)
      studio.hemisphere(new Tint('#fff1dd'), new Tint('#796879'), 2.5)
      studio.scene.shaderData.setFloat('scene_Exposure', 1.2)
      studio.sunlight(new Vector3(-3,5,5), new Vector3(), new Tint('#ffe4c2'), 3.9)
      studio.sunlight(new Vector3(4,3,-4), new Vector3(), new Tint('#b0cbea'), 2.2)
      const camera = new OrthoView(-1,1,1.3,-1.3,.01,60)
      return await shoot(studio,camera)
    } finally { studio.dispose() }
  }
  const next = queue.then(run)
  queue = next.catch(() => undefined)
  return next
}
