import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, devices } from 'playwright-core'
import { preview } from 'vite'
import { buildStates } from '../trailer/states.mjs'
import { startServer } from '../trailer/vite.mjs'

const output = path.resolve('artifacts/galacean-smoke')
const scope = process.argv.includes('--raid') ? 'raid' : process.argv.includes('--shelter') ? 'shelter' : 'all'
await fs.mkdir(output, { recursive: true })
const fixtures = await startServer()
let server, browser
try {
  const { createGame } = await fixtures.load('/src/game/engine.ts')
  const { FOG_GRID_SIZE } = await fixtures.load('/src/game/raidFog.ts')
  const { announcementsByVersion } = await fixtures.load('/src/game/announcements.ts')
  const readAnnouncementVersions = Object.keys(announcementsByVersion)
  const day1 = { ...createGame(), started: true, readAnnouncementVersions }
  const { residents } = await buildStates(fixtures.load)
  const raidSave = { ...day1, day: 8, seed: 7, equipment: { ...day1.equipment, shotgun: 1, shotgunAmmo: 1 } }
  const { BUILDINGS, FLOOR_HEATING } = await fixtures.load('/src/game/catalog.ts')
  const models = new Set([...BUILDINGS.map(b => b.id), 'insulation', FLOOR_HEATING.id])
  server = await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  const url = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  for (const [name, save, quality] of [
    ['webview', day1, 'low'],
    ['day1', day1, 'high'],
    ['winter-cabin', { ...day1, day: 8 }, 'low'],
    ['cold-stove', { ...day1, day: 8, heating: 'off' }, 'low'],
    ['blizzard', { ...residents, readAnnouncementVersions, day: 45 }, 'low'],
    ['phone', day1, 'low'],
    ['unavailable', day1, 'low'],
    ['raid-desktop', raidSave, 'high'],
    ['raid-phone', raidSave, 'low'],
  ]) {
    const raid = name.startsWith('raid-')
    if (scope !== 'all' && scope !== (raid ? 'raid' : 'shelter')) continue
    const webview = name === 'webview'
    const phone = webview || name === 'phone' || name === 'raid-phone'
    const winterCabin = name === 'winter-cabin' || name === 'cold-stove'
    const stoveLit = winterCabin ? save.heating !== 'off' : undefined
    const context = await browser.newContext(phone
      ? { ...devices['Pixel 7'], viewport: { width: 851, height: 393 }, deviceScaleFactor: 2.75 }
      : { viewport: { width: 860, height: 640 } })
    const page = await context.newPage()
    page.setDefaultTimeout(60000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (message.type() === 'error' && !message.text().includes('Failed to load resource')) errors.push(message.text().slice(0, 2000))
    })
    try {
      if (webview || name === 'unavailable' || name === 'raid-phone') await simulateOlderWebView(page)
      await page.addInitScript(installProbe, { save, quality, blocked: name === 'unavailable' })
      await page.goto(url)
      if (name === 'unavailable') {
        await page.locator('.scene-error').waitFor()
        assert.match(await page.locator('.scene-error').innerText(), /WebGL 2/)
        await page.evaluate(() => { window.graphics.blocked = false })
        await page.getByRole('button', { name: '重试加载' }).click()
      }
      await page.locator('.scene-canvas canvas, .scene-error').first().waitFor({ state: 'attached' })
      await page.locator('.scene-state:not(.scene-error)').waitFor({ state: 'detached' })
      assert.deepEqual(await page.locator('.scene-error').allTextContents(), [])
      if (phone) await checkViewport(page)
      if (raid) {
        await checkRaidFirstShot(page, phone, FOG_GRID_SIZE)
        assert.deepEqual(await page.evaluate(() => window.graphics.shaderErrors), [])
        assert.deepEqual(errors, [])
        console.log(name, 'First shot rendered without shader links or asset uploads')
        continue
      }
      const initial = await checkFrame(page, { stoveLit, tableShadow: name === 'day1' })
      await page.screenshot({ path: path.join(output, name + '.png') })
      if (name === 'day1') {
        await setQuality(page, '低画质')
        const unshadowed = await checkFrame(page, { tableShadow: true })
        assert.ok(initial.tableShadow - unshadowed.tableShadow > 12,
          'Expected a distinct table shadow on the rug: ' + JSON.stringify([initial.tableShadow, unshadowed.tableShadow]))
        await setQuality(page, '高画质')
        await checkMapAndFurniture(page)
        await checkCommunity(page, false)
        await checkCatalog(page, models)
      } else if (phone) {
        await checkTouchAndResume(page)
      } else if (winterCabin || name === 'blizzard') {
        await setQuality(page, '高画质')
        await checkFrame(page, { stoveLit })
        if (stoveLit) await checkCommunity(page, true)
        await page.getByRole('button', { name: '幸存者', exact: true }).click()
        const portraits = page.locator('.person-avatar img')
        const people = save.survivors.length + 1
        await portraits.nth(people - 1).waitFor()
        assert.equal(await portraits.count(), people)
        await verifyImages(portraits)
        await page.keyboard.press('Escape')
      }

      const progress = () => page.evaluate(() => {
        const { day, rooms, buildings } = JSON.parse(localStorage.getItem('coldwave-save-v1'))
        return { day, rooms, buildings }
      })
      const before = await progress()
      await page.evaluate(() => {
        const gl = window.graphics.contexts.get(document.querySelector('.scene-canvas canvas'))
        window.graphics.loss = gl.getExtension('WEBGL_lose_context')
        window.graphics.loss.loseContext()
      })
      await page.getByText('图形上下文已中断，正在恢复画面…').waitFor()
      await page.evaluate(() => window.graphics.loss.restoreContext())
      await page.locator('.scene-state').waitFor({ state: 'hidden' })
      const restored = await checkFrame(page, { stoveLit })
      assert.deepEqual(await progress(), before)
      if (phone) {
        await page.evaluate(() => window.graphics.loss.loseContext())
        await page.getByRole('button', { name: '重新加载画面' }).click()
        await page.locator('.scene-state').waitFor({ state: 'hidden' })
        await checkFrame(page)
        assert.deepEqual(await progress(), before)
      }
      const diagnostics = await page.evaluate(() => {
        const { requests, gpuRequests, maxLive, contexts, shaderErrors } = window.graphics
        return { requests: [...requests], gpuRequests, maxLive, live: [...contexts.values()].filter(gl => !gl.isContextLost()).length, shaderErrors }
      })
      assert.deepEqual(diagnostics.requests, ['webgl2'])
      assert.equal(diagnostics.gpuRequests, 0)
      assert.equal(diagnostics.live, 1)
      assert.ok(diagnostics.maxLive <= 2)
      assert.deepEqual(diagnostics.shaderErrors, [])
      assert.deepEqual(errors, [])
      console.log(name, JSON.stringify({ initial, restored, ...diagnostics }))
    } catch (error) {
      await page.screenshot({ path: path.join(output, name + '-failure.png') }).catch(() => {})
      console.error(errors.slice(0, 6), await page.locator('.scene-canvas').innerText())
      throw error
    } finally { await context.close() }
  }
} finally {
  await browser?.close()
  await server?.close()
  await fixtures.server.close()
}

