import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import manifest from '../package.json' with { type: 'json' }

const root = fileURLToPath(new URL('../', import.meta.url))
const distDir = join(root, 'dist')
const releaseDir = join(root, 'release')
const archiveName = `coldwave-${manifest.version}.zip`

for (const name of ['LICENSE', 'LICENSE-CC0', 'LICENSES.md']) {
  copyFileSync(join(root, name), join(distDir, name))
}

mkdirSync(releaseDir, { recursive: true })
const tempDir = mkdtempSync(join(releaseDir, '.package-web-'))

try {
  const archive = join(tempDir, archiveName)
  execFileSync('zip', ['-q', '-r', archive, '.'], {
    cwd: distDir,
    stdio: 'inherit',
  })
  renameSync(archive, join(releaseDir, archiveName))
} finally {
  rmSync(tempDir, { recursive: true, force: true })
}

console.log(`已生成 release/${archiveName}`)
