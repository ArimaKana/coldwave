import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { startServer } from '../trailer/vite.mjs'

// Regenerate the roster portraits after changing a coat, the model or its pose.
const output = new URL('../src/assets/pets/', import.meta.url)
const { server, url } = await startServer()
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage()
  await page.route('**/pet-studio', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Pet studio</title>' }))
  await page.goto(url + 'pet-studio')
  const photos = await page.evaluate(async () => {
    const { PET_COATS } = await import('/src/game/petAppearance.ts')
    const { createPetModel } = await import('/src/scene/petModels.ts')
    const { withStudio } = await import('/src/scene/galacean/studio.ts')
    const { Bounds, Tint, Vector3 } = await import('/src/scene/model/index.ts')
    const { disposeGroup } = await import('/src/scene/models.ts')
    const size = 512
    const frame = document.createElement('canvas')
    frame.width = frame.height = size
    const frameCtx = frame.getContext('2d', { willReadFrequently: true })
    const portrait = document.createElement('canvas')
    portrait.width = portrait.height = 224
    const ctx = portrait.getContext('2d')
    ctx.imageSmoothingQuality = 'high'

    return withStudio(size, size, async (studio, camera) => {
      studio.hemisphere(new Tint('#edf1fa'), new Tint('#8a777a'), 1.45)
      studio.scene.shaderData.setFloat('scene_Exposure', .9)
      const photos = {}
      for (const [species, coats] of Object.entries(PET_COATS)) {
        for (const coat of coats) {
          const rig = createPetModel(species, coat)
          rig.head.rotation.set(-.06, -.35, .035)
          const lowBody = species === 'snake' || species === 'gecko'
          const box = new Bounds().setFromObject(rig.body)
          const center = box.getCenter(new Vector3())
          camera.top = box.getSize(new Vector3()).length() * .52
          camera.bottom = camera.left = -camera.top
          camera.right = camera.top
          camera.position.copyFrom(center).add(new Vector3(-1.25, lowBody ? 1.25 : .76, 1.58))
          camera.lookAt(center)
          studio.root.add(rig.root)
          try {
            if (!studio.render(camera)) throw new Error('Could not render ' + species)
            frameCtx.clearRect(0, 0, size, size)
            frameCtx.drawImage(studio.canvas, 0, 0)
            // Frame the visible silhouette so long tails and low bodies get the same margin.
            const { data } = frameCtx.getImageData(0, 0, size, size)
            let x0 = size, x1 = -1, y0 = size, y1 = -1
            for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
              if (data[(y * size + x) * 4 + 3] < 16) continue
              x0 = Math.min(x0, x); x1 = Math.max(x1, x)
              y0 = Math.min(y0, y); y1 = Math.max(y1, y)
            }
            if (x1 < x0 || x0 === 0 || y0 === 0 || x1 === size - 1 || y1 === size - 1) {
              throw new Error('Empty or clipped pet portrait: ' + species)
            }
            const w = x1 - x0 + 1, h = y1 - y0 + 1
            const scale = portrait.width * .89 / Math.max(w, h)
            ctx.clearRect(0, 0, portrait.width, portrait.height)
            ctx.drawImage(frame, x0, y0, w, h, (portrait.width - w * scale) / 2,
              (portrait.height - h * scale) / 2, w * scale, h * scale)
            photos[species + '-' + coat.id] = portrait.toDataURL('image/webp', .94).split(',')[1]
          } finally {
            studio.root.remove(rig.root)
            disposeGroup(rig.root)
          }
        }
      }
      return photos
    })
  })
  await mkdir(output, { recursive: true })
  for (const [name, base64] of Object.entries(photos)) {
    await writeFile(new URL(name + '.webp', output), Buffer.from(base64, 'base64'))
  }
  console.log('Rendered ' + Object.keys(photos).length + ' pet portraits.')
} finally {
  await browser?.close()
  await server.close()
}
