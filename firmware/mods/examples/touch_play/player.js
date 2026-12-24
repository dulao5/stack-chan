import AudioOut from 'pins/audioout'
import Timer from 'timer'

const SAMPLE_RATE = 24000
// The driver queue has eight entries, and each piece needs two.
const MAX_QUEUED_PIECES = 3
const LEVEL_INTERVAL_MS = 150
// Looks at some of the samples only, because every sample would take too long in script.
const LEVEL_STRIDE_BYTES = 32

/**
 * Plays 24 kHz mono 16-bit PCM. The audio task reads each piece directly from memory,
 * so drawing the face or decrypting network data cannot interrupt the sound.
 * @param {number} volume - From 0 to 1.
 * @param {(level: number) => void} onLevel - Loudness from 0 to 1, for the mouth.
 */
export function createPlayer(volume, onLevel) {
  const out = new AudioOut({ streams: 1, sampleRate: SAMPLE_RATE, bitsPerSample: 16, numChannels: 1 })
  // The audio task needs the pieces until they have been played.
  const pieces = []
  let played = 0
  let queued = 0
  let endsAt = 0
  let sealed = false
  let closed = false
  let finish = () => {}
  const finished = new Promise((resolve) => {
    finish = () => resolve(undefined)
  })

  out.enqueue(0, AudioOut.Volume, Math.round(volume * 256))
  const fill = () => {
    while (queued < pieces.length && queued - played < MAX_QUEUED_PIECES) {
      const { samples } = pieces[queued]
      const buffer = /** @type {any} */ (samples.buffer)
      queued += 1
      out.enqueue(0, AudioOut.RawSamples, buffer, 1, samples.byteOffset >> 1, samples.length >> 1)
      out.enqueue(0, AudioOut.Callback, queued)
    }
  }
  out.callback = () => {
    if (closed) return
    played += 1
    fill()
    if (sealed && played === pieces.length) finish()
  }
  out.start()

  const meter = Timer.repeat(() => {
    const now = Date.now()
    const piece = pieces.find(({ start, end }) => now >= start && now < end)
    if (!piece) return onLevel(0)
    const { samples } = piece
    const from = Math.floor((now - piece.start) * (SAMPLE_RATE / 1000)) * 2
    const to = Math.min(samples.length - 1, from + LEVEL_INTERVAL_MS * (SAMPLE_RATE / 1000) * 2)
    let sum = 0
    let count = 0
    for (let at = from; at < to; at += LEVEL_STRIDE_BYTES) {
      const value = ((samples[at] | (samples[at + 1] << 8)) << 16) >> 16
      sum += Math.abs(value)
      count += 1
    }
    onLevel(count ? sum / count / 32768 : 0)
  }, LEVEL_INTERVAL_MS)

  return {
    /** Pieces that have not been played yet. */
    get waiting() {
      return pieces.length - played
    },
    /** @param {Uint8Array} samples - Bytes in a SharedArrayBuffer. */
    add(samples) {
      const start = Math.max(Date.now(), endsAt)
      endsAt = start + samples.length / ((SAMPLE_RATE / 1000) * 2)
      pieces.push({ samples, start, end: endsAt })
      fill()
    },
    /** Waits until every piece has been played. */
    end() {
      sealed = true
      if (played === pieces.length) finish()
      return finished
    },
    close() {
      if (closed) return
      closed = true
      Timer.clear(meter)
      onLevel(0)
      out.close()
      finish()
    },
  }
}
