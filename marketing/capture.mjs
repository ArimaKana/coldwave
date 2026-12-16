// Capture the v0.6.0 covers from the live boss fight and the furnished shelter.
// Run: node marketing/capture.mjs [--only cover-16x9] [--layer raid] [--compose]
//   --only      build one cover (comma-separated names)
//   --layer     recapture only the raid or the shelter half
//   --compose   reuse the last captured layers in artifacts/marketing and only redo the layout
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { ROOT, startServer } from '../trailer/vite.mjs'
import { buildStates } from '../trailer/states.mjs'

const OUT = path.join(ROOT, 'marketing')
const RAW = path.join(ROOT, 'artifacts/marketing')
const FPS = 30

// Screen positions are in cover pixels. The battle is staged to fit them.
const WIDE = {
  layers: 'v060-16x9',
  width: 1920,
  height: 1080,
  layout: 'wide',
  splitTop: 64,
  splitBottom: 53.5,
  shelter: { target: [-4.7, 2.5], zoom: 4.7 },
  raid: { zoom: 1.7, boss: [868, 768], player: [205, 955], ice: [640, 850] },
}

const CLASSIC = {
  layers: 'v060-4x3',
  width: 1600,
  height: 1200,
  layout: 'classic',
  splitTop: 63,
  splitBottom: 53,
  shelter: { target: [-3.6, 2.2], zoom: 4.2 },
  raid: { zoom: 1.5, boss: [700, 835], player: [160, 1010], ice: [505, 915] },
}

const COVERS = [
  { name: 'cover-16x9', ...WIDE },
  { name: 'cover-4x3', ...CLASSIC },
  { name: 'cover-clean-4x3', ...CLASSIC, clean: true },
]

const VERSION_LABEL = 'v0.6.0 更新介绍'
const UPDATE_HOOK = '霜脊兽王 · 完美闪避 · 横屏双指操控'

// The boss stands in front of a lit corner of the power plant's control room.
const ARENA = { location: 'powerPlant', weapon: 'pistol', boss: { x: 37.5, z: 17.4 } }
const ICE_TO_SHOT_FRAMES = 3
const SHOT_TO_STILL_FRAMES = 2

// The living room of the trailer's sanctuary, refitted as a fireside evening.
// [kind, local x, local z, rotation, material]; the engine checks every placement.
const HEARTH = {
  finish: { floor: 'cherry', wallpaper: 'burgundy' },
  items: [
    ['stove', 0, 0, 0], ['kitchen', 1, 0, 0, 'oak'], ['bookshelf', 5, 0, 0], ['floorlamp', 7, 0, 0, 'amber'],
    ['sofa', 0, 1, 0], ['floorlamp', 0, 5, 0, 'amber'], ['plantstand', 0, 6, 0, 'oak'], ['guitar', 0, 7, 0],
    ['rug', 2, 2, 0], ['table', 3, 3, 0, 'oak'], ['catcondo', 7, 1, 0], ['armchair', 7, 5, 3], ['doghouse', 7, 6, 0],
    ['walllamp', 1, 0, 0], ['painting', 6, 0, 0], ['painting', 0, 1, 0],
  ],
}
// Where everyone gathers: [id, x, z, heading in degrees, pose]. 45 degrees faces the camera.
const GATHERING = [
  ['survivor-9', 2.1, 2.2, 45, 'idle'], ['survivor-13', 4.1, 1.5, 30, 'talk'], ['survivor-17', 5.9, 2.3, 10, 'idle'],
  ['survivor-21', 1.7, 4.3, 70, 'talk'], ['survivor-25', 5.4, 4.6, 20, 'idle'], ['survivor-29', 2.6, 5.9, 75, 'idle'],
  ['player', 6.2, 6.4, 225, 'idle'],
]
const PETS = [['redpanda', 4.3, 5.9, 50], ['cat', 3, 6.7, 80], ['dog', 4.9, 7.1, 60]]

async function buildHearthSave(load, sanctuary) {
  const { canPlace } = await load('/src/game/engine.ts')
  const save = structuredClone(sanctuary)
  const inRoom = ({ x, z, floor = 1 }) => floor === 1 && x >= 0 && x < 8 && z >= 0 && z < 8
  save.buildings = save.buildings.filter(building => !inRoom(building))
  save.roomFinishes['0,0'] = HEARTH.finish
  save.player = { ...save.player, x: 6, z: 7 }
  for (const [kind, x, z, rotation, material] of HEARTH.items) {
    const result = canPlace(save, kind, { x, z }, rotation)
    assert(result.ok, `Cannot place ${kind} at ${x},${z}: ${result.message}`)
    save.buildings.push({
      uid: `cover-${kind}-${x}-${z}`, kind, x, z, rotation, rotated: rotation % 2 === 1,
      paid: { credits: 0, materials: 0 }, ...(material ? { material } : {}),
    })
  }
  return save
}

