import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateRawSync } from 'node:zlib'
import manifest from '../package.json' with { type: 'json' }

const root = fileURLToPath(new URL('../', import.meta.url))
const distDir = join(root, 'dist')
const releaseDir = join(root, 'release')
const archiveName = `coldwave-${manifest.version}.zip`

// Write the archive here instead of calling `zip`, which Windows does not ship.
// The web build stays far below the 4 GB / 65,535 file limits of plain ZIP.
function zipDirectory(dir) {
  const files = readdirSync(dir, { recursive: true }).filter(file => statSync(join(dir, file)).isFile()).sort()
  const body = []
  const directory = []
  let offset = 0

  for (const file of files) {
    const path = join(dir, file)
    const data = readFileSync(path)
    const compressed = deflateRawSync(data, { level: 9 })
    const name = Buffer.from(file.replaceAll('\\', '/'))
    const time = statSync(path).mtime

    // These 26 bytes are shared by the local header and the central directory.
    const meta = Buffer.alloc(26)
    meta.writeUInt16LE(20, 0) // Needs ZIP 2.0
    meta.writeUInt16LE(0x0800, 2) // UTF-8 names
    meta.writeUInt16LE(8, 4) // Deflate
    meta.writeUInt16LE(time.getHours() << 11 | time.getMinutes() << 5 | time.getSeconds() >> 1, 6)
    meta.writeUInt16LE((time.getFullYear() - 1980) << 9 | (time.getMonth() + 1) << 5 | time.getDate(), 8)
    meta.writeUInt32LE(crc32(data), 10)
    meta.writeUInt32LE(compressed.length, 14)
    meta.writeUInt32LE(data.length, 18)
    meta.writeUInt16LE(name.length, 22)

    const location = Buffer.alloc(14)
    location.writeUInt32LE(offset, 10)
    directory.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), meta, location, name)

    const entry = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), meta, name, compressed])
    body.push(entry)
    offset += entry.length
  }

  const index = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(index.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...body, index, end])
}

for (const name of ['LICENSE', 'LICENSE-CC0', 'LICENSES.md']) {
  copyFileSync(join(root, name), join(distDir, name))
}

mkdirSync(releaseDir, { recursive: true })
const tempDir = mkdtempSync(join(releaseDir, '.package-web-'))

try {
  const archive = join(tempDir, archiveName)
  writeFileSync(archive, zipDirectory(distDir))
  renameSync(archive, join(releaseDir, archiveName))
} finally {
  rmSync(tempDir, { recursive: true, force: true })
}

console.log(`已生成 release/${archiveName}`)
