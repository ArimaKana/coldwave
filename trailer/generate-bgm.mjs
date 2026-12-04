// Procedurally generates ONE seamless, cohesive modern indie-electronic & acoustic groove
// "Warm Beneath the Frost" for the 77.3s v0.5.2 update showcase (112.50 BPM, 4/4, 37 bars = 78.93s).
// 112.5 BPM gives 1 bar = 64/30s = 2.133333s = exactly 64 frames @ 30fps (zero frame drift!).
//
// Musical unity & zero-whiplash design:
// - ONE unified key center (G Major / E Minor relative pair) with smooth common-tone voice leading
// - ONE consistent core band throughout (Fender Rhodes, warm fingerstyle guitar, round bass,
//   warm Juno pad, silky analog flute-bell lead, and one cohesive drum kit)
// - ONE memorable 4-bar signature melody motif evolving organically across all 36 bars
// - Smooth continuous automation curves + cross-bar melodic pickups, harmonic turnarounds,
//   cymbal swells, and tasteful drum fills at every phrase transition (zero jarring cuts!).
//
// Run: node trailer/generate-bgm.mjs
// Output: trailer/music/v052-update.mp3
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT_DIR = path.join(ROOT, 'trailer/music')
const TMP_WAV = path.join(ROOT, 'artifacts/trailer/v052-update.wav')
const OUT_MP3 = path.join(OUT_DIR, 'v052-update.mp3')
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg'

const SR = 48000
const BPM = 112.5
const BEAT = 60 / BPM        // 0.533333s = 16 frames @ 30fps
const BAR = BEAT * 4         // 2.133333s = 64 frames @ 30fps
const TOTAL_BARS = 37        // 78.933s total (trailer edit = 77.333s)
const DURATION = TOTAL_BARS * BAR
const SAMPLES = Math.ceil(DURATION * SR)

// Subtle human 16th-note swing on off-16ths
const SWING = 0.018
const bt = (bar, beat = 0, swing = false) => {
  const base = (bar - 1) * BAR + beat * BEAT
  if (!swing) return base
  const frac = ((beat * 4) % 2 + 2) % 2
  return Math.abs(frac - 1) < .05 ? base + SWING : base
}

let rngState = 0x13579bdf
function rand() {
  rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0
  return rngState / 4294967296
}
const randSigned = () => rand() * 2 - 1

const NOTE_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
function midi(name) {
  if (typeof name === 'number') return name
  const m = /^([A-G])([#b]?)(-?\d+)$/.exec(name)
  if (!m) throw new Error(`Bad note: ${name}`)
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0
  return (Number(m[3]) + 1) * 12 + NOTE_SEMI[m[1]] + acc
}
const hz = n => 440 * Math.pow(2, (midi(n) - 69) / 12)
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t) }

// Smooth keyframe curve evaluated in bar coordinates (1-indexed continuous bar position)
function curve(keys, barPos) {
  if (barPos <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    const [b0, v0] = keys[i - 1], [b1, v1] = keys[i]
    if (barPos <= b1) return v0 + (v1 - v0) * smooth((barPos - b0) / Math.max(1e-6, b1 - b0))
  }
  return keys[keys.length - 1][1]
}

// Continuous smooth mix automation curves across the entire song (no hard step-function jumps!)
// Controls overall energy, filter warmth, and pad bloom across bars 1..37.
const ENERGY_CURVE = [
  [1.0, .68], [3.5, .72], [4.5, .44], [5.2, .34], [6.5, .42],
  [7.5, .52], [10.0, .62], [12.5, .68], [13.5, .74], [20.5, .76],
  [22.0, .82], [25.5, .86], [27.5, .92], [28.5, .96], [33.5, 1.00],
  [34.6, .62], [35.2, .32], [37.0, .20],
]
const BRIGHT_CURVE = [
  [1.0, .62], [3.8, .66], [4.9, .40], [6.5, .46], [9.5, .58],
  [12.5, .68], [16.0, .72], [21.5, .78], [24.5, .86], [27.5, .92],
  [30.0, .96], [33.8, 1.00], [34.8, .55], [35.5, .42],
]
const PAD_CURVE = [
  [1.0, .28], [4.2, .34], [5.0, .26], [8.5, .36], [10.5, .54],
  [13.0, .40], [18.0, .46], [21.5, .66], [25.0, .82], [28.0, .88],
  [33.8, .92], [35.0, .58], [37.0, .20],
]

const energyAt = b => curve(ENERGY_CURVE, b)
const brightAt = b => curve(BRIGHT_CURVE, b)
const padAt = b => curve(PAD_CURVE, b)

const dryL = new Float32Array(SAMPLES)
const dryR = new Float32Array(SAMPLES)
const wetL = new Float32Array(SAMPLES)
const wetR = new Float32Array(SAMPLES)

function mixSample(idx, sample, pan = 0, send = 0) {
  if (idx < 0 || idx >= SAMPLES) return
  const angle = (pan + 1) * Math.PI / 4
  const gL = Math.cos(angle)
  const gR = Math.sin(angle)
  dryL[idx] += sample * gL
  dryR[idx] += sample * gR
  if (send > 0) {
    wetL[idx] += sample * gL * send
    wetR[idx] += sample * gR * send
  }
}

// ---------- Unified Cohesive Core Band Instruments ----------

