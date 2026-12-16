// Renders every trailer shot from the live game, frame by frame.
//   node trailer/capture.mjs [--only id,id] [--preview [--stills 0.5,2]]
// Frames are captured at 3840×2160 and downsampled into 1080p30 shot clips in
// artifacts/trailer/shots. --preview writes key stills (or the --stills times,
// in seconds from each shot's bar line) to artifacts/trailer/preview instead.
// Raid shots also write the sounds the game played to artifacts/trailer/sfx.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { FPS, HEIGHT, WIDTH, preRoll, schedule, simulatedSteps } from './timeline.mjs'
import { ROOT, startServer } from './vite.mjs'
import { buildStates } from './states.mjs'

const args = process.argv.slice(2)
const option = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const only = option('--only')?.split(',')
const preview = args.includes('--preview')
const stillTimes = option('--stills')?.split(',').map(Number)
const OUT = path.join(ROOT, 'artifacts/trailer')
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg'
const CAPTURE_WIDTH = 3840
const FRAME_MS = 1000 / FPS
// A landscape phone. Its frames are shown inside a device frame on a second page.
const PHONE = { width: 874, height: 402, scale: 3.4, shown: 1500 }
const CINEMATIC = ['hud', 'minimap', 'vitals', 'weapon-dock', 'objective', 'notice', 'desktop-actions', 'keyboard-hint', 'loot-feed', 'combo-badge', 'enemy-tag', 'enemy-weapon', 'cache-label', 'world-action', 'world-extraction', 'world-ring']
  .map(name => `.raid-${name}`).join(',') + '{visibility:hidden!important}'
const SCENIC = '.hud-top,.scene-tools,.game-dock,.toast-stack,.modal-backdrop,.scene-mode-panel,.surface-region-layer,.surface-explore-hint,.surface-top-banner{visibility:hidden!important}'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t) }
const easeInOut = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 }

function cameraAt(keys, t, defaultY = .7) {
  const pose = ([, [x, z], zoom, az, y]) => ({ x, z, zoom, az, y: y ?? defaultY })
  if (t <= keys[0][0] || keys.length === 1) return pose(keys[0])
  for (let i = 1; i < keys.length; i++) {
    if (t > keys[i][0] && i < keys.length - 1) continue
    const a = pose(keys[i - 1]), b = pose(keys[i])
    const u = smooth((t - keys[i - 1][0]) / Math.max(1e-6, keys[i][0] - keys[i - 1][0]))
    return {
      x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, az: a.az + (b.az - a.az) * u,
      zoom: Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * u),
    }
  }
}

function encoder(file) {
  const ffmpeg = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-vf', `scale=${WIDTH}:${HEIGHT}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-r', String(FPS), file], { stdio: ['pipe', 'inherit', 'inherit'] })
  const done = new Promise((resolve, reject) => ffmpeg.on('close', code => code ? reject(new Error(`ffmpeg exited with ${code}`)) : resolve()))
  return {
    async write(buffer) { if (!ffmpeg.stdin.write(buffer)) await new Promise(r => ffmpeg.stdin.once('drain', r)) },
    async close() { ffmpeg.stdin.end(); await done },
  }
}