async function simulateOlderWebView(page) {
  // A 2340 × 1080 Toy phone can show the fixed HUD while the entire scene is
  // clipped to zero height. Unsupported viewport units must fail at CSS parse time.
  await page.route('**/*.css', async route => {
    const response = await route.fetch()
    const css = (await response.text()).replaceAll('dvh', 'unsupported').replaceAll(':has(', ':unsupported(')
      .replace(/\((width|height)[<>]=/g, '(unsupported:')
    await route.fulfill({ response, body: css })
  })
  await page.addInitScript(() => {
    window.toy = { getContainerState: async () => ({ deviceType: 'phone', safeArea: { top: 54, left: 36, right: 0, bottom: 0 } }) }
    delete window.structuredClone
    delete Object.hasOwn
    delete AbortSignal.prototype.throwIfAborted
    delete Array.prototype.at
    delete Array.prototype.toReversed
    delete Array.prototype.toSorted
  })
}

async function checkViewport(page) {
  const viewport = page.viewportSize()
  for (const selector of ['.scene-canvas', '.scene-canvas canvas']) {
    assert.deepEqual(await page.locator(selector).boundingBox(), { x: 0, y: 0, ...viewport }, selector)
  }
  const dock = await page.locator('.game-dock').boundingBox()
  assert.ok(dock.y > 0 && dock.y + dock.height <= viewport.height, 'The navigation bar must be on screen')
  assert.equal(await page.locator('.day-mark').isVisible(), false, 'The compact landscape styles must apply')
}

function installProbe({ save, quality, blocked }) {
  if (!localStorage.getItem('coldwave-save-v1')) localStorage.setItem('coldwave-save-v1', JSON.stringify(save))
  localStorage.setItem('coldwave-tutorial-v1', 'done')
  localStorage.setItem('coldwave-phone-quality-prompted', '1')
  localStorage.setItem('coldwave-graphics-quality', quality)
  const probe = window.graphics = { blocked, gpuRequests: 0, maxLive: 0, requests: new Set(), contexts: new Map(), shaderErrors: [] }
  Object.defineProperty(navigator, 'gpu', { get() { probe.gpuRequests++; return undefined } })
  const prototype = WebGL2RenderingContext.prototype
  const link = prototype.linkProgram
  prototype.linkProgram = function(program) {
    link.call(this, program)
    if (!this.getProgramParameter(program, this.LINK_STATUS)) probe.shaderErrors.push(this.getProgramInfoLog(program))
  }
  const get = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    if (!type.includes('webg')) return get.call(this, type, ...args)
    probe.requests.add(type)
    if (type !== 'webgl2') throw new Error('Unexpected graphics API ' + type)
    if (probe.blocked) return null
    const gl = get.call(this, type, ...args)
    if (gl) {
      probe.contexts.set(this, gl)
      const live = [...probe.contexts.values()].filter(c => !c.isContextLost()).length
      probe.maxLive = Math.max(probe.maxLive, live)
    }
    return gl
  }
}

