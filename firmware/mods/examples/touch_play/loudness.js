// The small CoreS3 speaker distorts voices played louder than this.
export const MAX_GAIN = 0.3

const WAV_HEADER_BYTES = 44

/**
 * Maps the whole range of the volume setting to the range that sounds clear.
 * The square root keeps the middle of the range easy to hear.
 * @param {number} [volume] - Volume setting from 0 to 1.
 */
export const clearGain = (volume = 0.5) => Math.sqrt(Math.max(0, Math.min(1, volume))) * MAX_GAIN

const BLOCK_SAMPLES = 240 // 10 ms at 24 kHz
const PART_SAMPLES = 12000 // Half a second
const MAX_BOOST = 4
const TARGET_PEAK = 32000
// How much of the way back to a higher gain each block goes.
const RECOVERY = 0.15

/**
 * Raises quiet parts of speech in place, so it is louder without higher peaks.
 * The gain changes slowly and falls before a loud part, which avoids clipping.
 * Yields each part as soon as it is ready, because the whole answer takes seconds to process.
 * @param {Uint8Array} bytes - 24 kHz mono 16-bit PCM at an even offset.
 */
export function* raiseSpeech(bytes) {
  const samples = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length >> 1)
  const blocks = Math.ceil(samples.length / BLOCK_SAMPLES)
  const wanted = (block) => {
    const end = Math.min(samples.length, (block + 1) * BLOCK_SAMPLES)
    let peak = 1
    for (let i = block * BLOCK_SAMPLES; i < end; i += 1) {
      const sample = samples[i]
      if (sample > peak) peak = sample
      else if (-sample > peak) peak = -sample
    }
    return Math.min(MAX_BOOST, TARGET_PEAK / peak)
  }
  let current = blocks ? wanted(0) : 1
  let gain = current
  let from = 0
  for (let block = 0; block < blocks; block += 1) {
    const next = block + 1 < blocks ? wanted(block + 1) : current
    // The gain at a boundary must suit the blocks on both sides.
    const limit = Math.min(current, next)
    const target = limit < gain ? limit : gain + (limit - gain) * RECOVERY
    const start = block * BLOCK_SAMPLES
    const end = Math.min(samples.length, start + BLOCK_SAMPLES)
    const step = (target - gain) / BLOCK_SAMPLES
    for (let i = start; i < end; i += 1) {
      samples[i] = samples[i] * gain
      gain += step
    }
    gain = target
    current = next
    if (end - from >= PART_SAMPLES || end === samples.length) {
      yield bytes.subarray(from * 2, end * 2)
      from = end
    }
  }
}

/**
 * Quiets a recording in place when it would distort. Quiet recordings stay as they are.
 * @param {ArrayBuffer} wav - 16-bit PCM with a 44-byte header.
 * @param {number} [volume] - Gain that the speaker applies.
 */
export function limitRecording(wav, volume = 0.5) {
  const samples = new Int16Array(wav, WAV_HEADER_BYTES)
  let peak = 0
  for (let i = 0; i < samples.length; i += 1) {
    const size = Math.abs(samples[i])
    if (size > peak) peak = size
  }
  const scale = (MAX_GAIN * 32768) / (peak * volume)
  if (!(scale < 1)) return
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.trunc(samples[i] * scale)
}
