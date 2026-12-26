import 'piu/MC'
import { CREAM, drawCelebration, gameApp, PICTURES, PINK, paint, ROSE, WHITE } from 'touch-play-kawaii'
import { createMemory } from 'touch-play-memory-logic'

const COLUMNS = 4
const ROWS = 3
const CARD_WIDTH = 72
const CARD_HEIGHT = 58
const GAP = 5
const TICK_MS = 100
const MISS_TICKS = 11
// Ignores taps for a moment, so the last card does not restart the game.
const CELEBRATE_TICKS = 12

function cardOrigin(port, index) {
  const left = (port.width - COLUMNS * CARD_WIDTH - (COLUMNS - 1) * GAP) >> 1
  const top = (port.height - ROWS * CARD_HEIGHT - (ROWS - 1) * GAP) >> 1
  return {
    x: left + (index % COLUMNS) * (CARD_WIDTH + GAP),
    y: top + Math.floor(index / COLUMNS) * (CARD_HEIGHT + GAP),
  }
}

/** Every point belongs to a card, so a small finger cannot miss. */
function cardAt(port, x, y) {
  const column = Math.max(0, Math.min(COLUMNS - 1, Math.floor((x * COLUMNS) / port.width)))
  const row = Math.max(0, Math.min(ROWS - 1, Math.floor((y * ROWS) / port.height)))
  return row * COLUMNS + column
}

class MemoryBehavior extends Behavior {
  onCreate(_port, data) {
    this.play = data.play
    this.bigStyle = new Style({ font: 'k8x12cute-24', horizontal: 'center', vertical: 'middle' })
    this.smallStyle = new Style({ font: 'k8x12-12', horizontal: 'center', vertical: 'middle' })
    this.#restart()
  }
  #restart() {
    this.game = createMemory((COLUMNS * ROWS) / 2, Math.random)
    this.wait = 0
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
      this.#restart()
    } else {
      const result = this.game.flip(cardAt(port, x - port.x, y - port.y))
      if (!result) return
      this.wait = result === 'miss' || result === 'won' ? MISS_TICKS : 0
      this.play(result)
    }
    port.invalidate()
  }
  onTimeChanged(port) {
    if (this.celebrating) {
      this.ticks += 1
      if (this.ticks % 5 === 0) port.invalidate()
      return
    }
    if (!this.wait || --this.wait) return
    if (this.game.won) {
      this.celebrating = true
      this.play('celebrate')
    } else if (!this.game.hide()) return
    port.invalidate()
  }
  onDraw(port) {
    port.fillColor(PINK, 0, 0, port.width, port.height)
    if (this.celebrating) drawCelebration(port, this.ticks, this.bigStyle, this.smallStyle)
    else for (const [index, card] of this.game.cards.entries()) this.#drawCard(port, card, index)
  }
  #drawCard(port, card, index) {
    const { x, y } = cardOrigin(port, index)
    port.fillColor(card.found ? '#ffc400' : ROSE, x, y, CARD_WIDTH, CARD_HEIGHT)
    if (card.open) {
      port.fillColor(card.found ? CREAM : WHITE, x + 3, y + 3, CARD_WIDTH - 6, CARD_HEIGHT - 6)
      paint(port, PICTURES[card.picture], x + 12, y + 5, 4)
    } else {
      port.fillColor(WHITE, x + 3, y + 3, CARD_WIDTH - 6, CARD_HEIGHT - 6)
      port.fillColor('#ff9cc2', x + 5, y + 5, CARD_WIDTH - 10, CARD_HEIGHT - 10)
      // The white dot of the heart picture becomes its shine here.
      paint(port, PICTURES[0], x + 24, y + 17, 2)
    }
  }
}

export const memoryApp = gameApp('touch-play.memory', 'えあわせ ♡', MemoryBehavior)
