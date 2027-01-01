import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizePath } from 'vite'
import { afterEach, expect, it, vi } from 'vitest'
import { galacean } from './galacean.ts'

afterEach(() => { vi.unstubAllEnvs() })

it('uses npm by default and lets the environment override a local engine', () => {
  const root = mkdtempSync(join(tmpdir(), 'coldwave-engine-'))
  try {
    vi.stubEnv('GALACEAN_ENGINE', undefined)
    expect(galacean(root, 'test').alias).toEqual({})
    writeFileSync(join(root, '.env.local'), 'GALACEAN_ENGINE=./engine')
    const expected: Record<string, string> = {}
    for (const part of ['core', 'math', 'rhi-webgl']) {
      const dir = join(root, 'engine', 'packages', part, 'dist')
      mkdirSync(dir, { recursive: true })
      const file = join(dir, 'module.js')
      expect(() => galacean(root, 'test')).toThrow(normalizePath(file))
      writeFileSync(file, 'export {}')
      expected['@galacean/engine-' + part] = normalizePath(file)
    }
    const local = galacean(root, 'test')
    expect(local.alias).toEqual(expected)
    for (const file of Object.values(expected)) expect(local.manualChunks(file)).toBe('galacean')
    vi.stubEnv('GALACEAN_ENGINE', join(root, 'engine'))
    expect(galacean(root, 'production').alias).toEqual(expected)
    vi.stubEnv('GALACEAN_ENGINE', 'npm')
    const npm = galacean(root, 'development')
    expect(npm.alias).toEqual({})
    expect(npm.manualChunks('/node_modules/@galacean/engine-core/dist/module.js')).toBe('galacean')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