// 1. Warm Fender Rhodes Electric Piano (constant harmonic heart of the whole song)
function rhodes(note, startSec, durSec, vel = .55, pan = 0, send = .42, brightness = .6) {
  const f0 = hz(note)
  const start = Math.floor(startSec * SR)
  const len = Math.floor(Math.min(durSec + 1.8, 5.5) * SR)
  const amp = vel * .195
  const tineAmt = .10 + brightness * .12
  for (let i = 0; i < len; i++) {
    const idx = start + i
    if (idx >= SAMPLES) break
    const t = i / SR
    const atk = t < .007 ? t / .007 : 1
    const rel = t > durSec ? Math.exp(-(t - durSec) * 3.8) : 1
    const body = Math.sin(2 * Math.PI * f0 * t) * Math.exp(-t * .82)
      + .20 * Math.sin(4 * Math.PI * f0 * t) * Math.exp(-t * 1.9)
    const tine = (tineAmt * Math.sin(6 * Math.PI * f0 * t) + tineAmt * .25 * Math.sin(14 * Math.PI * f0 * t)) * Math.exp(-t * 10.5)
    const trem = .90 + .10 * Math.sin(2 * Math.PI * 3.75 * (startSec + t))
    const dynPan = clamp(pan + Math.sin(2 * Math.PI * 1.875 * (startSec + t)) * .12, -.85, .85)
    mixSample(idx, Math.tanh((body + tine) * 1.12) * atk * rel * trem * amp, dynPan, send)
  }
}

function rhodesChord(notes, startSec, durSec, vel = .50, spread = .020, send = .44, brightness = .6) {
  const n = notes.length
  notes.forEach((note, i) => {
    const pan = n > 1 ? ((i / (n - 1)) * 2 - 1) * .34 : 0
    rhodes(note, startSec + i * spread, Math.max(.2, durSec - i * spread), vel * (i === 0 ? 1 : .86), pan, send, brightness)
  })
}

// 2. Warm Fingerstyle Guitar (gentle plucked arpeggios linking every phrase)
function warmGuitar(note, startSec, vel = .46, pan = 0, send = .40, brightness = .6) {
  const f0 = hz(note)
  const start = Math.floor(startSec * SR)
  const len = Math.floor(1.9 * SR)
  const amp = vel * .21
  let lp = 0
  const alpha = clamp(.12 + brightness * .18, .10, .35)
  for (let i = 0; i < len; i++) {
    const idx = start + i
    if (idx >= SAMPLES) break
    const t = i / SR
    const atk = t < .004 ? t / .004 : 1
    const s = Math.sin(2 * Math.PI * f0 * t) * Math.exp(-t * 1.95)
      + .42 * Math.sin(4 * Math.PI * f0 * t) * Math.exp(-t * 4.0)
      + .16 * Math.sin(6 * Math.PI * f0 * t) * Math.exp(-t * 6.8)
      + .06 * Math.sin(8 * Math.PI * f0 * t) * Math.exp(-t * 10.5)
    const pluck = t < .010 ? randSigned() * (1 - t / .010) * .12 : 0
    lp += (s + pluck - lp) * alpha
    mixSample(idx, lp * atk * amp, pan, send)
  }
}

// 3. Round Warm Electric / Analog Bass (consistent smooth tone across all sections — no harsh buzzsaw!)
function warmBass(note, startSec, durSec, vel = .60, brightness = .6) {
  const f0 = hz(note)
  const start = Math.floor(startSec * SR)
  const len = Math.floor((durSec + .18) * SR)
  const amp = vel * .31
  let lp = 0
  const baseCut = 340 + brightness * 560
  for (let i = 0; i < len; i++) {
    const idx = start + i
    if (idx >= SAMPLES) break
    const t = i / SR
    const atk = t < .009 ? t / .009 : 1
    const rel = t > durSec ? Math.exp(-(t - durSec) * 14) : Math.exp(-t * .9)
    const sub = Math.sin(2 * Math.PI * f0 * t) * .72
    const warmTri = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * f0 * t)) * .34
    const harm2 = Math.sin(4 * Math.PI * f0 * t) * .22 * Math.exp(-t * 2.5)
    const cut = baseCut + 420 * Math.exp(-t * 9.0)
    const a = 1 - Math.exp(-2 * Math.PI * cut / SR)
    lp += (sub + warmTri + harm2 - lp) * a
    mixSample(idx, Math.tanh(lp * 1.25) * atk * rel * amp, 0, .06)
  }
}

// 4. Warm Juno Analog Pad (smooth wide stereo glue that blooms & recedes continuously)
function junoPad(notes, startSec, durSec, vel = .28, brightness = .6) {
  const start = Math.floor(startSec * SR)
  const attack = .32
  const release = .95
  const len = Math.floor((durSec + release) * SR)
  const cutoff = 780 + brightness * 1350
  const a = 1 - Math.exp(-2 * Math.PI * cutoff / SR)
  const amp = (vel * .145) / Math.sqrt(notes.length)
  notes.forEach((note, idxN) => {
    const f0 = hz(note)
    const pan = notes.length > 1 ? ((idxN / (notes.length - 1)) * 2 - 1) * .56 : 0
    let lp = 0
    for (let i = 0; i < len; i++) {
      const idx = start + i
      if (idx >= SAMPLES) break
      const t = i / SR
      const env = t < attack ? smooth(t / attack) : (t > durSec ? Math.exp(-(t - durSec) * 2.6) : 1)
      const ph1 = (f0 * .9975 * t) % 1
      const ph2 = (f0 * 1.0025 * t) % 1
      const saw = ((2 * ph1 - 1) + (2 * ph2 - 1)) * .36 + Math.sin(2 * Math.PI * f0 * t) * .50
      lp += (saw - lp) * a
      mixSample(idx, lp * env * amp, pan, .62)
    }
  })
}

