import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { startServer } from '../trailer/vite.mjs'

// Bake portraits from the 3D raid models so opening the shop needs no WebGL context.
const output = new URL('../src/assets/weapons/', import.meta.url)
const requested = process.argv.slice(2)
const { server, url } = await startServer()
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage()
  await page.route('**/weapon-studio', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Weapon studio</title>' }))
  await page.goto(url + 'weapon-studio')
  const images = await page.evaluate(async requestedIds => {
    const { FIREARM_IDS } = await import('/src/game/firearms.ts')
    const { createDroneModel, createRaidPalette, createWeapon, createWheelbotModel } = await import('/src/scene/raidModels.ts')
    const { withStudio } = await import('/src/scene/galacean/studio.ts')
    const { Bounds, Vector3 } = await import('/src/scene/model/index.ts')
    const allIds = [...FIREARM_IDS, 'axe', 'drone', 'wheelbot']
    const ids = requestedIds.length ? allIds.filter(id => requestedIds.includes(id)) : allIds
    const height = 240
    return withStudio(1200, height * 2, async (studio, camera) => {
      const palette = createRaidPalette()
      const photos = {}
      const portrait = document.createElement('canvas')
      portrait.height = height
      const ctx = portrait.getContext('2d')
      try {
        for (const id of ids) {
          const width = { pistol: 300, axe: 440, drone: 440, wheelbot: 440 }[id] ?? 600
          portrait.width = width
          studio.setSize(width * 2, height * 2)
          let model
          if (id === 'drone') {
            model = createDroneModel(palette)
            const rig = model.userData.droneRig
            if (rig) {
              rig.scanCone.visible = false
              rig.body.rotation.set(.16, 0, -.12)
            }
            model.rotation.y = .48
          } else if (id === 'wheelbot') {
            model = createWheelbotModel(palette)
            const rig = model.userData.wheelbotRig
            if (rig) rig.turret.rotation.y = -.26
          } else {
            model = createWeapon(id, palette)
            if (id === 'axe') model.rotation.set(-.57, 0, -1.28)
            else model.rotation.x = -.24
          }
          studio.root.add(model)
          const box = new Bounds().setFromObject(model)
          const center = box.getCenter(new Vector3())
          const size = box.getSize(new Vector3())
          if (id === 'drone') {
            camera.top = Math.max(size.y * .68, size.x * .305, size.z * .305)
            camera.bottom = -camera.top
            camera.right = camera.top * width / height
            camera.left = -camera.right
            camera.position.copyFrom(center).add(new Vector3(-2.6, 1.48, 2.2))
          } else if (id === 'wheelbot') {
            camera.top = Math.max(size.y * .72, size.x * .42, size.z * .42)
            camera.bottom = -camera.top
            camera.right = camera.top * width / height
            camera.left = -camera.right
            camera.position.copyFrom(center).add(new Vector3(-2.8, 1.55, 2.45))
          } else {
            camera.top = id === 'pistol' ? .189 : .266
            camera.bottom = -camera.top
            camera.right = camera.top * width / height
            camera.left = -camera.right
            camera.position.copyFrom(center).add(new Vector3(-2.8, 1, 1.25))
          }
          camera.lookAt(center)
          if (!studio.render(camera)) throw new Error('Could not render ' + id)
          ctx.clearRect(0, 0, width, height)
          ctx.drawImage(studio.canvas, 0, 0, width, height)
          photos[id] = portrait.toDataURL('image/webp', .95).split(',')[1]
          studio.root.remove(model)
          for (const mat of model.userData.ownedMats ?? []) mat.dispose()
        }
      } finally { palette.dispose() }
      return photos
    })
  }, requested)
  await mkdir(output, { recursive: true })
  for (const [id, base64] of Object.entries(images)) {
    await writeFile(new URL(id + '.webp', output), Buffer.from(base64, 'base64'))
  }
} finally {
  await browser?.close()
  await server.close()
}
