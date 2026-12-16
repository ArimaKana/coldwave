// Renders the score in score.js to the soundtrack that timeline.mjs names.
// Run: node trailer/generate-bgm.mjs  ->  trailer/music/v060-update.mp3
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { renderAudio } from './audio.mjs'
import { MUSIC } from './timeline.mjs'
import { ROOT } from './vite.mjs'

const wav = path.join(ROOT, 'artifacts/trailer/score.wav'), mp3 = path.join(ROOT, MUSIC.file)
await renderAudio(wav, 'score.js', 'renderScore')
execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', wav,
  '-c:a', 'libmp3lame', '-b:a', '256k', '-metadata', 'title=Frostback', mp3], { stdio: 'inherit' })
console.log(`score: ${path.relative(ROOT, mp3)}`)
