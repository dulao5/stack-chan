import assert from 'node:assert/strict'
import test from 'node:test'
import { addMagic, createEndpoint, loadMagic, MOST_MAGIC, readPicture, saveMagic } from './magic-logic.js'

const answer = (rows) => JSON.stringify({ rows })

test('reads a picture of twelve rows', () => {
  const rows = Array.from({ length: 12 }, () => '..rrrrrrrr..')
  assert.deepEqual(readPicture(answer(rows)), rows)
})

test('evens out rows of the wrong length and unknown colors', () => {
  const rows = ['rrrrrrrrrrrrrr', 'xr', ...Array.from({ length: 10 }, () => 'bbbbbbbbbbbb')]
  const picture = readPicture(answer(rows))
  assert.equal(picture[0], 'rrrrrrrrrrrr')
  assert.equal(picture[1], '.r..........')
})

test('refuses answers that hold no picture', () => {
  assert.equal(readPicture('no'), undefined)
  assert.equal(readPicture(answer(['rrrrrrrrrrrr'])), undefined)
  assert.equal(readPicture(answer(Array.from({ length: 12 }, () => '............'))), undefined)
})

test('keeps the newest magic pictures over a restart', () => {
  const stored = new Map()
  const preference = {
    get: (domain, key) => stored.get(`${domain}.${key}`),
    set: (domain, key, value) => stored.set(`${domain}.${key}`, value),
  }
  const colors = 'roygbvpk'
  let pictures = loadMagic(preference)
  for (const color of colors) {
    pictures = addMagic(
      pictures,
      Array.from({ length: 12 }, () => color.repeat(12)),
    )
    saveMagic(preference, pictures)
  }
  const loaded = loadMagic(preference)
  assert.deepEqual(loaded, pictures)
  assert.equal(loaded.length, MOST_MAGIC)
  assert.equal(loaded.at(-1)[0], 'kkkkkkkkkkkk')
})

/** A tenth of a second of sound at a constant loudness. */
function sound(level) {
  const samples = new Int16Array(1600).fill(level)
  return new Uint8Array(samples.buffer)
}

test('ends a wish when the voice stops, not before anyone spoke', () => {
  const ended = createEndpoint()
  const hear = (level, tenths) => Array.from({ length: tenths }, () => ended(sound(level))).includes(true)
  // The microphone opens with a click that is not a voice.
  assert.equal(hear(9000, 2), false)
  assert.equal(hear(200, 40), false)
  assert.equal(hear(9000, 5), false)
  assert.equal(hear(200, 10), false)
  assert.equal(hear(9000, 5), false)
  assert.equal(hear(200, 20), true)
})

test('does not take one click for a voice', () => {
  const ended = createEndpoint()
  ended(sound(100))
  ended(sound(100))
  ended(sound(9000))
  for (let tenth = 0; tenth < 40; tenth += 1) assert.equal(ended(sound(100)), false)
})