// In-page helpers installed once the scene exists.
function installHooks() {
  const controls = window.__controls, camera = controls.object
  const base = camera.position.clone().set(46, Math.sqrt(46 * 46 * 2), 46)
  const up = camera.up.clone().set(0, 1, 0)
  controls.maxZoom = 12
  window.__trailerCamera = ({ x, y = .7, z, zoom, az }) => {
    controls.target.set(x, y, z)
    camera.position.copyFrom(controls.target).add(base.clone().rotateAround(up, az * Math.PI / 180))
    camera.zoom = zoom
    camera.updateProjectionMatrix()
    camera.lookAt(controls.target)
    controls.update()
  }
  window.__trailerHideMarkers = () => {
    const markers = document.querySelector('.map-markers')
    if (markers) markers.hidden = true
  }
  window.__trailerTarget = spec => {
    if (spec.xy) return spec.xy
    const world = spec.head ? window.__shelterHead(spec.head) : spec.world
    if (world) {
      const v = camera.project(camera.position.clone().set(...world))
      return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]
    }
    if (!spec.sel) return null
    let elements = [...document.querySelectorAll(spec.sel)]
    if (spec.text) elements = elements.filter(e => e.textContent.includes(spec.text))
    let element = elements[0]
    if (element && spec.child) element = element.querySelector(spec.child)
    if (!element) return null
    if (spec.scroll) element.scrollIntoView({ block: 'center', inline: 'center' })
    const r = element.getBoundingClientRect()
    return [r.left + r.width / 2 + (spec.dx ?? 0), r.top + r.height / 2 + (spec.dy ?? 0)]
  }
  // Residents stand still where the shot needs them, turned towards the camera.
  window.__trailerCast = places => {
    for (const [id, x, z, turn = 0] of places) {
      const actor = window.__shelterActors.get(id)
      Object.assign(actor, { tile: { x: Math.round(x), z: Math.round(z) }, path: [], task: undefined, mode: 'idle', remaining: 1e9 })
      actor.model.position.set(x - 3.5, .49, z - 3.5)
      actor.model.rotation.y = Math.PI / 4 + turn
    }
  }
  window.__trailerSetup = () => document.getElementById('app').__vue_app__._instance.setupState
  window.__trailerGame = () => window.__trailerSetup().game
}

// Frame loop shared by every shot: advance, screenshot, encode.
async function film(shot, frame, screenshot, stillAt = []) {
  const frames = Math.round(shot.duration * FPS), first = -shot.lead
  const index = t => Math.max(0, Math.min(frames - 1, Math.round((t - first) * FPS)))
  const stills = preview && new Set((stillTimes ?? [first, shot.length / 2, shot.length, ...stillAt]).map(index))
  const output = preview ? null : encoder(path.join(OUT, 'shots', `${shot.id}.mp4`))
  const started = Date.now()
  for (let i = 0; i < frames; i++) {
    await frame(first + i / FPS)
    if (stills && !stills.has(i)) continue
    const buffer = await screenshot()
    if (preview) fs.writeFileSync(path.join(OUT, 'preview', `${shot.id}-${String(i).padStart(3, '0')}.jpg`), buffer)
    else await output.write(buffer)
  }
  await output?.close()
  console.log(`${shot.id}: ${frames} frames in ${((Date.now() - started) / 1000).toFixed(1)}s`)
}

async function screenshotter(context, page, width, height, target = CAPTURE_WIDTH) {
  const cdp = await context.newCDPSession(page)
  const scale = (preview ? WIDTH / 2 : target) / width
  return async () => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: preview ? 88 : 94, optimizeForSpeed: true, clip: { x: 0, y: 0, width, height, scale } })
    return Buffer.from(data, 'base64')
  }
}

