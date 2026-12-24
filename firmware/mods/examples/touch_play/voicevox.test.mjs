import assert from 'node:assert/strict'
import test from 'node:test'
import { createVoicevox, wavSamples } from './voicevox.js'

const text = (value) => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value))

/** Builds a WAV file with an extra chunk before the samples, as the service does. */
function wav(samples, { rate = 24000, extra = 6 } = {}) {
  const bytes = new Uint8Array(12 + 24 + 8 + extra + 8 + samples.length)
  const view = new DataView(bytes.buffer)
  bytes.set(text('RIFF'), 0)
  bytes.set(text('WAVEfmt '), 8)
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint16(34, 16, true)
  bytes.set(text('LIST'), 36)
  view.setUint32(40, extra, true)
  bytes.set(text('data'), 44 + extra)
  view.setUint32(48 + extra, samples.length, true)
  bytes.set(samples, 52 + extra)
  return bytes
}

/** `pieces` become available one at a time, once per status request. */
function harness({ pieces = [], reject = 0, broken = false } = {}) {
  const state = { synthesis: 0, open: 0, mostOpen: 0, played: [], started: 0, players: 0, warnings: [] }
  let ready = 0
  let refusals = reject
  const voice = createVoicevox({
    connect(host) {
      state.open += 1
      state.mostOpen = Math.max(state.mostOpen, state.open)
      let closed = false
      return {
        async request(path, post) {
          if (host === 'api.tts.quest') {
            state.synthesis += 1
            state.form = new TextDecoder().decode(post.body)
            if (broken) return { status: 500, body: text('') }
            if (refusals-- > 0) return { status: 429, body: text('{}') }
            return { status: 200, body: text({ wavDownloadUrl: 'https://audio9.tts.quest/v1/data/abc/audio.wav' }) }
          }
          assert.equal(host, 'audio9.tts.quest')
          if (path.endsWith('status.json')) {
            ready += 1
            return { status: 200, body: text({ audioCount: ready > 1 ? pieces.length : 0 }) }
          }
          const index = Number(/\/(\d+)\.wav$/.exec(path)[1])
          return index < Math.min(ready, pieces.length)
            ? { status: 200, body: wav(pieces[index]) }
            : { status: 404, body: text('') }
        },
        close() {
          if (!closed) state.open -= 1
          closed = true
        },
      }
    },
    createPlayer() {
      state.players += 1
      let closed = false
      return {
        add: (samples) => state.played.push(...samples),
        async end() {},
        close() {
          if (!closed) state.players -= 1
          closed = true
        },
      }
    },
    apologize: () => Uint8Array.of(99),
    sleep: () => new Promise((resolve) => setImmediate(resolve)),
    now: () => Date.now(),
    warn: (message) => state.warnings.push(message),
  })
  const say = (value, signal = new AbortController().signal) =>
    voice.speak(value, {
      signal,
      onStart() {
        state.started += 1
      },
      onLevel() {},
    })
  return { state, say, voice }
}

test('WAV samples are found after other chunks and other formats are refused', () => {
  assert.deepEqual([...wavSamples(wav([1, 2, 3, 4]))], [1, 2, 3, 4])
  assert.throws(() => wavSamples(wav([1, 2], { rate: 8000 })), /unsupported/)
  assert.throws(() => wavSamples(text('<html>not audio</html>')), /not a WAV/)
})

test('an answer needs one synthesis request, plays once in order, and releases everything', async () => {
  const { state, say } = harness({
    pieces: [
      [1, 2],
      [3, 4],
      [5, 6],
    ],
  })
  await say('うさぎ & りんご。')
  assert.equal(state.synthesis, 1)
  assert.equal(new URLSearchParams(state.form).get('text'), 'うさぎ & りんご。')
  assert.deepEqual(state.played, [1, 2, 3, 4, 5, 6])
  assert.equal(state.started, 1)
  assert.deepEqual([state.open, state.players], [0, 0])
  // Every open connection takes memory that the robot needs.
  assert.equal(state.mostOpen, 1)
})

test('speech waits until the remaining pieces can keep up', async () => {
  const piece = () => new Uint8Array(48 * 1000)
  let clock = 0
  let available = 0
  let startedAt = 0
  const voice = createVoicevox({
    connect: (host) => ({
      async request(path) {
        if (host === 'api.tts.quest')
          return { status: 200, body: text({ wavDownloadUrl: 'https://a.tts.quest/v1/data/b/audio.wav' }) }
        if (path.endsWith('status.json')) return { status: 200, body: text({ audioCount: 4 }) }
        return Number(/(\d+)\.wav$/.exec(path)[1]) < available
          ? { status: 200, body: wav(piece()) }
          : { status: 404, body: text('') }
      },
      close() {},
    }),
    createPlayer: () => ({ add() {}, async end() {}, close() {} }),
    apologize: () => assert.fail('no apology expected'),
    // One second of speech becomes available every two seconds.
    async sleep(delay) {
      clock += delay
      available = Math.floor(clock / 2000)
      await new Promise((resolve) => setImmediate(resolve))
    },
    now: () => clock,
    warn() {},
  })
  await voice.speak('a', {
    signal: new AbortController().signal,
    onStart() {
      startedAt = clock
    },
    onLevel() {},
  })
  const lastArrival = 8000
  const spokenBeforeLastPiece = 3000
  assert.ok(startedAt >= lastArrival - spokenBeforeLastPiece)
})

test('a busy service is retried', async () => {
  const { state, say } = harness({ pieces: [[7, 8]], reject: 2 })
  await say('a')
  assert.deepEqual(state.played, [7, 8])
})

test('the robot apologizes with its own voice when the service fails', async () => {
  const { state, say } = harness({ broken: true })
  await say('a')
  assert.deepEqual(state.played, [99])
  assert.equal(state.warnings.length, 1)
  assert.deepEqual([state.open, state.players], [0, 0])
})

test('cancelling stops without an apology and releases everything', async () => {
  const { state, say } = harness({ pieces: [] })
  const controller = new AbortController()
  setTimeout(() => controller.abort(), 20)
  await assert.rejects(say('a', controller.signal), /cancelled/)
  assert.deepEqual(state.played, [])
  assert.deepEqual([state.open, state.players], [0, 0])
})

test('an early connection is used once and never leaked', async () => {
  const { state, say, voice } = harness({ pieces: [[1, 2]] })
  voice.warm()
  voice.warm()
  assert.equal(state.open, 1)
  await say('a')
  assert.deepEqual([state.open, state.mostOpen], [0, 1])
  voice.warm()
  voice.cool()
  assert.equal(state.open, 0)
})