// 5. Silky Analog Flute-Bell Lead (consistent signature voice for the main motif across the whole track!)
function silkyLead(note, startSec, durSec, vel = .44, pan = .14, brightness = .65, prevNote = null) {
  const fTarget = hz(note)
  const fStart = prevNote ? hz(prevNote) : fTarget
  const start = Math.floor(startSec * SR)
  const len = Math.floor((durSec + .55) * SR)
  const amp = vel * .185
  const cutoff = 1250 + brightness * 1350
  let lp = 0
  let phase = 0
  for (let i = 0; i < len; i++) {
    const idx = start + i
    if (idx >= SAMPLES) break
    const t = i / SR
    const glide = t < .045 ? smooth(t / .045) : 1
    const vib = t > .16 ? Math.sin(2 * Math.PI * 4.8 * t) * .0038 * Math.min(1, (t - .16) * 4) : 0
    const freq = (fStart + (fTarget - fStart) * glide) * (1 + vib)
    phase += (2 * Math.PI * freq) / SR
    const atk = t < .022 ? smooth(t / .022) : 1
    const rel = t > durSec ? Math.exp(-(t - durSec) * 5.2) : Math.exp(-t * .45)
    // Pure silky sine-triangle core + soft breathy 2nd/3rd harmonics (zero harsh buzz!)
    const raw = Math.sin(phase) * .72
      + Math.sin(phase * 2) * (.18 + brightness * .10)
      + Math.sin(phase * 3) * (.06 + brightness * .06) * Math.exp(-t * 3.5)
    const a = 1 - Math.exp(-2 * Math.PI * (cutoff + 500 * Math.exp(-t * 5)) / SR)
    lp += (raw - lp) * a
    mixSample(idx, lp * atk * rel * amp, pan, .50)
  }
}

// ---------- ONE Cohesive Acoustic-Electronic Drum Kit ----------

function warmKick(startSec, vel = .78) {
  const start = Math.floor(startSec * SR)
  const len = Math.floor(.32 * SR)
  let phase = 0
  for (let i = 0; i < len; i++) {
    const idx = start + i
    if (idx >= SAMPLES) break
    const t = i / SR
    const freq = 46 + 98 * Math.exp(-t * 34)
    phase += 2 * Math.PI * freq / SR
    const env = Math.exp(-t * 10.5)
    const click = t < .004 ? Math.sin(2 * Math.PI * 1200 * t) * (1 - t / .004) * .20 : 0
    mixSample(idx, Math.tanh((Math.sin(phase) * env + click) * 1.18) * vel * .44, 0, .06)
  }
}

function rimTap(startSec, vel = .46, pan = -.12) {
  const start = Math.floor(startSec * SR)
  const len = Math.floor(.075 * SR)
  for (let i = 0; i < len; i++) {
    const idx = start + i
    if (idx >= SAMPLES) break
    const t = i / SR
    const s = (Math.sin(2 * Math.PI * 820 * t) * .55 + Math.sin(2 * Math.PI * 1640 * t) * .35 + randSigned() * .16) * Math.exp(-t * 52)
    mixSample(idx, s * vel * .25, pan, .22)
  }
}

function softSnare(startSec, vel = .56, pan = .04, crisp = .65) {
  const start = Math.floor(startSec * SR)
  const len = Math.floor(.20 * SR)
  let prev = 0
  for (let i = 0; i < len; i++) {
    const idx = start + i
    if (idx >= SAMPLES) break
    const t = i / SR
    const body = Math.sin(2 * Math.PI * (195 * Math.exp(-t * 14) + 125) * t) * Math.exp(-t * 24) * .48
    const n = randSigned()
    const hp = n - prev * .72
    prev = n
    const wire = hp * Math.exp(-t * (18 + (1 - crisp) * 10)) * (.30 + crisp * .26)
    mixSample(idx, (body + wire) * vel * .30, pan, .26)
  }
}

function softTom(note, startSec, vel = .52, pan = 0) {
  const f0 = hz(note)
  const start = Math.floor(startSec * SR)
  const len = Math.floor(.28 * SR)
  let phase = 0
  for (let i = 0; i < len; i++) {
    const idx = start + i
    if (idx >= SAMPLES) break
    const t = i / SR
    const freq = f0 * (1 + .32 * Math.exp(-t * 22))
    phase += 2 * Math.PI * freq / SR
    const env = Math.exp(-t * 11)
    mixSample(idx, Math.sin(phase) * env * vel * .30, pan, .24)
  }
}

function softHat(startSec, vel = .18, open = false, pan = .24) {
  const start = Math.floor(startSec * SR)
  const dur = open ? .26 : .052
  const len = Math.floor(dur * SR)
  let p1 = 0, p2 = 0
  for (let i = 0; i < len; i++) {
    const idx = start + i
    if (idx >= SAMPLES) break
    const t = i / SR
    const n = randSigned()
    const hp = n - p1 * 1.4 + p2 * .52
    p2 = p1; p1 = n
    const env = Math.exp(-t * (open ? 12 : 68))
    mixSample(idx, hp * env * vel * .18, pan, open ? .34 : .12)
  }
}

// Gentle warm reverse-cymbal / breath swell that smoothly connects phrases across bar boundaries
function cymbalSwell(peakSec, swellSec = 1.1, vel = .24) {
  const startSec = Math.max(0, peakSec - swellSec)
  const start = Math.floor(startSec * SR)
  const totalLen = Math.floor((swellSec + .95) * SR)
  let p1 = 0, p2 = 0, lp = 0
  for (let i = 0; i < totalLen; i++) {
    const idx = start + i
    if (idx >= SAMPLES) break
    const t = i / SR
    const n = randSigned()
    const hp = n - p1 * 1.15 + p2 * .35
    p2 = p1; p1 = n
    // Smooth filter opens into the downbeat then shimmers softly after!
    const u = t < swellSec ? t / swellSec : 1
    const cut = 900 + u * u * 3600
    lp += (hp - lp) * (1 - Math.exp(-2 * Math.PI * cut / SR))
    const env = t < swellSec
      ? Math.pow(t / swellSec, 2.4)
      : Math.exp(-(t - swellSec) * 3.2) * .72
    const pan = Math.sin(t * 2.4) * .28
    mixSample(idx, lp * env * vel * .20, pan, .72)
  }
}

