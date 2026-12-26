import 'piu/MC'
import { drawCelebration, gameApp, INK, PICTURES, paint, WHITE } from 'touch-play-kawaii'
import { countQuestion, createQuiz, oddQuestion } from 'touch-play-quiz-logic'

const ROUNDS = 5
const TICK_MS = 100
// How long the big circle of a right answer stays.
const RIGHT_TICKS = 9
const CELEBRATE_TICKS = 12
const HEADER = 34
const GAP = 6
const GRAY = '#c9c9d2'
// Bright colors for the tiles and number buttons.
const CANDY = ['#ff5c8a', '#ff9f1c', '#2ec4b6', '#3a86ff', '#9b5de5', '#70c835']

// 5 x 7 pixel digits from 1 to 5.
const DIGITS = [
  ['..w..', '.ww..', '..w..', '..w..', '..w..', '..w..', '.www.'],
  ['.www.', 'w...w', '....w', '...w.', '..w..', '.w...', 'wwwww'],
  ['wwww.', '....w', '....w', '.www.', '....w', '....w', 'wwww.'],
  ['...w.', '..ww.', '.w.w.', 'w..w.', 'wwwww', '...w.', '...w.'],
  ['wwwww', 'w....', 'wwww.', '....w', '....w', 'w...w', '.www.'],
]

const MINI_STAR = ['...oo...', '...oo...', 'oooooooo', '.oooooo.', '..oooo..', '.oooooo.', '.oo..oo.', 'oo....oo']

/** Questions on top, big things to touch below, one star for each right answer. */
class QuizBehavior extends Behavior {
  onCreate(_port, data) {
    this.play = data.play
    this.bigStyle = new Style({ font: 'k8x12cute-24', horizontal: 'center', vertical: 'middle' })
    this.smallStyle = new Style({ font: 'k8x12-12', horizontal: 'center', vertical: 'middle' })
    this.restart()
  }
  restart() {
    this.quiz = createQuiz(ROUNDS, this.ask, Math.random)
    this.ticks = 0
    this.celebrating = false
  }
  onDisplaying(port) {
    port.interval = TICK_MS
    port.start()
  }
  onTouchBegan(port, _id, x, y) {
    if (this.celebrating) {
      if (this.ticks < CELEBRATE_TICKS) return
      this.restart()
    } else {
      const choice = this.choiceAt(port, x - port.x, y - port.y)
      const result = choice === undefined ? undefined : this.quiz.choose(choice)
      if (!result) return
      this.ticks = 0
      this.play(result === 'wrong' ? 'miss' : 'match')
    }
    port.invalidate()
  }
  onTimeChanged(port) {
    this.ticks += 1
    if (this.celebrating) {
      if (this.ticks % 5 === 0) port.invalidate()
      return
    }
    if (!this.quiz.solved || this.ticks < RIGHT_TICKS) return
    if (this.quiz.won) {
      this.celebrating = true
      this.ticks = 0
      this.play('celebrate')
    } else this.quiz.next()
    port.invalidate()
  }
  onDraw(port) {
    port.fillColor(this.background, 0, 0, port.width, port.height)
    if (this.celebrating) {
      drawCelebration(port, this.ticks, this.bigStyle, this.smallStyle)
      return
    }
    port.drawString(this.title, this.bigStyle, INK, 0, 4, 220, HEADER - 6)
    for (let star = 0; star < ROUNDS; star += 1) this.drawStar(port, star)
    this.drawQuestion(port)
    if (this.quiz.solved) this.drawCircle(port)
  }
  /** The stars won so far; white dots wait for the rest. */
  drawStar(port, star) {
    const x = port.width - (ROUNDS - star) * 18 - 2
    if (star < this.quiz.stars) paint(port, MINI_STAR, x, 9, 2)
    else port.fillColor(WHITE, x + 4, 13, 8, 8)
  }
  /** A big red ring, the Japanese sign for "correct". */
  drawCircle(port) {
    const middle = port.width >> 1
    const center = (port.height + HEADER) >> 1
    for (let row = -64; row <= 64; row += 4) {
      const outer = Math.round(Math.sqrt(64 * 64 - row * row))
      const inner = Math.abs(row) < 48 ? Math.round(Math.sqrt(48 * 48 - row * row)) : 0
      if (inner) {
        port.fillColor('#ff2d55', middle - outer, center + row, outer - inner, 4)
        port.fillColor('#ff2d55', middle + inner, center + row, outer - inner, 4)
      } else port.fillColor('#ff2d55', middle - outer, center + row, outer * 2, 4)
    }
  }
}

const COUNT_BUTTONS_TOP = 108

class CountBehavior extends QuizBehavior {
  get title() {
    return 'いくつかな？'
  }
  get background() {
    return '#ffe45c'
  }
  get ask() {
    return countQuestion
  }
  choiceAt(port, x, y) {
    // The whole lower part answers, so a small finger cannot miss.
    if (y < COUNT_BUTTONS_TOP - 8) return undefined
    return Math.max(0, Math.min(2, Math.floor((x * 3) / port.width)))
  }
  drawQuestion(port) {
    const { picture, amount, choices } = this.quiz.question
    port.fillColor(WHITE, 6, HEADER + 2, port.width - 12, 66)
    const left = (port.width - amount * 60) >> 1
    for (let index = 0; index < amount; index += 1) paint(port, PICTURES[picture], left + index * 60 + 6, 45, 4)
    const width = Math.floor((port.width - GAP * 4) / 3)
    const height = port.height - COUNT_BUTTONS_TOP - GAP
    for (const [index, number] of choices.entries()) {
      const x = GAP + index * (width + GAP)
      port.fillColor(this.quiz.isWrong(index) ? GRAY : CANDY[index * 2 + 1], x, COUNT_BUTTONS_TOP, width, height)
      paint(port, DIGITS[number - 1], x + ((width - 40) >> 1), COUNT_BUTTONS_TOP + ((height - 56) >> 1), 8)
    }
  }
}

class OddBehavior extends QuizBehavior {
  get title() {
    return 'ちがうのはどれ？'
  }
  get background() {
    return '#7fdcff'
  }
  get ask() {
    return oddQuestion
  }
  choiceAt(port, x, y) {
    if (y < HEADER) return undefined
    const column = Math.max(0, Math.min(2, Math.floor((x * 3) / port.width)))
    const row = y < (port.height + HEADER) >> 1 ? 0 : 1
    return row * 3 + column
  }
  drawQuestion(port) {
    const width = Math.floor((port.width - GAP * 4) / 3)
    const height = Math.floor((port.height - HEADER - GAP * 2) / 2)
    for (const [index, picture] of this.quiz.question.pictures.entries()) {
      const x = GAP + (index % 3) * (width + GAP)
      const y = HEADER + Math.floor(index / 3) * (height + GAP)
      port.fillColor(this.quiz.isWrong(index) ? GRAY : CANDY[index], x, y, width, height)
      port.fillColor(WHITE, x + 5, y + 5, width - 10, height - 10)
      paint(port, PICTURES[picture], x + ((width - 60) >> 1), y + ((height - 60) >> 1), 5)
    }
  }
}

export const countApp = gameApp('touch-play.count', 'かぞえよう ♪', CountBehavior)
export const oddApp = gameApp('touch-play.odd', 'なかまはずれ ☆', OddBehavior)