async function setQuality(page, name) {
  await page.getByRole('button', { name: '游戏设置' }).click()
  await page.getByRole('button', { name, exact: true }).click()
  const close = page.getByRole('button', { name: '关闭设置' })
  await close.click()
  await close.waitFor({ state: 'hidden' })
}

async function checkLoadoutControls(page) {
  const edit = page.getByRole('button', { name: '自定义键位' })
  const editor = page.getByRole('dialog', { name: '自定义键位' })
  const attack = editor.locator('[data-layout-control="attack"]')
  await page.screenshot({ path: path.join(output, 'raid-loadout.png'), scale: 'css' })
  await edit.tap()
  assert.match(await attack.innerText(), /出拳/)
  assert.equal(await editor.locator('[data-layout-control="reload"]').count(), 0)
  const search = await editor.locator('[data-layout-control="search"]').boundingBox()
  const extract = await editor.locator('[data-layout-control="extract"]').boundingBox()
  assert.ok(search.y + search.height <= extract.y, 'Search and extract must be separately draggable')
  await editor.getByRole('button', { name: '取消' }).tap()

  await page.getByTestId('select-shotgun').tap()
  await edit.tap()
  assert.match(await attack.innerText(), /开火/)
  assert.deepEqual(await editor.boundingBox(), { x: 0, y: 0, ...page.viewportSize() })
  await editor.getByRole('button', { name: '换弹' }).waitFor()
  const button = await attack.boundingBox()
  const target = { x: Math.round(page.viewportSize().width * .65), y: Math.round(page.viewportSize().height * .5) }
  await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2)
  await page.mouse.down()
  await page.mouse.move(target.x, target.y, { steps: 5 })
  await page.mouse.up()
  await page.screenshot({ path: path.join(output, 'raid-layout.png'), scale: 'css' })
  await editor.getByRole('button', { name: '完成' }).tap()
  assert.equal(await page.getByTestId('select-shotgun').getAttribute('aria-pressed'), 'true')
  await edit.tap()
  await editor.getByRole('button', { name: '恢复默认' }).tap()
  await editor.getByRole('button', { name: '取消' }).tap()
  return target
}

