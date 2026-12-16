import type { FirearmId } from './firearms'
import type { RaidTelegraphKind } from './raid'

export function createRaidAudio() {
  let context: AudioContext | undefined
  let noise: AudioBuffer | undefined
  let enabled = true

  async function unlock() {
    if (!context) {
      context = new AudioContext()
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    if (context.state === 'suspended') await context.resume()
  }

  function burst(duration: number, volume: number, frequency: number, type: BiquadFilterType, delay = 0) {
    if (!enabled || !context || !noise || context.state !== 'running') return
    const at = context.currentTime + delay
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain()
    source.buffer = noise
    filter.type = type
    filter.frequency.setValueAtTime(frequency, at)
    filter.frequency.exponentialRampToValueAtTime(Math.max(55, frequency * .18), at + duration)
    gain.gain.setValueAtTime(volume, at)
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration)
    source.connect(filter).connect(gain).connect(context.destination)
    source.start(at); source.stop(at + duration)
  }

  function tone(from: number, to: number, duration: number, volume: number, type: OscillatorType = 'sine', delay = 0) {
    if (!enabled || !context || context.state !== 'running') return
    const at = context.currentTime + delay, oscillator = context.createOscillator(), gain = context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, at)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + duration)
    gain.gain.setValueAtTime(volume, at)
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(at); oscillator.stop(at + duration)
  }

  return {
    unlock,
    toggle() { enabled = !enabled; if (enabled) void unlock(); return enabled },
    shot(weapon: FirearmId, volume = 1) {
      if (weapon === 'pistol') {
        burst(.055, .2 * volume, 3800, 'highpass')
        tone(295, 95, .115, .16 * volume, 'triangle')
        return
      }
      if (weapon === 'rifle') {
        burst(.045, .22 * volume, 4200, 'highpass')
        tone(215, 58, .20, .22 * volume, 'triangle')
        burst(.15, .14 * volume, 2400, 'lowpass', .018)
        return
      }
      burst(.06, .23 * volume, 3600, 'highpass')
      tone(165, 43, .29, .30 * volume, 'triangle')
      burst(.26, .26 * volume, 1800, 'lowpass', .012)
      // Delayed mechanical pump rack
      burst(.055, .048 * volume, 3400, 'bandpass', .24)
      burst(.06, .055 * volume, 4200, 'bandpass', .34)
      tone(620, 480, .04, .025 * volume, 'triangle', .34)
    },
    companionShot() {
      burst(.11, .07, 2500, 'bandpass')
      tone(300, 125, .08, .035, 'square')
    },
    droneShot() {
      tone(1320, 460, .09, .042, 'sine')
      tone(880, 320, .07, .028, 'triangle', .015)
    },
    wheelbotShot() {
      burst(.08, .1, 2900, 'bandpass')
      tone(240, 92, .075, .065, 'sawtooth')
      burst(.07, .085, 3100, 'bandpass', .055)
      tone(260, 98, .07, .055, 'sawtooth', .055)
    },
    melee(hit = false) {
      burst(.15, .11, 1800, 'bandpass')
      tone(340, 105, .11, .05, 'triangle')
      if (hit) {
        burst(.08, .12, 720, 'lowpass', .02)
        tone(140, 52, .1, .09, 'sawtooth', .02)
      }
    },
    // Crisp Duckov-style hitmarker tick + crit / kill confirmation chimes!
    hit(crit = false, killed = false) {
      tone(crit ? 1280 : 920, crit ? 680 : 480, .055, crit ? .07 : .045, 'triangle')
      burst(.05, .06, 1200, 'lowpass')
      if (killed) {
        tone(587, 880, .09, .055, 'sine', .03)
        tone(880, 1175, .13, .05, 'sine', .09)
      }
    },
    hurt() {
      tone(105, 44, .2, .14, 'sawtooth')
      burst(.15, .1, 420, 'lowpass')
    },
    perfectDodge() {
      tone(480, 1110, .1, .064, 'triangle')
      tone(996, 1494, .19, .045, 'sine', .055)
    },
    counter() {
      burst(.09, .08, 2800, 'bandpass')
      tone(370, 62, .2, .15, 'triangle')
    },
    dodge() {
      burst(.18, .085, 1300, 'bandpass')
      tone(240, 130, .14, .035, 'sine')
    },
    explosion() {
      burst(.55, .36, 950, 'lowpass')
      tone(98, 24, .52, .3, 'sawtooth')
      burst(.24, .14, 3400, 'bandpass', .05)
      burst(.3, .1, 1800, 'highpass', .14)
    },
    slam() {
      burst(.32, .22, 620, 'lowpass')
      tone(86, 28, .3, .22, 'triangle')
    },
    beast(phase: 'arrival' | 'rage' | 'down') {
      const down = phase === 'down'
      burst(.62, .21, down ? 2050 : 490, down ? 'highpass' : 'lowpass')
      tone(phase === 'rage' ? 170 : 100, down ? 30 : 54, .55, .1, 'sawtooth')
      tone(85, 32, .62, .2, 'triangle', .12)
      if (down) [392, 587, 784].forEach((hz, i) => tone(hz, hz, .34, .06, 'sine', .15 + i * .1))
    },
    frost() {
      tone(160, 32, .29, .2, 'triangle')
      burst(.22, .11, 3500, 'highpass')
      tone(1600, 910, .26, .046, 'sine', .06)
    },
    alert() {
      tone(660, 990, .09, .042, 'triangle')
    },
    alarm() {
      tone(840, 620, .14, .065, 'sawtooth')
      tone(840, 620, .14, .065, 'sawtooth', .18)
      tone(980, 720, .18, .055, 'triangle', .36)
    },
    telegraph(kind: RaidTelegraphKind) {
      if (kind === 'frost') tone(320, 1300, .86, .04, 'triangle')
      else if (kind === 'aim') tone(1100, 1320, .12, .03, 'sine')
      else if (kind === 'lunge' || kind === 'strike') { tone(190, 130, .18, .065, 'sawtooth'); burst(.12, .05, 900, 'bandpass') }
      else { tone(115, 72, .28, .09, 'sawtooth'); burst(.22, .07, 450, 'lowpass') }
    },
    loot(rare = false) {
      tone(523, 784, .11, .05)
      tone(784, 1046, .14, .048, 'sine', .08)
      if (rare) {
        tone(1046, 1318, .18, .05, 'sine', .16)
        tone(1568, 1568, .22, .042, 'triangle', .24)
      }
    },
    heal() {
      tone(440, 660, .15, .045, 'sine')
      tone(660, 880, .2, .045, 'sine', .1)
    },
    reviveTick(progress = 0) {
      const clamped = Math.max(0, Math.min(1, progress))
      tone(540 + clamped * 460, 620 + clamped * 520, .065, .028, 'sine')
    },
    revive() {
      burst(.065, .085, 2900, 'highpass')
      tone(920, 260, .09, .055, 'sawtooth')
      tone(523, 784, .14, .048, 'sine', .07)
      tone(784, 1046, .2, .05, 'sine', .16)
    },
    switchWeapon() {
      burst(.045, .04, 3200, 'bandpass')
      tone(460, 620, .05, .03, 'triangle')
    },
    reload() {
      burst(.04, .038, 2800, 'bandpass')
      tone(320, 220, .06, .028, 'triangle', .04)
      burst(.045, .048, 3600, 'bandpass', .26)
      tone(520, 740, .06, .034, 'triangle', .28)
    },
    reloadComplete() {
      burst(.04, .05, 4100, 'bandpass')
      tone(660, 880, .06, .035, 'triangle', .03)
    },
    searchTick() {
      burst(.035, .022, 1600, 'bandpass')
    },
    extract() {
      tone(392, 392, .4, .045)
      tone(523, 523, .45, .042, 'sine', .1)
      tone(659, 659, .5, .04, 'sine', .2)
      tone(784, 784, .55, .04, 'triangle', .3)
    },
    step(sprint = false) {
      burst(.055, sprint ? .028 : .018, sprint ? 820 : 620, 'lowpass')
    },
    dispose() { enabled = false; void context?.close() },
  }
}
