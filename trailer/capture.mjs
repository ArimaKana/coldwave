// Renders every trailer shot from the live game, frame by frame.
//   node trailer/capture.mjs [--only id,id] [--preview [--stills 0.5,2]]
// Frames are captured at 3840×2160 and downsampled into 1080p30 shot clips in
// artifacts/trailer/shots. --preview writes key stills (or the --stills times,
// in seconds from each shot's bar line) to artifacts/trailer/preview instead.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { FPS, HEIGHT, WIDTH, schedule } from './timeline.mjs'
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
    if (spec.pet) {
      const center = window.__shelterPetCenter?.(spec.pet)
      if (!center) return null
      const v = camera.project(camera.position.clone().set(center[0], center[1], center[2]))
      return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]
    }
    if (spec.world) {
      const v = camera.project(camera.position.clone().set(...spec.world))
      return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]
    }
    let elements = [...document.querySelectorAll(spec.sel)]
    if (spec.text) elements = elements.filter(e => e.textContent.includes(spec.text))
    let element = elements[0]
    if (element && spec.child) element = element.querySelector(spec.child)
    if (!element) return null
    if (spec.scroll) element.scrollIntoView({ block: 'center', inline: 'center' })
    const r = element.getBoundingClientRect()
    return [r.left + r.width / 2 + (spec.dx ?? 0), r.top + r.height / 2 + (spec.dy ?? 0)]
  }
  window.__trailerSetup = () => document.getElementById('app').__vue_app__._instance.setupState
  window.__trailerGame = () => window.__trailerSetup().game
}

