// Assembles the captured shots and the soundtrack into the final trailer.
//   node trailer/compose.mjs [--music-only]  ->  marketing/coldwave-trailer.mp4
// The soundtrack is the song in MUSIC (timeline.mjs), played from MUSIC.start so
// its bar lines meet the cuts, with the game's own raid sounds on top: capture.mjs
// logs what the game played in each raid shot and sfx.js renders it again at the
// same film times. --music-only leaves the raid sounds out.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { renderAudio } from './audio.mjs'
import { FPS, HEIGHT, MUSIC, WIDTH, schedule, totalDuration } from './timeline.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const AUDIO_DIR = path.join(ROOT, 'artifacts/trailer')
const SHOTS_DIR = path.join(AUDIO_DIR, 'shots')
const OUT_DIR = path.join(ROOT, 'marketing')
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg'
const LENGTH = totalDuration()
const SFX_DB = 7
const shots = schedule()
const soundtrack = path.join(ROOT, MUSIC.file)
for (const file of shots.map(s => path.join(SHOTS_DIR, `${s.id}.mp4`))) {
  if (!fs.existsSync(file)) throw new Error(`Missing ${path.relative(ROOT, file)}; run capture.mjs first.`)
}
if (!fs.existsSync(soundtrack)) throw new Error(`Missing soundtrack ${MUSIC.file}`)
fs.mkdirSync(OUT_DIR, { recursive: true })

const run = args => {
  const result = spawnSync(FFMPEG, ['-y', '-hide_banner', '-nostats', ...args], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(result.stderr.slice(-2000))
  return result.stderr
}
function loudness(file, filter = 'anull') {
  const value = Number(run(['-i', file, '-af', `${filter},ebur128`, '-f', 'null', '-']).match(/Summary:[\s\S]*?I:\s+(-?[\d.]+) LUFS/)?.[1])
  if (!Number.isFinite(value)) throw new Error(`Could not measure the loudness of ${file}`)
  return value
}

// The song is trimmed to the film and levelled first, so a remix of any loudness
// meets the raid sounds in the same balance.
const STEM = 'aformat=sample_fmts=fltp:channel_layouts=stereo'
const song = path.join(AUDIO_DIR, 'music.wav'), mixed = path.join(AUDIO_DIR, 'mix.wav')
run(['-i', soundtrack, '-af', `aresample=48000,${STEM},atrim=start=${MUSIC.start.toFixed(3)},asetpts=PTS-STARTPTS,`
  + `afade=t=in:d=${MUSIC.start ? .25 : .01},apad,atrim=0:${LENGTH.toFixed(3)},afade=t=out:st=${(LENGTH - 1).toFixed(3)}:d=1`, '-c:a', 'pcm_f32le', song])
const level = `volume=${(-16 - loudness(song)).toFixed(2)}dB`

// Quieter than in the game: footsteps and the hum of a warning sit under the
// music, while gunfire, frost and dodges stay clear.
const SFX_GAIN = { step: .5, telegraph: .7, alert: .5, reload: .8, reloadComplete: .8, shot: 1, explosion: 1.1 }
const events = process.argv.includes('--music-only') ? [] : shots.filter(shot => shot.raid).flatMap(shot => {
  const file = path.join(AUDIO_DIR, `sfx/${shot.id}.json`)
  if (!fs.existsSync(file)) throw new Error(`Missing ${path.relative(ROOT, file)}; run capture.mjs first.`)
  return JSON.parse(fs.readFileSync(file, 'utf8'))
    .map(({ at, name, args }) => ({ at: shot.line + at, name, args, gain: SFX_GAIN[name] ?? 1 }))
    .filter(({ at }) => at >= shot.start && at < shot.end)
})
if (events.length) {
  const sfx = path.join(AUDIO_DIR, 'sfx.wav')
  await renderAudio(sfx, 'sfx.js', 'renderSfx', { events, seconds: LENGTH })
  // The music steps back a little under each sound.
  run(['-i', song, '-i', sfx, '-filter_complex', `[0:a]${level}[music];[1:a]${STEM},volume=${SFX_DB}dB,asplit[sfx][key];`
    + '[music][key]sidechaincompress=threshold=0.06:ratio=2.2:attack=4:release=160:knee=4[bed];[bed][sfx]amix=inputs=2:normalize=0[out]',
    '-map', '[out]', '-c:a', 'pcm_f32le', mixed])
} else run(['-i', song, '-af', level, '-c:a', 'pcm_f32le', mixed])
console.log(`sound: ${events.length} game sounds over ${path.basename(soundtrack)}`)

// Linear gain plus a look-ahead limiter reaches about -14 LUFS without
// flattening the trailer's quiet/loud contrast. The limiter lowers loudness a
// little, so the gain is corrected once against the limited result.
const TARGET_LUFS = -14
const LIMITER = 'alimiter=limit=0.84:attack=4:release=80:level=0'
let gain = TARGET_LUFS - loudness(mixed)
gain += TARGET_LUFS - loudness(mixed, `volume=${gain.toFixed(2)}dB,${LIMITER}`)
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
filters.push(`[${shots.length}:a]${mastering}[audio]`)

const output = path.join(OUT_DIR, 'coldwave-trailer.mp4')
execFileSync(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-stats', ...inputs, '-i', mixed,
  '-filter_complex', filters.join(';'), '-map', '[video]', '-map', '[audio]',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-maxrate', '5M', '-bufsize', '12M', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FPS),
  '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart',
  '-metadata', 'title=极寒末世模拟器 v0.6.0 更新介绍', '-t', LENGTH.toFixed(3), output], { stdio: 'inherit' })
console.log(`trailer: ${output}`)
