// The v0.6.0 score, "Frostback", synthesised with WebAudio. Runs inside the page
// that generate-bgm.mjs opens and renders offline, so every run is identical.
//
// 40 bars of 4/4 at 120 BPM on the same grid as timeline.mjs. D minor outside,
// F major at home, one four-bar theme in both. Hits that answer the picture:
//   bar 2 the king wakes    bar 4 title          bars 6-9 seven map cuts
//   bar 13 two explosions   bar 15 / 17 dodge    bar 16 / 17.5 counter
//   bar 26 the wall goes    bar 30 rage          bar 32 triple frost
//   bar 34 the king falls   bar 36.75 lift-off   bar 38 end card
window.renderScore = async function renderScore() {
  const RATE = 48000, BEAT = .5, BAR = 2, LENGTH = 83
  const ctx = new OfflineAudioContext(2, RATE * LENGTH, RATE)
  const at = (bar, beat = 0) => (bar - 1) * BAR + beat * BEAT

  let seed = 0x2f6e2b1
  const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296 }
  const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
  const hz = name => {
    const [, letter, accidental, octave] = /^([A-G])([#b]?)(\d)$/.exec(name)
    const note = (Number(octave) + 1) * 12 + SEMITONE[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0)
    return 440 * 2 ** ((note - 69) / 12)
  }

  // ---- Mixer -----------------------------------------------------------------
  const gain = (value, to) => { const node = ctx.createGain(); node.gain.value = value; if (to) node.connect(to); return node }
  const filter = (type, frequency, q, to) => { const node = ctx.createBiquadFilter(); node.type = type; node.frequency.value = frequency; node.Q.value = q; if (to) node.connect(to); return node }
  const pan = (value, to) => { const node = ctx.createStereoPanner(); node.pan.value = value; node.connect(to); return node }

  const glue = ctx.createDynamicsCompressor()
  glue.threshold.value = -14; glue.ratio.value = 2.2; glue.attack.value = .012; glue.release.value = .18; glue.knee.value = 8
  glue.connect(ctx.destination)
  const body = filter('peaking', 800, .45, glue), weight = filter('lowshelf', 190, .7, body), mix = filter('highpass', 26, .5, weight)
  body.gain.value = 3.5; weight.gain.value = -1.5

  const noiseBuffer = ctx.createBuffer(2, RATE * 4, RATE)
  for (let c = 0; c < 2; c++) { const data = noiseBuffer.getChannelData(c); for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1 }
  function room(seconds, damping, level) {
    const impulse = ctx.createBuffer(2, RATE * seconds, RATE)
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c)
      let low = 0
      for (let i = 0; i < data.length; i++) {
        const u = i / data.length
        low += (random() * 2 - 1 - low) * (1 - damping * (.35 + .65 * u))
        data[i] = low * (1 - u) ** 2.2 * Math.exp(-3.2 * u) * Math.min(1, i / (RATE * .012))
      }
    }
    const node = ctx.createConvolver()
    node.buffer = impulse
    node.connect(gain(level, mix))
    return filter('highpass', 170, .5, node)
  }
  const hall = room(3.4, .72, .55), plate = room(1.3, .5, .42)
  // A dotted-eighth echo that crosses the stereo field.
  const echo = gain(1)
  {
    const left = ctx.createDelay(2), right = ctx.createDelay(2), back = gain(.36), dull = filter('lowpass', 3200, .3)
    left.delayTime.value = BEAT * .75; right.delayTime.value = BEAT * .75
    echo.connect(dull); dull.connect(left); left.connect(right); right.connect(back); back.connect(dull)
    left.connect(pan(-.7, mix)); right.connect(pan(.7, mix))
  }
  const shape = ctx.createWaveShaper()
  shape.curve = Float32Array.from({ length: 2048 }, (_, i) => { const x = i / 1023.5 - 1; return Math.tanh(1.7 * x) / Math.tanh(1.7) })
  shape.oversample = '2x'
  shape.connect(mix)
  const drums = gain(1, shape), bassBus = gain(.4, mix), music = gain(1.85, mix), soft = gain(1.9, mix)
  const kicks = []

  // ---- Voices ----------------------------------------------------------------
  // Thousands of notes at once would choke the renderer, so a voice only builds
  // its nodes when the render gets to its first moment.
  const score = []
  const voice = (play, starts = t => t) => (...args) => { score.push([Math.max(0, starts(...args)), () => play(...args)]) }
  // A struck or plucked level: up in `attack`, then an exponential tail.
  function struck(t, level, attack, decay, to) {
    const node = ctx.createGain()
    node.gain.setValueAtTime(.0001, t)
    node.gain.exponentialRampToValueAtTime(Math.max(.0002, level), t + attack)
    node.gain.exponentialRampToValueAtTime(.0001, t + attack + decay)
    node.connect(to)
    return node
  }
  // A held level with a linear attack and release.
  function held(t, duration, level, attack, release, to) {
    const node = ctx.createGain()
    node.gain.setValueAtTime(0, t)
    node.gain.linearRampToValueAtTime(level, t + Math.min(attack, duration * .8))
    node.gain.setValueAtTime(level, t + duration)
    node.gain.linearRampToValueAtTime(0, t + duration + release)
    node.connect(to)
    return node
  }
  function osc(type, frequency, t, end, to, detune = 0) {
    const node = ctx.createOscillator()
    node.type = type; node.frequency.setValueAtTime(frequency, t); node.detune.value = detune
    node.connect(to); node.start(t); node.stop(end)
    return node
  }
  function noise(t, end, to) {
    const node = ctx.createBufferSource()
    node.buffer = noiseBuffer; node.loop = true
    node.connect(to); node.start(t, random() * 3); node.stop(end)
    return node
  }
  const send = (node, ...targets) => { for (const [to, level] of targets) node.connect(gain(level, to)); return node }

  const thump = voice((t, v = 1) => {
    osc('sine', 165, t, t + .4, struck(t, .95 * v, .002, .3, drums)).frequency.exponentialRampToValueAtTime(47, t + .1)
    noise(t, t + .03, filter('highpass', 2600, .4, struck(t, .4 * v, .001, .014, drums)))
  })
  const kick = (t, v = 1, duck = true) => { thump(t, v); if (duck) kicks.push([t, v]) }
  const taiko = voice((t, v = 1, tune = 1, place = 0) => {
    const side = pan(place, drums), out = send(struck(t, .8 * v, .003, .62, side), [hall, .32])
    osc('sine', 128 * tune, t, t + .8, out).frequency.exponentialRampToValueAtTime(58 * tune, t + .16)
    osc('triangle', 191 * tune, t, t + .12, struck(t, .16 * v, .002, .09, side))
    noise(t, t + .2, filter('lowpass', 900, .6, send(struck(t, .5 * v, .001, .11, side), [hall, .4])))
  })
  const snare = voice((t, v = 1) => {
    osc('triangle', 208, t, t + .16, struck(t, .34 * v, .001, .1, drums)).frequency.exponentialRampToValueAtTime(150, t + .1)
    noise(t, t + .25, filter('bandpass', 2300, .55, send(struck(t, .7 * v, .001, .17, drums), [plate, .4], [hall, .08])))
    noise(t, t + .1, filter('highpass', 6200, .4, struck(t, .36 * v, .001, .07, drums)))
  })
  const clap = voice((t, v = 1) => {
    const out = send(gain(1, drums), [plate, .5])
    for (const [delay, level, decay] of [[0, .5, .012], [.011, .45, .012], [.023, .8, .13]]) {
      noise(t + delay, t + delay + .16, filter('bandpass', 1500, 1.1, struck(t + delay, .5 * v * level, .001, decay, out)))
    }
  })
  const hat = voice((t, v = 1, open = false) => noise(t, t + (open ? .4 : .08), filter('highpass', open ? 7200 : 8600, .6, struck(t, .26 * v, .001, open ? .24 : .035, pan(.22, drums)))))
  const shaker = voice((t, v = 1) => noise(t, t + .1, filter('bandpass', 6200, .8, struck(t, .13 * v, .018, .05, pan(-.3, soft)))))
  const rim = voice((t, v = 1) => {
    osc('triangle', 1720, t, t + .05, send(struck(t, .14 * v, .001, .035, soft), [plate, .5]))
    noise(t, t + .03, filter('bandpass', 2600, 2, struck(t, .16 * v, .001, .016, soft)))
  })
  const crash = voice((t, v = 1, decay = 2.1) => {
    noise(t, t + decay + .1, filter('highpass', 4300, .4, send(struck(t, .3 * v, .002, decay, mix), [hall, .25])))
    for (const f of [5210, 6730, 8120]) osc('square', f, t, t + decay * .5, filter('highpass', 5000, .4, struck(t, .008 * v, .001, decay * .45, mix)))
  })
  const swell = voice((end, duration, v = 1) => {
    const level = gain(0, mix)
    level.gain.setValueAtTime(.0004, end - duration)
    level.gain.exponentialRampToValueAtTime(.2 * v, end - .015)
    level.gain.linearRampToValueAtTime(0, end)
    noise(end - duration, end, filter('highpass', 3400, .5, level))
  }, (end, duration) => end - duration)
  const riser = voice((start, end, v = 1) => {
    const level = gain(0, mix), band = filter('bandpass', 380, 1.1, level)
    level.gain.setValueAtTime(.0008, start); level.gain.exponentialRampToValueAtTime(.3 * v, end - .03); level.gain.linearRampToValueAtTime(0, end)
    level.connect(gain(.25, hall))
    band.frequency.setValueAtTime(380, start); band.frequency.exponentialRampToValueAtTime(6400, end)
    noise(start, end, band)
    const pitch = gain(0, mix), cut = filter('lowpass', 2400, .5, pitch)
    pitch.gain.setValueAtTime(.0005, start); pitch.gain.exponentialRampToValueAtTime(.055 * v, end - .03); pitch.gain.linearRampToValueAtTime(0, end)
    pitch.connect(gain(.4, hall))
    for (const detune of [-9, 9]) osc('sawtooth', hz('D3'), start, end, cut, detune).frequency.exponentialRampToValueAtTime(hz('D5'), end)
  })
  const boom = voice((t, v = 1) => {
    osc('sine', 88, t, t + 2.2, struck(t, .62 * v, .003, 1.5, mix)).frequency.exponentialRampToValueAtTime(34, t + .5)
    noise(t, t + 1.2, filter('lowpass', 720, .5, send(struck(t, .55 * v, .002, .75, drums), [hall, .6])))
  })
  const impact = (t, v = 1) => { boom(t, v); crash(t, .95 * v); kick(t, .9 * v) }
  const braam = voice((t, notes, duration, v = 1) => {
    const cut = filter('lowpass', 240, 1.4, send(held(t, duration, .11 * v, .05, .9, shape), [hall, .5]))
    cut.frequency.setValueAtTime(240, t); cut.frequency.exponentialRampToValueAtTime(2600, t + .16); cut.frequency.exponentialRampToValueAtTime(420, t + duration + .6)
    for (const note of notes) for (const detune of [-11, 0, 12]) osc('sawtooth', hz(note), t, t + duration + 1, cut, detune)
  })
  const pad = voice((t, duration, notes, v = 1, cutoff = 1500, to = music) => {
    const cut = filter('lowpass', cutoff * .6, .5, send(held(t, duration, .05 * v, .5, .9, to), [hall, .45]))
    cut.frequency.setValueAtTime(cutoff * .6, t); cut.frequency.linearRampToValueAtTime(cutoff, t + duration * .7)
    notes.forEach((note, i) => {
      const side = pan(i % 2 ? .45 : -.45, cut)
      for (const [type, detune] of [['sawtooth', -7], ['sawtooth', 8], ['triangle', 0]]) osc(type, hz(note), t, t + duration + 1, side, detune)
    })
  })
  const stab = voice((t, notes, v = 1, length = .3) => {
    const cut = filter('lowpass', 5200, .7, send(struck(t, .1 * v, .003, length, music), [hall, .4], [echo, .28]))
    cut.frequency.setValueAtTime(5600, t); cut.frequency.exponentialRampToValueAtTime(900, t + length)
    const sides = [pan(-.6, cut), cut, pan(.6, cut)]
    for (const note of notes) [-14, -6, 0, 7, 13].forEach((detune, i) => osc('sawtooth', hz(note), t, t + length + .1, sides[i % 3], detune))
  })
  const pluck = voice((t, note, v = 1, cutoff = 2600, place = 0) => {
    const cut = filter('lowpass', cutoff, 3.2, send(struck(t, .13 * v, .002, .17, pan(place, music)), [echo, .22], [hall, .12]))
    cut.frequency.setValueAtTime(cutoff, t); cut.frequency.exponentialRampToValueAtTime(320, t + .16)
    osc('sawtooth', hz(note), t, t + .25, cut, 5); osc('square', hz(note), t, t + .25, cut, -5)
  })
  const bass = voice((t, note, duration, v = 1, cutoff = 900) => {
    const cut = filter('lowpass', cutoff, 2.2, held(t, duration * .82, .3 * v, .004, .035, bassBus))
    cut.frequency.setValueAtTime(cutoff * 1.6, t); cut.frequency.exponentialRampToValueAtTime(240, t + Math.min(.26, duration))
    osc('sawtooth', hz(note), t, t + duration + .05, cut); osc('square', hz(note), t, t + duration + .05, gain(.5, cut), 6)
    osc('sine', hz(note), t, t + duration + .05, held(t, duration * .85, .3 * v, .004, .04, bassBus))
  })
  const spiccato = voice((t, note, v = 1, place = 0) => {
    const out = send(struck(t, .085 * v, .007, .17, pan(place, music)), [hall, .34]), cut = filter('lowpass', 2700, .6, out)
    for (const detune of [-8, 0, 9]) osc('sawtooth', hz(note), t, t + .25, cut, detune)
    noise(t, t + .03, filter('bandpass', 3400, 1, struck(t, .25, .001, .02, out)))
  })
  const bell = voice((t, note, v = 1, decay = 1.9, to = music) => {
    const out = send(struck(t, .12 * v, .002, decay, to), [hall, .5], [echo, .25]), f = hz(note)
    const carrier = osc('sine', f, t, t + decay + .1, out)
    osc('sine', f * 3.51, t, t + decay + .1, struck(t, f * 1.5, .001, decay * .28, carrier.frequency))
    osc('sine', f * 2, t, t + decay + .1, struck(t, .3, .002, decay * .5, out))
  })
  const keys = voice((t, note, duration, v = 1) => {
    const out = send(struck(t, .12 * v, .003, duration + .5, soft), [hall, .22], [echo, .07]), f = hz(note)
    const carrier = osc('sine', f, t, t + duration + .6, out)
    osc('sine', f, t, t + duration + .6, struck(t, f * 1.15, .002, .7, carrier.frequency))
    osc('sine', f * 14, t, t + .1, struck(t, .07, .001, .06, out))
  })
  // A plucked string (Karplus-Strong), one buffer per note.
  const strings = new Map()
  const guitar = voice((t, note, v = 1, place = 0) => {
    if (!strings.has(note)) {
      const buffer = ctx.createBuffer(1, RATE * 1.8, RATE), data = buffer.getChannelData(0), period = Math.round(RATE / hz(note) - .5)
      let previous = 0
      for (let i = 0; i <= period; i++) data[i] = previous = previous * .45 + (random() * 2 - 1) * .55
      for (let i = period + 1; i < data.length; i++) data[i] = (data[i - period] + data[i - period - 1]) * .5 * .9975
      for (let i = data.length - 4800; i < data.length; i++) data[i] *= (data.length - i) / 4800
      strings.set(note, buffer)
    }
    const source = ctx.createBufferSource()
    source.buffer = strings.get(note)
    source.connect(filter('lowpass', 3400, .4, filter('highpass', 120, .5, send(gain(.34 * v, pan(place, soft)), [plate, .25], [hall, .12]))))
    source.start(t)
  })
  const lead = voice((t, note, duration, v = 1, cutoff = 2900) => {
    const cut = filter('lowpass', cutoff, .9, send(held(t, duration * .94, .085 * v, .018, .12, music), [hall, .4], [echo, .24])), end = t + duration + .2
    const voices = [osc('sawtooth', hz(note), t, end, cut, -7), osc('sawtooth', hz(note), t, end, cut, 7), osc('square', hz(note) / 2, t, end, gain(.4, cut))]
    const depth = ctx.createGain()
    depth.gain.setValueAtTime(0, t); depth.gain.setValueAtTime(0, t + duration * .4); depth.gain.linearRampToValueAtTime(11, t + duration)
    osc('sine', 5.3, t, end, depth)
    for (const voice of voices) depth.connect(voice.detune)
  })

  const gust = voice(t => noise(t, t + .5, filter('highpass', 3000, .5, send(struck(t, .14, .002, .4, mix), [hall, .8]))))

  // ---- Harmony and theme -----------------------------------------------------
  const CHORD = {
    Dm: { low: 'D2', pad: ['D3', 'A3', 'D4', 'F4'], stab: ['D4', 'F4', 'A4', 'D5'], arp: ['D4', 'A4', 'D5', 'F5'] },
    Bb: { low: 'Bb1', pad: ['Bb2', 'F3', 'Bb3', 'D4'], stab: ['D4', 'F4', 'Bb4', 'D5'], arp: ['D4', 'F4', 'Bb4', 'D5'] },
    F: { low: 'F2', pad: ['F3', 'C4', 'F4', 'A4'], stab: ['C4', 'F4', 'A4', 'C5'], arp: ['C4', 'F4', 'A4', 'C5'] },
    C: { low: 'C2', pad: ['C3', 'G3', 'C4', 'E4'], stab: ['C4', 'E4', 'G4', 'C5'], arp: ['C4', 'G4', 'C5', 'E5'] },
    Gm: { low: 'G1', pad: ['G2', 'D3', 'Bb3', 'D4'], stab: ['D4', 'G4', 'Bb4', 'D5'], arp: ['D4', 'G4', 'Bb4', 'D5'] },
    A: { low: 'A1', pad: ['A2', 'E3', 'A3', 'C#4'], stab: ['C#4', 'E4', 'A4', 'C#5'], arp: ['C#4', 'E4', 'A4', 'C#5'] },
  }
  // [beat, note, length in beats], one list per bar.
  const THEME = [
    [[0, 'A4', 1.5], [1.5, 'D5', .5], [2, 'E5', 1], [3, 'F5', 1]],
    [[0, 'F5', 1.5], [1.5, 'E5', .5], [2, 'D5', 2]],
    [[0, 'C5', 1.5], [1.5, 'F5', .5], [2, 'G5', 1], [3, 'A5', 1]],
    [[0, 'G5', 2], [2, 'E5', 1], [3, 'C5', 1]],
  ]
  const up = note => note.replace(/\d$/, octave => Number(octave) + 1)

  function arpeggio(bar, chord, v, cutoff) {
    [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 2, 1].forEach((n, i) => pluck(at(bar, i / 4), chord.arp[n], v * (i % 4 ? .72 : 1), cutoff, i % 2 ? .4 : -.4))
  }
  function gallop(bar, chord, v, cutoff) {
    for (let beat = 0; beat < 4; beat++) for (const [offset, length, level] of [[0, .45, 1], [.5, .22, .8], [.75, .22, .85]]) bass(at(bar, beat + offset), chord.low, length * BEAT, v * level, cutoff)
  }
  function groove(bar, { kickOn = [0, 1, 2, 3], snareOn = [1, 3], v = 1, hats = 1, until = 4 } = {}) {
    for (const beat of kickOn) if (beat < until) kick(at(bar, beat), v)
    for (const beat of snareOn) if (beat < until) { snare(at(bar, beat), .85 * v); clap(at(bar, beat), .7 * v) }
    for (let i = 0; i < until * 4; i++) hat(at(bar, i / 4), hats * (i % 4 === 2 ? 1 : i % 2 ? .45 : .65), i % 8 === 6)
  }
  function roll(start, end, step, from, to, voice = snare) {
    const count = Math.round((end - start) / step)
    for (let i = 0; i < count; i++) voice(start + i * step, from + (to - from) * (i / Math.max(1, count - 1)) ** 1.4)
  }

  // ---- Bars 1-3: the cache, then the king ------------------------------------
  {
    const cut = filter('lowpass', 130, 1, held(0, 5.7, .09, 1.2, .1, mix))
    cut.frequency.setValueAtTime(130, 0); cut.frequency.linearRampToValueAtTime(260, 2); cut.frequency.exponentialRampToValueAtTime(900, 5.7)
    for (const [note, detune] of [['D1', 0], ['D2', -8], ['D2', 9], ['A2', 0]]) osc('sawtooth', hz(note), 0, 5.9, cut, detune)
  }
  for (const beat of [0, 1, 2, 3]) rim(at(1, beat), 1.1)
  for (const [beat, v] of [[0, .5], [2, .45], [3, .5], [3.5, .6]]) taiko(at(1, beat), v, .9)
  for (const [note, beat] of [['A4', .5], ['D5', 1.5], ['E5', 2.5]]) bell(at(1, beat), note, .75, 1.6)
  swell(at(2), 1.1, .9)
  impact(at(2), 1); braam(at(2), ['D2', 'A2', 'D3'], 1.5, 1)
  impact(at(3), .5); braam(at(3), ['Bb1', 'F2', 'Bb2'], 1.4, .95)
  ;['D4', 'D4', 'F4', 'D4', 'E4', 'D4', 'C4', 'D4'].forEach((note, i) => {
    const side = i % 2 ? .3 : -.3
    if (i > 1) spiccato(at(2, i / 2), note, .55 + i * .05, side)
    spiccato(at(3, i / 2), note, 1 + i * .06, side)
    if (i > 3) spiccato(at(3, i / 2 + .25), note, .9 + i * .05, -side)
  })
  for (const [beat, v] of [[1.5, .7], [2, .8], [3, .7], [3.5, .9]]) taiko(at(2, beat), v, 1, .2)
  for (const [beat, v] of [[.75, .7], [1.5, .8], [2, .9]]) taiko(at(3, beat), v, 1, -.2)
  roll(at(3, 2.5), at(3, 3.75), .125, .6, 1.1, (t, v) => taiko(t, v, 1.15, .25))
  riser(at(2, 2), at(4) - .06, 1); swell(at(4), 1.6, 1)

  // ---- Bars 4-5: title -------------------------------------------------------
  impact(at(4), 1.15); braam(at(4), ['D1', 'D2', 'A2'], 2.2, .8)
  pad(at(4), 2, ['D3', 'A3', 'D4', 'E4', 'A4'], 1.5, 2200); pad(at(5), 1.7, ['Bb2', 'F3', 'A3', 'D4', 'F4'], 1.5, 2600)
  THEME.slice(0, 2).forEach((bar, i) => bar.forEach(([beat, note]) => { bell(at(4 + i, beat), note, 1.15, 2.4); bell(at(4 + i, beat), up(note), .35, 1.4) }))
  bass(at(4), 'D2', 1.8, .7, 300); bass(at(5), 'Bb1', 1.6, .7, 300)
  roll(at(5, 2), at(5, 3.75), .125, .25, 1)
  for (const [beat, v, tune] of [[2, .7, 1], [3, .8, 1], [3.5, 1, 1.1]]) taiko(at(5, beat), v, tune)
  riser(at(5), at(6), .9); swell(at(6), 1, 1)

  // ---- Bars 6-9: seven maps, one stab per cut --------------------------------
  ;['Dm', 'Bb', 'F', 'C'].forEach((name, i) => {
    const bar = 6 + i, chord = CHORD[name]
    groove(bar, { until: i === 3 ? 3.5 : 4 })
    gallop(bar, chord, 1, 1100)
    arpeggio(bar, chord, .8, 2200 + i * 500)
    pad(at(bar), 1.9, chord.pad, .8, 1800 + i * 300)
    for (const [beat, note, length] of THEME[i]) lead(at(bar, beat), note, length * BEAT, .62)
    for (const beat of i ? [0, 2] : [0]) { stab(at(bar, beat), chord.stab, 1.25, .42); taiko(at(bar, beat), .55) }
  })
  crash(at(6), 1.1); crash(at(8), .8); swell(at(10), .7, .8); roll(at(9, 3.5), at(10), .0625, .4, .9)

  // ---- Bars 10-13: the guns take over the drum part --------------------------
  ;['Dm', 'Dm', 'Bb'].forEach((name, i) => {
    const bar = 10 + i, chord = CHORD[name]
    crash(at(bar), .55, 1.1); stab(at(bar), chord.stab, 1, .3); kick(at(bar), 1); kick(at(bar, 2), .85)
    for (let n = 0; n < 8; n++) { bass(at(bar, n / 2), chord.low, .2, n % 2 ? .75 : .95, 620 + i * 200); hat(at(bar, n / 2 + .25), .6) }
    pad(at(bar), 1.8, chord.pad, .8 + i * .15, 1300 + i * 500)
    ;['D4', 'A4', 'D4', 'F4', 'D4', 'A4', 'D4', 'E4'].forEach((note, n) => pluck(at(bar, n / 2), note, .85 + i * .12, 1900 + i * 600, n % 2 ? .35 : -.35))
  })
  clap(at(10, 1), .5); clap(at(10, 3), .5)
  roll(at(12, 2), at(13), .125, .15, .75); riser(at(11, 2), at(13), .75)
  kick(at(13), 1); stab(at(13), CHORD.A.stab, 1.1, .2); bass(at(13), 'A1', .4, 1, 700)
  impact(at(13, 1), 1); impact(at(13, 2), 1.15); braam(at(13, 2), ['A1', 'E2', 'A2'], .5, .7)
  for (const [beat, v] of [[3, .6], [3.25, .5], [3.5, .8], [3.75, .9]]) taiko(at(13, beat), v, 1.1, beat % .5 ? .3 : -.3)

  // ---- Bars 14-17: dodge, hold your breath, counter --------------------------
  // A dodge takes the band away for a moment; the counter brings it back.
  function breath(bar, beat, length, notes) {
    const t = at(bar, beat)
    kick(t, .7); gust(t)
    notes.forEach((note, i) => bell(t + i * .06, note, .9 - i * .12, 2))
    pad(t, length, ['D3', 'A3', 'E4', 'A4'], 1.1, 1100)
    for (let pulse = BEAT; pulse < length; pulse += BEAT) taiko(t + pulse, .42, .8)
  }
  crash(at(14), .6, 1.2)
  for (let n = 0; n < 8; n++) { bass(at(14, n / 2), 'D2', .2, .9, 420 + n * 60); spiccato(at(14, n / 2), n % 2 ? 'F4' : 'D4', .7 + n * .06, n % 2 ? .3 : -.3) }
  pad(at(14), 1.9, CHORD.Dm.pad, 1, 1400)
  kick(at(14), 1); kick(at(14, 1.5), .7); kick(at(14, 2), .9); taiko(at(14, 3), .7); taiko(at(14, 3.5), .8)
  riser(at(14, 1), at(15) - .04, .9)
  breath(15, 0, 1.8, ['A5', 'E6', 'D6'])
  swell(at(16), 1.5, 1.1); riser(at(15, 1), at(16) - .03, .6)
  impact(at(16), 1); stab(at(16), CHORD.Bb.stab, 1.2, .5)
  groove(16, { kickOn: [0, 1.5, 2], v: .9, hats: .8 }); gallop(16, CHORD.Bb, .85, 800)
  ;['D4', 'F4', 'D4', 'G4', 'D4', 'F4', 'E4', 'D4'].forEach((note, n) => spiccato(at(16, n / 2), note, 1, n % 2 ? .3 : -.3))
  breath(17, 0, .9, ['A5', 'D6'])
  swell(at(17, 2), .8, 1); impact(at(17, 2), .95); stab(at(17, 2), CHORD.C.stab, 1.2, .4); bass(at(17, 2), 'C2', .45, 1, 900)
  roll(at(17, 3), at(18), .125, .35, 1); taiko(at(17, 3), .7); taiko(at(17, 3.5), .85, 1.1)

  // ---- Bars 18-20: phone, full band with the theme on top --------------------
  ;['Dm', 'Bb', 'C'].forEach((name, i) => {
    const bar = 18 + i, chord = CHORD[name]
    groove(bar, { hats: .9, until: i === 2 ? 3 : 4 }); gallop(bar, chord, 1, 1200); arpeggio(bar, chord, .75, 3000)
    pad(at(bar), 1.9, chord.pad, .9, 2300); stab(at(bar), chord.stab, 1, .35)
    for (const [beat, note, length] of i === 2 ? [[0, 'E5', 1.5], [1.5, 'D5', .5], [2, 'C5', 2]] : THEME[i]) {
      lead(at(bar, beat), note, length * BEAT, .85); lead(at(bar, beat), up(note), length * BEAT, .22, 4200)
    }
  })
  crash(at(18), 1); swell(at(21), 1.2, .55)

  // ---- Bars 21-28: home ------------------------------------------------------
  const HOME = [
    [['F3', 'A3', 'C4', 'G4'], 'F2'], [['E3', 'G3', 'C4', 'G4'], 'E2'], [['D3', 'F3', 'C4', 'A4'], 'D2'], [['D3', 'F3', 'Bb3', 'A4'], 'Bb1'],
    [['F3', 'A3', 'C4', 'G4'], 'F2'], [['E3', 'G3', 'C4', 'E4'], 'C2'], [['D3', 'F3', 'Bb3', 'D4'], 'Bb1'], [['E3', 'G3', 'C4', 'E4'], 'C2'],
  ]
  const TUNE = [
    [[0, 'A4', 1.5], [1.5, 'C5', .5], [2, 'D5', 1], [3, 'F5', 1]], [[0, 'E5', 1.5], [1.5, 'D5', .5], [2, 'C5', 2]],
    [[0, 'A4', 1.5], [1.5, 'D5', .5], [2, 'E5', 1], [3, 'F5', 1]], [[0, 'D5', 3], [3, 'C5', 1]],
    [[0, 'C5', 1.5], [1.5, 'F5', .5], [2, 'G5', 1], [3, 'A5', 1]], [[0, 'G5', 1.5], [1.5, 'E5', .5], [2, 'C5', 2]],
    [[0, 'D5', 1.5], [1.5, 'F5', .5], [2, 'A5', 2]], [[0, 'G5', 2]],
  ]
  HOME.forEach(([chord, root], i) => {
    const bar = 21 + i, full = i >= 5, last = i === 7
    chord.forEach((note, n) => { keys(at(bar) + n * .012, note, 1, .95); if (!last) keys(at(bar, 2.5) + n * .01, note, .5, .62) })
    const picks = [chord[0], chord[2], chord[3], chord[1], up(chord[0]), chord[2], chord[3], chord[2]]
    picks.slice(0, last ? 4 : 8).forEach((note, n) => guitar(at(bar, n / 2) + (n % 2 ? .012 : 0), note, n % 4 ? .62 : .85, n % 2 ? .35 : -.35))
    bass(at(bar), root, .8, .62, 420); if (!last) bass(at(bar, 2.5), root, .55, .5, 420)
    for (const [beat, note, length] of TUNE[i]) {
      bell(at(bar, beat), note, .62, 1.1 + length * .3, soft)
      if (full) lead(at(bar, beat), note, length * BEAT, .34, 1700)
    }
    if (i && !last) { kick(at(bar), .42, false); kick(at(bar, 2.5), .34, false); rim(at(bar, 1)); rim(at(bar, 3)) }
    if (!last) for (let n = 0; n < 8; n++) shaker(at(bar, n / 2), n % 2 ? .95 : .6)
    pad(at(bar), 1.9, chord, full ? .95 : .55, full ? 1900 : 1000, soft)
  })
  // The wall comes down on bar 26.
  ;['C5', 'E5', 'G5', 'C6', 'E6', 'G6'].forEach((note, i) => bell(at(26) + i * .07, note, .5 - i * .04, 1.5, soft))
  swell(at(26), 1, .5); crash(at(26), .4, 1.8); crash(at(27), .35, 1.6)
  // Bar 28 turns back to the dark.
  pad(at(28, 2), 1, CHORD.A.pad, 1, 1500); riser(at(28), at(29) - .04, 1); swell(at(29), 1, 1)
  for (const [beat, v] of [[2, .6], [2.75, .5], [3, .75], [3.25, .6], [3.5, .9], [3.75, 1]]) taiko(at(28, beat), v, beat % .5 ? 1.15 : 1, beat % .5 ? .3 : -.3)

  // ---- Bars 29-33: the duel --------------------------------------------------
  const RUN = {
    Dm: ['D4', 'A3', 'D4', 'F4', 'D4', 'A3', 'E4', 'D4'], Bb: ['D4', 'Bb3', 'D4', 'F4', 'D4', 'Bb3', 'F4', 'D4'],
    Gm: ['D4', 'Bb3', 'D4', 'G4', 'D4', 'Bb3', 'G4', 'F4'], A: ['C#4', 'A3', 'C#4', 'E4', 'C#4', 'A3', 'E4', 'G4'],
  }
  function battle(bar, name, v, { from = 0, until = 4 } = {}) {
    const chord = CHORD[name], within = beat => beat >= from && beat < until
    for (let i = from * 4; i < until * 4; i++) {
      spiccato(at(bar, i / 4), RUN[name][i % 8], v * (i % 4 ? .75 : 1.1), i % 2 ? .35 : -.35)
      hat(at(bar, i / 4), i % 2 ? .4 : .75, i % 8 === 6)
    }
    for (let n = from * 2; n < until * 2; n++) bass(at(bar, n / 2), chord.low, .21, v * (n % 2 ? .85 : 1.05), 1300)
    for (const beat of [0, .75, 1.5, 2, 2.75, 3.5].filter(within)) kick(at(bar, beat), .95 * v)
    for (const beat of [1, 3].filter(within)) { snare(at(bar, beat), v); taiko(at(bar, beat), .7 * v) }
    pad(at(bar, from), (until - from) * BEAT - .1, chord.pad, v, 1900)
  }
  impact(at(29), 1); braam(at(29), ['D2', 'A2', 'D3'], 1.2, .9); battle(29, 'Dm', .95)
  swell(at(30), .6, .8); impact(at(30), 1.1); braam(at(30), ['Bb1', 'F2', 'D3'], 1.5, 1.05); battle(30, 'Bb', 1)
  battle(31, 'Gm', 1, { until: 3 }); stab(at(31), CHORD.Gm.stab, 1.1, .4)
  riser(at(31), at(32) - .04, 1); roll(at(31, 3), at(32), .125, .4, 1); swell(at(32), 1, .9)
  breath(32, 0, .9, ['A5', 'E6', 'D6'])
  swell(at(32, 2), .7, 1); impact(at(32, 2), 1); stab(at(32, 2), CHORD.Bb.stab, 1.3, .4); battle(32, 'Bb', 1, { from: 2 })
  battle(33, 'A', 1, { until: 2 }); riser(at(33), at(33, 2) - .03, .8)
  breath(33, 2, .95, ['A5', 'C#6'])
  roll(at(33, 2.5), at(34), .125, .15, 1.1); riser(at(33, 2), at(34) - .02, 1.1); swell(at(34), 1, 1.2)

  // ---- Bars 34-35: the king falls; the theme at half time ---------------------
  impact(at(34), 1.35); braam(at(34), ['D1', 'D2', 'A2', 'D3'], 1.6, 1.15); crash(at(34), 1.2, 3)
  ;['Dm', 'Bb'].forEach((name, i) => {
    const bar = 34 + i, chord = CHORD[name]
    pad(at(bar), 1.95, chord.pad, 1.6, 3000); bass(at(bar), chord.low, 1.8, .95, 600)
    if (i) { kick(at(bar), 1); crash(at(bar), .6) }
    snare(at(bar, 2), 1.05); clap(at(bar, 2), 1); taiko(at(bar, 2), .8); kick(at(bar, 2.75), .8); taiko(at(bar, 3.5), .6, 1.1)
    for (const [beat, note, length] of THEME[i]) {
      lead(at(bar, beat), note, length * BEAT, 1.15); lead(at(bar, beat), up(note), length * BEAT, .5, 4600)
      bell(at(bar, beat), up(note), .5, 1.4)
    }
  })
  // The bounty, then the pickup into lift-off.
  ;['F5', 'A5', 'D6', 'F6'].forEach((note, i) => bell(at(35, .75) + i * .0625, note, .55, 1.3))
  roll(at(35, 3), at(36), .125, .3, .8); swell(at(36), 1, .8)

  // ---- Bars 36-37: lift-off ---------------------------------------------------
  ;['F', 'C'].forEach((name, i) => {
    const bar = 36 + i, chord = CHORD[name]
    groove(bar, { hats: .9, until: i ? 3 : 4 }); gallop(bar, chord, .95, 1300); arpeggio(bar, chord, .9, 3800)
    pad(at(bar), 1.95, chord.pad, 1.2, 3000); stab(at(bar), chord.stab, 1.1, .45)
    for (const [beat, note, length] of THEME[2 + i]) { lead(at(bar, beat), note, length * BEAT, 1); lead(at(bar, beat), up(note), length * BEAT, .34, 4600) }
  })
  crash(at(36), 1); riser(at(36), at(36, 3), .7); impact(at(36, 3), .6)
  ;['C5', 'F5', 'A5', 'C6', 'F6'].forEach((note, i) => bell(at(36, 3) + i * .05, note, .5, 1.6))
  roll(at(37, 2.5), at(38), .125, .2, .8); taiko(at(37, 3), .7); taiko(at(37, 3.5), .8, 1.1); swell(at(38), 1.4, .9)

  // ---- Bars 38-40: end card ---------------------------------------------------
  impact(at(38), .85); bass(at(38), 'F2', 3, .6, 320)
  pad(at(38), 4.2, ['F2', 'C3', 'A3', 'C4', 'G4'], 1.6, 2100); pad(at(39), 2.4, ['F3', 'A4', 'C5'], .6, 2400)
  ;['F3', 'A3', 'C4', 'G4'].forEach((note, i) => { keys(at(38) + i * .03, note, 2.4, 1); keys(at(39, 2) + i * .05, note, 2, .7) })
  for (const [beat, note] of [[0, 'A4'], [1.5, 'C5'], [2, 'D5'], [3, 'F5'], [4, 'G5'], [6, 'A5']]) bell(at(38, beat), note, .95, 2.6)
  ;['F3', 'C4', 'A4', 'G4', 'C4', 'F4'].forEach((note, i) => guitar(at(38, i), note, .7, i % 2 ? .35 : -.35))
  ;['F4', 'C5', 'F5'].forEach((note, i) => bell(at(40) + i * .09, note, .6, 2.6))

  // Every kick presses the bass and the chords down for a moment.
  kicks.sort((a, b) => a[0] - b[0])
  for (const [bus, depth] of [[bassBus, .62], [music, .4]]) {
    const level = bus.gain.value
    bus.gain.setValueAtTime(level, 0)
    kicks.forEach(([t, v], i) => {
      const end = Math.min(t + .2, (kicks[i + 1]?.[0] ?? LENGTH) - .004)
      if (end <= t + .02) return
      bus.gain.setValueAtTime(level * (1 - depth * Math.min(1, v)), t)
      bus.gain.linearRampToValueAtTime(level, end)
    })
  }

  // Hand the notes over a quarter second at a time.
  score.sort((a, b) => a[0] - b[0])
  const SLICE = .256
  let next = 0
  const play = until => { while (next < score.length && score[next][0] < until) score[next++][1]() }
  play(SLICE * 2)
  for (let t = SLICE; t < LENGTH; t += SLICE) ctx.suspend(t).then(() => { play(t + SLICE * 2); ctx.resume() })
  const rendered = await ctx.startRendering()
  const channels = [rendered.getChannelData(0), rendered.getChannelData(1)]
  const peak = channels.reduce((max, data) => data.reduce((m, v) => Math.max(m, Math.abs(v)), max), 0)
  for (const data of channels) for (let i = 0; i < data.length; i++) data[i] *= .84 / peak
  return rendered
}
