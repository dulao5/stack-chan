import assert from 'node:assert/strict'
import test from 'node:test'
import { createTalk } from './ai-talk.js'

const SPEEDUP = 100
const timer = {
  set: (callback, delay) => setTimeout(callback, delay / SPEEDUP),
  repeat: (callback, delay) => setInterval(callback, delay / SPEEDUP),
  clear: (handle) => clearTimeout(handle),
}
/** Never answers, but gives up when cancelled, as a network request does. */
const never = (signal) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('cancelled')))
  })

function harness(steps = {}) {
  const state = { log: [], questions: [], scopes: 0 }
  const talk = createTalk({
    timer,
    createScope() {
      state.scopes += 1
      const controller = new AbortController()
      return {
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        dispose() {
          state.scopes -= 1
        },
      }
    },
    async record({ released, onListening }) {
      onListening()
      await released
      return 'recording'
    },
    transcribe: async () => ' こんにちは ',
    async answer(messages) {
      state.questions.push(messages.map(({ text }) => text))
      return 'やあ'
    },
    async speak(text, { onStart, onLevel }) {
      onStart()
      onLevel(0.5)
      state.log.push(text)
    },
    ...steps,
  })
  const exchange = (options = {}) =>
    talk.exchange({
      released: Promise.resolve(),
      isInterrupted: () => false,
      onListening: () => state.log.push('listening'),
      onThinking: () => state.log.push('thinking'),
      onAnswer: () => state.log.push('answer'),
      onVoice(level) {
        state.level = level
      },
      ...options,
    })
  return { state, exchange }
}

test('an exchange listens, thinks, speaks, closes the mouth, and is remembered', async () => {
  const { state, exchange } = harness()
  assert.equal(await exchange(), 'answered')
  assert.deepEqual(state.log, ['listening', 'thinking', 'answer', 'やあ'])
  assert.equal(state.level, 0)
  assert.equal(state.scopes, 0)

  await exchange()
  assert.deepEqual(state.questions, [['こんにちは'], ['こんにちは', 'やあ', 'こんにちは']])
})

test('memory is bounded', async () => {
  const { state, exchange } = harness()
  for (let i = 0; i < 12; i += 1) await exchange()
  assert.equal(state.questions.at(-1).length, state.questions.at(-2).length)
})

test('silence is neither answered nor remembered', async () => {
  for (const steps of [{ record: async () => undefined }, { transcribe: async () => ' ' }]) {
    const { state, exchange } = harness(steps)
    assert.equal(await exchange(), 'silent')
    assert.deepEqual(state.questions, [])
  }
})

test('a failed answer is reported and not remembered', async () => {
  let failing = true
  const questions = []
  const { state, exchange } = harness({
    async answer(messages) {
      questions.push(messages.length)
      if (failing) throw new Error('no network')
      return 'やあ'
    },
  })
  await assert.rejects(exchange(), /no network/)
  assert.equal(state.scopes, 0)
  failing = false
  await exchange()
  assert.deepEqual(questions, [1, 1])
})

test('every step can be interrupted', async () => {
  const wait = {
    record: ({ signal }) => never(signal),
    transcribe: (_speech, signal) => never(signal),
    answer: (_messages, signal) => never(signal),
    speak: (_text, { signal }) => never(signal),
  }
  for (const step of Object.keys(wait)) {
    const { state, exchange } = harness({ [step]: wait[step] })
    let interrupted = false
    setTimeout(() => {
      interrupted = true
    }, 10)
    assert.equal(await exchange({ isInterrupted: () => interrupted }), 'interrupted', step)
    assert.equal(state.scopes, 0)
  }
})

test('a missing reply times out', async () => {
  const { exchange } = harness({ answer: (_messages, signal) => never(signal) })
  await assert.rejects(exchange(), /timed out/)
})
