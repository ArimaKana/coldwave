import fs from 'node:fs'
import path from 'node:path'
import { build, createServer, preview } from 'vite'
import { chromium, devices } from 'playwright-core'
import { reactive } from 'vue'
import { buildStates } from '../trailer/states.mjs'

// Run from the repository root: node diagnostics/mobile-performance.mjs
// Add --render-costs to profile an instrumented production build with WebGL
// GPU timing and single-variable controls. Both modes use isolated fixture saves.
const root = process.cwd()
const renderCosts = process.argv.includes('--render-costs')
const output = path.join(root, 'artifacts', renderCosts ? 'galacean-perf-render-costs' : 'galacean-perf-analysis')
fs.mkdirSync(output, { recursive: true })
const results = { mode: renderCosts ? 'production' : 'development', cpu: [], scenarios: [] }
const stats = values => {
  const sorted = [...values].sort((a, b) => a - b)
  return { count: values.length, mean: values.reduce((a, b) => a + b, 0) / Math.max(1, values.length), p50: sorted[Math.floor(sorted.length * .5)] ?? 0, p95: sorted[Math.floor(sorted.length * .95)] ?? 0, max: sorted.at(-1) ?? 0 }
}
const localServer = { host: '127.0.0.1', port: 0, strictPort: false }
const config = {
  root, configFile: path.join(root, 'vite.config.ts'), logLevel: 'error',
  plugins: [{
    name: 'temporary-read-only-performance-probe', enforce: 'pre',
    transform(source, id) {
      if (!id.replaceAll('\\', '/').endsWith('/src/scene/shelter.ts')) return
      let code = source.replaceAll('\r\n', '\n')
      if (renderCosts) {
        code = code.replace('    let qualitySettings = GRAPHICS_PRESETS[quality]', `    let qualitySettings = { ...GRAPHICS_PRESETS[quality] }
        const variant = new URLSearchParams(location.search).get('variant')
        if (variant === 'dpr1') qualitySettings.maxPixelRatio = 1
        if (variant === 'no-grass') qualitySettings.grassDensity = 0
        if (variant === 'no-shadow') qualitySettings.shadows = false`)
      }
      code = code.replace('let renderError = false', `let renderError = false
      ;(window as any).__perf = { renderer, scene, camera, residents, sync, counters: (window as any).glCounters.get(renderer.gl), getCurrent: () => current, samples: [], syncs: [], capture: false, freezeResidents: false, residentMs: 0, previous: performance.now() }`)
      code = code.replace('function sync(next: GameState) { finishBuild(syncSteps(next)) }', `function sync(next: GameState) {
        const begin = performance.now(); finishBuild(syncSteps(next));
        const probe = (window as any).__perf;
        if (probe?.capture) probe.syncs.push(performance.now() - begin)
      }`)
      code = code.replace('      residents.update(dt)', `      const residentBegin = performance.now()
      if (!(window as any).__perf?.freezeResidents) residents.update(dt)
      if ((window as any).__perf) (window as any).__perf.residentMs = performance.now() - residentBegin`)
      code = code.replace('        updateScene(dt)\n        renderer.render(camera, time)', `        const probe = (window as any).__perf
        const counters = probe.counters
        counters.calls = counters.triangles = 0
        const begin = performance.now()
        updateScene(dt)
        const updated = performance.now()
        const timed = probe.capture && probe.beginGpuSample?.()
        const renderStart = performance.now()
        renderer.render(camera, time)
        const elapsed = performance.now() - renderStart
        if (timed) probe.endGpuSample()
        if (probe.capture) probe.samples.push({ interval: now - probe.previous, update: updated - begin, residents: probe.residentMs, render: elapsed, drawCalls: counters.calls, triangles: counters.triangles })
        probe.previous = now`)
      if (code === source || !code.includes('probe.samples.push')) throw new Error('Instrumentation did not match source')
      return { code, map: null }
    },
  }],
}
const server = await createServer({ ...config, server: { ...localServer, hmr: false } })

