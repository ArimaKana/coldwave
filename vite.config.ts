import type { Plugin } from 'vite'
import { configDefaults, defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

/** Start downloading the always-visible scene alongside the UI entry on slow links. */
function preloadScene(): Plugin {
  let base = '/'
  return {
    name: 'preload-shelter-scene',
    configResolved(config) { base = config.base },
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        if (!bundle) return
        const scene = Object.values(bundle).find(chunk => chunk.type === 'chunk' && chunk.facadeModuleId?.replaceAll('\\', '/').endsWith('/src/scene/shelter.ts'))
        if (!scene) return
        const files = new Set<string>()
        function collect(file: string) {
          if (files.has(file)) return
          const chunk = bundle![file]
          if (chunk?.type !== 'chunk' || chunk.isEntry) return
          files.add(file)
          chunk.imports.forEach(collect)
        }
        collect(scene.fileName)
        return [...files].map(file => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: '', fetchpriority: 'low', href: `${base}${file}` }, injectTo: 'head' as const }))
      },
    },
  }
}

export default defineConfig({
  plugins: [vue(), preloadScene()],
  test: { exclude: [...configDefaults.exclude, 'artifacts/**'] },
  build: {
    // Keep minified media queries readable by WebViews without range syntax.
    target: ['chrome87', 'edge88', 'firefox78', 'safari14'],
    license: { fileName: 'THIRD-PARTY-LICENSES.md' },
    // Keep the WebGL engine independent of the game UI and procedural models.
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@galacean/')) return 'galacean'
        },
      },
    },
  },
})
