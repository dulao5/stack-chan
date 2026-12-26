/**
 * Runs one magic wish at a time: record while held, understand, and draw.
 * @param {object} options - Dependencies.
 * @param {{hear(turn: object): Promise<string>, draw(wish: string, signal: any): Promise<any>, createScope(): any}} [options.magic] -
 *   Listening and drawing. Undefined when AI is not configured.
 * @param {(step: 'preparing' | 'listening' | 'thinking' | 'failed') => void} options.onStep - Shows what happens now.
 * @param {(picture: any) => void} options.onPicture - Receives the finished picture.
 * @param {(error: unknown) => void} options.onError - Records why a wish failed.
 */
export function createWisher({ magic, onStep, onPicture, onError }) {
  let current
  let closed = false

  async function grant(wish) {
    const { scope, released } = wish
    const stillWanted = () => !closed && !wish.cancelled
    try {
      const words = await magic.hear({
        released,
        signal: scope.signal,
        onListening: () => stillWanted() && onStep('listening'),
        // Understanding the words takes a while, so stop showing the microphone.
        onRecorded: () => stillWanted() && onStep('thinking'),
      })
      if (!stillWanted()) return
      if (!words) return onStep('failed')
      const picture = await magic.draw(words, scope.signal)
      if (stillWanted()) onPicture(picture)
    } catch (error) {
      if (!stillWanted()) return
      onError(error)
      onStep('failed')
    } finally {
      scope.dispose()
      current = undefined
    }
  }

  const cancel = () => {
    if (!current || current.cancelled) return
    current.cancelled = true
    current.release()
    current.scope.abort(new Error('cancelled'))
  }

  return {
    /** Starts listening. Does nothing while an earlier wish is still ending. */
    start() {
      if (closed || current) return
      if (!magic) return onStep('failed')
      const wish = { scope: magic.createScope(), cancelled: false }
      wish.released = new Promise((resolve) => {
        wish.release = () => resolve(undefined)
      })
      current = wish
      onStep('preparing')
      void grant(wish)
    },
    /** The child let go of the button. */
    release() {
      current?.release()
    },
    cancel,
    close() {
      cancel()
      closed = true
    },
  }
}
