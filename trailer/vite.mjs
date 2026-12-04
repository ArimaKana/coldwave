import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

export const ROOT = fileURLToPath(new URL('..', import.meta.url))

// A private dev server on a free port: serves the game to Chrome and loads the
// TypeScript game modules into Node for building trailer saves.
export async function startServer(captureCamera = false) {
  const server = await createServer({
    root: ROOT,
    configFile: `${ROOT}vite.config.ts`,
    logLevel: 'error',
    plugins: captureCamera ? [{
      name: 'local-capture-camera', enforce: 'pre',
      transform(code, id) {
        const file = id.replaceAll('\\', '/')
        if (file.endsWith('/src/scene/shelter.ts')) {
          const controls = 'const controls = new PanControls(camera, canvas)'
          const pets = 'const pets = createShelterPets(state, activeFloor)'
          return code
            .replace(controls, `${controls}; window.__controls = controls`)
            .replace(pets, `${pets}; window.__shelterPetCenter = (id) => { if (!pets.bodyBounds(id, petBounds)) return null; const c = new Model.Vector3(); petBounds.getCenter(c); return [c.x, c.y, c.z] }`)
        }
        if (file.endsWith('/src/scene/raid3D.ts')) {
          return code.replace(
            'const camera = new OrthoView(-15, 15, 8, -8, .1, 150)',
            'const camera = new OrthoView(-15, 15, 8, -8, .1, 150); window.__raid = { camera, state, host }',
          )
        }
      },
    }] : [],
    server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false },
  })
  await server.listen()
  const address = server.httpServer.address()
  return { server, url: `http://127.0.0.1:${address.port}/`, load: id => server.ssrLoadModule(id) }
}
