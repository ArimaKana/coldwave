function abortReason(signal?: AbortSignal) {
  return signal?.reason ?? new DOMException('Aborted', 'AbortError')
}

// AbortController predates AbortSignal.throwIfAborted in embedded browsers.
export function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw abortReason(signal)
}

/** Finish the same build synchronously for small in-game updates. */
export function finishBuild<T>(steps: Generator<void, T, void>): T {
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

/** Resume after a paint, rather than in a microtask that still blocks that paint. */
export function afterPaint(signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal)
  return new Promise((resolve, reject) => {
    let frame = 0
    const done = () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      signal?.removeEventListener('abort', abort)
      resolve()
    }
    const abort = () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      signal?.removeEventListener('abort', abort)
      reject(abortReason(signal))
    }
    // Background tabs may not receive animation frames.
    let timer = setTimeout(done, 100)
    frame = requestAnimationFrame(() => {
      clearTimeout(timer)
      timer = setTimeout(done, 0)
    })
    signal?.addEventListener('abort', abort, { once: true })
  })
}

/** Keep loading animations and input responsive while constructing procedural models. */
export async function buildInSlices<T>(steps: Generator<void, T, void>, signal?: AbortSignal): Promise<T> {
  const budget = 12
  let deadline = performance.now() + budget
  try {
    while (true) {
      throwIfAborted(signal)
      const step = steps.next()
      if (step.done) return step.value
      if (performance.now() >= deadline) {
        await afterPaint(signal)
        deadline = performance.now() + budget
      }
    }
  } finally {
    // Run generator finally blocks on cancellation, too.
    steps.return(undefined as T)
  }
}
