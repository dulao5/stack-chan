import 'piu/MC'
import Preference from 'preference'
import { createCanvas } from 'touch-play-draw-logic'
import { COLORS, gameApp, INK, PICTURES, paint, WHITE } from 'touch-play-kawaii'
import { addMagic, loadMagic, saveMagic } from 'touch-play-magic-logic'
import { drawPanel, PANEL, WAND } from 'touch-play-magic-panel'
import { createWisher } from 'touch-play-magic-wish'

const CELL = 4
const COLUMNS = 70
const ROWS = 39
const PAPER_WIDTH = COLUMNS * CELL
const PAPER_HEIGHT = ROWS * CELL
const TOOL_HEIGHT = 31
const SWATCH_WIDTH = 40
// One screen update holds only a few hundred rectangles, so a full picture is redrawn a few rows at a time.
const MOST_RUNS = 150
const BAND_ROWS = 2
const TICK_MS = 40
// How long the trash button waits for the second touch.
const SURE_TICKS = 60
// How long the new picture, or the sorry face, stays unless touched.
const PANEL_TICKS = { done: 100, failed: 45 }
// A shorter touch on the wand is a tap: recording goes on until the voice stops or the next tap.
const HOLD_MS = 700

const GROUND = '#ffd9e8'
const CHOSEN = '#6b2d47'
// Seven crayons, and the rainbow after them.
const CRAYONS = ['#ff2d55', '#ff9f1c', '#ffd60a', '#34c759', '#3a86ff', '#9b5de5', '#ff7fb0']
const RAINBOW = CRAYONS.length
// Cell values: blank paper, the crayons, then the colors of the stamp pictures.
const INKS = [WHITE, ...CRAYONS, ...Object.values(COLORS)]
const STAMP_INKS = Object.keys(COLORS)
const stampInk = (letter) => (COLORS[letter] ? 1 + CRAYONS.length + STAMP_INKS.indexOf(letter) : 0)
const TOOLS = ['pen', 'stamp', 'magic', 'eraser', 'trash']
// Pen radius in cells: thin and thick.
const PENS = [1, 2.5]
const ERASER = 3