let browser, productionServer
try {
  await server.listen()
  console.log('Building existing trailer fixture states')
  const load = id => server.ssrLoadModule(id)
  const states = await buildStates(load)
  const engine = await load('/src/game/engine.ts')
  const activities = await load('/src/game/residentActivities.ts')
  const early = structuredClone(states.day1); early.day = 43
  const late = states.late43
  fs.writeFileSync(path.join(output, 'fixtures.json'), JSON.stringify({ early, late }))

  const cpuCases = renderCosts ? [] : [['early', early], ['late', late]]
  for (const [name, original] of cpuCases) {
    const free = activities.freeResidentTiles(original)
    for (const proxy of [false, true]) {
      const state = proxy ? reactive(structuredClone(original)) : original
      for (const [operation, fn] of [
        ['freeResidentTiles', () => activities.freeResidentTiles(state)],
        ['findPath', () => engine.findPath(state, state.player, free.at(-1))],
      ]) {
        fn(); fn()
        const samples = []
        for (let i = 0; i < 12; i++) { const begin = performance.now(); fn(); samples.push(performance.now() - begin) }
        const result = { name, proxy, operation, rooms: state.rooms.length, furniture: state.buildings.length, people: state.survivors.length + 1, milliseconds: stats(samples) }
        results.cpu.push(result); console.log('CPU', JSON.stringify(result))
      }
    }
  }
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2))
  if (renderCosts) {
    const outDir = path.join(output, 'site')
    await build({ ...config, build: { outDir, emptyOutDir: false } })
    productionServer = await preview({ root, configFile: config.configFile, logLevel: 'error', build: { outDir }, preview: localServer })
  }
  const port = (productionServer ?? server).httpServer.address().port
  const url = `http://127.0.0.1:${port}/`
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--window-size=430,932', '--hide-scrollbars', '--mute-audio'] })
  results.browserVersion = browser.version()
  const browserSession = await browser.newBrowserCDPSession()
  const system = await browserSession.send('SystemInfo.getInfo')
  results.gpu = { devices: system.gpu.devices, featureStatus: system.gpu.featureStatus }

  const scenarios = [['early-high', early, 'high'], ['late-high', late, 'high'], ['late-low', late, 'low']]
  if (renderCosts) scenarios.push(
    ['late-high-dpr1', late, 'high', 'dpr1'],
    ['late-high-no-shadow', late, 'high', 'no-shadow'],
    ['late-high-cpu4x', late, 'high', 'cpu4x'],
    ['day1-high', states.day1, 'high'],
    ['day1-high-no-grass', states.day1, 'high', 'no-grass'],
    ['late-blizzard-high', { ...late, day: 45 }, 'high'],
  )
  for (const [name, state, quality, variant] of scenarios) {
    console.log('SCENARIO_START', name)
    const context = await browser.newContext({ userAgent: devices['Pixel 7'].userAgent, viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
    const page = await context.newPage()
    page.setDefaultTimeout(180000)
    page.on('pageerror', error => console.error(name, error.message))
    await page.addInitScript(installWebGLCounters)
    await page.addInitScript(({ state, quality }) => {
      localStorage.setItem('coldwave-save-v1', JSON.stringify(state))
      localStorage.setItem('coldwave-tutorial-v1', 'done')
      localStorage.setItem('coldwave-phone-quality-prompted', '1')
      localStorage.setItem('coldwave-graphics-quality', quality)
      addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style'); style.textContent = '.app-shell {height:932px !important;}'; document.head.appendChild(style)
      })
    }, { state, quality })
    await page.goto(url + (variant ? '?variant=' + variant : ''))
    await page.waitForFunction(() => window.__perf && !document.querySelector('.scene-state'))
    const gpuTimer = renderCosts ? await page.evaluate(installGpuTimer) : null
    if (variant === 'cpu4x') {
      const cdp = await context.newCDPSession(page)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    }
    await page.waitForTimeout(2500)
    const description = await page.evaluate(() => {
      const p = window.__perf
      const groups = p.scene.children.filter(x => !x.geometry).map(g => {
        let meshes = 0, triangles = 0, castsShadow = 0
        g.traverse(o => { if (o.geometry?.attributes.position) { meshes++; castsShadow += Number(o.castShadow); triangles += (o.geometry.index?.length ?? o.geometry.attributes.position.count) / 3 * (o.count ?? 1) } })
        return { name: g.name || '(unnamed)', children: g.children.length, meshes, triangles, castsShadow }
      })
      const { renderer, counters } = p, shadows = renderer.scene.castShadows
      const size = 512 * 2 ** renderer.scene.shadowResolution
      return { groups, memory: { ...counters.memory }, canvas: [renderer.canvas.width,renderer.canvas.height], pixelRatio: renderer.getPixelRatio(), shadows, shadowMapSize: shadows ? [size,size] : null, samples: renderer.camera.msaaSamples, backend: renderer.gl.getParameter(renderer.gl.VERSION) }
    })
    if (variant === 'dpr1' && description.pixelRatio !== 1) throw new Error('Pixel ratio control did not apply')
    if (variant === 'no-shadow' && description.shadows) throw new Error('Shadow control did not apply')
    async function measure(label, freezeResidents = false) {
      await page.evaluate(freeze => { const p = window.__perf; p.freezeResidents = freeze; p.samples = []; p.syncs = []; p.gpuMs = []; p.capture = true; p.previous = performance.now() }, freezeResidents)
      await page.waitForTimeout(16000)
      await page.evaluate(() => { window.__perf.capture = false })
      await page.waitForFunction(() => !window.__perf.gpuPending)
      const data = await page.evaluate(() => { const p = window.__perf; return { samples: p.samples, syncs: p.syncs, gpuMs: p.gpuMs, memory: { ...p.counters.memory } } })
      if (!data.samples.length) throw new Error(`No frame samples for ${label}`)
      const record = { name: label, rooms: state.rooms.length, furniture: state.buildings.length, people: state.survivors.length + 1, quality, ...description, metrics: Object.fromEntries(['interval', 'update', 'residents', 'render', 'drawCalls', 'triangles'].map(key => [key, stats(data.samples.map(s => s[key]))])), syncMs: stats(data.syncs), finalMemory: data.memory }
      if (renderCosts) {
        record.gpuTimer = gpuTimer
        record.gpuElapsedMs = data.gpuMs.length ? stats(data.gpuMs) : null
      }
      results.scenarios.push(record)
      console.log('SCENARIO_RESULT', JSON.stringify({ ...record, groups: undefined, memory: undefined, finalMemory: undefined }))
      fs.writeFileSync(path.join(output, `${label}-samples.json`), JSON.stringify(data))
      fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2))
    }
    await measure(name)
    if (name === 'late-high') await measure('late-high-residents-frozen', true)
    if (renderCosts && name === 'late-high') {
      const rotated = structuredClone(late)
      const chair = rotated.buildings.find(item => item.kind === 'armchair')
      const action = engine.rotateBuilding(rotated, chair.uid)
      if (!action.ok) throw new Error(action.message)
      const timings = await page.evaluate(measureFurnitureSync, { original: late, rotated })
      results.furnitureSync = { uid: chair.uid, unchangedMs: stats(timings.unchanged), rotationMs: stats(timings.rotations) }
      fs.writeFileSync(path.join(output, 'furniture-sync.json'), JSON.stringify(timings))
    }
    await page.screenshot({ path: path.join(output, `${name}.png`) })
    await context.close()
  }
} finally {
  await browser?.close()
  await productionServer?.close()
  await server.close()
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2))
}

