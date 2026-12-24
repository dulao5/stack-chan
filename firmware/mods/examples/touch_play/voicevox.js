const API_HOST = 'api.tts.quest'
const SPEAKER_ZUNDAMON = 3
const FIRST_PIECE_TIMEOUT_MS = 20000
const PIECE_TIMEOUT_MS = 10000
const POLL_MS = 300
const BYTES_PER_MS = 48
// Lets the face finish drawing before the mouth starts to move.
const SETTLE_MS = 120

const ascii = (bytes, at, length) => String.fromCharCode(...bytes.subarray(at, at + length))

/**
 * Finds the samples in a 24 kHz mono 16-bit WAV file.
 * @param {Uint8Array} bytes - Complete WAV file.
 */
export function wavSamples(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 12 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WAVE')
    throw new Error('not a WAV file')
  let supported = false
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = ascii(bytes, at, 4)
    const size = view.getUint32(at + 4, true)
    const start = at + 8
    if (id === 'fmt ') {
      supported =
        view.getUint16(start, true) === 1 &&
        view.getUint16(start + 2, true) === 1 &&
        view.getUint32(start + 4, true) === 24000 &&
        view.getUint16(start + 14, true) === 16
    } else if (id === 'data') {
      if (!supported) throw new Error('unsupported WAV format')
      return bytes.subarray(start, Math.min(bytes.length, start + size) & ~1)
    }
    at = start + size + (size & 1)
  }
  throw new Error('WAV file has no samples')
}

/**
 * Speaks a whole answer with the VOICEVOX web API. The service rejects requests in quick
 * succession, so one request covers the answer and its pieces play as they become ready.
 * @param {object} options - Dependencies.
 * @param {string} [options.key] - API key, which makes synthesis faster.
 * @param {(host: string) => any} options.connect - Opens a reusable HTTPS connection.
 * @param {(volume: number, onLevel: (level: number) => void) => any} options.createPlayer - Opens the speaker.
 * @param {() => Uint8Array} options.apologize - Provides recorded speech for when the service fails.
 * @param {(delay: number) => Promise<unknown>} options.sleep - Timer.
 * @param {() => number} options.now - Clock in milliseconds.
 * @param {(message: string) => void} options.warn - Reports why the apology was spoken.
 */