async function checkAttackPosition(button, target) {
  await button.waitFor()
  const box = await button.boundingBox()
  assert.ok(Math.abs(box.x + box.width / 2 - target.x) < 1 && Math.abs(box.y + box.height / 2 - target.y) < 1,
    'Combat should keep the attack button at the center chosen during preparation')
}

async function checkRaidFirstShot(page, phone, fogSize) {
  await page.getByRole('button', { name: '查看今日行动' }).click()
  await page.getByRole('button', { name: /^地面探索/ }).click()
  await page.getByTestId('manual-mode').click()
  let attackPosition
  if (phone) attackPosition = await checkLoadoutControls(page)
  else {
    assert.equal(await page.getByRole('button', { name: '自定义键位' }).count(), 0)
    await page.getByTestId('select-shotgun').click()
  }
  await page.getByTestId('depart-button').click()
  const canvas = page.locator('.raid-3d-canvas canvas')
  await canvas.waitFor()
  await page.locator('.raid-scene-loading').waitFor({ state: 'detached' })

  await canvas.evaluate((canvas, fogSize) => {
    const gl = window.graphics.contexts.get(canvas)
    const work = window.graphics.raidWork = { linkProgram: 0, bufferData: 0, createTexture: 0, texSubImage2D: 0 }
    for (const operation of Object.keys(work)) {
      const original = gl[operation]
      gl[operation] = function (...args) {
        // Aiming updates the existing visibility grid. Still count all new
        // texture allocations and uploads of other assets.
        const fogUpdate = operation === 'texSubImage2D' && args[4] === fogSize && args[5] === fogSize && args[8] instanceof Uint8Array
        if (!fogUpdate) work[operation]++
        return original.apply(this, args)
      }
    }
  }, fogSize)
  await page.getByRole('button', { name: '开始探索', exact: true }).click()
  if (phone) {
    await checkAttackPosition(page.getByTestId('fire-button'), attackPosition)
    await page.getByTestId('fire-button').tap()
  } else {
    const { x, y, width, height } = await canvas.boundingBox()
    await page.mouse.click(x + width * .45, y + height * .45)
  }
  await page.locator('.raid-weapon strong').filter({ hasText: /^05\/00$/ }).waitFor()
  const work = await page.evaluate(() => window.graphics.raidWork)
  assert.deepEqual(work, { linkProgram: 0, bufferData: 0, createTexture: 0, texSubImage2D: 0 })
  if (phone) {
    await page.getByRole('button', { name: '暂停探索' }).tap()
    await page.getByRole('button', { name: '自定义键位' }).tap()
    await checkAttackPosition(page.getByTestId('layout-editor-panel').locator('[data-layout-control="attack"]'), attackPosition)
    await page.getByRole('button', { name: '恢复默认' }).tap()
    await page.getByRole('button', { name: '完成', exact: true }).tap()
    await page.getByRole('button', { name: '继续探索' }).tap()
    assert.equal(await page.evaluate(() => localStorage.getItem('coldwave-raid-control-layout')), null)
  }
}

