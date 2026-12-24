import assert from 'node:assert/strict'
import test from 'node:test'
import { clearGain, limitRecording, MAX_GAIN, raiseSpeech } from './loudness.js'

const HEADER_BYTES = 44
function recording(...samples) {
  const wav = new ArrayBuffer(HEADER_BYTES + samples.length * 2)
  new Int16Array(wav, HEADER_BYTES).set(samples)
  return wav
}
const samplesOf = (wav) => [...new Int16Array(wav, HEADER_BYTES)]

test('the volume setting never leaves the clear range, and louder settings are louder', () => {
  assert.equal(clearGain(0), 0)
  assert.equal(clearGain(1), MAX_GAIN)
  assert.equal(clearGain(5), MAX_GAIN)
  assert.ok(clearGain(0.3) < clearGain(0.7))
})

test('a loud recording is limited after the speaker gain and keeps its shape', () => {
  const wav = recording(32767, -16384, 0)
  const volume = 0.8
  limitRecording(wav, volume)
  const [loud, half, silent] = samplesOf(wav)
  assert.ok((loud * volume) / 32768 <= MAX_GAIN)
  assert.ok(Math.abs(loud / half + 2) < 0.01)
  assert.equal(silent, 0)
})

test('quiet and silent recordings are unchanged', () => {
  for (const samples of [
    [100, -200],
    [0, 0],
  ]) {
    const wav = recording(...samples)
    limitRecording(wav, 1)
    assert.deepEqual(samplesOf(wav), samples)
  }
})

const pcm = (length, level) => Int16Array.from({ length }, (_, i) => Math.sin(i / 7) * level(i / length))
const loudness = (samples) => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)

test('speech with quiet and loud parts becomes louder without clipping', () => {
  const samples = pcm(24000, (at) => (at % 0.2 < 0.1 ? 3000 : 30000))
  const before = samples.slice()
  const parts = [...raiseSpeech(new Uint8Array(samples.buffer))]
  assert.ok(parts.length > 1)
  assert.equal(
    parts.reduce((sum, part) => sum + part.length, 0),
    samples.byteLength,
  )
  assert.ok(loudness(samples.subarray(0, 2000)) > loudness(before.subarray(0, 2000)) * 1.5)
  assert.ok(samples.every((value) => Math.abs(value) <= 32001))
  // A wrapped sample would change its sign.
  assert.ok(samples.every((value, i) => value * before[i] >= 0))
})

test('silence and empty speech stay unchanged', () => {
  assert.deepEqual([...raiseSpeech(new Uint8Array(0))], [])
  const silence = new Int16Array(500)
  assert.equal([...raiseSpeech(new Uint8Array(silence.buffer))].length, 1)
  assert.ok(silence.every((value) => value === 0))
})
