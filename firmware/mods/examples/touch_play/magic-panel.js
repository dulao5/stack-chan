// What covers the middle of the paper while a magic wish is made.
import { INK, paint, ROSE, WHITE } from 'touch-play-kawaii'

export const PANEL = { x: 80, y: 20, width: 120, height: 116 }

// 12 x 12 pixel pictures for the steps, and the wand on the button.
const MICROPHONE = [
  '....xxxx....',
  '...xxxxxx...',
  '...xxxxxx...',
  '...xxxxxx...',
  '.k.xxxxxx.k.',
  '.k.xxxxxx.k.',
  '.k..xxxx..k.',
  '..k......k..',
  '...kkkkkk...',
  '.....kk.....',
  '.....kk.....',
  '...kkkkkk...',
]
const microphone = (letter) => MICROPHONE.map((row) => row.replaceAll('x', letter))
const WAITING = microphone('w').map((row) => row.replaceAll('w', 'p'))
const LISTENING = microphone('r')
const QUESTION = [
  '...vvvvvv...',
  '..vvvvvvvv..',
  '.vvv....vvv.',
  '.vvv....vvv.',
  '........vvv.',
  '.......vvv..',
  '.....vvvv...',
  '.....vvv....',
  '.....vvv....',
  '............',
  '.....vvv....',
  '.....vvv....',
]
const SORRY = [
  '....yyyy....',
  '..yyyyyyyy..',
  '.yyyyyyyyyy.',
  '.yykkyykkyy.',
  'yyykkyykkyyy',
  'yyyyyyyyyyyy',
  'yybyyyyyyyyy',
  'yybyykkkkyyy',
  '.yyykyyyyky.',
  '.yyyyyyyyyy.',
  '..yyyyyyyy..',
  '....yyyy....',
]
export const WAND = [
  '........y...',
  '.......yyy..',
  '.....yyyyyyy',
  '......yyyyy.',
  '......yy.yy.',
  '.....kk.....',
  '....kk...p..',
  '...kk.......',
  '..kk........',
  '.kk...v.....',
  'kk..........',
  '............',
]

/**
 * @param {any} port - Screen.
 * @param {{step: string, ticks: number, picture?: string[]}} panel - What happens now.
 */
export function drawPanel(port, { step, ticks, picture }) {
  const { x, y, width, height } = PANEL
  port.fillColor(ROSE, x, y, width, height)
  port.fillColor(WHITE, x + 4, y + 4, width - 8, height - 8)
  const bounce = Math.floor(ticks / 8) % 2 ? 4 : 0
  if (step === 'done') {
    paint(port, picture, x + 12, y + 10, 8)
    // Twinkles around the new picture.
    for (const [left, top] of [
      [8, 8],
      [104, 12],
      [10, 100],
      [102, 96],
    ]) {
      port.fillColor(bounce ? '#ffb800' : INK, x + left, y + top, 6, 6)
    }
    return
  }
  const icon = step === 'thinking' ? QUESTION : step === 'failed' ? SORRY : step === 'listening' ? LISTENING : WAITING
  paint(port, icon, x + 24, y + 20 + (step === 'thinking' ? bounce : 0), 6)
  if (step === 'listening' && !bounce) port.fillColor('#f0325a', x + 10, y + 10, 10, 10)
}