// Count real WebGL commands, including instancing, shadow passes and post-processing.
function installWebGLCounters() {
  window.glCounters = new WeakMap()
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    const gl = getContext.call(this,type,...args)
    if (!gl || type !== 'webgl2' || window.glCounters.has(gl)) return gl
    const counters = { calls: 0, triangles: 0, memory: { buffers: 0, textures: 0 } }
    window.glCounters.set(gl,counters)
    function countDraw(owner, name, countIndex, instancesIndex) {
      const draw = owner[name]
      if (!draw) return
      owner[name] = function(mode, ...params) {
        counters.calls++
        const count = params[countIndex], instances = instancesIndex == null ? 1 : params[instancesIndex]
        if (mode === gl.TRIANGLES) counters.triangles += count / 3 * instances
        if (mode === gl.TRIANGLE_STRIP || mode === gl.TRIANGLE_FAN) counters.triangles += Math.max(0,count-2) * instances
        return draw.call(this,mode,...params)
      }
    }
    countDraw(gl,'drawArrays',1)
    countDraw(gl,'drawElements',0)
    countDraw(gl,'drawArraysInstanced',1,2)
    countDraw(gl,'drawElementsInstanced',0,3)
    for (const [resource,key] of [['Buffer','buffers'],['Texture','textures']]) {
      const create = gl['create'+resource], remove = gl['delete'+resource]
      gl['create'+resource] = function() { const r = create.call(this); if (r) counters.memory[key]++; return r }
      gl['delete'+resource] = function(r) { if (r) counters.memory[key]--; remove.call(this,r) }
    }
    return gl
  }
}

// Runs in the page. Keep at most one asynchronous query outstanding and leave
// the renderer call's wall-clock measurement free of query readback time.
function installGpuTimer() {
  const p = window.__perf
  const gl = p.renderer.gl
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const renderer = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
  const bits = ext ? gl.getQuery(ext.TIME_ELAPSED_EXT, ext.QUERY_COUNTER_BITS_EXT) : 0
  if (!bits) return { renderer, bits }
  gl.getParameter(ext.GPU_DISJOINT_EXT)
  let frame = 0, query
  p.beginGpuSample = () => {
    // Stagger timer queries across rendered frames.
    if (++frame % 7 || p.gpuPending) return false
    query = gl.createQuery()
    if (!query) return false
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
    p.gpuPending = true
    return true
  }
  p.endGpuSample = () => {
    gl.endQuery(ext.TIME_ELAPSED_EXT)
    function collect() {
      const available = gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)
      const invalid = gl.getParameter(ext.GPU_DISJOINT_EXT) || gl.isContextLost()
      if (!invalid && !available) { requestAnimationFrame(collect); return }
      if (!invalid) p.gpuMs.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6)
      gl.deleteQuery(query)
      p.gpuPending = false
    }
    requestAnimationFrame(collect)
  }
  return { renderer, bits }
}

// Time just the synchronous scene update after a valid rotation. Alternate
// layouts so each changed call rotates exactly one chair in the same shelter.
async function measureFurnitureSync({ original, rotated }) {
  window.__perf.freezeResidents = false
  const { sync } = window.__perf
  const unchanged = [], rotations = []
  const elapsed = state => {
    const start = performance.now()
    sync(state)
    return performance.now() - start
  }
  for (let i = 0; i < 6; i++) {
    await new Promise(requestAnimationFrame)
    unchanged.push(elapsed(i % 2 ? rotated : original))
    await new Promise(requestAnimationFrame)
    rotations.push(elapsed(i % 2 ? original : rotated))
  }
  return { unchanged, rotations }
}
