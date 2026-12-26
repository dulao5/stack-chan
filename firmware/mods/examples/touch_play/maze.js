import 'piu/MC'
import { drawCelebration, gameApp, INK, PICTURES, paint, WHITE } from 'touch-play-kawaii'
import { anglesOf, createMaze, LEVELS, roll, tiltFrom, wallsOf } from 'touch-play-maze-logic'
import { readTilt } from 'touch-play-tilt'

const TICK_MS = 40
// Big mazes draw more slowly, so the ball moves by the time that passed, up to this much at once.
const LONGEST_STEP_MS = 120
const HEADER = 20
const WALL = 3
// Samples averaged to learn how the robot is being held.
const LEVEL_SAMPLES = 8
const GOAL_TICKS = 30
const CELEBRATE_TICKS = 30

const MINT = '#d8fff2'
const PURPLE = '#8a4fff'
const HOLE = '#2b1b4a'

/** Horizontal runs that make a filled circle. */
function disc(port, color, x, y, radius) {
  for (let row = -radius; row < radius; row += 1) {
    const half = Math.round(Math.sqrt(radius * radius - (row + 0.5) * (row + 0.5)))
    port.fillColor(color, x - half, y + row, half * 2, 1)
  }
}

class MazeBehavior extends Behavior {
  onCreate(_port, data) {
    this.play = data.play
    this.bigStyle = new Style({ font: 'k8x12cute-24', horizontal: 'center', vertical: 'middle' })
    this.smallStyle = new Style({ font: 'k8x12-12', horizontal: 'center', vertical: 'middle' })
    this.level = 0
    this.celebrating = false
    this.ticks = 0
    this.relevel()
  }
  /** The way the robot is held now counts as flat from here on. */
  relevel() {
    this.samples = []
    this.flat = undefined
  }
  build(port) {
    this.maze = createMaze(LEVELS[this.level], Math.random)
    const { columns, rows } = this.maze
    this.size = Math.floor(Math.min((port.width - 8) / columns, (port.height - HEADER - 4) / rows))
    this.left = (port.width - columns * this.size) >> 1
    this.top = HEADER + ((port.height - HEADER - rows * this.size) >> 1)
    this.walls = wallsOf(this.maze, this.size, WALL)
    this.radius = Math.max(5, Math.round(this.size * 0.27))
    this.reached = false
    this.moved = Date.now()
    this.back()
  }
  back() {
    this.ball = { x: this.size / 2, y: this.size / 2, vx: 0, vy: 0 }
  }
  cellCenter(cell) {
    return {
      x: this.left + (cell % this.maze.columns) * this.size + (this.size >> 1),
      y: this.top + Math.floor(cell / this.maze.columns) * this.size + (this.size >> 1),
    }
  }
  onDisplaying(port) {
    this.build(port)
    port.interval = TICK_MS
    port.start()
  }
  onTouchBegan(port) {
    if (!this.celebrating) return this.relevel()
    if (this.ticks < CELEBRATE_TICKS) return
    this.celebrating = false
    this.level = 0
    this.build(port)
    this.relevel()
    port.invalidate()
  }
  onTimeChanged(port) {
    this.ticks += 1
    const now = Date.now()
    const seconds = Math.min(LONGEST_STEP_MS, now - this.moved) / 1000
    this.moved = now
    if (this.celebrating) {
      if (this.ticks % 12 === 0) port.invalidate()
      return
    }
    if (this.reached) {
      if (this.ticks < GOAL_TICKS) return
      if (this.level === LEVELS.length - 1) {
        this.celebrating = true
        this.ticks = 0
        this.play('celebrate')
      } else {
        this.level += 1
        this.build(port)
      }
      port.invalidate()
      return
    }
    const gravity = readTilt()
    const angles = gravity && anglesOf(gravity)
    if (!angles) return
    if (!this.flat) {
      this.samples.push(angles)
      if (this.samples.length === LEVEL_SAMPLES) {
        const mean = (key) => this.samples.reduce((sum, sample) => sum + sample[key], 0) / LEVEL_SAMPLES
        this.flat = { x: mean('x'), y: mean('y') }
      }
      return
    }
    const before = { x: Math.round(this.ball.x), y: Math.round(this.ball.y) }
    roll(this.ball, tiltFrom(this.flat, angles), this.walls, seconds, this.radius)
    this.check(port)
    const x = Math.round(this.ball.x)
    const y = Math.round(this.ball.y)
    if (x === before.x && y === before.y) return
    const span = this.radius * 2 + 2
    for (const spot of [before, { x, y }]) {
      port.invalidate(this.left + spot.x - this.radius - 1, this.top + spot.y - this.radius - 1, span, span)
    }
  }
  /** Falls into a hole, or reaches the strawberry. */
  check(port) {
    const near = (cell) => {
      const center = this.cellCenter(cell)
      const dx = center.x - this.left - this.ball.x
      const dy = center.y - this.top - this.ball.y
      return dx * dx + dy * dy < (this.size * 0.3) ** 2
    }
    if (near(this.maze.goal)) {
      this.reached = true
      this.ticks = 0
      this.play('match')
      port.invalidate()
    } else if (this.maze.holes.some(near)) {
      this.back()
      this.play('miss')
      port.invalidate()
    }
  }
  onDraw(port) {
    port.fillColor(MINT, 0, 0, port.width, port.height)
    if (this.celebrating) {
      drawCelebration(port, this.ticks >> 1, this.bigStyle, this.smallStyle)
      return
    }
    if (!this.maze) return
    const message = readTilt()
      ? this.reached
        ? 'ゴール！'
        : `レベル ${this.level + 1}/${LEVELS.length}　かたむけてね（タッチで まっすぐ）`
      : 'かたむきセンサーが つかえないよ'
    port.drawString(message, this.smallStyle, INK, 0, 2, port.width, HEADER - 4)
    for (const cell of this.maze.holes) {
      const { x, y } = this.cellCenter(cell)
      disc(port, HOLE, x, y, this.radius + 1)
    }
    const goal = this.cellCenter(this.maze.goal)
    paint(port, PICTURES[4], goal.x - 6, goal.y - 6, 1)
    for (const wall of this.walls) {
      port.fillColor(PURPLE, this.left + Math.floor(wall.x), this.top + Math.floor(wall.y), wall.width, wall.height)
    }
    const x = this.left + Math.round(this.ball.x)
    const y = this.top + Math.round(this.ball.y)
    disc(port, '#ff2d77', x, y, this.radius)
    port.fillColor(WHITE, x - (this.radius >> 1), y - (this.radius >> 1), 3, 3)
  }
}

export const mazeApp = gameApp('touch-play.maze', 'めいろ ころころ ◎', MazeBehavior)
