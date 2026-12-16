import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

export const ROOT = fileURLToPath(new URL('..', import.meta.url))

// Capture hooks, added to the served modules only. A missing anchor stops the
// capture: without its hook a shot would render, but without its choreography.
const HOOKS = {
  '/src/scene/shelter.ts': [
    ['const controls = new PanControls(camera, canvas)',
      code => `${code}; window.__controls = controls`],
    ['const pets = createShelterPets(state, activeFloor)',
      code => `${code}; window.__shelterPetCenter = (id) => { if (!pets.bodyBounds(id, petBounds)) return null; const c = new Model.Vector3(); petBounds.getCenter(c); return [c.x, c.y, c.z] }`],
    ['const previousLines = new Map<string, string>()',
      code => `${code}; window.__shelterHead = (id) => { const p = new Model.Vector3(); return residents.headPosition(id, p) ? [p.x, p.y, p.z] : null }`],
  ],
  '/src/scene/residents.ts': [
    ['if (!deferBuild) sync(initial)',
      code => `window.__shelterActors = actors; ${code}`],
  ],
  '/src/scene/raid3D.ts': [
    ['const camera = new OrthoView(-15, 15, 8, -8, .1, 150)',
      code => `window.__raidSetup?.(state); ${code}; window.__raid = { camera, state, host }`],
    ['const playerShot = processEvents()',
      code => `window.__raidFrame?.(state); ${code}`],
    ['updateCamera(dt)\n    coverCenter.set(',
      () => 'updateCamera(dt)\n    window.__raidCamera?.(camera, cameraTarget, cameraOffset, _shakePos, recoilOffset)\n    coverCenter.set('],
    ['options.quality === \'high\' ? 1.5 : 1))',
      () => 'window.__capturePixelRatio ?? 1.5))'],
  ],
  // The director fills in the same input record that the keyboard, mouse and
  // touch controls fill in; stepRaid() still decides everything that follows.
  '/src/components/ExtractionGame.vue': [
    ['stepRaid(state, {\n        moveX: movement.x,',
      () => 'stepRaid(state, (input => window.__raidInput?.(state, input, dt) ?? input)({\n        moveX: movement.x,'],
    ['reload: reloadPulse,\n      }, dt)',
      () => 'reload: reloadPulse,\n      }), dt)'],
  ],
  // Logs each combat sound with its time in the film, for trailer/sfx.js.
  '/src/game/raidAudio.ts': [
    ['export function createRaidAudio() {',
      () => `export function createRaidAudio() {
  const audio = createRaidAudioCore() as Record<string, any>
  return Object.fromEntries(Object.entries(audio).map(([name, play]) => [name, (...args: unknown[]) => {
    if (!['unlock', 'toggle', 'dispose'].includes(name)) (window as any).__sfxLog?.(name, args)
    return play(...args)
  }])) as ReturnType<typeof createRaidAudioCore>
}
function createRaidAudioCore() {`],
  ],
}

// A private dev server on a free port: serves the game to Chrome and loads the
// TypeScript game modules into Node for building trailer saves.
export async function startServer(captureHooks = false) {
  const server = await createServer({
    root: ROOT,
    configFile: `${ROOT}vite.config.ts`,
    logLevel: 'error',
    plugins: captureHooks ? [{
      name: 'trailer-capture-hooks', enforce: 'pre',
      transform(source, id) {
        if (id.includes('?')) return
        const file = id.replaceAll('\\', '/')
        const entry = Object.entries(HOOKS).find(([name]) => file.endsWith(name))
        if (!entry) return
        let code = source.replaceAll('\r\n', '\n')
        for (const [anchor, replace] of entry[1]) {
          if (code.split(anchor).length !== 2) throw new Error(`Capture hook: expected one "${anchor}" in ${entry[0]}`)
          code = code.replace(anchor, () => replace(anchor))
        }
        return code
      },
    }] : [],
    server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false },
  })
  await server.listen()
  const address = server.httpServer.address()
  return { server, url: `http://127.0.0.1:${address.port}/`, load: id => server.ssrLoadModule(id) }
}