// Lets the capture place residents and pets. Only the modules served to this page change.
async function exposeActors(page) {
  for (const name of ['residents', 'pets']) {
    await page.route(new RegExp(`/src/scene/${name}\\.ts(\\?|$)`), async route => {
      const response = await route.fetch()
      const source = await response.text()
      const actors = /const actors = (.*?new Map\(\))/
      assert(actors.test(source), `Cannot find the actors in src/scene/${name}.ts`)
      await route.fulfill({ response, body: source.replace(actors, `const actors = window.__cover_${name} = $1`) })
    })
  }
}

async function openGamePage(browser, url, save, width, height, errors) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await exposeActors(page)
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(({ save, height }) => {
    localStorage.clear()
    localStorage.setItem('coldwave-save-v1', JSON.stringify(save))
    localStorage.setItem('coldwave-tutorial-v1', 'done')
    localStorage.setItem('coldwave-raid-guide-v1', 'done')
    localStorage.setItem('coldwave-graphics-quality', 'high')
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = `.app-shell { height: ${height}px !important; }
        .scene-canvas ~ *, .hud-top, .scene-tools, .game-dock, .toast-stack, .modal-backdrop, .tutorial-guide,
        .scene-mode-panel, .surface-region-layer, .surface-explore-hint, .map-markers { visibility: hidden !important; }`
      document.head.appendChild(style)
    })
  }, { save, height })
  await page.addInitScript({ path: path.join(ROOT, 'trailer/runtime.js') })
  await page.goto(url)
  await stepUntil(page, () => !!document.querySelector('.scene-canvas canvas') && !document.querySelector('.scene-state'),
    'The shelter 3D scene did not initialize')
  const day = await page.evaluate(() => document.getElementById('app').__vue_app__._instance.setupState.game.day)
  assert.equal(day, save.day, 'Cover capture save did not load')
  return { context, page }
}

async function stepUntil(page, test, message) {
  for (let i = 0; !(await page.evaluate(test)); i++) {
    assert(i < 2400, message)
    await page.evaluate(dt => window.__vt.step(dt), 1000 / FPS)
    await page.waitForTimeout(15)
  }
}

async function captureShelterLayer(browser, url, save, spec, errors) {
  const { width, height, shelter, layers } = spec
  const { context, page } = await openGamePage(browser, url, save, width, height, errors)
  try {
    await page.evaluate(({ target, zoom, gathering, pets }) => {
      const controls = window.__controls
      const camera = controls.object
      controls.maxZoom = 8
      controls.enableDamping = false
      controls.target.set(target[0], .7, target[1])
      camera.position.set(46, Math.sqrt(46 * 46 * 2), 46).add(controls.target)
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      camera.lookAt(controls.target)
      controls.update()
      const place = (model, x, z, degrees) => {
        model.position.set(x - 4, .49, z - 4)
        model.rotation.y = degrees * Math.PI / 180
      }
      const settle = actor => Object.assign(actor, { path: [], task: undefined, remaining: 999 })
      const everyone = window.__cover_residents
      for (const [id, x, z, degrees, mode] of gathering) {
        const actor = settle(everyone.get(id))
        // Start every blink cycle (4.3 s) afresh so that nobody blinks in the still.
        Object.assign(actor, { mode, time: Math.floor(actor.time / 4.3) * 4.3 })
        place(actor.model, x, z, degrees)
      }
      for (const [species, x, z, degrees] of pets) {
        const actor = settle([...window.__cover_pets.values()].find(({ pet }) => pet.species === species))
        place(actor.rig.root, x, z, degrees)
      }
      window.__vt.step(1000 / 30, 40)
    }, { ...shelter, gathering: GATHERING, pets: PETS })
    await page.screenshot({ path: path.join(RAW, `${layers}-shelter.png`), animations: 'allow' })
  } finally {
    await context.close()
  }
}