async function checkFrame(page, { stoveLit, tableShadow = false, minColored = 500, minColors = 100 } = {}) {
  const result = await page.evaluate(async ({ winterCabin, tableShadow, minColored, minColors }) => {
    const canvas = document.querySelector('.scene-canvas canvas')
    const gl = window.graphics.contexts.get(canvas)
    const sample = document.createElement('canvas')
    sample.width = 80
    sample.height = 60
    const ctx = sample.getContext('2d', { willReadFrequently: true })
    let last = { colors: 0, colored: 0 }
    for (let attempt = 0; attempt < 25; attempt++) {
      await new Promise(requestAnimationFrame)
      ctx.drawImage(canvas, 0, 0, 80, 60)
      const pixels = ctx.getImageData(0, 0, 80, 60).data
      const colors = new Set()
      let colored = 0
      for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]
        colors.add((r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3))
        if (Math.max(r, g, b) - Math.min(r, g, b) > 15 && pixels[i + 3] > 100) colored++
      }
      last = { colors: colors.size, colored }
      if (colors.size <= minColors || colored <= minColored) continue
      const frame = { version: gl.getParameter(gl.VERSION), ...last }
      if (winterCabin || tableShadow) {
        // In the starting camera view, offsets scale with the orthographic view height.
        // Average a small patch so individual snowflakes can't decide the result.
        function patch(dx, y, measure) {
          const cx = Math.round((.5 + dx * canvas.height / canvas.width) * sample.width - .5)
          const cy = Math.round(y * sample.height - .5)
          let sum = 0
          for (let row = cy - 1; row <= cy + 1; row++) {
            for (let col = cx - 1; col <= cx + 1; col++) {
              const i = (row * sample.width + col) * 4
              sum += measure(pixels[i], pixels[i + 1], pixels[i + 2])
            }
          }
          return Math.round(sum / 9)
        }
        const luma = (r, g, b) => .2126 * r + .7152 * g + .0722 * b
        if (tableShadow) {
          // Compare the exposed rug on the left with the same rug under the table.
          frame.tableShadow = patch(-.07, .51, luma) - patch(.029, .52, luma)
        } else {
          const warmth = (r, _g, b) => r - b
          frame.palette = {
            sofa: patch(-.198, .453, warmth), rug: patch(-.075, .512, warmth),
            floor: patch(.049, .439, warmth), soil: patch(-.336, .45, warmth),
          }
          frame.firelight = patch(-.01, .358, luma) - patch(.049, .439, luma)
        }
      }
      return frame
    }
    return { version: gl.getParameter(gl.VERSION), ...last, insufficient: true }
  }, { winterCabin: stoveLit !== undefined, tableShadow, minColored, minColors })
  assert.ok(result && !result.insufficient, 'Expected a populated and colored scene frame: ' + JSON.stringify(result))
  assert.match(result.version, /WebGL 2/)
  if (stoveLit !== undefined) {
    const { sofa, rug, floor, soil } = result.palette
    assert.ok(sofa > 24 && rug > 20 && floor > 28 && soil > -35,
      'Expected warm furniture and wood inside, dark soil instead of blue snow outside: ' + JSON.stringify(result.palette))
    assert.ok(stoveLit ? result.firelight > 30 : result.firelight < 15,
      'Floor brightness near the stove should follow the heating state: ' + JSON.stringify({ stoveLit, difference: result.firelight }))
  }
  return result
}

async function checkMapAndFurniture(page) {
  const marker = await page.locator('.map-markers img').evaluateAll(markers => {
    for (const image of markers) {
      const r = image.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
      if (document.elementFromPoint(x, y)?.matches('.scene-canvas canvas')) return { x, y }
    }
  })
  assert.ok(marker, 'The starting cabin should have a reachable expansion marker')
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('coldwave-save-v1')).buildings)
  await page.mouse.click(marker.x, marker.y)
  await page.getByRole('button', { name: '确认挖掘' }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('coldwave-save-v1')).rooms.length === 2)
  await page.reload()
  await page.locator('.scene-state').waitFor({ state: 'hidden' })
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('coldwave-save-v1')))
  assert.equal(restored.rooms.length, 2)
  assert.deepEqual(restored.buildings, before)
  const canvas = page.locator('.scene-canvas canvas')
  const { width, height } = await canvas.boundingBox()
  await canvas.click({ position: { x: width / 2, y: height * .48 } })
  const shortcuts = page.locator('.furniture-shortcuts')
  await shortcuts.waitFor()
  const rotation = () => page.evaluate(() => JSON.parse(localStorage.getItem('coldwave-save-v1')).buildings.find(b => b.kind === 'table').rotation ?? 0)
  const previous = await rotation()
  await shortcuts.getByRole('button', { name: '旋转' }).click()
  await page.waitForFunction(before => (JSON.parse(localStorage.getItem('coldwave-save-v1')).buildings.find(b => b.kind === 'table').rotation ?? 0) !== before, previous)
  await shortcuts.getByRole('button', { name: '移动' }).click()
  await page.getByRole('button', { name: '取消放置' }).click()
  await page.keyboard.press('Escape')
}

