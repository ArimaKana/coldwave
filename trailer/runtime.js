// Injected before the game loads. Replaces the page clock so the capture script
// can advance the game by exact frame intervals, independent of screenshot speed.
// The clock starts paused so the simulation is deterministic from the first game
// frame; setManual(false) lets it follow real time again for interactive debugging.
(() => {
  const realRAF = window.requestAnimationFrame.bind(window)
  const realNow = performance.now.bind(performance)
  let now = realNow()
  let lastReal = now
  let manual = true
  let rafId = 0
  let rafQueue = new Map()
  let timerId = 0
  const timers = new Map()
  const controlled = new WeakSet()

  // The same random choices on every run: residents' lines, snow, particles.
  let seed = 0x2f6e2b1
  Math.random = () => {
    seed = seed + 0x6D2B79F5 | 0
    let v = Math.imul(seed ^ seed >>> 15, 1 | seed)
    v = v + Math.imul(v ^ v >>> 7, 61 | v) ^ v
    return ((v ^ v >>> 14) >>> 0) / 4294967296
  }

  performance.now = () => now
  window.requestAnimationFrame = callback => { rafQueue.set(++rafId, callback); return rafId }
  window.cancelAnimationFrame = id => { rafQueue.delete(id) }
  const schedule = (repeat) => (callback, delay = 0, ...args) => {
    const id = ++timerId
    const interval = Math.max(0, Number(delay) || 0)
    timers.set(id, { due: now + interval, interval, repeat, callback, args })
    return id
  }
  const clear = id => { timers.delete(id) }
  window.setTimeout = schedule(false)
  window.setInterval = schedule(true)
  window.clearTimeout = clear
  window.clearInterval = clear

  function runTimers(target) {
    for (;;) {
      let next
      for (const [id, timer] of timers) if (timer.due <= target && (!next || timer.due < next[1].due)) next = [id, timer]
      if (!next) return
      const [id, timer] = next
      now = Math.max(now, timer.due)
      if (timer.repeat) timer.due = now + Math.max(1, timer.interval)
      else timers.delete(id)
      try { if (typeof timer.callback === 'function') timer.callback(...timer.args) }
      catch (error) { console.error(error) }
    }
  }

  // CSS transitions and keyframe animations normally run on the compositor clock.
  // Pause them and seek them by the same virtual interval.
  function stepAnimations(ms) {
    for (const animation of document.getAnimations()) {
      if (!controlled.has(animation)) { controlled.add(animation); animation.pause() }
      const end = Number(animation.effect?.getComputedTiming().endTime ?? Infinity)
      const next = (Number(animation.currentTime) || 0) + ms
      if (Number.isFinite(end) && next >= end) animation.finish()
      else animation.currentTime = next
    }
  }

  function advance(ms) {
    const target = now + ms
    runTimers(target)
    now = target
    if (manual) stepAnimations(ms)
    const queue = rafQueue
    rafQueue = new Map()
    for (const callback of queue.values()) {
      try { callback(now) } catch (error) { console.error(error) }
    }
  }

  function auto() {
    const real = realNow()
    if (!manual) advance(Math.min(100, Math.max(0, real - lastReal)))
    lastReal = real
    realRAF(auto)
  }
  realRAF(auto)

  window.__vt = {
    get now() { return now },
    setManual(value) {
      manual = value
      lastReal = realNow()
      if (!value) for (const animation of document.getAnimations()) if (animation.playState === 'paused') animation.play()
    },
    step(ms, frames = 1) { for (let i = 0; i < frames; i++) advance(ms) },
  }
})()
