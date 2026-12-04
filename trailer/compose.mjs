// Assembles the captured shots and the soundtrack into the final trailer.
//   node trailer/compose.mjs  ->  marketing/coldwave-trailer.mp4
// The soundtrack is the song in MUSIC (timeline.mjs), played from MUSIC.start
// so its measured bar lines meet the cuts. No other sound is mixed in.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { FPS, HEIGHT, MUSIC, WIDTH, schedule, totalDuration } from './timeline.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SHOTS_DIR = path.join(ROOT, 'artifacts/trailer/shots')
const OUT_DIR = path.join(ROOT, 'marketing')
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg'
const LENGTH = totalDuration()
const shots = schedule()
const soundtrack = path.join(ROOT, MUSIC.file)
for (const file of shots.map(s => path.join(SHOTS_DIR, `${s.id}.mp4`))) {
  if (!fs.existsSync(file)) throw new Error(`Missing ${path.relative(ROOT, file)}; run capture.mjs first.`)
}
if (!fs.existsSync(soundtrack)) throw new Error(`Missing soundtrack ${MUSIC.file}`)
fs.mkdirSync(OUT_DIR, { recursive: true })

// A short fade-in hides the cut into the song's intro; the song rings out on
// its own, then silence pads the end of the title card.
const prepare = `aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=start=${MUSIC.start.toFixed(3)},asetpts=PTS-STARTPTS,`
  + `afade=t=in:d=0.25,apad,atrim=0:${LENGTH.toFixed(3)},afade=t=out:st=${(LENGTH - 1).toFixed(3)}:d=1,`

// Linear gain plus a look-ahead limiter reaches about -14 LUFS without
// flattening the trailer's quiet/loud contrast. The limiter lowers loudness a
// little, so the gain is corrected once against the limited result.
const TARGET_LUFS = -14
const LIMITER = 'alimiter=limit=0.84:attack=4:release=80:level=0'
function loudness(filter) {
  const pass = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-i', soundtrack, '-af', `${prepare}${filter}ebur128`, '-f', 'null', '-'], { encoding: 'utf8' })
  const value = Number(pass.stderr.match(/Summary:[\s\S]*?I:\s+(-?[\d.]+) LUFS/)?.[1])
  if (!Number.isFinite(value)) throw new Error('Could not measure the soundtrack loudness')
  return value
}
let gain = TARGET_LUFS - loudness('')
gain += TARGET_LUFS - loudness(`volume=${gain.toFixed(2)}dB,${LIMITER},`)
const mastering = `volume=${gain.toFixed(2)}dB,${LIMITER}`

const inputs = shots.flatMap(s => ['-i', path.join(SHOTS_DIR, `${s.id}.mp4`)])
const filters = shots.map((s, i) => `[${i}:v]fps=${FPS},scale=${WIDTH}:${HEIGHT},format=yuv420p,setpts=PTS-STARTPTS,settb=1/${FPS}[v${i}]`)
let last = 'v0'
shots.slice(1).forEach((shot, index) => {
  const i = index + 1, next = `x${i}`
  filters.push(shot.transition?.type === 'dissolve'
    ? `[${last}][v${i}]xfade=transition=fade:duration=${shot.transition.dur}:offset=${shot.start.toFixed(4)}[${next}]`
    : `[${last}][v${i}]concat=n=2:v=1:a=0,settb=1/${FPS}[${next}]`)
  last = next
})
filters.push(`[${last}]noise=c0s=1.5:c0f=t,format=yuv420p[video]`)
filters.push(`[${shots.length}:a]${prepare}${mastering},atrim=0:${LENGTH.toFixed(3)}[audio]`)

const output = path.join(OUT_DIR, 'coldwave-trailer.mp4')
execFileSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-stats', ...inputs, '-i', soundtrack,
  '-filter_complex', filters.join(';'), '-map', '[video]', '-map', '[audio]',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-maxrate', '7M', '-bufsize', '14M', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FPS),
  '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart',
  '-metadata', 'title=极寒末世模拟器 v0.5.2 更新介绍', '-t', LENGTH.toFixed(3), output], { stdio: 'inherit' })
console.log(`trailer: ${output}`)
