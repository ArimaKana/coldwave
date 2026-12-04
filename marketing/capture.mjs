// Capture v0.4.2 update promotional covers directly from the live 3D game:
// combines an icy blizzard 3D extraction combat shot with a warm multi-room
// underground shelter diorama highlighting the new v0.4.2 furniture & characters,
// plus bold v0.4.2 update Songti typography.
// Run: node marketing/capture.mjs
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { ROOT, startServer } from '../trailer/vite.mjs'
import { buildStates } from '../trailer/states.mjs'

const OUT = path.join(ROOT, 'marketing')
const RAW = path.join(ROOT, 'artifacts/marketing')
const FPS = 30

const VARIANTS = [
  {
    name: 'cover-16x9',
    width: 1920,
    height: 1080,
    layout: 'wide',
    // Frame the right half prominently on v0.4.2 new rooms: RGB gaming desk, claw machine, figure cabinet, neon lamps, billiards + living room aquarium, cat condo & redesigned residents.
    shelter: { target: [2.2, -5.6], zoom: 2.48 },
    // Wide enough raid framing so companion, hero, 5-pellet shotgun tracers, fiery barrel blast, wolf & golden safe all sit cleanly in the lower-left.
    raid: { zoom: 1.12, shiftX: -28.5, shiftY: 16.5, scale: 1.0 },
    splitTop: 57,
    splitBottom: 47,
  },
  {
    name: 'cover-4x3',
    width: 1600,
    height: 1200,
    layout: 'classic',
    shelter: { target: [1.8, -6.8], zoom: 2.24 },
    raid: { zoom: .98, shiftX: -31.5, shiftY: 16.5, scale: 1.0 },
    splitTop: 55,
    splitBottom: 48,
  },
]

function installShelterCamera() {
  const controls = window.__controls
  const camera = controls.object
  controls.maxZoom = 8
  controls.enableDamping = false
  const base = camera.position.clone().set(46, Math.sqrt(46 * 46 * 2), 46)
  window.__coverFrame = ({ target, zoom }) => {
    controls.target.set(target[0], .7, target[1])
    camera.position.copyFrom(controls.target).add(base)
    camera.zoom = zoom
    camera.updateProjectionMatrix()
    camera.lookAt(controls.target)
    controls.update()
    const markers = document.querySelector('.map-markers')
    if (markers) markers.hidden = true
    window.__vt.step(1000 / 30)
  }
}