// =========================================================================
// UNIFIED 36-BAR HARMONIC MAP (ONE SONG IN G MAJOR / E MINOR!)
// Every single bar shares smooth common-tone voice leading — ZERO jarring key changes!
// =========================================================================
const CHORDS = {
  Em9:    { bass: 'E2', alt: 'B2', ch: ['E3', 'G3', 'B3', 'D4', 'F#4'], arp: ['E4', 'G4', 'B4', 'D5', 'F#5', 'D5', 'B4', 'G4'] },
  Cmaj9:  { bass: 'C2', alt: 'G2', ch: ['C3', 'E3', 'G3', 'B3', 'D4'],  arp: ['C4', 'E4', 'G4', 'B4', 'D5', 'B4', 'G4', 'E4'] },
  Gmaj9:  { bass: 'G1', alt: 'D2', ch: ['G3', 'B3', 'D4', 'F#4', 'A4'], arp: ['G4', 'B4', 'D5', 'F#5', 'A4', 'D5', 'B4', 'G4'] },
  D69:    { bass: 'D2', alt: 'A2', ch: ['D3', 'F#3', 'A3', 'B3', 'E4'], arp: ['D4', 'F#4', 'A4', 'B4', 'E5', 'B4', 'A4', 'F#4'] },
  Bm7:    { bass: 'B1', alt: 'F#2', ch: ['B2', 'D3', 'F#3', 'A3', 'D4'], arp: ['B3', 'D4', 'F#4', 'A4', 'D5', 'A4', 'F#4', 'D4'] },
  Am9:    { bass: 'A1', alt: 'E2', ch: ['A2', 'C3', 'E3', 'G3', 'B3'],  arp: ['A3', 'C4', 'E4', 'G4', 'B4', 'G4', 'E4', 'C4'] },
  D9sus4: { bass: 'D2', alt: 'A2', ch: ['D3', 'G3', 'A3', 'C4', 'E4'],  arp: ['D4', 'G4', 'A4', 'C5', 'E5', 'C5', 'A4', 'G4'] },
}

// 34 groove bars + 2-bar serene tonic resolution (Bars 35-36) — ALL ONE HARMONIC ARC!
// Notice how every boundary uses a natural cadence (D69 -> Cmaj9, D9sus4 -> Em9, D9sus4 -> Cmaj9, D9sus4 -> Gmaj9)!
const PROGRESSION = [
  // Bars 1-4 (Cold Open: focused, melodic groove)
  'Em9', 'Cmaj9', 'Gmaj9', 'D69',
  // Bars 5-12 (Pets: glides smoothly via D69 -> Cmaj9, same song, gentler dynamic breathing!)
  'Cmaj9', 'D69', 'Bm7', 'Em9', 'Cmaj9', 'Gmaj9', 'Am9', 'D9sus4',
  // Bars 13-21 (Underground Floors / Rotate / Warehouse: resolves D9sus4 -> Em9!)
  'Em9', 'Cmaj9', 'Gmaj9', 'D69', 'Em9', 'Cmaj9', 'Am9', 'Bm7', 'D9sus4',
  // Bars 22-27 (Power Plant & Floor Heating: warm luminous lift, D9sus4 -> Cmaj9 -> Gmaj9!)
  'Cmaj9', 'D69', 'Gmaj9', 'Em9', 'Cmaj9', 'D9sus4',
  // Bars 28-34 (Full-Loadout Raid Finale: same motif at full band peak, D9sus4 -> Em9!)
  'Em9', 'Cmaj9', 'Gmaj9', 'D69', 'Cmaj9', 'Am9', 'D9sus4',
]