// Deterministic live 3D ExtractionGame choreography driven with real keyboard/mouse inputs.
async function captureRaidShot(page, cdp, shot, cssWidth, cssHeight) {
  const { locationId, loadout, mode } = shot.raid
  await page.evaluate(payload => {
    const setup = window.__trailerSetup()
    setup.searchLocationId = payload.locationId
    setup.startManualExpedition(payload)
  }, { locationId, loadout })

  for (let i = 0; !(await page.evaluate(() => !!document.querySelector('.raid-3d-canvas canvas') && !document.querySelector('.raid-scene-loading') && !!window.__raid)); i++) {
    if (i > 4000) throw new Error(`[${shot.id}] the 3D raid scene did not load`)
    await page.evaluate(dt => window.__vt.step(dt), 1000 / FPS)
    await page.waitForTimeout(15)
  }

  // Stage actors cleanly on the real 48x48 multi-zone Duckov maps so every shot,
  // recoil burst, loot pickup, instant heal/reload, defibrillator revive and extraction is 100% live engine gameplay.
  const plan = await page.evaluate(mode => {
    const { state, camera, host } = window.__raid
    const projectWorld = (x, y, z) => {
      const bounds = host.getBoundingClientRect()
      const p = camera.project(camera.position.clone().set(x, y, z))
      return [bounds.left + (p.x + 1) * bounds.width / 2, bounds.top + (1 - p.y) * bounds.height / 2]
    }
    window.__raidProject = projectWorld
    window.__raidInfo = () => ({
      player: {
        x: state.player.x, z: state.player.z, hp: state.player.hp, maxHp: state.player.maxHp,
        activeWeapon: state.activeWeapon, ammo: state.ammo, magAmmo: state.magAmmo, firstAid: state.firstAid,
      },
      companion: state.companion ? { x: state.companion.x, z: state.companion.z, hp: state.companion.hp, maxHp: state.companion.maxHp } : null,
      defibrillatorReady: state.defibrillatorReady,
      status: state.status,
      kills: state.kills,
      searched: state.searched,
      searchProgress: state.searchProgress,
      extractionProgress: state.extractionProgress,
      barrels: state.barrels.map(b => ({ id: b.id, x: b.x, z: b.z, exploded: b.exploded })),
      containers: state.containers.map(c => ({ id: c.id, x: c.x, z: c.z, opened: c.opened, rare: c.rare, kind: c.kind })),
      enemies: state.enemies.map(e => ({ id: e.id, kind: e.kind, x: e.x, z: e.z, hp: e.hp, elite: !!e.elite })),
    })

    if (mode === 'rifle_armor') {
      // Power Plant Cooling Tower North Yard (x: 15..30, z: 12.6 — clear corridor between sandbag at z=11.2 and wall at z=15!):
      // Showcases 0.5s Snowfield Rifle rapid-fire + recoil kick, Body Armor 30% reduction, Recon Drone & Wheelbot!
      state.player.x = 15.6
      state.player.z = 12.6
      state.player.angle = 0
      if (state.companion) {
        state.companion.x = 14.3
        state.companion.z = 13.1
        state.companion.angle = 0
      }
      if (state.drone) {
        state.drone.x = 16.8
        state.drone.z = 11.5
      }
      if (state.wheelbot) {
        state.wheelbot.x = 16.2
        state.wheelbot.z = 13.4
        state.wheelbot.angle = 0
      }
      const raiders = state.enemies.filter(e => e.kind === 'raider')
      const beasts = state.enemies.filter(e => e.kind !== 'raider')
      const r1 = raiders[0] ?? state.enemies[0]
      const r2 = raiders[1] ?? state.enemies[1]
      const wolf = beasts[0] ?? state.enemies[2]
      const r3 = raiders[2] ?? state.enemies[3]
      for (const e of state.enemies) {
        if (e !== r1 && e !== r2 && e !== wolf && e !== r3) {
          e.x = 44; e.z = 42; e.alertLevel = 'none'; e.aiState = 'patrol'
        }
      }
      const placeEnemy = (e, x, z, hp) => {
        if (!e) return
        e.x = x; e.z = z; e.hp = hp; e.maxHp = Math.max(e.maxHp, hp)
        e.angle = Math.atan2(state.player.z - z, state.player.x - x)
        e.alertLevel = 'spotted'; e.aiState = 'chase'; e.pursuitTimer = 10
      }
      placeEnemy(r1, 21.8, 12.6, 78)
      placeEnemy(wolf, 20.2, 13.3, 52)
      placeEnemy(r2, 25.4, 12.4, 82)
      placeEnemy(r3, 28.4, 12.8, 86)
      state.notice = { text: '雪原步枪 0.5 秒连射 · 防弹衣减伤 30%', ttl: 2.2 }
      return {
        enemyIds: [wolf?.id, r1?.id, r2?.id, r3?.id].filter(Boolean),
      }
    }

    if (mode === 'loot_use') {
      // Cold Open in Power Plant Main Turbine Hall around the Military Crate (24.5, 24.0):
      // Beat 1 (0.0-1.65s): Low 44 HP, holding red Fire Axe with empty rifle 0/0 & firstAid 0 -> walks up and opens crate (E).
      // Beat 2 (1.65-2.60s): Crate pops BOTH rifleAmmo [可用] + firstAid [可用] -> auto-switches to Snowfield Rifle (05/00) & lights up 急救 1!
      // Beat 3 (2.60-3.35s): Presses Q -> clean green heal wave (+38, 44 -> 82 HP) with zero enemy interruption!
      // Beat 4 (3.35-8.53s): Enemies rush down the clear south lane -> player unleashes all 5 freshly looted rifle rounds for 3 clean kills!
      const crate = state.containers.find(c => c.kind === 'military' && Math.hypot(c.x - 24.5, c.z - 24.0) < 3) ?? state.containers[0]
      state.player.x = crate.x - 2.35
      state.player.z = crate.z + .50
      state.player.angle = Math.atan2(crate.z - state.player.z, crate.x - state.player.x)
      state.player.hp = 44
      state.ammo = 0
      state.carriedAmmo = 0
      state.lootedAmmo = 0
      state.magAmmo = 0
      state.firstAid = 0
      state.carriedFirstAid = 0
      state.activeWeapon = 'axe'
      state.kills = 2
      state.searched = 1
      // Constant 0.08 roll is call-count invariant and guarantees BOTH rifleAmmo (0.08 < 0.36 & < 0.42) AND firstAid (0.08 < 0.10)!
      state.rng = () => .08

      const wolf = state.enemies.find(e => e.kind === 'wolf') ?? state.enemies[0]
      const raiders = state.enemies.filter(e => e.kind === 'raider' && e !== wolf)
      const raider1 = raiders[0] ?? state.enemies[1]
      const raider2 = raiders[1] ?? state.enemies[2]
      for (const e of state.enemies) {
        if (e !== wolf && e !== raider1 && e !== raider2) {
          e.x = 44; e.z = 42; e.alertLevel = 'none'; e.aiState = 'patrol'
        }
      }
      if (wolf) {
        wolf.x = crate.x + 4.8; wolf.z = crate.z + 1.8; wolf.hp = 52
        wolf.angle = 0; wolf.sightRange = 2.2; wolf.hearingRange = 1
        wolf.alertLevel = 'none'; wolf.aiState = 'patrol'
      }
      if (raider1) {
        raider1.x = crate.x + 6.4; raider1.z = crate.z + 1.6; raider1.hp = 82
        raider1.angle = 0; raider1.sightRange = 2.2; raider1.hearingRange = 1
        raider1.alertLevel = 'none'; raider1.aiState = 'patrol'
      }
      if (raider2) {
        raider2.x = crate.x + 8.0; raider2.z = crate.z + 1.8; raider2.hp = 82
        raider2.angle = 0; raider2.sightRange = 2.2; raider2.hearingRange = 1
        raider2.alertLevel = 'none'; raider2.aiState = 'patrol'
      }
      state.notice = { text: '弹药与急救包已耗尽 · 搜刮军备箱就地补给', ttl: 1.55 }
      return {
        crateId: crate.id,
        cratePos: { x: crate.x, z: crate.z },
        standSpot: { x: crate.x - 1.15, z: crate.z + .35 },
        enemyIds: [wolf?.id, raider1?.id, raider2?.id].filter(Boolean),
      }
    }

    // defib_extract: Fire Station West Apron (x: 2..12.2, z: 20..28 — obstacle-free outside the x=13 wall!) right before Extraction Beacon (2, 24)!
    // Companion Chen Mo is downed (hp=0) at (6.4, 24.0). Player clears two threats, sprints to Chen Mo,
    // holds V to revive him with Defibrillator (1.8s), then both sprint to green Extraction Beacon (2, 24) and hold F!
    const exit = { x: 2, z: 24 }
    state.player.x = 9.4
    state.player.z = 24.4
    state.player.angle = Math.PI
    state.kills = 4
    state.searched = 3
    state.elapsed = 84
    if (state.companion) {
      state.companion.x = 6.4
      state.companion.z = 24.0
      state.companion.hp = 0
      state.companion.angle = 0
    }
    const guard1 = state.enemies.find(e => e.kind === 'wolf') ?? state.enemies[0]
    const guard2 = state.enemies.find(e => e !== guard1 && e.kind === 'raider') ?? state.enemies[1]
    for (const e of state.enemies) {
      if (e !== guard1 && e !== guard2) { e.x = 44; e.z = 42; e.alertLevel = 'none'; e.aiState = 'patrol' }
    }
    if (guard1) {
      guard1.x = 8.2; guard1.z = 22.3; guard1.hp = 38
      guard1.angle = Math.atan2(state.player.z - guard1.z, state.player.x - guard1.x)
      guard1.alertLevel = 'spotted'; guard1.aiState = 'chase'; guard1.pursuitTimer = 10
    }
    if (guard2) {
      guard2.x = 8.4; guard2.z = 26.3; guard2.hp = 44
      guard2.angle = Math.atan2(state.player.z - guard2.z, state.player.x - guard2.x)
      guard2.alertLevel = 'spotted'; guard2.aiState = 'chase'; guard2.pursuitTimer = 10
    }
    state.notice = { text: '陈默倒地 · 清敌后靠近按住 V 启动除颤仪', ttl: 2.2 }
    return {
      guardIds: [guard1?.id, guard2?.id].filter(Boolean),
      exit,
    }
  }, mode)

  // Warm up camera follow & fog reveal before frame 0.
  for (let i = 0; i < 18; i++) {
    await page.evaluate(dt => window.__vt.step(dt), 1000 / FPS)
  }
  await page.evaluate(() => document.querySelector('.raid-map-area')?.focus({ preventScroll: true }))

  const pressed = new Set()
  const moveKeys = ['w', 'a', 's', 'd']
  let lastMoveSig = ''
  let keyChanges = 0
  let lastKeyFrame = -100
  const setKeys = async (nextKeys, frameIdx = 0, force = false) => {
    const want = new Set(nextKeys)
    const sig = moveKeys.filter(k => want.has(k)).join('')
    if (!force && sig !== lastMoveSig && sig !== '' && lastMoveSig !== '' && frameIdx - lastKeyFrame < 8) {
      for (const k of moveKeys) {
        if (lastMoveSig.includes(k)) want.add(k)
        else want.delete(k)
      }
    }
    const finalSig = moveKeys.filter(k => want.has(k)).join('')
    if (finalSig !== lastMoveSig) { keyChanges++; lastMoveSig = finalSig; lastKeyFrame = frameIdx }
    for (const k of [...pressed]) {
      if (!want.has(k)) { await page.keyboard.up(k); pressed.delete(k) }
    }
    for (const k of want) {
      if (!pressed.has(k)) { await page.keyboard.down(k); pressed.add(k) }
    }
  }
  const steerTo = (from, to, sprint = false, stopRadius = .42) => {
    const dx = to.x - from.x, dz = to.z - from.z
    const d = Math.hypot(dx, dz)
    if (d <= stopRadius) return []
    const horiz = (dx - dz) * Math.SQRT1_2 / d
    const vert = (dx + dz) * Math.SQRT1_2 / d
    const keys = []
    if (horiz > .42) keys.push('d')
    else if (horiz < -.42) keys.push('a')
    if (vert > .42) keys.push('s')
    else if (vert < -.42) keys.push('w')
    if (!keys.length) {
      if (Math.abs(horiz) >= Math.abs(vert)) keys.push(horiz > 0 ? 'd' : 'a')
      else keys.push(vert > 0 ? 's' : 'w')
    }
    if (sprint) keys.push('Shift')
    return keys
  }
  const mouse = { x: cssWidth * .55, y: cssHeight * .46, initialized: false }
  const aimSmoothAtWorld = async (x, y, z, rate = .28) => {
    const pt = await page.evaluate(([wx, wy, wz]) => window.__raidProject(wx, wy, wz), [x, y, z])
    const tx = clamp(pt[0], 40, cssWidth - 40), ty = clamp(pt[1], 40, cssHeight - 40)
    if (!mouse.initialized) { mouse.x = tx; mouse.y = ty; mouse.initialized = true }
    else { mouse.x += (tx - mouse.x) * rate; mouse.y += (ty - mouse.y) * rate }
    await page.mouse.move(mouse.x, mouse.y)
  }

  const frames = Math.round(shot.duration * FPS), first = -shot.lead
  const index = t => Math.max(0, Math.min(frames - 1, Math.round((t - first) * FPS)))
  const stills = !preview ? null : stillTimes ? new Set(stillTimes.map(index))
    : new Set([0, Math.floor(frames * .22), Math.floor(frames * .48), Math.floor(frames * .72), Math.floor(frames * .9), frames - 1])
  const output = preview ? null : encoder(path.join(OUT, 'shots', `${shot.id}.mp4`))
  const started = Date.now()
  let dodged = false
  let crateOpenedAt = -1
  let healed = false
  let wokeEnemies = false
  let reachedExit = false
  let lastShotAt = -10
  let stuckFrames = 0
  let prevPos = null

  for (let i = 0; i < frames; i++) {
    const t = first + i / FPS
    const info = await page.evaluate(() => window.__raidInfo())
    if (prevPos && moveKeys.some(k => pressed.has(k))) {
      const moved = Math.hypot(info.player.x - prevPos.x, info.player.z - prevPos.z)
      if (moved < .015) stuckFrames++
    }
    prevPos = { x: info.player.x, z: info.player.z }

    if (mode === 'rifle_armor') {
      const alive = plan.enemyIds.map(id => info.enemies.find(e => e.id === id)).filter(e => e && e.hp > 0)
      if (alive.length > 0) {
        const target = alive[0]
        await aimSmoothAtWorld(target.x, .82, target.z, .32)
        if (!dodged && t >= 1.35) {
          await setKeys(['a', 'Shift'], i, true)
          await page.keyboard.press('c')
          dodged = true
        } else if (t >= .35 && t < 1.35) {
          await setKeys(steerTo(info.player, { x: 18.0, z: 12.6 }, false, .45), i)
        } else if (t >= 1.85 && t < 3.85) {
          await setKeys(steerTo(info.player, { x: 22.2, z: 12.8 }, false, .55), i)
        } else {
          await setKeys([], i, true)
        }
        // Showcase exact 0.50s Snowfield Rifle rapid-fire cadence & recoil!
        if (t >= .20 && t - lastShotAt >= .50) {
          await page.mouse.down(); await page.mouse.up()
          lastShotAt = t
        }
      } else {
        const advanceSpot = { x: 26.8, z: 12.8 }
        await aimSmoothAtWorld(advanceSpot.x, .75, advanceSpot.z, .22)
        await setKeys(steerTo(info.player, advanceSpot, true, .5), i)
      }
    } else if (mode === 'loot_use') {
      const crate = info.containers.find(c => c.id === plan.crateId)
      const alive = plan.enemyIds.map(id => info.enemies.find(e => e.id === id)).filter(e => e && e.hp > 0)
      if (crate && !crate.opened) {
        await aimSmoothAtWorld(plan.cratePos.x, .65, plan.cratePos.z, .35)
        const d = Math.hypot(plan.standSpot.x - info.player.x, plan.standSpot.z - info.player.z)
        if (d > .40) {
          await setKeys(steerTo(info.player, plan.standSpot, false, .40), i)
        } else {
          await setKeys(['e'], i, true)
        }
      } else {
        if (crateOpenedAt < 0) {
          crateOpenedAt = t
          // Restore deterministic varied RNG right after opening the crate
          await page.evaluate(() => {
            const { state } = window.__raid
            let seed = 0x52a1d
            state.rng = () => {
              seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
              return seed / 4294967296
            }
          })
        }
        const sinceOpen = t - crateOpenedAt
        if (sinceOpen < .92) {
          // Beat 2 (0.92s): let "已装填雪原步枪，急救包可立即使用", [可用] tags, 05/00 & 急救 1 register unmistakably!
          const firstTarget = alive[0]
          if (firstTarget) await aimSmoothAtWorld(firstTarget.x, .82, firstTarget.z, .22)
          await setKeys([], i, true)
        } else if (!healed && info.player.firstAid > 0 && info.player.hp < info.player.maxHp) {
          // Beat 3: dedicated Q heal moment (+38 green aura, HP 44 -> 82, 急救 1 -> 0)!
          await setKeys([], i, true)
          await page.keyboard.press('q')
          healed = true
        } else if (sinceOpen < 1.55) {
          // Hold 0.63s for the green heal wave & 44 -> 82 HP jump to read cleanly before combat bursts!
          const firstTarget = alive[0]
          if (firstTarget) await aimSmoothAtWorld(firstTarget.x, .82, firstTarget.z, .25)
          await setKeys([], i, true)
        } else {
          if (!wokeEnemies) {
            wokeEnemies = true
            await page.evaluate(ids => {
              const { state } = window.__raid
              for (const id of ids) {
                const e = state.enemies.find(x => x.id === id)
                if (e) {
                  e.sightRange = 12; e.hearingRange = 8
                  e.alertLevel = 'spotted'; e.aiState = 'chase'; e.pursuitTimer = 12
                }
              }
            }, plan.enemyIds)
          }
          if (alive.length > 0) {
            const target = alive[0]
            await aimSmoothAtWorld(target.x, .82, target.z, .36)
            if (!dodged && sinceOpen >= 3.05) {
              await setKeys(['d', 'Shift'], i, true)
              await page.keyboard.press('c')
              dodged = true
            } else if (sinceOpen < 2.60) {
              await setKeys(steerTo(info.player, { x: 25.4, z: 25.8 }, false, .42), i)
            } else if (sinceOpen < 5.20) {
              await setKeys(steerTo(info.player, { x: 28.6, z: 25.9 }, false, .45), i)
            } else {
              await setKeys([], i, true)
            }
            if (info.player.ammo > 0 && t - lastShotAt >= .54) {
              await page.mouse.down(); await page.mouse.up()
              lastShotAt = t
            }
          } else {
            const sweepTarget = { x: 32.4, z: 26.2 }
            await aimSmoothAtWorld(sweepTarget.x, .75, sweepTarget.z, .22)
            await setKeys(steerTo(info.player, sweepTarget, true, .5), i)
          }
        }
      }
    } else {
      // defib_extract: Clear threats -> sprint to downed Chen Mo -> press V to revive with Defibrillator -> extract at green beacon!
      const aliveGuards = plan.guardIds.map(id => info.enemies.find(e => e.id === id)).filter(e => e && e.hp > 0)
      const comp = info.companion
      if (aliveGuards.length > 0) {
        const guard = aliveGuards[0]
        await aimSmoothAtWorld(guard.x, .75, guard.z, .38)
        await setKeys([], i, true)
        if (t >= .18 && t - lastShotAt >= .65) {
          await page.mouse.down(); await page.mouse.up()
          lastShotAt = t
        }
      } else if (comp && comp.hp <= 0 && info.defibrillatorReady) {
        await aimSmoothAtWorld(comp.x, .55, comp.z, .30)
        const d = Math.hypot(comp.x - info.player.x, comp.z - info.player.z)
        if (d > 1.35) {
          await setKeys(steerTo(info.player, comp, true, 1.35), i)
        } else {
          await setKeys(['v'], i, true)
        }
      } else if (info.status === 'playing') {
        await aimSmoothAtWorld(plan.exit.x, .8, plan.exit.z, .22)
        if (!reachedExit) {
          const d = Math.hypot(plan.exit.x - info.player.x, plan.exit.z - info.player.z)
          if (d <= .65) reachedExit = true
          else await setKeys(steerTo(info.player, plan.exit, true, .65), i)
        }
        if (reachedExit) await setKeys(['f'], i, true)
      } else {
        await setKeys([], i, true)
      }
    }

    await page.evaluate(({ t, dt }) => {
      window.__trailer.render(t, { visible: false })
      window.__vt.step(dt)
    }, { t, dt: 1000 / FPS })

    if (preview && !stills.has(i)) continue
    const scale = (preview ? WIDTH / 2 : CAPTURE_WIDTH) / cssWidth
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: preview ? 85 : 94, optimizeForSpeed: true, clip: { x: 0, y: 0, width: cssWidth, height: cssHeight, scale } })
    const buffer = Buffer.from(data, 'base64')
    if (preview) fs.writeFileSync(path.join(OUT, 'preview', `${shot.id}-${String(i).padStart(3, '0')}.jpg`), buffer)
    else await output.write(buffer)
  }
  await setKeys([])
  if (output) await output.close()
  const finalInfo = await page.evaluate(() => window.__raidInfo())
  console.log(`${shot.id}: ${frames} frames in ${((Date.now() - started) / 1000).toFixed(1)}s (status=${finalInfo.status}, hp=${finalInfo.player.hp}, ammo=${finalInfo.player.ammo}, aid=${finalInfo.player.firstAid}, compHp=${finalInfo.companion?.hp}, kills=${finalInfo.kills}, searched=${finalInfo.searched}, stuck=${stuckFrames})`)
}

