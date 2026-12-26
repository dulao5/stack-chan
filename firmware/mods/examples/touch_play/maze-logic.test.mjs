import assert from 'node:assert/strict'
import { test } from 'node:test'
import { anglesOf, createMaze, LEVELS, roll, tiltFrom, wallsOf } from './maze-logic.js'

const seeded = (seed) => () => {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}

const reachable = ({ columns, open }, blocked) => {
  const seen = new Set([0])
  for (const cell of seen) {
    for (const [side, step] of [1, columns, -1, -columns].entries()) {
      if (open[cell][side] && !blocked.includes(cell + step)) seen.add(cell + step)
    }
  }
  return seen
}

test('every level can be finished without falling into a hole', () => {
  const random = seeded(11)
  for (let turn = 0; turn < 50; turn += 1) {
    for (const level of LEVELS) {
      const maze = createMaze(level, random)
      assert.equal(reachable(maze, []).size, level.columns * level.rows)
      assert.ok(reachable(maze, maze.holes).has(maze.goal))
      assert.ok(maze.holes.length <= level.holes)
    }
  }
})

test('a rolling ball never passes through a wall', () => {
  const random = seeded(13)
  for (const level of LEVELS) {
    const maze = createMaze(level, random)
    const size = 21
    const radius = 6
    const walls = wallsOf(maze, size, 3)
    const ball = { x: size / 2, y: size / 2, vx: 0, vy: 0 }
    for (let turn = 0; turn < 2000; turn += 1) {
      const before = Math.floor(ball.y / size) * maze.columns + Math.floor(ball.x / size)
      roll(ball, { x: random() * 2 - 1, y: random() * 2 - 1 }, walls, 0.04, radius)
      assert.ok(ball.x > 0 && ball.y > 0 && ball.x < maze.columns * size && ball.y < maze.rows * size)
      const after = Math.floor(ball.y / size) * maze.columns + Math.floor(ball.x / size)
      assert.ok(reachable(maze, []).has(after), `${before} -> ${after}`)
    }
  }
})

test('tilting right or toward the bottom edge rolls that way, however the robot was first held', () => {
  for (const start of [0, Math.PI / 4, Math.PI / 2]) {
    const held = (roll_, pitch) =>
      anglesOf({
        x: -Math.sin(roll_),
        y: Math.cos(roll_) * Math.sin(pitch),
        z: Math.cos(roll_) * Math.cos(pitch),
      })
    const level = held(0, start)
    const right = tiltFrom(level, held(0.3, start))
    const down = tiltFrom(level, held(0, start + 0.3))
    assert.ok(right.x > 0.2 && Math.abs(right.y) < 0.05)
    assert.ok(down.y > 0.2 && Math.abs(down.x) < 0.05)
  }
})