// =========================================================================
// CONTINUOUS RHYTHM SECTION (Bars 1..34 — ONE BAND, SMOOTH DYNAMIC ARC!)
// =========================================================================
for (let i = 0; i < PROGRESSION.length; i++) {
  const bar = i + 1
  const c = CHORDS[PROGRESSION[i]]
  const e = energyAt(bar + .5)
  const br = brightAt(bar + .5)
  const padAmt = padAt(bar + .5)

  const isTransition4 = bar === 4    // Gently thins out on beats 3-4 into warm Bar 5
  const isIntimate = bar === 5 || bar === 6
  const isRampToClimax = bar === 26 || bar === 27
  const isClimax = bar >= 28 && bar <= 34
  const isFinalTurn = bar === 34     // Graceful wind-down into Bar 35 Gmaj9 home!

  // 1. Fender Rhodes: ALWAYS present, breathing continuously with smooth chord overlap!
  const rhodesVel = .42 + e * .14
  if (isIntimate) {
    rhodesChord(c.ch, bt(bar, 0), BAR * 1.05, rhodesVel * 1.04, .028, .48, br)
    rhodesChord(c.ch.slice(1), bt(bar, 2.5), BEAT * 1.6, rhodesVel * .68, .020, .48, br)
  } else if (isFinalTurn) {
    rhodesChord(c.ch, bt(bar, 0), BAR * 1.08, rhodesVel, .022, .52, br)
  } else {
    rhodesChord(c.ch, bt(bar, 0), BEAT * 2.2, rhodesVel, .018, .44, br)
    rhodesChord(c.ch, bt(bar, 2.5), BEAT * 1.75, rhodesVel * .84, .016, .44, br)
    if (e > .72 && !isTransition4) {
      rhodesChord(c.ch.slice(1), bt(bar, 1.5), BEAT * .75, rhodesVel * .56, .012, .42, br)
    }
  }

  // 2. Warm Juno Pad: smooth continuous harmonic bed (crossfades cleanly bar-to-bar!)
  junoPad(c.ch.slice(0, 4), bt(bar, 0), isFinalTurn ? BEAT * 3.4 : BAR * 1.06, .16 + padAmt * .24, br)

  // 3. Warm Fingerstyle Guitar: continuous flowing arpeggio linking EVERY bar!
  const gtrVel = .32 + (1 - Math.abs(e - .65)) * .16
  for (let step = 0; step < 8; step++) {
    // Soften beats 3-4 of bar 34 slightly to hand off cleanly to Bar 35
    const fade34 = isFinalTurn && step >= 6 ? .65 : 1
    const beatPos = step * .5
    const note = c.arp[step]
    // On gentler bars, play slightly lighter off-beats; always keeps the song's pulse alive!
    const stepMul = step % 2 === 0 ? 1 : (isIntimate ? .62 : .76)
    warmGuitar(note, bt(bar, beatPos), gtrVel * stepMul * fade34, step % 2 === 0 ? -.34 : .34, .42, br)
  }

  // 4. Round Warm Bass: ONE bass sound, evolving smoothly from warm half-notes -> syncopated -> driving 8ths!
  const bassVel = .44 + e * .24
  if (isIntimate) {
    warmBass(c.bass, bt(bar, 0), BEAT * 2.4, bassVel, br)
    warmBass(c.alt, bt(bar, 2.5), BEAT * 1.4, bassVel * .76, br)
  } else if (isFinalTurn) {
    warmBass(c.bass, bt(bar, 0), BEAT * 2.0, bassVel, br)
    warmBass(c.alt, bt(bar, 2.0), BEAT * 1.2, bassVel * .82, br)
  } else if (isClimax || isRampToClimax) {
    // Smooth driving 8th-note motion (starts gently on bar 26-27 so bar 28 feels totally earned!)
    const drive = isClimax ? 1 : (bar === 27 ? .88 : .74)
    for (let s = 0; s < 8; s++) {
      const n = (s === 3 || s === 7) ? c.alt : c.bass
      const v = bassVel * (s % 2 === 0 ? .95 : .68 * drive)
      warmBass(n, bt(bar, s * .5), BEAT * .46, v, br)
    }
  } else {
    // Classic warm indie syncopation across Bars 1-4 and 7-25
    warmBass(c.bass, bt(bar, 0), BEAT * 1.45, bassVel, br)
    warmBass(c.alt, bt(bar, 1.5), BEAT * .70, bassVel * .82, br)
    if (!isTransition4) {
      warmBass(c.bass, bt(bar, 2.25, true), BEAT * 1.05, bassVel * .90, br)
      warmBass(c.alt, bt(bar, 3.5), BEAT * .55, bassVel * .74, br)
    } else {
      // Bar 4 gentle walk-down into Bar 5 Cmaj9!
      warmBass('D2', bt(bar, 2.0), BEAT * 1.6, bassVel * .78, br)
    }
  }

  // 5. Unified Drum Kit: NEVER disappears abruptly — breathes seamlessly through every bar!
  const drumVel = .42 + e * .44
  if (isIntimate) {
    // Bars 5-6: soft heartbeat pulse + gentle rim + shaker (keeps groove continuous, never jars!)
    warmKick(bt(bar, 0), drumVel * .62)
    rimTap(bt(bar, 1), .34, -.12)
    rimTap(bt(bar, 3), .38, -.12)
    for (let s = 0; s < 8; s++) softHat(bt(bar, s * .5), s % 2 === 0 ? .13 : .08, false, .22)
    // Bar 6 beat 3.5: warm tom pickup inviting the fuller groove back in on Bar 7!
    if (bar === 6) {
      softTom('D3', bt(6, 3.25, true), .34, -.14)
      softTom('A2', bt(6, 3.65), .38, .14)
    }
  } else {
    // Full cohesive kit scaled smoothly by continuous energy & brightness curves
    warmKick(bt(bar, 0), drumVel * .95)
    if (!isTransition4 && !isFinalTurn) {
      warmKick(bt(bar, 2.25, true), drumVel * (.66 + e * .18))
      if (e > .72) warmKick(bt(bar, 3.5), drumVel * .56)
    } else if (isFinalTurn) {
      warmKick(bt(bar, 2.0), drumVel * .78)
    }

    // Backbeat blends smoothly from warm rimshot -> layered rim + crisp soft snare as energy rises!
    const snareMix = clamp((e - .48) / .42, 0, 1)
    rimTap(bt(bar, 1), .44 * (1 - snareMix * .45), -.12)
    if (snareMix > .05) softSnare(bt(bar, 1), drumVel * .74 * snareMix, .04, br)

    if (!isTransition4 && !isFinalTurn) {
      rimTap(bt(bar, 3), .46 * (1 - snareMix * .45), -.12)
      if (snareMix > .05) softSnare(bt(bar, 3), drumVel * .80 * snareMix, .04, br)
      // Subtle human ghost note on beat 2.75
      if (e > .60) softSnare(bt(bar, 2.75, true), .18 * e, -.08, br * .8)
    }

    // Smooth swung hi-hats across every bar
    const maxSixteenth = isTransition4 ? 10 : (isFinalTurn ? 12 : 16)
    for (let s = 0; s < maxSixteenth; s++) {
      if (e < .68 && s % 2 === 1 && s !== 7) continue
      const open = s === 14 && e > .65 && !isTransition4 && !isFinalTurn
      const v = (s % 4 === 0 ? .20 : s % 2 === 0 ? .13 : .08) * (.65 + br * .45)
      softHat(bt(bar, s * .25, true), v, open, s % 2 === 0 ? .24 : -.18)
    }

    // Tasteful musical drum fills at every 4-bar / section boundary (gluing transitions!)
    if (bar === 4) {
      // Gentle decrescendo rim & soft tom turnaround into warm Bar 5
      rimTap(bt(4, 2.5), .32, -.12)
      softTom('E3', bt(4, 3.0), .30, -.16)
      softTom('B2', bt(4, 3.5), .28, .16)
    } else if (bar === 12 || bar === 16 || bar === 21 || bar === 27) {
      // Musical snare/tom lift into the next phrase
      const fillVel = .42 + e * .34
      softSnare(bt(bar, 3.25, true), fillVel * .52, -.05, br)
      softTom('E3', bt(bar, 3.5), fillVel * .64, -.18)
      softTom('B2', bt(bar, 3.75, true), fillVel * .70, .18)
    } else if (bar === 34) {
      // Graceful climax wind-down turnaround right into peaceful Gmaj9 on Bar 35!
      softSnare(bt(34, 2.5), .50, .02, br)
      softTom('E3', bt(34, 3.0), .52, -.20)
      softTom('B2', bt(34, 3.35), .46, .04)
      softTom('G2', bt(34, 3.70), .44, .22)
    }
  }
}

