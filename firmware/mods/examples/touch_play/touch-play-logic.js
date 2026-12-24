const HOLD_MS = 700
const TAP_WINDOW_MS = 500
const TICKLE_TAPS = 3

/**
 * Turns raw press/release events into tap, tickle (rapid taps), and hold gestures. A hold is followed by one release.
 * @param {{set(callback: () => void, delay: number): any, clear(handle: any): void}} timer - Timer functions.
 * @param {(gesture: 'tap' | 'tickle' | 'hold' | 'release') => void} emit - Gesture listener.
 */
export function createGestures(timer, emit) {
  let pressed = false
  let holding = false
  let taps = 0
  /** @type {any} */
  let holdTimer
  /** @type {any} */
  let windowTimer

  const clearHold = () => {
    if (holdTimer !== undefined) timer.clear(holdTimer)
    holdTimer = undefined
  }
  const clearWindow = () => {
    if (windowTimer !== undefined) timer.clear(windowTimer)
    windowTimer = undefined
  }
  const cancel = () => {
    pressed = false
    clearHold()
    if (!holding) return
    holding = false
    emit('release')
  }

  return {
    down() {
      if (pressed || holding) return
      pressed = true
      holdTimer = timer.set(() => {
        holdTimer = undefined
        pressed = false
        holding = true
        taps = 0
        emit('hold')
      }, HOLD_MS)
    },
    up() {
      const wasPressed = pressed
      cancel()
      if (!wasPressed) return
      clearWindow()
      taps += 1
      if (taps === TICKLE_TAPS) {
        taps = 0
        emit('tickle')
        return
      }
      windowTimer = timer.set(() => {
        windowTimer = undefined
        taps = 0
      }, TAP_WINDOW_MS)
      if (taps === 1) emit('tap')
    },
    cancel,
    close() {
      cancel()
      clearWindow()
    },
  }
}

/**
 * Runs one reaction at a time. A higher-priority request asks the current one to stop early.
 * @param {Record<string, {priority: number, run(isInterrupted: () => boolean): Promise<void>}>} reactions - Reactions by name.
 * @param {(error: unknown) => void} onError - Receives reaction failures.
 */
export function createDirector(reactions, onError) {
  /** @type {string | undefined} */
  let current
  /** @type {string | undefined} */
  let pending
  /** @type {Promise<void> | undefined} */
  let running
  let closed = false
  const isInterrupted = () => closed || pending !== undefined

  const drain = async () => {
    while (pending !== undefined && !closed) {
      current = pending
      pending = undefined
      try {
        await reactions[current].run(isInterrupted)
      } catch (error) {
        onError(error)
      }
    }
    current = undefined
    running = undefined
  }

  return {
    get busy() {
      return current !== undefined
    },
    /** @param {string} name - Reaction to request. */
    play(name) {
      if (closed) return false
      const active = pending ?? current
      if (active !== undefined && reactions[name].priority <= reactions[active].priority) return false
      pending = name
      running ??= drain()
      return true
    },
    close() {
      closed = true
      pending = undefined
      return running
    },
  }
}