async function openGamePage(browser, url, save, width, height, errors) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
  const page = await context.newPage()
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
        .hud-top, .scene-tools, .game-dock, .toast-stack, .modal-backdrop, .tutorial-guide,
        .scene-mode-panel, .surface-region-layer, .surface-explore-hint { visibility: hidden !important; }`
      document.head.appendChild(style)
    })
  }, { save, height })
  await page.addInitScript({ path: path.join(ROOT, 'trailer/runtime.js') })
  await page.goto(url)
  for (let i = 0; ; i++) {
    if (await page.evaluate(() => !!document.querySelector('.scene-canvas canvas') && !document.querySelector('.scene-state'))) break
    assert(i < 2400, 'The shelter 3D scene did not initialize')
    await page.evaluate(dt => window.__vt.step(dt), 1000 / FPS)
    await page.waitForTimeout(15)
  }
  return { context, page }
}

async function captureShelterLayer(browser, url, lateSave, variant, errors) {
  const { width, height, shelter, name } = variant
  const { context, page } = await openGamePage(browser, url, lateSave, width, height, errors)
  try {
    await page.evaluate(installShelterCamera)
    await page.evaluate(spec => window.__coverFrame(spec), shelter)
    for (let i = 0; i < 6; i++) {
      await page.evaluate(({ dt, count }) => window.__vt.step(dt, count), { dt: 1000 / FPS, count: 150 })
    }
    await page.evaluate(spec => window.__coverFrame(spec), shelter)
    const rawPath = path.join(RAW, `${name}-shelter.png`)
    await page.screenshot({ path: rawPath, animations: 'allow' })
    return rawPath
  } finally {
    await context.close()
  }
}

async function captureRaidLayer(browser, url, raidSave, variant, errors) {
  const { width, height, raid, name } = variant
  const { context, page } = await openGamePage(browser, url, raidSave, width, height, errors)
  try {
    await page.evaluate(() => {
      const setup = document.getElementById('app').__vue_app__._instance.setupState
      setup.searchLocationId = 'powerPlant'
      setup.startManualExpedition({
        locationId: 'powerPlant',
        loadout: { weapon: 'shotgun', axe: true, ammo: 12, firstAid: 3, companionId: 'survivor-13' },
      })
    })
    for (let i = 0; ; i++) {
      if (await page.evaluate(() => !!document.querySelector('.raid-3d-canvas canvas') && !document.querySelector('.raid-scene-loading') && !!window.__raid)) break
      assert(i < 2400, 'The 3D raid scene did not initialize')
      await page.evaluate(dt => window.__vt.step(dt), 1000 / FPS)
      await page.waitForTimeout(15)
    }

    await page.addStyleTag({ content: `
      .raid-hud, .raid-vitals, .raid-minimap, .raid-weapon-dock, .raid-objective,
      .raid-keyboard-hint, .raid-notice, .raid-loot-feed, .raid-combo-badge,
      .raid-world-ui, .raid-crosshair, .raid-desktop-actions, .raid-cinema-grain { display: none !important; }
    ` })

    // Stage a tight, dramatic blizzard firefight around Barrel #1 (14, 11.5) & Golden Safe (18, 13).
    const aimScreen = await page.evaluate(zoom => {
      const { state, camera, host } = window.__raid
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      const barrel = state.barrels[0]
      state.player.x = barrel.x - 2.4
      state.player.z = barrel.z + 2.1
      state.player.angle = Math.atan2(barrel.z - state.player.z, barrel.x - state.player.x)
      if (state.companion) {
        state.companion.x = state.player.x - 1.25
        state.companion.z = state.player.z + .85
        state.companion.angle = state.player.angle
      }
      const raiders = state.enemies.filter(e => e.kind === 'raider')
      const beasts = state.enemies.filter(e => e.kind !== 'raider')
      const r1 = raiders[0] ?? state.enemies[0]
      const r2 = raiders[1] ?? state.enemies[1]
      const wolf = beasts[0] ?? state.enemies[2]
      for (const e of state.enemies) {
        if (e !== r1 && e !== r2 && e !== wolf) { e.x = 33; e.z = 32; e.alertLevel = 'none'; e.aiState = 'patrol' }
      }
      if (r1) {
        r1.x = barrel.x + .8; r1.z = barrel.z - .6; r1.hp = 80
        r1.angle = Math.atan2(state.player.z - r1.z, state.player.x - r1.x)
        r1.alertLevel = 'spotted'; r1.aiState = 'chase'; r1.pursuitTimer = 8
      }
      if (wolf) {
        wolf.x = barrel.x + 1.1; wolf.z = barrel.z + 1.35; wolf.hp = 60
        wolf.angle = Math.atan2(state.player.z - wolf.z, state.player.x - wolf.x)
        wolf.alertLevel = 'spotted'; wolf.aiState = 'chase'; wolf.pursuitTimer = 8
      }
      if (r2) {
        r2.x = barrel.x + 3.8; r2.z = barrel.z + 1.2; r2.hp = 80
        r2.angle = Math.atan2(state.player.z - r2.z, state.player.x - r2.x)
        r2.alertLevel = 'spotted'; r2.aiState = 'chase'; r2.pursuitTimer = 8
      }
      window.__vt.step(1000 / 30, 14)
      const bounds = host.getBoundingClientRect()
      const p = camera.project(camera.position.clone().set(barrel.x, .75, barrel.z))
      return [bounds.left + (p.x + 1) * bounds.width / 2, bounds.top + (1 - p.y) * bounds.height / 2]
    }, raid.zoom)

    await page.mouse.move(aimScreen[0], aimScreen[1])
    await page.evaluate(dt => window.__vt.step(dt, 2), 1000 / FPS)
    await page.mouse.down()
    await page.mouse.up()
    await page.evaluate(dt => window.__vt.step(dt, 3), 1000 / FPS)

    const rawPath = path.join(RAW, `${name}-raid.png`)
    await page.screenshot({ path: rawPath, animations: 'allow' })
    return rawPath
  } finally {
    await context.close()
  }
}

// Deterministic angled snow flecks over the ice half to strengthen the -58°C blizzard feel in a still cover.
function snowFlakesSvg(width, height, maxXRatio) {
  let seed = 20261126
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const shapes = []
  for (let i = 0; i < 110; i++) {
    const x = rand() * width * maxXRatio
    const y = rand() * height
    const r = 1.1 + rand() * 3.2
    const op = (.24 + rand() * .56).toFixed(2)
    const streak = rand() > .58
    if (streak) {
      const len = 8 + rand() * 18
      shapes.push(`<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x - len * .65).toFixed(1)}" y2="${(y + len).toFixed(1)}" stroke="#eef8ff" stroke-width="${(r * .58).toFixed(1)}" stroke-linecap="round" opacity="${op}" />`)
    } else {
      shapes.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="#f2f9ff" opacity="${op}" />`)
    }
  }
  return shapes.join('')
}

async function composeCover(browser, shelterPath, raidPath, variant, errors) {
  const { name, width, height, layout, splitTop, splitBottom, raid } = variant
  const shelterData = `data:image/png;base64,${fs.readFileSync(shelterPath).toString('base64')}`
  const raidData = `data:image/png;base64,${fs.readFileSync(raidPath).toString('base64')}`
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  try {
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))

    const x1 = Math.round(width * splitTop / 100)
    const x2 = Math.round(width * splitBottom / 100)
    const snowSvg = snowFlakesSvg(width, height, splitTop / 100)

    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: #0c1824; }
  .stage { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; }
  .clip-shelter {
    position: absolute; inset: 0;
    clip-path: polygon(${splitTop}% 0%, 100% 0%, 100% 100%, ${splitBottom}% 100%);
  }
  .clip-raid {
    position: absolute; inset: 0; background: #1d3242;
    clip-path: polygon(0% 0%, ${splitTop}% 0%, ${splitBottom}% 100%, 0% 100%);
  }
  .layer { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
  .shelter-layer { filter: contrast(1.06) saturate(1.12); }
  .raid-layer {
    transform: translate(${raid.shiftX}%, ${raid.shiftY}%) scale(${raid.scale});
    transform-origin: center center;
    filter: contrast(1.08) saturate(1.12);
  }
  /* Cold arctic blue wash seamlessly hiding the top shift edge and setting the -58°C blizzard tone. */
  .raid-frost-wash {
    position: absolute; inset: 0; pointer-events: none;
    background:
      linear-gradient(180deg, #091522 0%, #0b1b2b 19%, rgba(13, 33, 52, .80) 37%, rgba(28, 60, 86, .16) 57%, rgba(14, 34, 52, .12) 100%),
      radial-gradient(ellipse 68% 60% at 24% 26%, rgba(9, 22, 38, .62) 0%, rgba(9, 22, 38, 0) 100%);
  }
  .classic .raid-frost-wash {
    background:
      linear-gradient(180deg, #08131f 0%, #0a1828 21%, rgba(12, 30, 48, .82) 39%, rgba(24, 52, 76, .14) 58%, rgba(12, 28, 44, .12) 100%);
  }

  .wide .scrim {
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(ellipse 58% 54% at 22% 24%, rgba(6, 15, 26, .62) 0%, rgba(6, 15, 26, 0) 100%),
      radial-gradient(ellipse 52% 62% at 80% 56%, rgba(255, 178, 88, .13) 0%, rgba(255, 178, 88, 0) 72%);
  }
  .classic .scrim {
    position: absolute; inset: 0; pointer-events: none;
    background:
      linear-gradient(180deg, rgba(6, 15, 26, .94) 0%, rgba(8, 19, 32, .82) 31%, rgba(8, 19, 32, .20) 47%, rgba(8, 19, 32, 0) 58%),
      radial-gradient(ellipse 50% 52% at 78% 72%, rgba(255, 178, 88, .12) 0%, rgba(255, 178, 88, 0) 70%);
  }

  .seam-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }

  /* Bold Songti SC / Noto Serif SC 900 Black v0.4.2 Update hero title lockup. */
  #cover-logo {
    position: absolute; z-index: 10; color: #f6fbff;
    font-family: "Songti SC", "Noto Serif SC", "Source Han Serif SC", "STZhongsong", serif;
  }
  #cover-logo .version-pill {
    display: inline-flex; align-items: center; gap: 12px;
    padding: 10px 26px; margin-bottom: 18px;
    border: 1.8px solid rgba(255, 206, 120, .82); border-radius: 999px;
    background: linear-gradient(90deg, rgba(38, 24, 10, .86) 0%, rgba(16, 26, 40, .86) 100%);
    backdrop-filter: blur(8px);
    font: 700 24px/1 "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
    letter-spacing: .18em; color: #ffe09c;
    box-shadow: 0 8px 28px rgba(3, 10, 18, .58), 0 0 22px rgba(255, 190, 96, .22);
  }
  #cover-logo .version-pill i {
    width: 10px; height: 10px; border-radius: 50%; background: #ffbe5c;
    box-shadow: 0 0 12px #ffbe5c;
  }
  #cover-logo .main {
    font-weight: 900; font-size: 146px; line-height: 1.04; letter-spacing: .04em; white-space: nowrap;
    background: linear-gradient(180deg, #ffffff 0%, #eef7ff 62%, #cbe5f8 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    filter: drop-shadow(0 4px 0 #2d4d66) drop-shadow(0 12px 30px rgba(4, 14, 26, .92));
  }
  #cover-logo .minor {
    display: flex; align-items: center; gap: 20px; margin-top: 14px;
  }
  #cover-logo .minor::before, #cover-logo .minor::after {
    content: ''; height: 2px; flex: 1;
    background: linear-gradient(90deg, rgba(168, 218, 248, .15), rgba(196, 232, 255, .88), rgba(168, 218, 248, .15));
  }
  #cover-logo .minor span {
    font-weight: 900; font-size: 52px; line-height: 1.1; letter-spacing: .34em; padding-left: .34em;
    color: #f0f8ff; text-shadow: 0 3px 0 #27445b, 0 8px 24px rgba(5, 16, 28, .92);
  }
  #cover-logo .update-hook {
    margin-top: 18px;
    font: 900 44px/1.18 "Songti SC", "Noto Serif SC", "Source Han Serif SC", serif;
    letter-spacing: .09em; white-space: nowrap;
    background: linear-gradient(90deg, #a6e2ff 0%, #ffffff 48%, #ffd788 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    filter: drop-shadow(0 3px 0 rgba(14, 28, 44, .95)) drop-shadow(0 8px 22px rgba(3, 10, 18, .95));
  }
  #cover-logo .feature-chips {
    margin-top: 18px; display: flex; flex-wrap: wrap; gap: 10px 12px;
    font: 600 20px/1 "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
    letter-spacing: .10em;
  }
  #cover-logo .chip {
    display: inline-flex; align-items: center; gap: 9px;
    padding: 9px 16px; border-radius: 10px;
    background: rgba(8, 21, 35, .78);
    border: 1.2px solid rgba(176, 220, 250, .36);
    color: #ecf6ff;
    box-shadow: 0 6px 20px rgba(3, 10, 18, .55);
  }
  #cover-logo .chip b { width: 7px; height: 7px; border-radius: 50%; display: block; }
  #cover-logo .chip.ice b { background: #8be0ff; box-shadow: 0 0 8px #8be0ff; }
  #cover-logo .chip.combat b { background: #ff9a68; box-shadow: 0 0 8px #ff9a68; }
  #cover-logo .chip.warm b { background: #ffd882; box-shadow: 0 0 8px #ffd882; }

  #cover-logo.wide { left: 68px; top: 44px; width: 760px; }
  #cover-logo.wide .minor { max-width: 610px; }
  #cover-logo.classic { left: 0; right: 0; top: 34px; width: 1080px; margin: 0 auto; text-align: center; }
  #cover-logo.classic .main { font-size: 148px; }
  #cover-logo.classic .minor { max-width: 680px; margin: 12px auto 0; }
  #cover-logo.classic .minor span { font-size: 50px; }
  #cover-logo.classic .update-hook { margin-top: 14px; font-size: 46px; }
  #cover-logo.classic .feature-chips { justify-content: center; margin-top: 16px; }
</style>
</head>
<body>
  <div class="stage ${layout}">
    <div class="clip-shelter">
      <img class="layer shelter-layer" src="${shelterData}" alt="" />
    </div>
    <div class="clip-raid">
      <img class="layer raid-layer" src="${raidData}" alt="" />
      <div class="raid-frost-wash"></div>
      <svg class="seam-svg" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${snowSvg}</svg>
    </div>
    <div class="scrim"></div>
    <svg class="seam-svg" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="seamShadow" x1="0" y1="0" x2="0" y2="${height}" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#060f1a" stop-opacity="${layout === 'classic' ? '0' : '0.68'}" />
          <stop offset="${layout === 'classic' ? '36%' : '10%'}" stop-color="#060f1a" stop-opacity="${layout === 'classic' ? '0' : '0.72'}" />
          <stop offset="${layout === 'classic' ? '48%' : '50%'}" stop-color="#060f1a" stop-opacity="0.72" />
          <stop offset="100%" stop-color="#060f1a" stop-opacity="0.72" />
        </linearGradient>
        <linearGradient id="seamGlow" x1="0" y1="0" x2="0" y2="${height}" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#8cd6ff" stop-opacity="${layout === 'classic' ? '0' : '0.28'}" />
          <stop offset="${layout === 'classic' ? '37%' : '26%'}" stop-color="#d8f2ff" stop-opacity="${layout === 'classic' ? '0' : '0.92'}" />
          <stop offset="${layout === 'classic' ? '49%' : '48%'}" stop-color="#e4f6ff" stop-opacity="0.94" />
          <stop offset="72%" stop-color="#ffd99a" stop-opacity="0.92" />
          <stop offset="100%" stop-color="#ffb668" stop-opacity="0.34" />
        </linearGradient>
        <linearGradient id="seamCore" x1="0" y1="0" x2="0" y2="${height}" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="${layout === 'classic' ? '0' : '0.55'}" />
          <stop offset="${layout === 'classic' ? '38%' : '22%'}" stop-color="#ffffff" stop-opacity="${layout === 'classic' ? '0' : '0.9'}" />
          <stop offset="${layout === 'classic' ? '50%' : '60%'}" stop-color="#ffffff" stop-opacity="0.9" />
          <stop offset="100%" stop-color="#fff4e0" stop-opacity="0.55" />
        </linearGradient>
        <filter id="glow" x="-40%" y="-10%" width="180%" height="120%">
          <feGaussianBlur stdDeviation="10" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <line x1="${x1}" y1="-10" x2="${x2}" y2="${height + 10}" stroke="url(#seamShadow)" stroke-width="14" />
      <line x1="${x1}" y1="-10" x2="${x2}" y2="${height + 10}" stroke="url(#seamGlow)" stroke-width="5" filter="url(#glow)" />
      <line x1="${x1}" y1="-10" x2="${x2}" y2="${height + 10}" stroke="url(#seamCore)" stroke-width="1.6" />
    </svg>
    <div id="cover-logo" class="${layout}" aria-label="极寒末世模拟器 v0.4.2 重磅更新">
      <div class="version-pill"><i></i>v0.4.2 重磅更新</div>
      <div class="main">极寒末世</div>
      <div class="minor"><span>模拟器</span></div>
      <div class="update-hook">3D 实时搜打撤上线</div>
      <div class="feature-chips">
        <span class="chip ice"><b></b>地上县城 · 地下避难所</span>
        <span class="chip combat"><b></b>新枪斧 · 7 大废墟</span>
        <span class="chip warm"><b></b>新家具 · 免费换材质</span>
      </div>
    </div>
  </div>
</body>
</html>`

    await page.setContent(html, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    const bounds = await page.locator('#cover-logo').boundingBox()
    assert(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= width && bounds.y + bounds.height <= height, 'Title logo exceeded cover bounds')
    assert.deepEqual(errors, [], `Browser errors during cover capture: ${errors.join('; ')}`)
    const outPath = path.join(OUT, `${name}.png`)
    await page.screenshot({ path: outPath })
    console.log(`${name}.png: ${width}x${height}; v0.4.2 update dual-world cover; no browser errors`)
  } finally {
    await context.close()
  }
}

fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(RAW, { recursive: true })
const { server, url, load } = await startServer(true)
let browser
try {
  const states = await buildStates(load)
  browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--ignore-gpu-blocklist', '--window-size=1920,1200', '--hide-scrollbars', '--mute-audio'],
  })
  for (const variant of VARIANTS) {
    const errors = []
    const shelterPath = await captureShelterLayer(browser, url, states.late43, variant, errors)
    const raidPath = await captureRaidLayer(browser, url, states.raidPrep, variant, errors)
    await composeCover(browser, shelterPath, raidPath, variant, errors)
  }
} finally {
  await browser?.close()
  await server.close()
}