// Loads the game with the shot's save and stops at the first frame of its scene.
async function openGame(browser, url, save, shot, options) {
  const { width, height } = options.viewport
  const context = await browser.newContext(options)
  const page = await context.newPage()
  page.on('pageerror', error => console.error(`[${shot.id}] page error:`, error.message))
  page.on('console', message => { if (message.type() === 'error') console.error(`[${shot.id}]`, message.text().slice(0, 300)) })
  await page.addInitScript(save => {
    if (sessionStorage.getItem('trailer-ready')) return
    sessionStorage.setItem('trailer-ready', '1')
    localStorage.clear()
    localStorage.setItem('coldwave-save-v1', save)
    localStorage.setItem('coldwave-tutorial-v1', 'done')
    localStorage.setItem('coldwave-raid-guide-v1', 'done')
    localStorage.setItem('coldwave-graphics-quality', 'high')
    localStorage.setItem('coldwave-phone-quality-prompted', '1')
  }, JSON.stringify(save))
  // Headless Chrome resolves 100dvh against the window, not the emulated viewport.
  await page.addInitScript(height => {
    window.__capturePixelRatio = 4
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = `.app-shell { height: ${height}px !important; }`
      document.head.appendChild(style)
    })
  }, height)
  for (const file of ['runtime.js', 'overlay.js', 'raids.js']) await page.addInitScript({ path: path.join(ROOT, 'trailer', file) })
  await page.goto(url)
  // The virtual clock is paused: advance it only while the scene loads, so the
  // game loop starts from the same simulated moment on every run.
  await until(page, shot, () => !!document.querySelector('.scene-canvas canvas') && !document.querySelector('.scene-state'))
  await page.evaluate(installHooks)
  const loadedDay = await page.evaluate(() => window.__trailerGame().day)
  if (loadedDay !== save.day) throw new Error(`[${shot.id}] save was not restored (day ${loadedDay}, expected ${save.day})`)
  return { context, page, width, height }
}

async function until(page, shot, ready) {
  for (let i = 0; !(await page.evaluate(ready)); i++) {
    if (i > 4000) {
      await page.screenshot({ path: path.join(OUT, 'timeout.png') })
      throw new Error(`[${shot.id}] timed out waiting for ${ready}; see artifacts/trailer/timeout.png`)
    }
    await page.evaluate(ms => window.__vt.step(ms), FRAME_MS)
    await page.waitForTimeout(12)
  }
}

const overlaySpec = shot => ({ cover: shot.cover, flash: shot.flash, vignette: shot.vignette, captions: shot.captions })

// Starts a raid with the shot's cast and runs it up to the first film frame.
async function startRaid(page, shot) {
  const { location, loadout, scene, options, reveal, hud } = shot.raid
  await page.evaluate(({ location, loadout, scene, options, camera, reveal }) => {
    window.__raidStage.load(scene, options, camera, reveal)
    const setup = window.__trailerSetup()
    setup.searchLocationId = location
    setup.startManualExpedition({ locationId: location, loadout })
  }, { location, loadout, scene, options, camera: shot.camera, reveal })
  await until(page, shot, () => !!document.querySelector('.raid-3d-canvas canvas') && !document.querySelector('.raid-scene-loading') && !!window.__raid)
  if (!hud) await page.addStyleTag({ content: CINEMATIC })
  const before = preRoll(shot), count = Math.ceil(before * FPS - 1e-6)
  await page.evaluate(({ first, ms, count }) => {
    window.__filmTime = first
    window.__vt.step(ms, count)
    window.__sounds = []
    window.__sfxLog = (name, args) => window.__sounds.push({ at: window.__filmTime, name, args })
  }, { first: -shot.lead, ms: before / Math.max(1, count) * 1000, count })
}

const stepRaidFrame = (page, shot, t) => page.evaluate(({ t, steps }) => {
  window.__filmTime = t
  for (const dt of steps) window.__vt.step(dt * 1000)
}, { t, steps: simulatedSteps(shot, t) })

async function finishRaid(page, shot) {
  const { sounds, log, state } = await page.evaluate(() => {
    const { state } = window.__raid
    return { sounds: window.__sounds, log: window.__raidStage.log, state: `${state.status}, hp ${Math.round(state.player.hp)}, kills ${state.kills}` }
  })
  fs.writeFileSync(path.join(OUT, 'sfx', `${shot.id}.json`), JSON.stringify(sounds))
  const key = log.filter(e => e.film > -shot.lead && /perfectDodge|counter|explosion|boss|extract|KILL/.test(`${e.type} ${e.detail}`))
  console.log(`  ${state}; ${key.map(e => `${e.film.toFixed(2)} ${e.type}${e.detail ? ` ${e.detail}` : ''}`).join(', ')}`)
}