// Smooth warm cymbal swells crossing EVERY major phrase boundary (gluing the whole song into one breath!)
cymbalSwell(bt(5, 0), 1.15, .20)
cymbalSwell(bt(13, 0), 1.25, .24)
cymbalSwell(bt(22, 0), 1.35, .28)
cymbalSwell(bt(28, 0), 1.50, .34)
cymbalSwell(bt(35, 0), 1.40, .28)

// =========================================================================
// SIGNATURE RECURRING MELODY MOTIF (ONE MELODIC THREAD ACROSS ALL 36 BARS!)
// Format: [bar, beat, note, durBeats, voice: 'lead' | 'rhodes' | 'both', velScale?]
// Notice cross-bar pickup notes on beat 3.5 / 3.75 linking phrases seamlessly!
// =========================================================================
const MELODY = [
  // --- Statement 1 (Bars 1-4: Cold Open — introduces the signature Motif A clearly!) ---
  [1, 0.5,  'B4', .5, 'lead', .88], [1, 1.0, 'D5', .5, 'lead', .92], [1, 1.5, 'E5', 1.4, 'lead', 1.0], [1, 3.0, 'D5', .5, 'lead', .85], [1, 3.5, 'B4', .5, 'lead', .82],
  [2, 0.0,  'G4', 1.4, 'lead', .90], [2, 1.5, 'A4', .5, 'lead', .86], [2, 2.0, 'B4', 1.0, 'lead', .92], [2, 3.0, 'D5', 1.0, 'lead', .95],
  [3, 0.0,  'E5', 1.4, 'lead', 1.0], [3, 1.5, 'F#5', .5, 'lead', .94], [3, 2.0, 'G5', 1.2, 'lead', 1.0], [3, 3.25, 'F#5', .75, 'lead', .90],
  // Smooth descending phrase across Bar 4 -> resolving gently into Bar 5!
  [4, 0.0,  'E5', 1.2, 'both', .84], [4, 1.5, 'D5', 1.0, 'rhodes', .78], [4, 2.75, 'B4', .75, 'rhodes', .72], [4, 3.5, 'A4', .6, 'rhodes', .68],

  // --- Variation 2 (Bars 5-12: Warm Intimate Rhodes/Lead Reprise of Motif A for Pets!) ---
  [5, 0.0,  'G4', 1.8, 'rhodes', .82], [5, 2.0, 'B4', .9, 'rhodes', .80], [5, 3.0, 'D5', 1.0, 'rhodes', .86],
  [6, 0.0,  'E5', 1.6, 'rhodes', .88], [6, 2.0, 'D5', 1.0, 'rhodes', .82], [6, 3.25, 'B4', .75, 'rhodes', .78],
  [7, 0.0,  'A4', 1.2, 'both', .80], [7, 1.5, 'B4', .5, 'both', .82], [7, 2.0, 'D5', 1.4, 'both', .88], [7, 3.5, 'E5', .5, 'both', .84],
  [8, 0.0,  'F#5', 1.4, 'both', .90], [8, 1.5, 'E5', .5, 'both', .84], [8, 2.0, 'D5', 1.3, 'both', .86], [8, 3.5, 'B4', .5, 'both', .80],
  [9, 0.0,  'G4', 1.3, 'both', .84], [9, 1.5, 'A4', .5, 'both', .84], [9, 2.0, 'B4', 1.0, 'both', .88], [9, 3.0, 'D5', 1.0, 'both', .92],
  [10, 0.0, 'E5', 1.4, 'both', .94], [10, 1.5, 'F#5', .5, 'both', .92], [10, 2.0, 'G5', 1.5, 'both', .98], [10, 3.5, 'F#5', .5, 'both', .88],
  [11, 0.0, 'E5', 1.3, 'both', .92], [11, 1.5, 'D5', .75, 'both', .86], [11, 2.5, 'C5', 1.2, 'both', .88],
  // Cross-bar pickup leading seamlessly into Bar 13!
  [12, 0.0, 'D5', 1.8, 'both', .90], [12, 2.5, 'B4', .5, 'lead', .86], [12, 3.0, 'D5', .5, 'lead', .90], [12, 3.5, 'E5', .5, 'lead', .94],

  // --- Variation 3 (Bars 13-21: Crisp Conversational Groove on Motif A for Building & Shelter!) ---
  [13, 0.0, 'G5', 1.2, 'lead', .96], [13, 1.5, 'F#5', .5, 'lead', .88], [13, 2.0, 'E5', 1.1, 'lead', .92], [13, 3.25, 'D5', .75, 'lead', .86],
  [14, 0.0, 'E5', 1.4, 'lead', .92], [14, 2.0, 'B4', .9, 'rhodes', .84], [14, 3.0, 'D5', .9, 'rhodes', .88],
  [15, 0.0, 'B4', 1.2, 'lead', .90], [15, 1.5, 'D5', .5, 'lead', .88], [15, 2.0, 'E5', 1.2, 'lead', .94], [15, 3.5, 'G5', .5, 'lead', .92],
  [16, 0.0, 'F#5', 1.6, 'lead', .94], [16, 2.0, 'E5', .9, 'lead', .88], [16, 3.0, 'D5', .5, 'lead', .86], [16, 3.5, 'B4', .5, 'lead', .86],
  [17, 0.0, 'E5', 1.3, 'both', .94], [17, 1.5, 'D5', .5, 'both', .88], [17, 2.0, 'B4', 1.1, 'both', .90], [17, 3.25, 'A4', .75, 'both', .86],
  [18, 0.0, 'G4', 1.4, 'both', .88], [18, 1.5, 'A4', .5, 'both', .86], [18, 2.0, 'B4', 1.0, 'both', .92], [18, 3.0, 'D5', 1.0, 'both', .94],
  [19, 0.0, 'C5', 1.3, 'both', .92], [19, 1.5, 'D5', .5, 'both', .90], [19, 2.0, 'E5', 1.5, 'both', .96],
  [20, 0.0, 'F#5', 1.4, 'both', .94], [20, 1.5, 'E5', .5, 'both', .90], [20, 2.0, 'D5', 1.4, 'both', .92],
  // Rising turnaround pickup into bright warm Bar 22!
  [21, 0.0, 'E5', 1.5, 'both', .94], [21, 2.0, 'F#5', 1.0, 'both', .96], [21, 3.0, 'G5', .5, 'both', .98], [21, 3.5, 'A5', .5, 'both', 1.0],

  // --- Variation 4 (Bars 22-27: Luminous Uplifting Lift for Power Plant & Floor Heating!) ---
  [22, 0.0, 'B5', 1.6, 'both', 1.0], [22, 2.0, 'A5', .9, 'both', .94], [22, 3.0, 'G5', 1.0, 'both', .96],
  [23, 0.0, 'A5', 1.4, 'both', .98], [23, 1.5, 'G5', .5, 'both', .92], [23, 2.0, 'F#5', 1.3, 'both', .94], [23, 3.5, 'E5', .5, 'both', .90],
  [24, 0.0, 'D5', 1.4, 'both', .96], [24, 1.5, 'E5', .5, 'both', .94], [24, 2.0, 'G5', 1.4, 'both', 1.0], [24, 3.5, 'A5', .5, 'both', .96],
  [25, 0.0, 'B5', 1.5, 'both', 1.0], [25, 2.0, 'G5', 1.0, 'both', .94], [25, 3.0, 'E5', 1.0, 'both', .92],
  [26, 0.0, 'G5', 1.4, 'both', .98], [26, 1.5, 'F#5', .5, 'both', .94], [26, 2.0, 'E5', 1.3, 'both', .96], [26, 3.5, 'D5', .5, 'both', .92],
  // Smooth rising pickup gliding straight into full-band Climax on Bar 28!
  [27, 0.0, 'E5', 1.5, 'both', .98], [27, 2.0, 'F#5', 1.0, 'both', 1.0], [27, 3.0, 'G5', .5, 'both', 1.02], [27, 3.5, 'A5', .5, 'both', 1.04],

  // --- Statement 5 (Bars 28-34: Peak Full-Band Reprise of Motif A — Same Song, Full Bloom!) ---
  [28, 0.0, 'B5', 1.4, 'both', 1.06], [28, 1.5, 'A5', .5, 'both', .98], [28, 2.0, 'G5', 1.2, 'both', 1.02], [28, 3.25, 'F#5', .75, 'both', .96],
  [29, 0.0, 'E5', 1.4, 'both', 1.02], [29, 1.5, 'D5', .5, 'both', .94], [29, 2.0, 'E5', 1.0, 'both', 1.0], [29, 3.0, 'G5', 1.0, 'both', 1.02],
  [30, 0.0, 'B5', 1.4, 'both', 1.06], [30, 1.5, 'A5', .5, 'both', 1.0], [30, 2.0, 'G5', 1.2, 'both', 1.02], [30, 3.5, 'A5', .5, 'both', 1.0],
  [31, 0.0, 'A5', 1.5, 'both', 1.04], [31, 2.0, 'F#5', 1.1, 'both', .98], [31, 3.25, 'E5', .75, 'both', .94],
  [32, 0.0, 'G5', 1.3, 'both', 1.04], [32, 1.5, 'A5', .5, 'both', 1.02], [32, 2.0, 'B5', 1.4, 'both', 1.08], [32, 3.5, 'D6', .5, 'both', 1.04],
  [33, 0.0, 'C6', 1.3, 'both', 1.06], [33, 1.5, 'B5', .5, 'both', 1.0], [33, 2.0, 'A5', 1.4, 'both', 1.02], [33, 3.5, 'G5', .5, 'both', .96],
  // Graceful melodic cadence walking right into tonic Gmaj9 on Bar 35!
  [34, 0.0, 'A5', 1.4, 'both', 1.0], [34, 1.5, 'G5', .75, 'both', .92], [34, 2.5, 'F#5', 1.3, 'both', .86],
]

