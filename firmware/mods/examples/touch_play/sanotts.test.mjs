import assert from 'node:assert/strict'
import test from 'node:test'
import { createSanoVoice } from './sanotts.js'

/** Renders `lengths[i]` blocks for the i-th utterance. Every other read finds nothing ready. */
function harness(lengths, { failAt = -1 } = {}) {
  const state = { open: 0, players: 0, started: 0, mostWaiting: 0, bytes: 0, said: [] }
  let waiting = 0
  const voice = createSanoVoice({
    toUtterances: (text) => (text ? text.split(' ') : []),
    createNative() {
      state.open += 1
      assert.equal(state.open, 1)
      let left = 0
      let ready = false
      return {
        start(utterance) {
          left = lengths[state.said.length]
          state.said.push(utterance)
          if (state.said.length - 1 === failAt) throw new Error('invalid kana')
        },
        read(block) {
          ready = !ready
          if (!left) return -1
          if (!ready) return 0
          left -= 1
          return block.byteLength / 2
        },
        close() {
          state.open -= 1
        },
      }
    },
    createPlayer() {
      state.players += 1
      let closed = false
      return {
        get waiting() {
          return waiting
        },
        add(samples) {
          assert.ok(samples.length > 0)
          waiting += 1
          state.mostWaiting = Math.max(state.mostWaiting, waiting)
          state.bytes += samples.length
        },
        async end() {},
        close() {
          if (!closed) state.players -= 1
          closed = true
        },
      }
    },
    async sleep() {
      waiting = Math.max(0, waiting - 1)
      await new Promise((resolve) => setImmediate(resolve))
    },
  })
  const speak = (text, signal = new AbortController().signal) =>
    voice.speak(text, {
      signal,
      onStart() {
        state.started += 1
      },
      onLevel() {},
    })
  return { state, speak }
}

test('every utterance is played completely, in order, through one player', async () => {
  const { state, speak } = harness([30, 5])
  await speak('a b')
  assert.deepEqual(state.said, ['a', 'b'])
  assert.equal(state.bytes, 35 * 2048)
  assert.equal(state.started, 1)
  assert.deepEqual([state.open, state.players], [0, 0])
})

test('the speaker queue is never overfilled', async () => {
  const { state, speak } = harness([400])
  await speak('a')
  // The driver accepts eight entries, and each piece needs two besides the volume.
  assert.ok(state.mostWaiting * 2 + 1 <= 8)
})

test('failure, cancellation, and an unreadable answer release everything', async () => {
  const failing = harness([20, 5], { failAt: 1 })
  await assert.rejects(failing.speak('a b'), /invalid kana/)
  assert.deepEqual([failing.state.open, failing.state.players], [0, 0])

  const endless = harness([Number.POSITIVE_INFINITY])
  const controller = new AbortController()
  setTimeout(() => controller.abort(), 20)
  await assert.rejects(endless.speak('a', controller.signal), /cancelled/)
  assert.deepEqual([endless.state.open, endless.state.players], [0, 0])

  await assert.rejects(harness([]).speak(''), /nothing to read/)
})
