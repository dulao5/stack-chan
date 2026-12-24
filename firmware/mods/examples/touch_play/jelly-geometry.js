const FULL_TURN = 2 * Math.PI
const EYE_STEPS = 6
const MOUTH_STEPS = 6

export const EYE_SIZE = { width: 84, height: 88 }
export const MOUTH_SIZE = { width: 72, height: 60 }

/**
 * A drawable part: filled when `weight` is 0, otherwise stroked with that weight.
 * @typedef {{key: string, weight: number, draw(path: any): void}} Part
 */

/**
 * @param {string} key - Cache key.
 * @param {(path: any) => void} draw - Adds the part to a canvas-style path.
 * @param {number} weight - Stroke weight, or 0 to fill.
 * @returns {Part}
 */
const part = (key, draw, weight = 0) => ({ key, weight, draw })

/** @type {(path: any, x: number, y: number, rx: number, ry: number) => void} */
const ellipse = (path, x, y, rx, ry) => {
  path.moveTo(x + rx, y)
  path.ellipse(x, y, rx, ry, 0, 0, FULL_TURN)
  path.closePath()
}

/** @type {(value: number, steps: number) => number} */
const quantize = (value, steps) => Math.round(Math.max(0, Math.min(1, value)) * steps)

const closedEye = part(
  'eye:closed',
  (path) => {
    path.moveTo(16, 48)
    path.quadraticCurveTo(42, 66, 68, 48)
  },
  8,
)
const smilingEye = part(
  'eye:smiling',
  (path) => {
    path.moveTo(14, 56)
    path.quadraticCurveTo(42, 14, 70, 56)
  },
  10,
)
const dizzyEyes = {
  left: part(
    'eye:dizzy:left',
    (path) => {
      path.moveTo(20, 28)
      path.lineTo(62, 46)
      path.lineTo(20, 64)
    },
    9,
  ),
  right: part(
    'eye:dizzy:right',
    (path) => {
      path.moveTo(64, 28)
      path.lineTo(22, 46)
      path.lineTo(64, 64)
    },
    9,
  ),
}

/**
 * Chooses the parts of one eye. Missing parts are not drawn.
 * @param {string} mood - Face mood.
 * @param {'left' | 'right'} side - Eye on the screen.
 * @param {number} open - Eye openness from 0 to 1.
 * @returns {{base: Part, sheen?: Part, shine?: Part, brow?: Part}}
 */
export function eyeParts(mood, side, open) {
  if (mood === 'happy') return { base: smilingEye }
  if (mood === 'sleepy') return { base: closedEye }
  if (mood === 'dizzy') return { base: dizzyEyes[side] }

  const step = quantize(open, EYE_STEPS)
  const brow = mood === 'angry' || mood === 'sad' ? browPart(mood, side) : undefined
  if (step <= 1) return { base: closedEye, brow }
  const scale = step / EYE_STEPS
  const y = (/** @type {number} */ offset) => 48 + offset * scale
  return {
    base: part(`eye:base:${step}`, (path) => ellipse(path, 42, 48, 29, 36 * scale)),
    sheen: part(`eye:sheen:${step}`, (path) => ellipse(path, 42, y(17), 19, 14 * scale)),
    shine: part(`eye:shine:${step}`, (path) => {
      ellipse(path, 32, y(-16), 11, 11 * scale)
      ellipse(path, 54, y(12), 5, 5 * scale)
    }),
    brow,
  }
}

/**
 * @param {string} mood - `angry` or `sad`.
 * @param {'left' | 'right'} side - Eye on the screen.
 * @returns {Part}
 */
function browPart(mood, side) {
  const innerIsRight = side === 'left'
  const inner = mood === 'angry' ? 20 : 5
  const outer = mood === 'angry' ? 5 : 20
  return part(
    `brow:${mood}:${side}`,
    (path) => {
      path.moveTo(12, innerIsRight ? outer : inner)
      path.lineTo(72, innerIsRight ? inner : outer)
    },
    7,
  )
}

const smile = part(
  'mouth:smile',
  (path) => {
    path.moveTo(18, 12)
    path.quadraticCurveTo(36, 30, 54, 12)
  },
  7,
)
const frown = part(
  'mouth:frown',
  (path) => {
    path.moveTo(20, 28)
    path.quadraticCurveTo(36, 12, 52, 28)
  },
  7,
)
const wave = part(
  'mouth:wave',
  (path) => {
    path.moveTo(12, 20)
    path.quadraticCurveTo(20, 8, 28, 20)
    path.quadraticCurveTo(36, 32, 44, 20)
    path.quadraticCurveTo(52, 8, 60, 20)
  },
  7,
)
const snore = part('mouth:snore', (path) => ellipse(path, 36, 20, 8, 9))

/** @type {Record<string, Part>} */
const restingMouths = { sad: frown, angry: frown, dizzy: wave, sleepy: snore }

/**
 * Chooses the mouth parts.
 * @param {string} mood - Face mood.
 * @param {number} open - Mouth openness from 0 to 1.
 * @returns {{base: Part, tongue?: Part}}
 */
export function mouthParts(mood, open) {
  const step = quantize(open, MOUTH_STEPS)
  if (step === 0 && mood !== 'happy') return { base: restingMouths[mood] ?? smile }
  const depth = 14 + 6 * (step === 0 ? 5 : step)
  return {
    base: part(`mouth:open:${depth}`, (path) => {
      path.moveTo(10, 6)
      path.lineTo(62, 6)
      path.bezierCurveTo(60, 6 + depth * 1.3, 12, 6 + depth * 1.3, 10, 6)
      path.closePath()
    }),
    tongue: part(`mouth:tongue:${depth}`, (path) => ellipse(path, 36, 6 + depth * 0.72, 14, depth * 0.2)),
  }
}

/**
 * Turns the host gaze into a small pixel offset. The host's resting gaze is a whole number.
 * @param {number} gaze - Host gaze value.
 */
export function gazeOffset(gaze) {
  const offset = Math.round((gaze - Math.round(gaze)) * 12)
  return Number.isFinite(offset) ? Math.max(-4, Math.min(4, offset)) : 0
}