let lastLeadNote = null
for (const [bar, beat, note, durBeats, voice, velScale = 1] of MELODY) {
  const barPos = bar + beat / 4
  const br = brightAt(barPos)
  const e = energyAt(barPos)
  const tSec = bt(bar, beat)
  const durSec = durBeats * BEAT
  const baseVel = (.36 + e * .14) * velScale
  if (voice === 'lead' || voice === 'both') {
    silkyLead(note, tSec, durSec, baseVel, .16, br, lastLeadNote)
    lastLeadNote = note
  } else {
    lastLeadNote = null
  }
  if (voice === 'rhodes' || voice === 'both') {
    rhodes(note, tSec, durSec + .25, baseVel * (voice === 'both' ? .76 : 1.02), -.18, .48, br)
  }
}

// =========================================================================
// SERENE TONIC REPRISE OUTRO (Bars 35-37 | 1:12.53 - 1:18.93)
// Resolves home to glowing Gmaj9 + final tender 4-note echo of Motif A!
// =========================================================================
rhodesChord(['G2', 'D3', 'F#3', 'A3', 'B3', 'D4'], bt(35, 0), 4.8, .58, .032, .56, .52)
junoPad(['G3', 'B3', 'D4', 'F#4'], bt(35, 0), 4.3, .28, .48)
warmBass('G1', bt(35, 0), 3.6, .46, .38)
warmKick(bt(35, 0), .44) // Soft grounded tonic arrival kick
// Final gentle guitar & Rhodes reprise of Motif A ("B4 - D5 - E5 - G5")
warmGuitar('B4', bt(35, .5), .42, -.28, .56, .52)
warmGuitar('D5', bt(35, 1.0), .40, -.10, .56, .52)
warmGuitar('E5', bt(35, 1.5), .42, .12, .56, .52)
warmGuitar('G5', bt(35, 2.25), .44, .28, .60, .54)
silkyLead('G5', bt(35, 0.0), 1.8, .36, .12, .48, 'F#5')
rhodes('B5', bt(36, 0.0), 3.2, .38, 0, .66, .48)

