import assert from 'node:assert/strict'
import test from 'node:test'
import { createWisher } from './magic-wish.js'

const settle = () => new Promise((resolve) => setImmediate(resolve))

function setup({ words = 'ねこ', draw = async () => 'picture' } = {}) {
  const seen = []
  const wisher = createWisher({
    magic: {
      createScope: () => new AbortScope(),
      async hear({ released, onListening, onRecorded }) {
        onListening()
        await released
        onRecorded()
        return words
      },
      draw,
    },
    onStep: (step) => seen.push(step),
    onPicture: (picture) => seen.push(picture),
    onError: (error) => seen.push(error.message),
  })
  return { wisher, seen }
}

class AbortScope extends AbortController {
  dispose() {}
}

test('listens until let go, then draws', async () => {
  const { wisher, seen } = setup()
  wisher.start()
  await settle()
  assert.deepEqual(seen, ['preparing', 'listening'])
  wisher.release()
  await settle()
  assert.deepEqual(seen.slice(2), ['thinking', 'picture'])
})

test('fails when nothing was said or drawing fails', async () => {
  for (const [options, last] of [
    [{ words: '' }, ['thinking', 'failed']],
    [{ draw: () => Promise.reject(new Error('offline')) }, ['thinking', 'offline', 'failed']],
  ]) {
    const { wisher, seen } = setup(options)
    wisher.start()
    wisher.release()
    await settle()
    assert.deepEqual(seen.slice(2), last)
  }
})

test('drops the answer of a cancelled wish and accepts the next one', async () => {
  let answer
  const { wisher, seen } = setup({ draw: () => new Promise((resolve) => (answer = resolve)) })
  wisher.start()
  wisher.release()
  await settle()
  wisher.cancel()
  answer('late')
  await settle()
  assert.ok(!seen.includes('late'))
  wisher.start()
  assert.equal(seen.at(-2), 'preparing')
})

test('says so when AI is not configured', () => {
  const seen = []
  createWisher({ onStep: (step) => seen.push(step) }).start()
  assert.deepEqual(seen, ['failed'])
})
