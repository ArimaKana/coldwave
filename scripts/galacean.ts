import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadEnv, normalizePath, type Plugin } from 'vite'

export const licenseFile = 'THIRD-PARTY-LICENSES.md'

export function galacean(root: string, mode: string) {
  const source = loadEnv(mode, root, 'GALACEAN_ENGINE').GALACEAN_ENGINE?.trim() || 'npm'
  const directory = source === 'npm' ? undefined : resolve(root, source)
  const alias: Record<string, string> = {}
  if (directory) {
    // The engine modules import each other by package name. Redirect all
    // three entries so the game and the renderer share the same classes.
    for (const part of ['core', 'math', 'rhi-webgl']) {
      const file = normalizePath(resolve(directory, 'packages', part, 'dist', 'module.js'))
      if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(`缺少 ${file}，请检查 GALACEAN_ENGINE 并在引擎目录执行 pnpm run b:module`)
      }
      alias['@galacean/engine-' + part] = file
    }
  }

  const files = new Set(Object.values(alias))
  return {
    source: directory ?? 'npm',
    alias,
    manualChunks(id: string) {
      const file = normalizePath(id)
      if (files.has(file) || file.includes('/node_modules/@galacean/')) return 'galacean'
    },
    license: directory ? localLicense(directory) : undefined,
  }
}

// Vite's license collector only scans node_modules.
function localLicense(directory: string): Plugin {
  return {
    name: 'local-galacean-license',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const licenses = bundle[licenseFile]
        if (licenses?.type !== 'asset') return
        const text = readFileSync(resolve(directory, 'LICENSE'), 'utf8').trim()
        licenses.source += `\n## Galacean Engine (core, math, rhi-webgl)\n\n${text}\n`
      },
    },
  }
}
