import 'piu/MC'
import { clearGain } from 'touch-play-loudness'

// The speaker distorts above the "small" setting.
const MAX_VOLUME = 0.3

export const PINK = '#ffd9e8'
export const ROSE = '#ff6fa5'
export const WHITE = '#ffffff'
export const CREAM = '#fff3a8'
export const INK = '#6b2d47'

export const COLORS = {
  r: '#f0325a',
  p: '#ff7fb0',
  y: '#ffb800',
  g: '#3aa856',
  b: '#3a86ff',
  o: '#f58a1f',
  v: '#a259d9',
  k: INK,
  w: WHITE,
}

// 12 x 12 pixel pictures: heart, star, flower, ribbon, strawberry, and cat.
export const PICTURES = [
  [
    '............',
    '.rrr....rrr.',
    'rrwrr..rrrrr',
    'rwrrrrrrrrrr',
    'rrrrrrrrrrrr',
    'rrrrrrrrrrrr',
    '.rrrrrrrrrr.',
    '..rrrrrrrr..',
    '...rrrrrr...',
    '....rrrr....',
    '.....rr.....',
    '............',
  ],
  [
    '.....yy.....',
    '.....yy.....',
    '....yyyy....',
    'yyyyyyyyyyyy',
    '.yyyyyyyyyy.',
    '..yykyykyy..',
    '...yyyyyy...',
    '...yyyyyy...',
    '..yyyyyyyy..',
    '..yyy..yyy..',
    '.yy......yy.',
    '............',
  ],
  [
    '....vvvv....',
    '....vvvv....',
    '.vv.vvvv.vv.',
    'vvvv.vv.vvvv',
    'vvvvyyyyvvvv',
    '.vvyyyyyyvv.',
    '.vvyyyyyyvv.',
    'vvvvyyyyvvvv',
    'vvvv.vv.vvvv',
    '.vv.vvvv.vv.',
    '....vvvv....',
    '....vvvv....',
  ],
  [
    '............',
    'pp........pp',
    'pppp....pppp',
    'ppwpp..ppppp',
    'pppppppppppp',
    'pppppkkppppp',
    'pppp.kk.pppp',
    'pp..pppp..pp',
    '...pp..pp...',
    '..pp....pp..',
    '..p......p..',
    '............',
  ],
  [
    '.....gg.....',
    '..gggggggg..',
    '...gggggg...',
    '.rrrggggrrr.',
    'rrrrrrrrrrrr',
    'rrwrrrwrrrwr',
    'rrrrrrrrrrrr',
    '.rrrwrrrwrr.',
    '.rrrrrrrrrr.',
    '..rrwrrwrr..',
    '...rrrrrr...',
    '.....rr.....',
  ],
  [
    '.o........o.',
    '.oo......oo.',
    '.opo....opo.',
    '.oooooooooo.',
    'oooooooooooo',
    'ookkooookkoo',
    'ookkooookkoo',
    'oooooppooooo',
    'oppokkkkoppo',
    'ooooookooooo',
    '.oooooooooo.',
    '...oooooo...',
  ],
]

// Closed happy eyes, a blush, and an open smile.
const EYE = ['...kkkk...', '..kk..kk..', '.kk....kk.', 'kk......kk']
const CHEEK = ['.pppp.', 'pppppp', 'pppppp', '.pppp.']
const MOUTH = ['kkkkkkkkkk', 'krrrrrrrrk', '.krrrrrrk.', '..kppppk..', '...kkkk...']

/** Fills horizontal runs of one color, which draws much faster than single pixels. */
export function paint(port, rows, x, y, scale) {
  for (let row = 0; row < rows.length; row += 1) {
    const line = rows[row]
    for (let start = 0, end = 1; end <= line.length; end += 1) {
      if (line[end] === line[start]) continue
      const color = COLORS[line[start]]
      if (color) port.fillColor(color, x + start * scale, y + row * scale, (end - start) * scale, scale)
      start = end
    }
  }
}

/** The happy face that ends every game. */
export function drawCelebration(port, ticks, bigStyle, smallStyle) {
  const middle = port.width >> 1
  const bounce = Math.floor(ticks / 5) % 2 ? 4 : 0
  port.drawString('やったね！', bigStyle, INK, 0, 6, port.width, 30)
  paint(port, EYE, middle - 76, 56 - bounce, 5)
  paint(port, EYE, middle + 26, 56 - bounce, 5)
  paint(port, CHEEK, middle - 100, 92 - bounce, 5)
  paint(port, CHEEK, middle + 70, 92 - bounce, 5)
  paint(port, MOUTH, middle - 30, 96 - bounce, 6)
  for (const [picture, x, y] of [
    [0, 12, 12],
    [1, 260, 12],
    [2, 8, 140],
    [3, 264, 140],
  ]) {
    paint(port, PICTURES[picture], x, y + (picture % 2 ? bounce : 4 - bounce), 4)
  }
  port.drawString('タッチして もういちど', smallStyle, INK, 0, port.height - 24, port.width, 18)
}

const TUNES = {
  first: [[1047, 60]],
  match: [
    [1047, 90],
    [1568, 140],
  ],
  miss: [
    [1047, 60],
    [784, 110],
  ],
  won: [
    [1047, 90],
    [1568, 140],
  ],
  celebrate: [
    [784, 110],
    [1047, 110],
    [1319, 110],
    [1568, 280],
  ],
}

/**
 * Makes the function a game uses to play its tunes.
 * @param {any} context - Context of the mini-app, if the host gives one.
 * @param {{own(cleanup: () => void): void}} scope - Stops the sound when the game closes.
 */
export function createTunes(context, scope) {
  let closed = false
  let latest = 0
  scope.own(() => {
    closed = true
  })
  /** A newer sound replaces the rest of an older one. */
  const play = async (name) => {
    const turn = ++latest
    const audio = context?.audio
    if (!audio) return
    for (const [hz, milliseconds] of TUNES[name]) {
      if (closed || turn !== latest) return
      await audio.tone(hz, milliseconds, clearGain(Math.min(audio.volume ?? MAX_VOLUME, MAX_VOLUME)))
    }
  }
  return play
}

/**
 * @param {string} id - Unique id of the game.
 * @param {string} title - Name in the app list.
 * @param {Function} Behavior - Draws the game on a port that fills the screen.
 * @param {object} [extra] - More data for the Behavior.
 */
export function gameApp(id, title, Behavior, extra) {
  return Object.freeze({
    id,
    title,
    icon: 'play',
    create({ context, scope }) {
      const play = createTunes(context, scope)
      return new Container(null, {
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        contents: [
          new Port({ ...extra, play, scope }, { left: 0, right: 0, top: 0, bottom: 0, active: true, Behavior }),
        ],
      })
    },
  })
}
