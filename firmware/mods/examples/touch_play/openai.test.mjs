import assert from 'node:assert/strict'
import test from 'node:test'
import { createOpenAI } from './openai.js'

const encode = (value) => new TextEncoder().encode(value)
const decode = (bytes) => new TextDecoder().decode(bytes.slice())
const ok = (value) => ({ status: 200, body: encode(JSON.stringify(value)) })
const reply = ok({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'やあ' }] }] })
const signal = () => new AbortController().signal
const question = [{ role: 'user', text: 'こんにちは' }]

/** `respond` may throw to simulate a dropped connection. */
function harness(respond, instructions = () => 'be kind') {
  const state = { connections: 0, requests: [] }
  const openai = createOpenAI({
    apiKey: 'secret',
    instructions,
    connect() {
      state.connections += 1
      const connection = {
        closed: false,
        used: false,
        async request(path, post) {
          connection.used = true
          state.requests.push({ path, ...post, body: post.body.slice() })
          return respond(state.requests.length)
        },
        close() {
          connection.closed = true
        },
      }
      return connection
    },
    encode,
    decode,
  })
  return { state, openai }
}

test('listening and answering share one connection', async () => {
  const { state, openai } = harness((count) => (count === 1 ? ok({ text: 'うさぎはすき？' }) : reply))
  openai.warm()
  assert.equal(await openai.transcribe(openai.createSpeech(8), signal()), 'うさぎはすき？')
  assert.equal(await openai.answer(question, signal()), 'やあ')
  assert.equal(state.connections, 1)
})

test('the uploaded recording is a complete WAV file inside the form, limited to its capacity', async () => {
  const { state, openai } = harness(() => ok({ text: '' }))
  const speech = openai.createSpeech(4)
  speech.append(Uint8Array.of(1, 2))
  speech.append(Uint8Array.of(3, 4, 5, 6))
  await openai.transcribe(speech, signal())
  const { body, type } = state.requests[0]
  const start = Buffer.from(body).indexOf('RIFF')
  const size = new DataView(body.buffer, body.byteOffset).getUint32(start + 40, true)
  assert.deepEqual([...body.subarray(start + 44, start + 44 + size)], [1, 2, 3, 4])
  const boundary = /boundary=(.+)$/.exec(type)[1]
  assert.equal(decode(body.subarray(start + 44 + size)), `\r\n--${boundary}--\r\n`)
})

test('speech is returned as whole samples, and an error is reported instead of played', async () => {
  const { openai } = harness((count) =>
    count === 1
      ? { status: 200, body: Uint8Array.of(1, 2, 3, 4, 5) }
      : { status: 400, body: encode('{"error":{"code":"invalid_voice"}}') },
  )
  assert.deepEqual([...(await openai.synthesize('やあ', signal()))], [1, 2, 3, 4])
  await assert.rejects(openai.synthesize('やあ', signal()), /400 invalid_voice/)
})

test('each answer uses the instructions of that moment', async () => {
  let minute = 0
  const { state, openai } = harness(
    () => reply,
    () => `minute ${++minute}`,
  )
  await openai.answer(question, signal())
  await openai.answer(question, signal())
  assert.deepEqual(
    state.requests.map(({ body }) => JSON.parse(decode(body)).instructions),
    ['minute 1', 'minute 2'],
  )
})

test('a connection dropped while idle is replaced once', async () => {
  const { state, openai } = harness((count) => {
    if (count === 2) throw new Error('reset')
    return reply
  })
  await openai.answer(question, signal())
  assert.equal(await openai.answer(question, signal()), 'やあ')
  assert.equal(state.connections, 2)
})

test('an unreachable service fails instead of retrying forever', async () => {
  const { state, openai } = harness(() => {
    throw new Error('unreachable')
  })
  await assert.rejects(openai.answer(question, signal()), /unreachable/)
  assert.equal(state.requests.length, 1)
})

test('a refused request is reported without repeating it or exposing the key', async () => {
  const { state, openai } = harness(() => ({ status: 401, body: encode('{"error":{"code":"invalid_api_key"}}') }))
  await assert.rejects(openai.answer(question, signal()), (error) => {
    assert.match(error.message, /401 invalid_api_key/)
    assert.doesNotMatch(error.message, /secret/)
    return true
  })
  assert.equal(state.requests.length, 1)
})