/** A finger draws on white paper; colors sit below it and tools on its right. */
class DrawBehavior extends Behavior {
  onCreate(_port, data) {
    this.play = data.play
    this.paper = createCanvas(COLUMNS, ROWS)
    this.color = 0
    this.tool = 'pen'
    this.pen = 0
    this.picture = 0
    this.travelled = 0
    this.sure = 0
    this.bands = []
    this.last = undefined
    this.magicPictures = loadMagic(Preference)
    this.pictures = [...PICTURES, ...this.magicPictures]
    this.panel = undefined
    this.wandAt = undefined
    this.port = undefined
    this.wisher = createWisher({
      magic: data.magic,
      onStep: (step) => this.showPanel(step),
      onPicture: (picture) => this.learn(picture),
      onError: (error) => trace(`[touch-play] magic: ${error instanceof Error ? error.message : String(error)}\n`),
    })
    data.scope.own(() => this.wisher.close())
  }
  showPanel(step, picture) {
    this.panel = { step, picture, ticks: 0 }
    if (step === 'failed') this.play('miss')
    this.invalidatePanel(this.port)
    this.showTools(this.port)
  }
  closePanel(port) {
    this.panel = undefined
    this.showTools(port)
    this.show(port, {
      x: PANEL.x / CELL,
      y: PANEL.y / CELL,
      width: PANEL.width / CELL,
      height: PANEL.height / CELL,
    })
  }
  invalidatePanel(port) {
    port.invalidate(PANEL.x, PANEL.y, PANEL.width, PANEL.height)
  }
  /** Puts the wished picture on the stamp button, ready to use. */
  learn(picture) {
    this.magicPictures = addMagic(this.magicPictures, picture)
    saveMagic(Preference, this.magicPictures)
    this.pictures = [...PICTURES, ...this.magicPictures]
    this.picture = this.pictures.length - 1
    this.tool = 'stamp'
    trace('[touch-play] magic picture added\n')
    this.showPanel('done', picture)
    this.play('celebrate')
  }
  onDisplaying(port) {
    this.port = port
    port.interval = TICK_MS
    port.start()
  }
  onTimeChanged(port) {
    if (this.sure && --this.sure === 0) this.showTools(port)
    if (this.panel) {
      this.panel.ticks += 1
      if (this.panel.ticks >= PANEL_TICKS[this.panel.step]) return this.closePanel(port)
      // One update at a time: together with a band, a large area of the paper would be redrawn again and again.
      if (this.panel.ticks % 8 === 0) return this.invalidatePanel(port)
    }
    const row = this.bands.shift()
    if (row !== undefined) port.invalidate(0, row * CELL, PAPER_WIDTH, BAND_ROWS * CELL)
  }
  showTools(port) {
    port.invalidate(PAPER_WIDTH, 0, port.width - PAPER_WIDTH, PAPER_HEIGHT)
  }
  show(port, area) {
    if (!area) return
    if (this.tooBig(area)) this.redrawLater(area)
    else port.invalidate(area.x * CELL, area.y * CELL, area.width * CELL, area.height * CELL)
  }
  tooBig(area) {
    return area.height > BAND_ROWS && this.paper.runs(area).length > MOST_RUNS
  }
  redrawLater({ y, height }) {
    for (let row = y; row < y + height; row += BAND_ROWS) {
      if (!this.bands.includes(row)) this.bands.push(row)
    }
  }
  cellAt(x, y) {
    return {
      x: Math.max(0, Math.min(COLUMNS - 1, Math.floor(x / CELL))),
      y: Math.max(0, Math.min(ROWS - 1, Math.floor(y / CELL))),
    }
  }
  /** The color of the next dot. The rainbow changes as the finger travels. */
  nextInk = () => {
    if (this.tool === 'eraser') return 0
    if (this.color !== RAINBOW) return this.color + 1
    this.travelled += 1
    return 1 + (Math.floor(this.travelled / 3) % CRAYONS.length)
  }
  get radius() {
    return this.tool === 'eraser' ? ERASER : PENS[this.pen]
  }
  onTouchBegan(port, _id, x, y) {
    const left = x - port.x
    const top = y - port.y
    this.last = undefined
    // While a wish is made, a touch only closes what it shows, or gives up waiting.
    const step = this.panel?.step
    if (step === 'done' || step === 'failed') return this.closePanel(port)
    if (step === 'thinking') {
      this.wisher.cancel()
      return this.closePanel(port)
    }
    // Preparing or listening: another tap says that the wish is complete.
    if (step) return this.wisher.release()
    if (top >= PAPER_HEIGHT) return this.chooseColor(port, Math.floor(left / SWATCH_WIDTH))
    if (left >= PAPER_WIDTH) return this.chooseTool(port, TOOLS[Math.floor(top / TOOL_HEIGHT)])
    const cell = this.cellAt(left, top)
    if (this.tool === 'stamp') {
      this.show(port, this.paper.stamp(cell.x, cell.y, this.pictures[this.picture], stampInk))
      this.play('first')
      return
    }
    this.last = cell
    this.show(port, this.paper.dab(cell.x, cell.y, this.radius, this.nextInk()))
  }
  onTouchMoved(port, _id, x, y) {
    if (!this.last) return
    const cell = this.cellAt(x - port.x, y - port.y)
    this.show(port, this.paper.line(this.last, cell, this.radius, this.nextInk))
    this.last = cell
  }
  onTouchEnded() {
    this.last = undefined
    if (this.wandAt !== undefined && Date.now() - this.wandAt >= HOLD_MS) this.wisher.release()
    this.wandAt = undefined
  }
  onTouchCancelled() {
    this.onTouchEnded()
  }
  chooseColor(port, color) {
    if (color < 0 || color > RAINBOW) return
    this.color = color
    if (this.tool !== 'pen') {
      this.tool = 'pen'
      this.showTools(port)
    }
    this.play('first')
    port.invalidate(0, PAPER_HEIGHT, port.width, port.height - PAPER_HEIGHT)
  }
  chooseTool(port, tool) {
    if (!tool) return
    if (tool === 'magic') {
      // No sound here, because the speaker and the microphone cannot work together.
      this.sure = 0
      this.wandAt = Date.now()
      this.wisher.start()
      return
    }
    if (tool === 'trash') {
      if (this.sure) {
        this.sure = 0
        this.paper.clear()
        this.bands = []
        this.play('match')
        port.invalidate(0, 0, PAPER_WIDTH, PAPER_HEIGHT)
      } else {
        this.sure = SURE_TICKS
        this.play('miss')
      }
    } else {
      // Touching the chosen tool again changes its size or picture.
      if (tool === this.tool && tool === 'pen') this.pen = (this.pen + 1) % PENS.length
      if (tool === this.tool && tool === 'stamp') this.picture = (this.picture + 1) % this.pictures.length
      this.tool = tool
      this.sure = 0
      this.play('first')
    }
    this.showTools(port)
  }
  onDraw(port, x = 0, y = 0, width = port.width, height = port.height) {
    port.fillColor(GROUND, x, y, width, height)
    if (x < PAPER_WIDTH && y < PAPER_HEIGHT && !this.hidden(x, y, width, height))
      this.drawPaper(port, x, y, width, height)
    if (x + width > PAPER_WIDTH && y < PAPER_HEIGHT) this.drawTools(port)
    if (y + height > PAPER_HEIGHT) this.drawColors(port)
    if (this.panel && x < PANEL.x + PANEL.width && x + width > PANEL.x && y < PANEL.y + PANEL.height) {
      if (y + height > PANEL.y) drawPanel(port, this.panel)
    }
  }
  /** The paper under the panel need not be drawn, which keeps its animation light. */
  hidden(x, y, width, height) {
    return (
      this.panel &&
      x >= PANEL.x &&
      y >= PANEL.y &&
      x + width <= PANEL.x + PANEL.width &&
      y + height <= PANEL.y + PANEL.height
    )
  }
  drawPaper(port, x, y, width, height) {
    const left = Math.floor(x / CELL)
    const top = Math.floor(y / CELL)
    const area = {
      x: left,
      y: top,
      width: Math.min(COLUMNS, Math.ceil((x + width) / CELL)) - left,
      height: Math.min(ROWS, Math.ceil((y + height) / CELL)) - top,
    }
    port.fillColor(WHITE, left * CELL, top * CELL, area.width * CELL, area.height * CELL)
    if (this.tooBig(area)) return this.redrawLater(area)
    for (const run of this.paper.runs(area))
      port.fillColor(INKS[run.color], run.x * CELL, run.y * CELL, run.width * CELL, CELL)
  }
  drawTools(port) {
    const x = PAPER_WIDTH + 2
    const size = port.width - PAPER_WIDTH - 4
    for (const [index, tool] of TOOLS.entries()) {
      const y = index * TOOL_HEIGHT + 2
      const chosen =
        tool === this.tool || (tool === 'trash' && this.sure) || (tool === 'magic' && this.panel !== undefined)
      port.fillColor(chosen ? CHOSEN : WHITE, x, y, size, TOOL_HEIGHT - 3)
      port.fillColor(tool === 'trash' && this.sure ? '#ff2d55' : WHITE, x + 3, y + 3, size - 6, TOOL_HEIGHT - 9)
      if (tool === 'pen') {
        const dot = this.pen ? 20 : 8
        const crayon = this.color === RAINBOW ? CHOSEN : CRAYONS[this.color]
        port.fillColor(crayon, x + ((size - dot) >> 1), y + ((TOOL_HEIGHT - 3 - dot) >> 1), dot, dot)
      } else if (tool === 'stamp') {
        paint(port, this.pictures[this.picture], x + 6, y + 2, 2)
      } else if (tool === 'magic') {
        paint(port, WAND, x + 6, y + 2, 2)
      } else if (tool === 'eraser') {
        port.fillColor('#ff7fb0', x + 7, y + 6, 22, 10)
        port.fillColor('#3a86ff', x + 7, y + 16, 22, 7)
      } else {
        const color = this.sure ? WHITE : INK
        port.fillColor(color, x + 9, y + 7, 18, 3)
        port.fillColor(color, x + 14, y + 4, 8, 3)
        port.fillColor(color, x + 11, y + 12, 14, 13)
      }
    }
  }
  drawColors(port) {
    const height = port.height - PAPER_HEIGHT
    for (let color = 0; color <= RAINBOW; color += 1) {
      const x = color * SWATCH_WIDTH
      const chosen = color === this.color && this.tool !== 'eraser'
      port.fillColor(chosen ? CHOSEN : GROUND, x + 1, PAPER_HEIGHT + 1, SWATCH_WIDTH - 2, height - 2)
      const inset = chosen ? 5 : 3
      const inner = SWATCH_WIDTH - inset * 2
      if (color === RAINBOW) {
        for (const [index, crayon] of CRAYONS.entries()) {
          const stripe = Math.floor((height - inset * 2) / CRAYONS.length)
          port.fillColor(crayon, x + inset, PAPER_HEIGHT + inset + index * stripe, inner, stripe)
        }
      } else port.fillColor(CRAYONS[color], x + inset, PAPER_HEIGHT + inset, inner, height - inset * 2)
    }
  }
}

/** @param {object} [magic] - Listening and drawing for the wand. Undefined without AI. */
export const createDrawApp = (magic) => gameApp('touch-play.draw', 'おえかき ♪', DrawBehavior, { magic })
