const PIECE_BYTES = 24000 // Half a second
const BLOCK_BYTES = 2048
const MAX_WAITING_PIECES = 3
const POLL_MS = 10
const LEVEL_GAIN = 3 // The voice is quieter than recorded speech.

/**
 * Speaks with a small voice model on the robot, so an answer needs no speech service.
 * @param {object} options - Dependencies.
 * @param {() => any} options.createNative - Creates a renderer for one utterance.
 * @param {(volume: number, onLevel: (level: number) => void) => any} options.createPlayer - Opens the speaker.
 * @param {(text: string) => string[]} options.toUtterances - Converts text to the notation of the model.
 * @param {(delay: number) => Promise<unknown>} options.sleep - Timer.
 */
export function createSanoVoice({ createNative, createPlayer, toUtterances, sleep }) {
  return {
    /**
     * Speaks to the end of the answer.
     * @param {string} text - The whole answer.
     * @param {object} turn - Callbacks for this answer.
     * @param {any} turn.signal - Cancellation signal.
     * @param {number} [turn.volume] - From 0 to 1.
     * @param {() => void} turn.onStart - Called just before speech starts.
     * @param {(level: number) => void} turn.onLevel - Loudness from 0 to 1.
     */
    async speak(text, { signal, volume = 0.5, onStart, onLevel }) {
      const utterances = toUtterances(text)
      if (!utterances.length) throw new Error('the answer has nothing to read aloud')
      const block = new ArrayBuffer(BLOCK_BYTES)
      let player
      let piece
      let used = 0
      const check = () => {
        if (signal.aborted) throw new Error('cancelled')
      }
      const flush = async () => {
        if (!used) return
        if (!player) {
          onStart()
          player = createPlayer(volume, (level) => onLevel(Math.min(1, level * LEVEL_GAIN)))
        }
        // The speaker driver can queue only a few pieces.
        while (player.waiting >= MAX_WAITING_PIECES) {
          await sleep(POLL_MS)
          check()
        }
        player.add(piece.subarray(0, used))
        piece = undefined
        used = 0
      }
      const abort = () => player?.close()
      signal.addEventListener('abort', abort)
      try {
        for (const utterance of utterances) {
          const native = createNative()
          try {
            native.start(utterance)
            for (;;) {
              check()
              const samples = native.read(block)
              if (samples < 0) break
              if (!samples) {
                await sleep(POLL_MS)
                continue
              }
              const bytes = new Uint8Array(block, 0, samples * 2)
              for (let from = 0; from < bytes.length; ) {
                piece ??= new Uint8Array(new SharedArrayBuffer(PIECE_BYTES))
                const size = Math.min(bytes.length - from, PIECE_BYTES - used)
                piece.set(bytes.subarray(from, from + size), used)
                used += size
                from += size
                if (used === PIECE_BYTES) await flush()
              }
            }
          } finally {
            native.close()
          }
          await flush()
        }
        await player?.end()
        check()
      } finally {
        signal.removeEventListener('abort', abort)
        player?.close()
      }
    },
    warm() {},
    cool() {},
  }
}
