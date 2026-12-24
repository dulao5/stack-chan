import assert from 'node:assert/strict'
import test from 'node:test'
import { EYE_SIZE, eyeParts, gazeOffset, MOUTH_SIZE, mouthParts } from './jelly-geometry.js'

const MOODS = ['neutral', 'happy', 'sad', 'angry', 'sleepy', 'dizzy']
const LEVELS = Array.from({ length: 101 }, (_, index) => index / 100)

function bounds(part) {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  const add = (x, y) => {
    assert.ok(Number.isFinite(x) && Number.isFinite(y), `${part.key} has a finite point`)
    box.left = Math.min(box.left, x)
    box.top = Math.min(box.top, y)
    box.right = Math.max(box.right, x)
    box.bottom = Math.max(box.bottom, y)
  }
  const curve = (points) => {
    let count = points.length
    // Sample the curve with De Casteljau's algorithm.
    for (let t = 0; t <= 1; t += 0.05) {
      const work = points.map((point) => [...point])
      for (count = points.length; count > 1; count -= 1) {
        for (let i = 0; i < count - 1; i += 1) {
          work[i][0] += (work[i + 1][0] - work[i][0]) * t
          work[i][1] += (work[i + 1][1] - work[i][1]) * t
        }
      }
      add(...work[0])
    }
  }
  let last = [0, 0]
  const go = (x, y) => {
    add(x, y)
    last = [x, y]
  }
  part.draw({
    moveTo: go,
    lineTo: go,
    closePath() {},
    ellipse(x, y, rx, ry) {
      add(x - rx, y - ry)
      add(x + rx, y + ry)
    },
    quadraticCurveTo(cx, cy, x, y) {
      curve([last, [cx, cy], [x, y]])
      last = [x, y]
    },
    bezierCurveTo(ax, ay, bx, by, x, y) {
      curve([last, [ax, ay], [bx, by], [x, y]])
      last = [x, y]
    },
  })
  return box
}

function assertFits(part, size) {
  const box = bounds(part)
  const half = part.weight / 2
  assert.ok(box.left - half >= 0 && box.top - half >= 0, `${part.key} fits top left`)
  assert.ok(box.right + half <= size.width && box.bottom + half <= size.height, `${part.key} fits bottom right`)
}

test('every part stays inside its shape and the outline cache stays small', () => {
  const keys = new Set()
  for (const mood of MOODS) {
    for (const open of LEVELS) {
      for (const side of ['left', 'right']) {
        for (const part of Object.values(eyeParts(mood, side, open)).filter(Boolean)) {
          assertFits(part, EYE_SIZE)
          keys.add(part.key)
        }
      }
      for (const part of Object.values(mouthParts(mood, open)).filter(Boolean)) {
        assertFits(part, MOUTH_SIZE)
        keys.add(part.key)
      }
    }
  }
  assert.ok(keys.size < 64, `${keys.size} outlines`)
})

test('a closed eye has no floating highlights', () => {
  const closed = eyeParts('neutral', 'left', 0)
  assert.equal(closed.sheen, undefined)
  assert.equal(closed.shine, undefined)
  assert.ok(eyeParts('neutral', 'left', 1).shine)
})

test('opening the mouth replaces the resting mouth in every mood', () => {
  for (const mood of MOODS) {
    assert.ok(mouthParts(mood, 1).tongue)
    assert.notEqual(mouthParts(mood, 0.3).base.key, mouthParts(mood, 1).base.key)
  }
})

test('gaze offsets are centered for both host resting values and stay small', () => {
  assert.equal(Math.abs(gazeOffset(0)), 0)
  assert.equal(Math.abs(gazeOffset(1)), 0)
  for (const gaze of [-3.4, 0.2, 0.9, 1.3, Number.NaN]) assert.ok(Math.abs(gazeOffset(gaze)) <= 4)
})
