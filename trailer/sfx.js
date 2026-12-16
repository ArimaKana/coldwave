// Replays the sounds that the game played during the raid shots. Runs inside the
// page that compose.mjs opens: the game's own raidAudio.ts synthesises every
// sound again, into an offline context, at the film time where it was logged.
window.renderSfx = async function renderSfx({ events, seconds }) {
  const RATE = 48000, offline = new OfflineAudioContext(2, Math.ceil(RATE * seconds), RATE)
  const limiter = offline.createDynamicsCompressor()
  limiter.threshold.value = -16; limiter.ratio.value = 4; limiter.attack.value = .002; limiter.release.value = .12
  limiter.connect(offline.destination)
  // A short outdoor tail, so the dry game sounds sit with the music.
  const room = offline.createConvolver(), wet = offline.createGain(), impulse = offline.createBuffer(2, RATE * .9, RATE)
  let seed = 0x1d872b41
  const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296 }
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c)
    for (let i = 0, low = 0; i < data.length; i++) { low += (random() * 2 - 1 - low) * .42; data[i] = low * (1 - i / data.length) ** 4 }
  }
  room.buffer = impulse; wet.gain.value = .16
  room.connect(wet).connect(limiter)

  // raidAudio.ts opens a live context and schedules at its currentTime. Give it
  // the offline one, with the clock set to the event being replayed.
  let now = 0, output = limiter
  const context = new Proxy(offline, {
    get(target, key) {
      if (key === 'currentTime') return now
      if (key === 'state') return 'running'
      if (key === 'destination') return output
      const value = target[key]
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  window.AudioContext = function AudioContext() { return context }
  Math.random = random
  const { createRaidAudio } = await import('/src/game/raidAudio.ts')
  const audio = createRaidAudio()
  await audio.unlock()
  for (const { at, name, args, gain = 1 } of events) {
    now = at
    output = offline.createGain()
    output.gain.value = gain
    output.connect(limiter); output.connect(room)
    audio[name](...args)
  }
  return offline.startRendering()
}