async function captureRaidLayer(browser, url, save, spec, errors) {
  const { width, height, raid, layers } = spec
  const { context, page } = await openGamePage(browser, url, save, width, height, errors)
  try {
    await page.evaluate(({ location, weapon }) => {
      const setup = document.getElementById('app').__vue_app__._instance.setupState
      setup.searchLocationId = location
      setup.startManualExpedition({
        locationId: location,
        loadout: { weapon, axe: true, bodyArmor: true, magazines: 3, firstAid: 3, companionId: null },
      })
    }, ARENA)
    await stepUntil(page, () => !!document.querySelector('.raid-3d-canvas canvas') && !document.querySelector('.raid-scene-loading') && !!window.__raid,
      'The 3D raid scene did not initialize')
    await page.addStyleTag({ content: `
      .raid-hud, .raid-vitals, .raid-minimap, .raid-weapon-dock, .raid-objective, .raid-boss,
      .raid-keyboard-hint, .raid-notice, .raid-loot-feed, .raid-combo-badge,
      .raid-world-ui, .raid-crosshair, .raid-desktop-actions, .raid-cinema-grain { display: none !important; }
      .raid-3d-canvas::after { display: none !important; }
    ` })

    // Open the boss cache the way a player does. The game then spawns the Frostspine King.
    await page.evaluate(() => {
      const { state } = window.__raid
      state.enemies.length = 0
      const cache = state.containers.find(container => container.bossCache)
      state.player.x = cache.x - 1
      state.player.z = cache.z
      dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }))
    })
    await stepUntil(page, () => window.__raid.state.enemies.some(enemy => enemy.boss), 'The boss did not spawn')

    // Place the boss in the arena, then convert the cover positions to ground positions around it.
    await page.evaluate(({ raid, bossAt, width, height }) => {
      dispatchEvent(new KeyboardEvent('keyup', { key: 'e' }))
      const { state, camera } = window.__raid
      const boss = state.enemies[0]
      const viewHeight = camera.top - camera.bottom
      const pixelsPerUnit = height * raid.zoom / viewHeight
      const ground = ([px, py]) => {
        const right = (px - raid.boss[0]) / pixelsPerUnit
        const up = (raid.boss[1] - py) / (pixelsPerUnit * Math.SQRT1_2)
        return { x: bossAt.x + (right - up) * Math.SQRT1_2, z: bossAt.z - (right + up) * Math.SQRT1_2 }
      }
      const centre = ground([width / 2, height / 2])
      const lookAt = camera.lookAt.bind(camera)
      camera.lookAt = target => {
        state.fog.visible.fill(1)
        state.fog.explored.fill(1)
        state.fog.version++
        camera.zoom = raid.zoom
        camera.position.set(centre.x + 14, Math.sqrt(14 * 14 * 2), centre.z + 14)
        lookAt(target.clone().set(centre.x, 0, centre.z))
      }
      Object.assign(boss, bossAt, { speed: 0, aiState: 'chase', cooldown: 99, alertLevel: 'spotted' })
      Object.assign(state.player, ground(raid.player))
      window.__coverStep = (ms, frames = 1) => {
        for (let i = 0; i < frames; i++) {
          state.player.angle = Math.atan2(boss.z - state.player.z, boss.x - state.player.x)
          boss.pursuitTimer = 9
          window.__vt.step(ms)
        }
      }
      window.__coverStep(1000 / 30, 50)

      // The King winds up its ice attack on its own. The spikes land where the player just was.
      boss.cooldown = 0
      const ice = ground(raid.ice)
      let aimed = false
      for (let i = 0; i < 200; i++) {
        window.__coverStep(1000 / 60)
        if (!aimed && boss.frostZones) {
          Object.assign(boss.frostZones[0], ice)
          aimed = true
        }
        if (aimed && boss.aiState === 'attack') return
      }
      throw new Error('The boss did not land its ice attack')
    }, { raid, bossAt: ARENA.boss, width, height })

    const ammo = await page.evaluate(() => window.__raid.state.magAmmo)
    await page.mouse.move(raid.boss[0], raid.boss[1] - 60)
    await page.evaluate(frames => window.__coverStep(1000 / 60, frames), ICE_TO_SHOT_FRAMES)
    await page.mouse.down()
    await page.evaluate(() => window.__coverStep(1000 / 60))
    await page.mouse.up()
    await page.evaluate(frames => window.__coverStep(1000 / 60, frames), SHOT_TO_STILL_FRAMES - 1)

    const after = await page.evaluate(() => {
      const { player, magAmmo, activeWeapon } = window.__raid.state
      return { hp: player.hp, maxHp: player.maxHp, magAmmo, activeWeapon }
    })
    assert.equal(after.activeWeapon, ARENA.weapon, 'The cover raid did not equip its weapon')
    assert(after.magAmmo < ammo, 'The cover raid weapon did not fire')
    assert.equal(after.hp, after.maxHp, 'The ice attack hit the player and tinted the screen red')
    await page.screenshot({ path: path.join(RAW, `${layers}-raid.png`), animations: 'allow' })
  } finally {
    await context.close()
  }
}