export function createVoicevox({ key, connect, createPlayer, apologize, sleep, now, warn }) {
  const parse = (response) => {
    if (response.status !== 200) throw new Error(`VOICEVOX HTTP ${response.status}`)
    return JSON.parse(String.fromCharCode(...response.body))
  }

  let warmed
  const cool = () => {
    warmed?.close()
    warmed = undefined
  }

  function synthesize(text) {
    let closed = false
    let connection
    const open = (host) => {
      if (closed) throw new Error('cancelled')
      // Only one connection stays open, because each one needs scarce memory.
      connection?.close()
      connection = connect(host)
    }
    const request = async (path, post) => {
      const response = await connection.request(path, post)
      if (closed) throw new Error('cancelled')
      return response
    }

    async function locate() {
      if (warmed && !warmed.closed) {
        connection = warmed
        warmed = undefined
      } else open(API_HOST)
      const credential = key ? `&key=${encodeURIComponent(key)}` : ''
      const body = `speaker=${SPEAKER_ZUNDAMON}&text=${encodeURIComponent(text)}${credential}`
      for (let attempt = 0; ; attempt += 1) {
        const response = await request('/v3/voicevox/synthesis', {
          type: 'application/x-www-form-urlencoded',
          body: Uint8Array.from(body, (character) => character.charCodeAt(0)),
        })
        if (response.status === 429 && attempt < 3) {
          await sleep(2000)
          continue
        }
        const url = parse(response).wavDownloadUrl
        const match = /^https:\/\/([a-z0-9]+\.tts\.quest)(\/[\w/.-]+)\/audio\.wav$/.exec(url)
        if (!match) throw new Error('unexpected VOICEVOX response')
        open(match[1])
        return match[2]
      }
    }

    const startedAt = now()
    /** @type {Uint8Array[]} */
    const pieces = []
    let count = 0
    let buffered = 0
    let done = false
    let failure
    let changed = () => {}

    async function readCount(base) {
      const status = parse(await request(`${base}/status.json`))
      if (status.isAudioError) throw new Error('VOICEVOX synthesis failed')
      count = status.audioCount || 0
    }
    async function fetchAll() {
      const base = await locate()
      let deadline = now() + FIRST_PIECE_TIMEOUT_MS
      while (!count || pieces.length < count) {
        const piece = await request(`${base}/${pieces.length}.wav`)
        if (piece.status === 200) {
          const samples = wavSamples(piece.body)
          pieces.push(samples)
          buffered += samples.length / BYTES_PER_MS
          deadline = now() + PIECE_TIMEOUT_MS
          if (!count) await readCount(base)
          changed()
          continue
        }
        if (piece.status !== 404) throw new Error(`VOICEVOX HTTP ${piece.status}`)
        await readCount(base)
        if (count && pieces.length >= count) break
        if (now() > deadline) throw new Error('VOICEVOX timed out')
        await sleep(POLL_MS)
      }
    }
    fetchAll()
      .catch((error) => {
        failure = error
      })
      .then(() => {
        done = true
        changed()
      })
    const change = () =>
      new Promise((resolve) => {
        changed = () => resolve(undefined)
      })
    /** Reports whether the missing pieces should arrive before the available ones have been played. */
    const canFinish = () => count > 0 && ((count - pieces.length) * (now() - startedAt)) / pieces.length <= buffered

    return {
      /** Waits until the answer can be spoken without a gap. */
      async ready() {
        while (!done && !(pieces.length && canFinish())) await change()
        if (failure) throw failure
      },
      /**
       * Resolves to one piece of audio, or undefined after the last one.
       * @param {number} index - Zero-based position.
       */
      async piece(index) {
        while (!done && index >= pieces.length) await change()
        if (index >= pieces.length && failure) throw failure
        return pieces[index]
      },
      close() {
        closed = true
        connection?.close()
        done = true
        failure ??= new Error('cancelled')
        changed()
      },
    }
  }

  /**
   * Speaks to the end of the answer.
   * @param {string} text - The whole answer.
   * @param {object} turn - Callbacks for this answer.
   * @param {any} turn.signal - Cancellation signal.
   * @param {number} [turn.volume] - From 0 to 1.
   * @param {() => void} turn.onStart - Called just before speech starts.
   * @param {(level: number) => void} turn.onLevel - Loudness from 0 to 1.
   */
  async function speak(text, { signal, volume = 0.5, onStart, onLevel }) {
    const speech = synthesize(text)
    let player
    const abort = () => {
      speech.close()
      player?.close()
    }
    signal.addEventListener('abort', abort)
    const start = async () => {
      onStart()
      await sleep(SETTLE_MS)
      if (signal.aborted) throw new Error('cancelled')
      player = createPlayer(volume, onLevel)
    }
    try {
      try {
        await speech.ready()
      } catch (error) {
        if (signal.aborted) throw error
        warn(String(error))
        await start()
        player.add(apologize())
        await player.end()
        return
      }
      await start()
      for (let index = 0; ; index += 1) {
        const piece = await speech.piece(index)
        if (!piece) break
        player.add(piece)
      }
      await player.end()
      if (signal.aborted) throw new Error('cancelled')
    } finally {
      signal.removeEventListener('abort', abort)
      speech.close()
      player?.close()
    }
  }

  return {
    speak,
    /** Connects while the answer is still being created, which saves about two seconds. */
    warm() {
      cool()
      warmed = connect(API_HOST)
    },
    /** Drops the early connection when there is nothing to say. */
    cool,
  }
}