async function captureRaid(browser, url, states, shot) {
  const width = shot.viewport ?? WIDTH, height = width * HEIGHT / WIDTH
  const { context, page } = await openGame(browser, url, states[shot.state], shot, { viewport: { width, height }, deviceScaleFactor: CAPTURE_WIDTH / width })
  await startRaid(page, shot)
  await page.evaluate(spec => window.__trailer.setShot(spec), overlaySpec(shot))
  const screenshot = await screenshotter(context, page, width, height)
  await film(shot, async t => {
    await page.evaluate(t => window.__trailer.render(t), t)
    await stepRaidFrame(page, shot, t)
  }, screenshot)
  await finishRaid(page, shot)
  await context.close()
}

// The game runs as a phone would run it, driven by real multi-touch events. Each
// of its frames is then placed inside a device frame on a second page.
async function capturePhone(browser, url, states, shot) {
  const { context, page, width, height } = await openGame(browser, url, states[shot.state], shot, {
    viewport: { width: PHONE.width, height: PHONE.height }, deviceScaleFactor: PHONE.scale, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  })
  await startRaid(page, shot)
  const touchCdp = await context.newCDPSession(page)
  const anchors = await page.evaluate(selectors => selectors.map(sel => {
    const r = document.querySelector(sel)?.getBoundingClientRect()
    return r && [r.left + r.width / 2, r.top + r.height / 2]
  }), shot.touches.map(touch => touch.sel))
  if (anchors.some(a => !a)) throw new Error(`[${shot.id}] a touch control is missing`)
  const screen = await screenshotter(context, page, width, height, width * PHONE.scale)

  const stageContext = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: CAPTURE_WIDTH / WIDTH })
  const stage = await stageContext.newPage()
  await stage.setContent(phoneStage(width, height))
  await stage.evaluate(fs.readFileSync(path.join(ROOT, 'trailer/overlay.js'), 'utf8'))
  await stage.evaluate(spec => window.__trailer.setShot(spec), overlaySpec(shot))
  const screenshot = await screenshotter(stageContext, stage, WIDTH, HEIGHT)

  const down = new Map()
  async function touch(t) {
    const points = new Map()
    shot.touches.forEach((finger, id) => {
      const press = finger.presses.find(p => t >= p.down && t < p.up)
      if (!press) return
      const [, dx, dy] = press.path.reduce((at, key, i, all) => {
        if (t < key[0]) return at
        const next = all[i + 1]
        if (!next) return key
        const u = smooth((t - key[0]) / (next[0] - key[0]))
        return [t, key[1] + (next[1] - key[1]) * u, key[2] + (next[2] - key[2]) * u]
      }, press.path[0])
      points.set(id, { id, x: anchors[id][0] + dx, y: anchors[id][1] + dy })
    })
    const list = [...points.values()]
    const lifted = [...down.values()].filter(p => !points.has(p.id)), added = list.some(p => !down.has(p.id))
    if (lifted.length) await touchCdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: lifted })
    // A finger lands on the control, then drags to where its path starts.
    if (added) await touchCdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: list.map(p => down.has(p.id) ? p : { id: p.id, x: anchors[p.id][0], y: anchors[p.id][1] }) })
    if (list.length) await touchCdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: list })
    down.clear()
    for (const p of list) down.set(p.id, p)
    return list
  }

  await film(shot, async t => {
    const points = await touch(t)
    await stepRaidFrame(page, shot, t)
    const frame = (await screen()).toString('base64')
    await stage.evaluate(async ({ frame, points, t }) => { await window.__showFrame(frame, points, t); window.__trailer.render(t) }, { frame, points, t })
  }, screenshot)
  await finishRaid(page, shot)
  await stageContext.close()
  await context.close()
}