// ---------- Warm Stereo Algorithmic Room Reverb (Glues the Whole Band Together!) ----------
function applyReverb(inL, inR, outL, outR) {
  const combDelaysL = [1422, 1511, 1601, 1699].map(d => Math.round(d * SR / 44100))
  const combDelaysR = [1447, 1538, 1627, 1723].map(d => Math.round(d * SR / 44100))
  const apDelaysL = [211, 521].map(d => Math.round(d * SR / 44100))
  const apDelaysR = [233, 547].map(d => Math.round(d * SR / 44100))

  function runChannel(input, output, cDelays, aDelays) {
    const combs = cDelays.map(d => ({ buf: new Float32Array(d), idx: 0, lp: 0 }))
    const aps = aDelays.map(d => ({ buf: new Float32Array(d), idx: 0 }))
    const feedback = .79
    const damp = .36
    for (let i = 0; i < SAMPLES; i++) {
      const x = input[i]
      let sum = 0
      for (let c = 0; c < combs.length; c++) {
        const cb = combs[c]
        const y = cb.buf[cb.idx]
        cb.lp = y * (1 - damp) + cb.lp * damp
        cb.buf[cb.idx] = x + cb.lp * feedback
        cb.idx = (cb.idx + 1) % cb.buf.length
        sum += y
      }
      let y = sum * .26
      for (let a = 0; a < aps.length; a++) {
        const ap = aps[a]
        const bufOut = ap.buf[ap.idx]
        ap.buf[ap.idx] = y + bufOut * .5
        ap.idx = (ap.idx + 1) % ap.buf.length
        y = bufOut - y * .5
      }
      output[i] += y * .50
    }
  }
  runChannel(inL, outL, combDelaysL, apDelaysL)
  runChannel(inR, outR, combDelaysR, apDelaysR)
}

console.log('Rendering cohesive stereo mix for "Warm Beneath the Frost"...')
applyReverb(wetL, wetR, dryL, dryR)

let peak = 0
for (let i = 0; i < SAMPLES; i++) {
  const fadeIn = i < SR * .02 ? i / (SR * .02) : 1
  const remain = SAMPLES - 1 - i
  const fadeOut = remain < SR * 1.4 ? remain / (SR * 1.4) : 1
  const g = fadeIn * fadeOut
  dryL[i] = Math.tanh(dryL[i] * g * 1.05) * .92
  dryR[i] = Math.tanh(dryR[i] * g * 1.05) * .92
  peak = Math.max(peak, Math.abs(dryL[i]), Math.abs(dryR[i]))
}

fs.mkdirSync(path.dirname(TMP_WAV), { recursive: true })
fs.mkdirSync(OUT_DIR, { recursive: true })

const dataBytes = SAMPLES * 4
const wav = Buffer.alloc(44 + dataBytes)
wav.write('RIFF', 0)
wav.writeUInt32LE(36 + dataBytes, 4)
wav.write('WAVE', 8)
wav.write('fmt ', 12)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(2, 22)
wav.writeUInt32LE(SR, 24)
wav.writeUInt32LE(SR * 4, 28)
wav.writeUInt16LE(4, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(dataBytes, 40)

const norm = peak > .92 ? .92 / peak : 1
let ptr = 44
for (let i = 0; i < SAMPLES; i++) {
  const l = Math.max(-1, Math.min(1, dryL[i] * norm))
  const r = Math.max(-1, Math.min(1, dryR[i] * norm))
  wav.writeInt16LE(Math.round(l * 32767), ptr)
  wav.writeInt16LE(Math.round(r * 32767), ptr + 2)
  ptr += 4
}
fs.writeFileSync(TMP_WAV, wav)

execFileSync(FFMPEG, [
  '-y', '-hide_banner', '-loglevel', 'error',
  '-i', TMP_WAV,
  '-af', 'highpass=f=28,equalizer=f=170:width_type=q:w=1.0:g=1.0,equalizer=f=3800:width_type=q:w=1.2:g=0.8,loudnorm=I=-14:TP=-1.5:LRA=10',
  '-c:a', 'libmp3lame', '-b:a', '320k', '-ar', String(SR),
  '-metadata', 'title=Warm Beneath the Frost (v0.5.2)',
  '-metadata', 'artist=Coldwave',
  OUT_MP3,
], { stdio: 'inherit' })

console.log(`Generated ${path.relative(ROOT, OUT_MP3)} (${DURATION.toFixed(2)}s, ${TOTAL_BARS} bars @ ${BPM} BPM, peak=${peak.toFixed(3)})`)
