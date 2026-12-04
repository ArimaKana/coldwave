// Small procedural ambience; no remote assets or autoplay.
export function createAudio() {
  let context: AudioContext | undefined
  let ambience: GainNode | undefined
  let source: AudioBufferSourceNode | undefined
  let enabled = false
  function init() {
    if (context) return
    context = new AudioContext()
    const buffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < data.length; i++) { last = (last + Math.random() * 0.04 - 0.02) / 1.02; data[i] = last * 3 }
    source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 650
    ambience = context.createGain()
    ambience.gain.value = 0
    source.connect(filter).connect(ambience).connect(context.destination)
    source.start()
  }
  return {
    async toggle() {
      init()
      if (context!.state === 'suspended') await context!.resume()
      enabled = !enabled
      ambience!.gain.setTargetAtTime(enabled ? 0.12 : 0, context!.currentTime, 0.4)
      return enabled
    },
    click(success = true) {
      if (!context || !enabled) return
      const oscillator = context.createOscillator(), gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(success ? 660 : 220, context.currentTime)
      oscillator.frequency.exponentialRampToValueAtTime(success ? 880 : 160, context.currentTime + 0.1)
      gain.gain.setValueAtTime(0.035, context.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.15)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start()
      oscillator.stop(context.currentTime + 0.16)
    },
    dispose() { source?.stop(); void context?.close() },
  }
}
