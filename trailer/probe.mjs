// Rehearses the raid shots in Node with the real game rules, without rendering.
//   node trailer/probe.mjs [shot id,…] [--all]
// Prints every combat event with its film time inside the shot, so choreography
// can be lined up with the beat before anything is captured.
import fs from 'node:fs'
import { BEAT, FPS, preRoll, schedule, simulatedSteps } from './timeline.mjs'
import { ROOT, startServer } from './vite.mjs'

const args = process.argv.slice(2), only = args.find(a => !a.startsWith('--'))?.split(',')
const director = fs.readFileSync(`${ROOT}trailer/raids.js`, 'utf8')
const QUIET = new Set(['telegraph', 'alert', 'dodge', 'search', 'step'])
const { server, load } = await startServer()
try {
  const { createRaid, stepRaid } = await load('/src/game/raid.ts')
  for (const shot of schedule()) {
    if (!shot.raid || shot.raid.scene === 'phone' || only && !only.includes(shot.id)) continue
    const { location, loadout, scene, options } = shot.raid
    const window = {}
    new Function('window', director)(window)
    const state = createRaid({ id: 'probe', locationId: location, day: 18, seed: 42, initialHealth: 100, companionId: null, duration: 300, loadout })
    window.__raidStage.load(scene, options)
    window.__raidSetup(state)
    const advance = dt => {
      const input = window.__raidInput(state, {}, dt)
      stepRaid(state, input, dt)
      window.__raidFrame(state)
    }
    window.__filmTime = -1
    const before = preRoll(shot), warm = Math.ceil(before * FPS - 1e-6)
    for (let i = 0; i < warm; i++) advance(before / warm)
    const frames = Math.round(shot.duration * FPS)
    const path = []
    for (let i = 0; i < frames; i++) {
      const t = i / FPS - shot.lead
      window.__filmTime = t
      for (const dt of simulatedSteps(shot, t)) advance(dt)
      if (i % 15 === 0) {
        const king = state.enemies.find(e => e.boss)
        path.push(`${t.toFixed(1)}:(${state.player.x.toFixed(1)},${state.player.z.toFixed(1)})${king ? `k(${king.x.toFixed(1)},${king.z.toFixed(1)})${king.aiState[0]}` : ''}`)
      }
    }
    console.log(`\n== ${shot.id}  ${shot.duration.toFixed(2)}s  sim ${window.__raidStage.sim.toFixed(2)}s  hp ${state.player.hp} ${state.status}`)
    for (const e of window.__raidStage.log) {
      if (!args.includes('--all') && QUIET.has(e.type)) continue
      console.log(`  film ${e.film.toFixed(2).padStart(6)}  beat ${(e.film / BEAT).toFixed(2).padStart(6)}  sim ${e.sim.toFixed(2).padStart(6)}  ${e.type} ${e.detail}${e.king !== undefined ? `  king ${e.king}` : ''}`)
    }
    console.log('  ' + path.join(' '))
  }
} finally { await server.close() }