function phoneStage(width, height) {
  const shown = PHONE.shown, k = shown / width
  return `<!doctype html><style>
    html, body { margin: 0; height: 100%; overflow: hidden; background: #060b13; }
    .glow { position: absolute; inset: -120px; width: calc(100% + 240px); height: calc(100% + 240px); object-fit: cover; filter: blur(70px) brightness(.42) saturate(1.15); }
    .phone { position: absolute; left: 50%; top: 92px; width: ${shown}px; height: ${height * k}px; margin-left: ${-shown / 2}px; border-radius: 74px;
      box-shadow: 0 0 0 3px #39424d, 0 0 0 17px #0b0e13, 0 0 0 20px #59636f, 0 60px 120px rgba(0,0,0,.65), 0 20px 50px rgba(0,0,0,.5); overflow: hidden; background: #000; }
    .phone img { position: absolute; inset: 0; width: 100%; height: 100%; }
    .touch { position: absolute; width: 108px; height: 108px; margin: -54px 0 0 -54px; border-radius: 50%; opacity: 0;
      background: radial-gradient(circle, rgba(255,255,255,.62) 0 34%, rgba(255,255,255,.26) 62%, rgba(255,255,255,0) 72%); box-shadow: 0 0 0 3px rgba(255,255,255,.55); }
  </style><img class="glow"><div class="phone"><img class="screen"><i class="touch"></i><i class="touch"></i></div><script>
    const glow = document.querySelector('.glow'), screen = document.querySelector('.screen'), dots = [...document.querySelectorAll('.touch')]
    const shown = [0, 0]
    window.__showFrame = async (data, points, t) => {
      const next = new Image(); next.src = 'data:image/jpeg;base64,' + data; await next.decode()
      screen.src = next.src; glow.src = next.src
      await Promise.all([screen.decode(), glow.decode()])
      dots.forEach((dot, id) => {
        const p = points.find(p => p.id === id)
        shown[id] += ((p ? 1 : 0) - shown[id]) * .45
        dot.style.opacity = shown[id]
        dot.style.transform = 'scale(' + (1.35 - shown[id] * .35) + ')'
        if (p) { dot.style.left = p.x * ${k} + 'px'; dot.style.top = p.y * ${k} + 'px' }
      })
    }
  </script>`
}

