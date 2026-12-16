// Renders WebAudio offline in headless Chrome and writes the result as a WAV.
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { ROOT, startServer } from './vite.mjs'

// `fn` names the window function in trailer/`script` that resolves to a stereo
// AudioBuffer. The page shares the dev server's origin, so it can import the
// game's own modules.
export async function renderAudio(file, script, fn, arg) {
  const { server, url } = await startServer()
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true })
  try {
    const page = await browser.newPage()
    page.on('pageerror', error => console.error('page error:', error.message))
    await page.route('**/__audio', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto(new URL('__audio', url).href)
    await page.addScriptTag({ path: path.join(ROOT, 'trailer', script) })
    const { bytes, rate } = await page.evaluate(async ({ fn, arg }) => {
      const buffer = await window[fn](arg), left = buffer.getChannelData(0), right = buffer.getChannelData(1)
      const pcm = window.__pcm = new Float32Array(buffer.length * 2)
      for (let i = 0; i < buffer.length; i++) { pcm[i * 2] = left[i]; pcm[i * 2 + 1] = right[i] }
      return { bytes: pcm.byteLength, rate: buffer.sampleRate }
    }, { fn, arg })
    const parts = [], step = 3 << 18
    for (let offset = 0; offset < bytes; offset += step) {
      parts.push(Buffer.from(await page.evaluate(({ offset, length }) => {
        const part = new Uint8Array(window.__pcm.buffer, offset, length)
        let text = ''
        for (let i = 0; i < length; i += 32768) text += String.fromCharCode(...part.subarray(i, i + 32768))
        return btoa(text)
      }, { offset, length: Math.min(step, bytes - offset) }), 'base64'))
    }
    // 32-bit float, stereo.
    const header = Buffer.alloc(44)
    header.write('RIFF', 0); header.writeUInt32LE(36 + bytes, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16)
    header.writeUInt16LE(3, 20); header.writeUInt16LE(2, 22); header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 8, 28)
    header.writeUInt16LE(8, 32); header.writeUInt16LE(32, 34); header.write('data', 36); header.writeUInt32LE(bytes, 40)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.concat([header, ...parts]))
  } finally {
    await browser.close()
    await server.close()
  }
}