// Deterministic wind-blown snow over the ice half.
function snowSvg(width, height, maxXRatio) {
  let seed = 20261216
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const shapes = []
  for (let i = 0; i < 120; i++) {
    const x = rand() * width * maxXRatio
    const y = rand() * height
    const r = 1.1 + rand() * 3
    const opacity = (.22 + rand() * .5).toFixed(2)
    if (rand() > .5) {
      const len = 10 + rand() * 24
      shapes.push(`<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x - len * .72).toFixed(1)}" y2="${(y + len).toFixed(1)}" stroke="#eef8ff" stroke-width="${(r * .58).toFixed(1)}" stroke-linecap="round" opacity="${opacity}" />`)
    } else {
      shapes.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="#f2f9ff" opacity="${opacity}" />`)
    }
  }
  return shapes.join('')
}

async function composeCover(browser, cover, errors) {
  const { name, layers, width, height, layout, splitTop, splitBottom, raid, clean } = cover
  const image = layer => `data:image/png;base64,${fs.readFileSync(path.join(RAW, `${layers}-${layer}.png`)).toString('base64')}`
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  try {
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    const x1 = Math.round(width * splitTop / 100)
    const x2 = Math.round(width * splitBottom / 100)
    const seam = `x1="${x1}" y1="0" x2="${x2}" y2="${height}"`

    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: #0c1824; }
  .stage { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; }
  .half, .layer, .wash, .overlay { position: absolute; inset: 0; width: 100%; height: 100%; }
  .overlay, .wash { pointer-events: none; }
  .shelter { clip-path: polygon(${splitTop}% 0, 100% 0, 100% 100%, ${splitBottom}% 100%); }
  .raid { clip-path: polygon(0 0, ${splitTop}% 0, ${splitBottom}% 100%, 0 100%); }
  .shelter .layer { filter: contrast(1.05) saturate(1.1); }
  .raid .layer { filter: contrast(1.04) saturate(1.06); }
  .shelter .wash {
    background:
      radial-gradient(ellipse 34% 52% at 78% 56%, rgba(255, 176, 84, .10) 0%, rgba(255, 176, 84, 0) 100%),
      radial-gradient(ellipse 34% 68% at 78% 57%, rgba(24, 9, 5, 0) 48%, rgba(24, 9, 5, .66) 100%);
  }
  /* Night falls from the top of the ice half so the title reads. The mask keeps the boss lit. */
  .raid .wash {
    background:
      radial-gradient(ellipse 52% 56% at 17% 20%, rgba(6, 17, 31, .84) 0%, rgba(6, 17, 31, .62) 48%, rgba(6, 17, 31, 0) 100%),
      linear-gradient(180deg, rgba(6, 17, 31, .84) 0%, rgba(8, 24, 42, .64) 24%, rgba(10, 32, 54, .34) 42%, rgba(12, 40, 66, 0) 58%),
      linear-gradient(0deg, rgba(6, 17, 31, .62) 0%, rgba(6, 17, 31, 0) 20%);
    mask-image: radial-gradient(ellipse ${Math.round(height * .3)}px ${Math.round(height * .36)}px at ${raid.boss[0] + 40}px ${raid.boss[1] - 120}px, transparent 45%, #000 100%);
  }

  #cover-logo {
    position: absolute; z-index: 10; top: 6%; left: 4.2%; color: #f6fbff;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", "STZhongsong", serif;
  }
  #cover-logo .version-pill {
    display: inline-flex; align-items: center; padding: 10px 24px; margin-bottom: 19px;
    border: 1.8px solid rgba(255, 206, 120, .82); border-radius: 999px;
    background: linear-gradient(90deg, rgba(38, 24, 10, .86) 0%, rgba(16, 26, 40, .86) 100%);
    font: 700 36px/1 "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
    letter-spacing: .06em; color: #ffe09c;
    box-shadow: 0 8px 28px rgba(3, 10, 18, .58), 0 0 22px rgba(255, 190, 96, .22);
  }
  #cover-logo .main {
    font-weight: 900; font-size: 180px; line-height: 1.04; letter-spacing: .04em;
    background: linear-gradient(180deg, #ffffff 0%, #eef7ff 62%, #cbe5f8 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    filter: drop-shadow(0 4px 0 #2d4d66) drop-shadow(0 12px 30px rgba(4, 14, 26, .92));
  }
  #cover-logo .minor { display: flex; align-items: center; gap: 20px; margin-top: 10px; }
  #cover-logo .minor::before, #cover-logo .minor::after {
    content: ''; height: 2px; flex: 1;
    background: linear-gradient(90deg, rgba(168, 218, 248, .15), rgba(196, 232, 255, .88), rgba(168, 218, 248, .15));
  }
  #cover-logo .minor span {
    font-weight: 900; font-size: 74px; line-height: 1.1; letter-spacing: .24em; padding-left: .24em;
    color: #f0f8ff; text-shadow: 0 3px 0 #27445b, 0 8px 24px rgba(5, 16, 28, .92);
  }
  #cover-logo .update-hook {
    margin-top: 24px; white-space: nowrap;
    font: 700 37px/1.25 "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
    color: #ffe0ad; text-shadow: 0 3px 4px #0e1c2c, 0 8px 22px #030a12;
  }
  .classic #cover-logo .main { font-size: 150px; }
  .classic #cover-logo .minor span { font-size: 64px; }
  .classic #cover-logo .update-hook { font-size: 36px; }
  #cover-logo.clean { top: 9%; }
  #cover-logo.clean .main { font-size: 184px; }
  #cover-logo.clean .minor span { font-size: 78px; }
</style>
</head>
<body>
  <div class="stage ${layout}">
    <div class="half shelter"><img class="layer" src="${image('shelter')}" alt="" /><div class="wash"></div></div>
    <div class="half raid">
      <img class="layer" src="${image('raid')}" alt="" /><div class="wash"></div>
      <svg class="overlay" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${snowSvg(width, height, splitTop / 100)}</svg>
    </div>
    <svg class="overlay" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="seamGlow" x1="0" y1="0" x2="0" y2="${height}" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#8cd6ff" stop-opacity=".5" />
          <stop offset="45%" stop-color="#e4f6ff" stop-opacity=".95" />
          <stop offset="76%" stop-color="#ffd99a" stop-opacity=".95" />
          <stop offset="100%" stop-color="#ffb668" stop-opacity=".6" />
        </linearGradient>
        <filter id="glow" filterUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">
          <feGaussianBlur stdDeviation="11" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <line ${seam} stroke="#060f1a" stroke-opacity=".72" stroke-width="16" />
      <line ${seam} stroke="url(#seamGlow)" stroke-width="6" filter="url(#glow)" />
      <line ${seam} stroke="#ffffff" stroke-opacity=".9" stroke-width="2" />
    </svg>
    <div id="cover-logo"${clean ? ' class="clean"' : ''} aria-label="极寒末世模拟器${clean ? '' : ` ${VERSION_LABEL}`}">
      ${clean ? '' : `<div class="version-pill">${VERSION_LABEL}</div>`}
      <div class="main">极寒末世</div>
      <div class="minor"><span>模拟器</span></div>
      ${clean ? '' : `<div class="update-hook">${UPDATE_HOOK}</div>`}
    </div>
  </div>
</body>
</html>`

    await page.setContent(html, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    assert(await page.evaluate(() => [...document.images].every(img => img.naturalWidth > 0)), 'A cover image did not load')
    const bounds = await page.locator('#cover-logo').boundingBox()
    const seamAtLogo = x1 + (x2 - x1) * (bounds.y + bounds.height) / height
    assert(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width < seamAtLogo, 'The title does not fit in the ice half')
    assert.deepEqual(errors, [], `Browser errors during cover capture: ${errors.join('; ')}`)
    await page.screenshot({ path: path.join(OUT, `${name}.png`) })
    console.log(`${name}.png: ${width}x${height}; no browser errors`)
  } finally {
    await context.close()
  }
}

const option = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined
const only = option('--only')?.split(',')
const layer = option('--layer')
const covers = COVERS.filter(cover => !only || only.includes(cover.name))
assert(covers.length, `Unknown cover. Choose from: ${COVERS.map(cover => cover.name).join(', ')}`)

fs.mkdirSync(RAW, { recursive: true })
const errors = []
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--ignore-gpu-blocklist', '--window-size=1920,1200', '--hide-scrollbars', '--mute-audio'],
})
try {
  if (!process.argv.includes('--compose')) {
    const { server, url, load } = await startServer(true)
    try {
      const states = await buildStates(load)
      const hearth = await buildHearthSave(load, states.sanctuary)
      // Both 4:3 covers share one pair of layers.
      for (const spec of new Map(covers.map(cover => [cover.layers, cover])).values()) {
        if (layer !== 'raid') await captureShelterLayer(browser, url, hearth, spec, errors)
        if (layer !== 'shelter') await captureRaidLayer(browser, url, states.raidPrep, spec, errors)
      }
    } finally {
      await server.close()
    }
  }
  for (const cover of covers) await composeCover(browser, cover, errors)
} finally {
  await browser.close()
}