async function checkCommunity(page, winter) {
  const day = await page.evaluate(() => JSON.parse(localStorage.getItem('coldwave-save-v1')).day)
  const layers = page.locator('.scene-layer-switch')
  await layers.getByRole('button', { name: '地面', exact: true }).click()
  await page.locator(winter ? '.surface-explore-hint' : '.surface-job-board').waitFor()
  await checkFrame(page, winter ? { minColored: 100, minColors: 50 } : {})
  await page.screenshot({ path: path.join(output, winter ? 'community-after.png' : 'community-before.png') })
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('coldwave-save-v1')).day), day)
  await layers.getByRole('button', { name: '地下1层' }).click()
  await page.locator('.map-markers img').first().waitFor()
}

async function checkTouchAndResume(page) {
  const client = await page.context().newCDPSession(page)
  const canvas = page.locator('.scene-canvas canvas')
  const { x, y, width, height } = await canvas.boundingBox()
  const center = { x: width * .26, y: height * .446 }
  await canvas.tap({ position: center })
  await page.locator('.furniture-shortcuts').getByRole('button', { name: '移动' }).tap()
  await canvas.tap({ position: { x: center.x, y: height * .465 } })
  const actions = page.locator('.placement-commands')
  await actions.getByRole('button', { name: '旋转' }).tap()
  await actions.getByRole('button', { name: '取消' }).tap()
  await actions.waitFor({ state: 'hidden' })

  const marker = page.locator('.map-markers img').first()
  const original = await marker.evaluate(image => image.style.transform)
  const start = { x: Math.round(x + width * .23), y: Math.round(y + height * .5) }
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
  for (let i = 1; i <= 4; i++) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + 15 * i, y: start.y }] })
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForFunction(old => document.querySelector('.map-markers img').style.transform !== old, original)
  await page.getByRole('button', { name: '聚焦地下主室' }).tap()
  await page.setViewportSize({ width: height, height: width })
  await page.locator('.landscape-gate').waitFor()
  await page.setViewportSize({ width, height })
  await page.locator('.landscape-gate').waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.querySelector('.scene-canvas canvas').clientHeight === innerHeight)
  await checkViewport(page)
  await client.send('Page.setWebLifecycleState', { state: 'frozen' })
  await client.send('Page.setWebLifecycleState', { state: 'active' })
  await checkFrame(page)
}

async function checkCatalog(page, expected) {
  await page.getByRole('button', { name: '建造', exact: true }).click()
  const categories = page.locator('.build-categories button')
  const seen = new Set()
  for (const category of await categories.all()) {
    await category.click()
    await page.waitForFunction(() => {
      const options = [...document.querySelectorAll('.build-option')]
      return options.length && options.every(o => o.querySelector('img')?.naturalWidth)
    })
    for (const id of await page.locator('.build-option').evaluateAll(rows => rows.map(row => row.dataset.building ?? 'insulation'))) seen.add(id)
    await verifyImages(page.locator('.build-option img'))
  }
  assert.deepEqual(seen, expected)
  await page.getByRole('button', { name: '关闭建造' }).click()
}

async function verifyImages(images) {
  const failures = await images.evaluateAll(async elements => {
    const failed = [], sample = document.createElement('canvas')
    sample.width = sample.height = 32
    const ctx = sample.getContext('2d', { willReadFrequently: true })
    for (const image of elements) {
      await image.decode()
      ctx.clearRect(0, 0, 32, 32)
      ctx.drawImage(image, 0, 0, 32, 32)
      const pixels = ctx.getImageData(0, 0, 32, 32).data, colors = new Set()
      let painted = 0
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 32) continue
        painted++
        colors.add((pixels[i] >> 4) * 256 + (pixels[i + 1] >> 4) * 16 + (pixels[i + 2] >> 4))
      }
      if (painted < 16 || colors.size < 4 || painted === 1024) failed.push(image.alt)
    }
    return failed
  })
  assert.deepEqual(failures, [], 'Expected visible models against transparent preview backgrounds')
}
