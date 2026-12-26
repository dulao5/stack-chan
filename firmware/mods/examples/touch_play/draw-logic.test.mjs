import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCanvas } from './draw-logic.js'

const everything = { x: 0, y: 0, width: 100, height: 100 }
const painted = (canvas) => canvas.runs(everything).reduce((sum, run) => sum + run.width, 0)

test('a stroke leaves no gaps and reports what changed', () => {
  const canvas = createCanvas(20, 10)
  const area = canvas.line({ x: 2, y: 2 }, { x: 15, y: 6 }, 0, () => 3)
  for (let x = 3; x <= 15; x += 1) {
    assert.ok([...Array(10).keys()].some((y) => canvas.at(x, y) === 3))
  }
  for (const run of canvas.runs(everything)) {
    assert.ok(run.x >= area.x && run.x + run.width <= area.x + area.width)
    assert.ok(run.y >= area.y && run.y < area.y + area.height)
  }
  assert.equal(
    canvas.line({ x: 2, y: 2 }, { x: 15, y: 6 }, 0, () => 3),
    undefined,
  )
})

test('dots and stamps stay on the paper', () => {
  const canvas = createCanvas(8, 6)
  canvas.dab(0, 0, 3, 1)
  canvas.stamp(7, 5, ['aaaa', 'a..a', 'aaaa'], (letter) => (letter === 'a' ? 2 : 0))
  assert.ok(painted(canvas) <= 48)
  assert.equal(canvas.at(0, 0), 1)
  assert.equal(canvas.at(7, 5), 0)
  assert.equal(canvas.at(5, 4), 2)
})

test('runs cover exactly the painted cells of an area, and erasing removes them', () => {
  const canvas = createCanvas(12, 4)
  canvas.line({ x: 0, y: 1 }, { x: 11, y: 1 }, 0, () => 4)
  canvas.dab(0, 1, 0, 4)
  assert.deepEqual(canvas.runs({ x: 2, y: 0, width: 3, height: 4 }), [{ x: 2, y: 1, width: 3, color: 4 }])
  canvas.dab(3, 1, 0, 0)
  assert.equal(painted(canvas), 11)
  canvas.clear()
  assert.equal(painted(canvas), 0)
})