async function captureHome(browser, url, states, shot) {
  // Interface shots use a smaller CSS viewport so the text stays legible in the video.
  const width = shot.viewport ?? (shot.ui ? 1440 : WIDTH), height = width * HEIGHT / WIDTH, px = width / WIDTH
  const { context, page } = await openGame(browser, url, states[shot.state], shot, { viewport: { width, height }, deviceScaleFactor: CAPTURE_WIDTH / width })
  if (!shot.ui || shot.clean) await page.addStyleTag({ content: SCENIC })
  if (shot.cast) await page.evaluate(places => window.__trailerCast(places), shot.cast)
  await page.evaluate(spec => window.__trailer.setShot(spec), overlaySpec(shot))
  if (shot.layer === 'surface') {
    await page.evaluate(() => window.__trailerSetup().showSceneLayer('surface'))
    await page.evaluate(ms => window.__vt.step(ms), FRAME_MS)
  }

  const defaultY = shot.layer === 'surface' ? 5.5 : .7, first = -shot.lead
  // Local time is measured from the shot's bar line; dissolves add lead/tail.
  const actions = [...(shot.actions ?? [])].sort((a, b) => a.at - b.at)
  const firstCursor = actions.find(a => a.move || a.click)
  const cursor = { x: (shot.cursorFrom?.[0] ?? WIDTH * .6) * px, y: (shot.cursorFrom?.[1] ?? HEIGHT * .6) * px, move: null, clickAt: -10, rippleX: 0, rippleY: 0 }
  const cursorIn = firstCursor ? Math.max(first, firstCursor.at - .5) : Infinity
  let cameraLocked = true
  if (shot.ui) await page.mouse.move(cursor.x, cursor.y)

  async function runAction(action, t) {
    if (action.freeCamera) cameraLocked = false
    else if (action.waitBuildPreviews) {
      await until(page, shot, () => {
        const images = [...document.querySelectorAll('#build-catalog img')]
        return !document.querySelector('#build-catalog .preview-loading') && images.every(img => img.complete && img.naturalWidth > 0)
      })
    } else if (action.move) {
      const target = await page.evaluate(spec => window.__trailerTarget(spec), action.move)
      if (!target) throw new Error(`[${shot.id}] target not found at ${t.toFixed(2)}s: ${JSON.stringify(action.move)}`)
      cursor.move = { fromX: cursor.x, fromY: cursor.y, to: target, spec: action.move, t0: t, t1: t + (action.dur ?? .7) }
    } else if (action.click) {
      Object.assign(cursor, { clickAt: t, rippleX: cursor.x, rippleY: cursor.y })
      await page.mouse.down(); await page.mouse.up()
    }
  }

  async function frame(t) {
    if (cursor.move) {
      const m = cursor.move
      // People walk and the camera drifts, so scene targets are followed.
      if (m.spec.head || m.spec.world) m.to = await page.evaluate(spec => window.__trailerTarget(spec), m.spec) ?? m.to
      const u = easeInOut((t - m.t0) / (m.t1 - m.t0))
      const dx = m.to[0] - m.fromX, dy = m.to[1] - m.fromY, arc = Math.sin(u * Math.PI) * .08
      cursor.x = m.fromX + dx * u - dy * arc
      cursor.y = m.fromY + dy * u + dx * arc
      if (t >= m.t1) cursor.move = null
      if (shot.ui) await page.mouse.move(cursor.x, cursor.y)
    }
    const since = t - cursor.clickAt
    await page.evaluate(({ camera, lockCam, t, cursor, hide, dt }) => {
      if (lockCam) window.__trailerCamera(camera)
      if (hide) window.__trailerHideMarkers()
      window.__trailer.render(t, cursor)
      window.__vt.step(dt)
    }, {
      camera: cameraAt(shot.camera, t, defaultY), lockCam: cameraLocked, t, hide: !shot.ui || !!shot.clean, dt: FRAME_MS,
      cursor: { visible: shot.ui && t >= cursorIn, opacity: clamp((t - cursorIn) / .3), x: cursor.x, y: cursor.y, pressed: since >= 0 && since < .12, ripple: since, rippleX: cursor.rippleX, rippleY: cursor.rippleY },
    })
  }

  let next = 0
  while (next < actions.length && actions[next].at < first - 1e-6) await runAction(actions[next++], first)
  const warmup = Math.round((shot.warmup ?? 2) * FPS)
  await frame(first)
  for (let left = warmup - 1; left > 0; left -= 180) await page.evaluate(({ ms, count }) => window.__vt.step(ms, count), { ms: FRAME_MS, count: Math.min(left, 180) })

  await film(shot, async t => {
    while (next < actions.length && actions[next].at <= t + 1e-6) await runAction(actions[next++], t)
    await frame(t)
  }, await screenshotter(context, page, width, height), actions.filter(a => a.click).map(a => a.at + .35))
  await context.close()
}

const { server, url, load } = await startServer(true)
let browser
try {
  const states = await buildStates(load)
  for (const dir of preview ? ['preview', 'sfx'] : ['shots', 'sfx']) fs.mkdirSync(path.join(OUT, dir), { recursive: true })
  browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--ignore-gpu-blocklist', `--window-size=${WIDTH},${HEIGHT}`, '--hide-scrollbars', '--mute-audio'],
  })
  const shots = schedule()
  const unknown = only?.filter(id => !shots.some(s => s.id === id)) ?? []
  if (unknown.length) throw new Error(`Unknown shot ${unknown.join(', ')}; available: ${shots.map(s => s.id).join(', ')}`)
  for (const shot of shots.filter(s => !only || only.includes(s.id))) {
    if (!states[shot.state]) throw new Error(`Unknown state ${shot.state}`)
    await (shot.phone ? capturePhone : shot.raid ? captureRaid : captureHome)(browser, url, states, shot)
  }
} finally {
  await browser?.close()
  await server.close()
}