async function captureShot(browser, url, states, shot) {
  // Gameplay shots use a smaller CSS viewport so the interface stays legible in the video.
  const cssWidth = shot.viewport ?? (shot.ui ? 1440 : 1920), cssHeight = cssWidth * HEIGHT / WIDTH, px = cssWidth / WIDTH
  const context = await browser.newContext({ viewport: { width: cssWidth, height: cssHeight }, deviceScaleFactor: CAPTURE_WIDTH / cssWidth })
  const page = await context.newPage()
  page.on('pageerror', error => console.error(`[${shot.id}] page error:`, error.message))
  page.on('console', message => { if (message.type() === 'error') console.error(`[${shot.id}]`, message.text().slice(0, 300)) })
  const state = states[shot.state]
  if (!state) throw new Error(`Unknown state ${shot.state}`)
  await page.addInitScript(({ save }) => {
    if (sessionStorage.getItem('trailer-ready')) return
    sessionStorage.setItem('trailer-ready', '1')
    localStorage.clear()
    localStorage.setItem('coldwave-save-v1', save)
    localStorage.setItem('coldwave-tutorial-v1', 'done')
    localStorage.setItem('coldwave-raid-guide-v1', 'done')
    localStorage.setItem('coldwave-graphics-quality', 'high')
  }, { save: JSON.stringify(state) })
  // Headless Chrome resolves 100dvh against the window, not the emulated viewport.
  await page.addInitScript(height => {
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = `.app-shell { height: ${height}px !important; }`
      document.head.appendChild(style)
    })
  }, cssHeight)
  await page.addInitScript({ path: path.join(ROOT, 'trailer/runtime.js') })
  await page.addInitScript({ path: path.join(ROOT, 'trailer/overlay.js') })
  await page.goto(url)
  // The virtual clock is paused: advance it only while the scene loads, so the
  // game loop starts from the same simulated moment on every run.
  for (let i = 0; !(await page.evaluate(() => !!document.querySelector('.scene-canvas canvas') && !document.querySelector('.scene-state'))); i++) {
    if (i > 4000) throw new Error(`[${shot.id}] the 3D scene did not load`)
    await page.evaluate(dt => window.__vt.step(dt), 1000 / FPS)
    await page.waitForTimeout(15)
  }

  const cdp = await context.newCDPSession(page)
  await page.evaluate(installHooks)
  const loadedDay = await page.evaluate(() => window.__trailerGame().day)
  if (loadedDay !== state.day) throw new Error(`[${shot.id}] save was not restored (day ${loadedDay}, expected ${state.day})`)
  if (!shot.ui) {
    await page.addStyleTag({ content: '.hud-top, .scene-tools, .game-dock, .toast-stack, .modal-backdrop, .scene-mode-panel, .surface-region-layer, .surface-explore-hint, .surface-top-banner { visibility: hidden !important; }' })
  }
  await page.evaluate(spec => window.__trailer.setShot(spec), { cover: shot.cover, flash: shot.flash, vignette: shot.vignette, captions: shot.captions })

  if (shot.raid) {
    await captureRaidShot(page, cdp, shot, cssWidth, cssHeight)
    await context.close()
    return
  }

  if (shot.layer === 'surface') {
    await page.evaluate(() => window.__trailerSetup().showSceneLayer('surface'))
    await page.evaluate(dt => window.__vt.step(dt), 1000 / FPS)
  }

  const defaultY = shot.layer === 'surface' ? 5.5 : .7
  // Local time is measured from the shot's bar line; dissolves add lead/tail.
  const frames = Math.round(shot.duration * FPS), first = -shot.lead
  const actions = [...(shot.actions ?? [])].sort((a, b) => a.at - b.at)
  const firstCursor = actions.find(a => a.move || a.click || a.tap)
  const cursor = { x: (shot.cursorFrom?.[0] ?? WIDTH * .6) * px, y: (shot.cursorFrom?.[1] ?? HEIGHT * .6) * px, move: null, clickAt: -10, rippleX: 0, rippleY: 0 }
  const cursorIn = firstCursor ? Math.max(first, firstCursor.at - .5) : Infinity
  let cameraLocked = true
  if (shot.ui) await page.mouse.move(cursor.x, cursor.y)

  async function runAction(action, t) {
    if (action.state) {
      await page.evaluate(snapshot => Object.assign(window.__trailerGame(), JSON.parse(snapshot)), JSON.stringify(states[action.state]))
    } else if (action.freeCamera) {
      cameraLocked = false
    } else if (action.petDiscovery) {
      await page.evaluate(pet => window.__trailerSetup().openPetDiscovery(pet, null), action.petDiscovery)
      // Wait for pet portrait and 3D terrarium preview to finish rendering before capturing frames!
      for (let w = 0; w < 180; w++) {
        await page.evaluate(dt => window.__vt.step(dt), 1000 / FPS)
        const ready = await page.evaluate(() => {
          const portrait = document.querySelector('.pet-discovery-portrait img')
          const previewImg = document.querySelector('.terrarium-preview-card img')
          const hasPortrait = portrait && portrait.complete && portrait.naturalWidth > 0
          const hasPreview = !document.querySelector('.terrarium-preview-card') || (previewImg && previewImg.complete && previewImg.naturalWidth > 0)
          return !!(hasPortrait && hasPreview)
        })
        if (ready) break
        await page.waitForTimeout(20)
      }
    } else if (action.waitBuildPreviews) {
      for (let w = 0; w < 240; w++) {
        await page.evaluate(dt => window.__vt.step(dt), 1000 / FPS)
        const ready = await page.evaluate(() => {
          const floorImg = document.querySelector('[data-building="floorHeating"] img')
          const loading = document.querySelector('#build-catalog .preview-loading')
          return !loading && !!floorImg && floorImg.complete && floorImg.naturalWidth > 0
        })
        if (ready) break
        await page.waitForTimeout(20)
      }
    } else if (action.waitPortraits) {
      for (let w = 0; w < 120; w++) {
        const ready = await page.evaluate(() => {
          const cards = document.querySelectorAll('.people-grid .person-card')
          const imgs = document.querySelectorAll('.people-grid .person-avatar img')
          return cards.length > 0 && imgs.length >= cards.length && [...imgs].every(img => img.complete && img.naturalWidth > 0)
        })
        if (ready) break
        await page.waitForTimeout(25)
      }
    } else if (action.move) {
      const target = await page.evaluate(spec => window.__trailerTarget(spec), action.move)
      if (!target) throw new Error(`[${shot.id}] target not found at ${t.toFixed(2)}s: ${JSON.stringify(action.move)}`)
      cursor.move = { fromX: cursor.x, fromY: cursor.y, toX: target[0], toY: target[1], t0: t, t1: t + (action.dur ?? .7), trackPet: action.move.pet ?? null }
    } else if (action.click || action.tap) {
      cursor.clickAt = t; cursor.rippleX = cursor.x; cursor.rippleY = cursor.y
      if (action.click) { await page.mouse.down(); await page.mouse.up() }
    }
  }

  async function frame(t) {
    if (cursor.move) {
      const m = cursor.move
      if (m.trackPet) {
        const live = await page.evaluate(pet => window.__trailerTarget({ pet }), m.trackPet)
        if (live) { m.toX = live[0]; m.toY = live[1] }
      }
      const u = easeInOut((t - m.t0) / (m.t1 - m.t0))
      const dx = m.toX - m.fromX, dy = m.toY - m.fromY, arc = Math.sin(u * Math.PI) * .08
      cursor.x = m.fromX + dx * u - dy * arc
      cursor.y = m.fromY + dy * u + dx * arc
      if (t >= m.t1) { cursor.x = m.toX; cursor.y = m.toY; cursor.move = null }
      if (shot.ui) await page.mouse.move(cursor.x, cursor.y)
    }
    const since = t - cursor.clickAt
    await page.evaluate(({ camera, lockCam, t, cursor, hide, dt }) => {
      if (lockCam) window.__trailerCamera(camera)
      if (hide) window.__trailerHideMarkers()
      window.__trailer.render(t, cursor)
      window.__vt.step(dt)
    }, {
      camera: cameraAt(shot.camera, t, defaultY), lockCam: cameraLocked, t, hide: !shot.ui, dt: 1000 / FPS,
      cursor: { visible: shot.ui && t >= cursorIn, opacity: clamp((t - cursorIn) / .3), x: cursor.x, y: cursor.y, pressed: since >= 0 && since < .12, ripple: since, rippleX: cursor.rippleX, rippleY: cursor.rippleY },
    })
  }

  let next = 0
  while (next < actions.length && actions[next].at < first - 1e-6) await runAction(actions[next++], first)
  const warmupFrames = Math.round((shot.warmup ?? 2) * FPS)
  if (warmupFrames > 0) {
    await frame(first)
    let remaining = warmupFrames - 1
    while (remaining > 0) {
      const chunk = Math.min(remaining, 180)
      await page.evaluate(({ dt, count }) => window.__vt.step(dt, count), { dt: 1000 / FPS, count: chunk })
      remaining -= chunk
    }
  }

  const index = t => Math.max(0, Math.min(frames - 1, Math.round((t - first) * FPS)))
  const stills = !preview ? null : stillTimes ? new Set(stillTimes.map(index))
    : new Set([0, Math.floor(frames / 2), frames - 1, ...actions.filter(a => a.click).map(a => index(a.at + .35))])
  const output = preview ? null : encoder(path.join(OUT, 'shots', `${shot.id}.mp4`))
  const started = Date.now()
  for (let i = 0; i < frames; i++) {
    const t = first + i / FPS
    while (next < actions.length && actions[next].at <= t + 1e-6) await runAction(actions[next++], t)
    await frame(t)
    if (preview && !stills.has(i)) continue
    const scale = (preview ? WIDTH / 2 : CAPTURE_WIDTH) / cssWidth
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: preview ? 85 : 94, optimizeForSpeed: true, clip: { x: 0, y: 0, width: cssWidth, height: cssHeight, scale } })
    const buffer = Buffer.from(data, 'base64')
    if (preview) fs.writeFileSync(path.join(OUT, 'preview', `${shot.id}-${String(i).padStart(3, '0')}.jpg`), buffer)
    else await output.write(buffer)
  }
  if (output) await output.close()
  console.log(`${shot.id}: ${frames} frames in ${((Date.now() - started) / 1000).toFixed(1)}s`)
  await context.close()
}

const { server, url, load } = await startServer(true)
let browser
try {
  const states = await buildStates(load)
  fs.mkdirSync(path.join(OUT, preview ? 'preview' : 'shots'), { recursive: true })
  browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--ignore-gpu-blocklist', `--window-size=${WIDTH},${HEIGHT}`, '--hide-scrollbars', '--mute-audio'],
  })
  const shots = schedule()
  const unknown = only?.filter(id => !shots.some(s => s.id === id)) ?? []
  if (unknown.length) throw new Error(`Unknown shot ${unknown.join(', ')}; available: ${shots.map(s => s.id).join(', ')}`)
  for (const shot of shots.filter(s => !only || only.includes(s.id))) await captureShot(browser, url, states, shot)
} finally {
  await browser?.close()
  await server.close()
}
