// Later levels are bigger and have holes.
export const LEVELS = [
  { columns: 6, rows: 4, holes: 0 },
  { columns: 8, rows: 5, holes: 0 },
  { columns: 10, rows: 6, holes: 2 },
  { columns: 12, rows: 7, holes: 4 },
  { columns: 14, rows: 8, holes: 6 },
]

const STEPS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]

/**
 * A maze with exactly one way between any two cells, from the top left to the bottom right.
 * Holes sit only in dead ends off the way to the goal, so every maze can be finished.
 */
export function createMaze({ columns, rows, holes }, random) {
  const count = columns * rows
  const open = Array.from({ length: count }, () => [false, false, false, false])
  const parent = new Array(count).fill(-1)
  const stack = [0]
  parent[0] = 0
  while (stack.length) {
    const cell = stack[stack.length - 1]
    const x = cell % columns
    const y = Math.floor(cell / columns)
    const next = []
    for (const [side, [dx, dy]] of STEPS.entries()) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= columns || ny >= rows || parent[ny * columns + nx] >= 0) continue
      next.push([side, ny * columns + nx])
    }
    if (!next.length) {
      stack.pop()
      continue
    }
    const [side, other] = next[Math.min(next.length - 1, Math.floor(random() * next.length))]
    open[cell][side] = true
    open[other][(side + 2) % 4] = true
    parent[other] = cell
    stack.push(other)
  }
  const goal = count - 1
  const way = new Set([0])
  for (let cell = goal; cell; cell = parent[cell]) way.add(cell)
  const ends = []
  for (let cell = 0; cell < count; cell += 1) {
    if (!way.has(cell) && open[cell].filter(Boolean).length === 1) ends.push(cell)
  }
  const chosen = []
  while (chosen.length < holes && ends.length) {
    chosen.push(...ends.splice(Math.min(ends.length - 1, Math.floor(random() * ends.length)), 1))
  }
  return { columns, rows, open, goal, holes: chosen }
}

/** Wall rectangles in pixels. Each cell is `size` wide, and walls are `thick`. */
export function wallsOf({ columns, rows, open }, size, thick) {
  const walls = []
  const half = thick / 2
  const across = (x, y) => walls.push({ x: x - half, y: y - half, width: size + thick, height: thick })
  const down = (x, y) => walls.push({ x: x - half, y: y - half, width: thick, height: size + thick })
  for (let cell = 0; cell < columns * rows; cell += 1) {
    const x = (cell % columns) * size
    const y = Math.floor(cell / columns) * size
    if (!open[cell][3]) across(x, y)
    if (!open[cell][2]) down(x, y)
    if (y === (rows - 1) * size) across(x, y + size)
    if (x === (columns - 1) * size) down(x + size, y)
  }
  return walls
}

// Pixels per second squared for each radian of tilt.
const PULL = 900
const DRAG = 2.5
const TOP_SPEED = 220
// Tilt smaller than this is a hand that means to hold still.
const STILL = 0.04

/** Rolls the ball for a moment. Small steps keep it from passing through a wall. */
export function roll(ball, tilt, walls, seconds, radius) {
  const pull = (angle) => (Math.abs(angle) < STILL ? 0 : Math.max(-0.7, Math.min(0.7, angle)) * PULL)
  const steps = Math.max(1, Math.ceil((TOP_SPEED * seconds) / (radius / 2)))
  const dt = seconds / steps
  const limit = (speed) => Math.max(-TOP_SPEED, Math.min(TOP_SPEED, speed))
  for (let step = 0; step < steps; step += 1) {
    ball.vx = limit(ball.vx + (pull(tilt.x) - ball.vx * DRAG) * dt)
    ball.vy = limit(ball.vy + (pull(tilt.y) - ball.vy * DRAG) * dt)
    ball.x += ball.vx * dt
    ball.y += ball.vy * dt
    for (const wall of walls) {
      const nearX = Math.max(wall.x, Math.min(ball.x, wall.x + wall.width))
      const nearY = Math.max(wall.y, Math.min(ball.y, wall.y + wall.height))
      const dx = ball.x - nearX
      const dy = ball.y - nearY
      const distance = Math.sqrt(dx * dx + dy * dy)
      if (distance >= radius || distance === 0) continue
      const nx = dx / distance
      const ny = dy / distance
      ball.x = nearX + nx * radius
      ball.y = nearY + ny * radius
      const into = ball.vx * nx + ball.vy * ny
      if (into < 0) {
        ball.vx -= into * nx
        ball.vy -= into * ny
      }
    }
  }
  return ball
}

/**
 * Turns gravity as the sensor reports it (x to the viewer's left is negative, y up, z out of the screen)
 * into two angles: roll to the right, and pitch toward the bottom edge.
 */
export function anglesOf({ x, y, z }) {
  const length = Math.sqrt(x * x + y * y + z * z)
  if (!length) return undefined
  return { x: Math.asin(Math.max(-1, Math.min(1, -x / length))), y: Math.atan2(y, z) }
}

/** How far the robot has turned from the way it was held at first. */
export function tiltFrom(level, now) {
  const turn = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))
  return { x: turn(now.x - level.x), y: turn(now.y - level.y) }
}
