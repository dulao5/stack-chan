const MIN_PIECE_LENGTH = 12
// Lets the face finish drawing before the mouth starts to move.
const SETTLE_MS = 120

/**
 * Splits an answer at sentence ends, so speech can start before all of it has been created.
 * @param {string} text - The whole answer.
 */
export function toPieces(text) {
  const pieces = ['']
  for (const [sentence] of text.matchAll(/[^。！？!?\n]+[。！？!?\n」]*/g)) {
    const last = pieces.length - 1
    // Very short pieces sound unnatural on their own.
    if (pieces[last].length < MIN_PIECE_LENGTH) pieces[last] += sentence
    else pieces.push(sentence)
  }
  return pieces.map((piece) => piece.trim()).filter(Boolean)
}

/**
 * Speaks with the OpenAI speech API.
 * @param {object} options - Dependencies.
 * @param {(text: string, signal: any) => Promise<Uint8Array>} options.synthesize - Creates 24 kHz mono 16-bit PCM.
 * @param {(samples: Uint8Array) => Iterable<Uint8Array>} options.enhance - Raises quiet speech part by part.
 * @param {(volume: number, onLevel: (level: number) => void) => any} options.createPlayer - Opens the speaker.
 * @param {(delay: number) => Promise<unknown>} options.sleep - Timer.
 */
export function createOpenAIVoice({ synthesize, enhance, createPlayer, sleep }) {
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
      const pieces = toPieces(text)
      if (!pieces.length) throw new Error('the answer has nothing to read aloud')
      let player
      const check = () => {
        if (signal.aborted) throw new Error('cancelled')
      }
      const abort = () => player?.close()
      signal.addEventListener('abort', abort)
      try {
        for (const piece of pieces) {
          const samples = await synthesize(piece, signal)
          check()
          if (!samples.length) throw new Error('OpenAI returned no speech')
          if (!player) {
            onStart()
            await sleep(SETTLE_MS)
            check()
          }
          for (const part of enhance(samples)) {
            player ??= createPlayer(volume, onLevel)
            player.add(part)
            // Lets the face move between parts.
            await sleep(0)
            check()
          }
        }
        await player.end()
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
