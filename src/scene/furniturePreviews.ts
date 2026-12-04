import { withStudio } from './galacean/studio'
import * as Model from './model'
import { BUILDINGS, FLOOR_HEATING } from '../game/catalog'
import { createFacility } from './furnishings'
import { softBox, pipe } from './interior'
import { disposeGroup } from './models'

const previews: Record<string, string> = {}
let pending: Promise<void> | undefined

// One small offscreen renderer photographs the same meshes used in the world.
// Cache the finished PNGs, then release the renderer instead of keeping a canvas per item.
export async function furniturePreviews(receive: (images: Record<string, string>) => void) {
  receive({ ...previews })
  if (!pending) pending = renderAll().catch(error => { pending = undefined; throw error })
  await pending
  receive({ ...previews })

  async function renderAll() {
    await withStudio(256, 192, async (studio, camera) => {
      for (const kind of [...BUILDINGS.map(b => b.id), 'insulation', FLOOR_HEATING.id] as const) {
        if (previews[kind]) continue
        const model = kind === 'insulation' || kind === FLOOR_HEATING.id ? new Model.Group() : createFacility(kind)
        if (kind === 'insulation') {
          softBox(model,'walnut',0,.9,-.12,1.8,1.8,.18,.02)
          softBox(model,'linen',.1,.9,.02,1.55,1.65,.16,.02)
          softBox(model,'paint',.2,.9,.15,1.3,1.5,.1,.02)
          for(const x of [-.38,.2,.78]) softBox(model,'brass',x,.9,.21,.025,1.4,.02,.004)
        }
        if (kind === FLOOR_HEATING.id) {
          softBox(model, 'walnut', 0, .08, 0, 1.9, .16, 1.4)
          softBox(model, 'linen', 0, .2, 0, 1.84, .08, 1.34)
          pipe(model, 'brass', [[-.76,.28,-.52], [.74,.28,-.52], [.74,.28,-.18], [-.74,.28,-.18], [-.74,.28,.18], [.74,.28,.18], [.74,.28,.52], [-.76,.28,.52]], .048)
          softBox(model, 'walnut', -.66, .33, 0, .55, .11, 1.34)
        }
        studio.root.add(model)
        try {
          const box = new Model.Bounds().setFromObject(model), center = new Model.Vector3()
          box.getCenter(center)
          const size = box.getSize(new Model.Vector3())
          const scale = Math.max(size.y, size.x * .85, size.z * .85) * 1.28
          camera.left = -scale * 2 / 3; camera.right = scale * 2 / 3
          camera.top = scale / 2; camera.bottom = -scale / 2
          camera.position.copyFrom(center).add(new Model.Vector3(5, 4.5, 6))
          camera.lookAt(center)
          if (!studio.render(camera)) throw new Error('家具预览的 WebGL 2 画面已中断。')
          previews[kind] = studio.canvas.toDataURL('image/png')
          receive({ ...previews })
        } finally { studio.root.remove(model); disposeGroup(model) }
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      }
    })
  }
}
