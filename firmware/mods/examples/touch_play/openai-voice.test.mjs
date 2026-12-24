import assert from 'node:assert/strict'
import test from 'node:test'
import { createOpenAIVoice, toPieces } from './openai-voice.js'

test('an answer is divided at sentence ends without losing text', () => {
  const text = 'うさぎは、とてもはやくはしるんだよ！きみは、うさぎがすき？いっしょにあそぼうね。'
  const pieces = toPieces(text)
  assert.ok(pieces.length > 1)
  assert.equal(pieces.join(''), text)
  assert.deepEqual(toPieces('うん！いいよ。'), ['うん！いいよ。'])
  assert.deepEqual(toPieces(' \n'), [])
})

function harness(synthesize) {
  const state = { said: [], added: [], enhanced: 0, started: 0, open: 0 }
  const voice = createOpenAIVoice({
    async synthesize(text, signal) {
      state.said.push(text)
      return synthesize(text, signal)
    },
    enhance(samples) {
      state.enhanced += 1
      return [samples.subarray(0, 2), samples.subarray(2)]
    },
    createPlayer() {
      state.open += 1
      let closed = false
      return {
        add(samples) {
          state.added.push(samples)
        },
        async end() {},
        close() {
          if (!closed) state.open -= 1
          closed = true
        },
      }
    },
    async sleep() {},
  })
  const onStart = () => {
    state.started += 1
  }
  const speak = (text, signal = new AbortController().signal) => voice.speak(text, { signal, onStart, onLevel() {} })
  return { state, speak }
}

test('every piece is played in order through one player', async () => {
  const { state, speak } = harness(async (text) => new Uint8Array(text.length * 2))
  const text = 'これはとてもながいおはなしです。'.repeat(8)
  await speak(text)
  assert.equal(state.said.join(''), text)
  assert.deepEqual(
    state.added.map((samples) => samples.length),
    state.said.flatMap((piece) => [2, piece.length * 2 - 2]),
  )
  assert.equal(state.enhanced, state.said.length)
  assert.equal(state.started, 1)
  assert.equal(state.open, 0)
})

test('a failure or cancellation releases the speaker', async () => {
  const text = 'これはとてもながいおはなしです。もうひとつのながいおはなしです。'
  let count = 0
  const failing = harness(async () => {
    count += 1
    if (count === 2) throw new Error('unreachable')
    return new Uint8Array(8)
  })
  await assert.rejects(failing.speak(text), /unreachable/)
  assert.equal(failing.state.open, 0)

  const controller = new AbortController()
  const cancelled = harness(async () => {
    controller.abort()
    return new Uint8Array(8)
  })
  await assert.rejects(cancelled.speak(text, controller.signal), /cancelled/)
  assert.equal(cancelled.state.started, 0)
})
