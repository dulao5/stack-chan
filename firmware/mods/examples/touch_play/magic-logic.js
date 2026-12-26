// The request that turns a child's words into a stamp picture, and the check of what comes back.

const SIZE = 12
const BLANK = '.'
// Fewer painted cells than this is not a picture anyone can recognize.
const FEWEST_CELLS = 12

export const PICTURE_INSTRUCTIONS = `You are a pixel artist. You design one stamp for the drawing game of a little Japanese girl.
She says what she wants, and you answer with the stamp.

How the stamp is shown:
- A grid of 12 columns and 12 rows. Every cell is one solid square of one color. There are no gradients, outlines or smoothing added for you.
- It is stamped on WHITE paper on a very small screen, about 1 cm wide. She must recognize it at a glance.

Answer format: "rows" holds exactly 12 strings, top row first, and every string holds exactly 12 characters.
The only characters allowed:
. empty (shows the white paper)
r red, o orange, y yellow, g green, b blue, v purple, p pink, k dark brown, w white

How to draw well:
- One subject, seen from the front or the side, whichever silhouette is easier to recognize. No background, scenery or letters.
- Use 10 to 12 cells of the width and height, centered. Symmetric subjects are exactly mirrored left to right.
- First decide the silhouette, then fill it with large areas of 1 to 4 colors, then add at most a few details.
- Show what makes the subject that subject, larger than life: a rabbit's long ears, a cat's pointed ears, a fish's tail.
- Faces are cute: eyes of 1 or 2 dark brown cells set wide apart, a tiny mouth, pink cheeks if there is room.
- White cells vanish on white paper. A white subject (snowman, rabbit, panda, cloud) must have a complete outline in dark brown or another color, with w inside.
- Stripes and patterns are at least 2 cells thick where possible. "虹色" means bands of r, o, y, g, b, v across the whole shape, keeping the shape's own silhouette.
- Follow the color she names. Otherwise use the color a small child expects.
- Only friendly things. For something scary or unsuitable, or when nothing to draw was named, draw a smiling heart.
Before answering, picture the grid and check that the silhouette reads as the subject.

Examples of good stamps.
ほし
.....yy.....
.....yy.....
....yyyy....
yyyyyyyyyyyy
.yyyyyyyyyy.
..yykyykyy..
...yyyyyy...
...yyyyyy...
..yyyyyyyy..
..yyy..yyy..
.yy......yy.
............
むらさきのおはな
....vvvv....
....vvvv....
.vv.vvvv.vv.
vvvv.vv.vvvv
vvvvyyyyvvvv
.vvyyyyyyvv.
.vvyyyyyyvv.
vvvvyyyyvvvv
vvvv.vv.vvvv
.vv.vvvv.vv.
....vvvv....
....vvvv....
ピンクのりぼん
............
pp........pp
pppp....pppp
ppwpp..ppppp
pppppppppppp
pppppkkppppp
pppp.kk.pppp
pp..pppp..pp
...pp..pp...
..pp....pp..
..p......p..
............`

export const PICTURE_FORMAT = {
  type: 'json_schema',
  name: 'stamp',
  strict: true,
  schema: {
    type: 'object',
    properties: { rows: { type: 'array', items: { type: 'string' } } },
    required: ['rows'],
    additionalProperties: false,
  },
}

/**
 * Accepts rows that are slightly too short or long, which models produce now and then.
 * @param {string} text - Answer of the model.
 * @returns {string[] | undefined} Twelve rows of twelve cells, or undefined when there is no usable picture.
 */
export function readPicture(text) {
  let rows
  try {
    rows = JSON.parse(text)?.rows
  } catch {
    return undefined
  }
  if (!Array.isArray(rows) || rows.length !== SIZE || !rows.every((row) => typeof row === 'string')) return undefined
  const picture = rows.map((row) =>
    row
      .slice(0, SIZE)
      .padEnd(SIZE, BLANK)
      .replace(/[^roygbvpkw]/g, BLANK),
  )
  const painted = picture.join('').split(BLANK).join('').length
  return painted < FEWEST_CELLS ? undefined : picture
}

// The newest magic pictures stay for stamping, also after the robot is turned off.
export const MOST_MAGIC = 6
const DOMAIN = 'touchplay'

export const addMagic = (pictures, picture) => [...pictures, picture].slice(-MOST_MAGIC)

/**
 * @param {{get(domain: string, key: string): unknown}} preference - Permanent storage.
 * @returns {string[][]} Saved pictures, oldest first.
 */
export function loadMagic(preference) {
  const pictures = []
  for (let index = 0; index < MOST_MAGIC; index += 1) {
    const saved = preference.get(DOMAIN, `magic${index}`)
    if (typeof saved !== 'string') continue
    const picture = readPicture(JSON.stringify({ rows: saved.split('/') }))
    if (picture) pictures.push(picture)
  }
  return pictures
}

/**
 * @param {{set(domain: string, key: string, value: string): void}} preference - Permanent storage.
 * @param {string[][]} pictures - Pictures to keep, oldest first.
 */
export function saveMagic(preference, pictures) {
  for (const [index, picture] of pictures.entries()) preference.set(DOMAIN, `magic${index}`, picture.join('/'))
}

// Recording is 16 kHz mono 16-bit PCM.
const BYTES_PER_SECOND = 32000
// Louder than the room and a finger on the screen, far quieter than a voice close to the robot.
const VOICE_LEVEL = 2500
const VOICE_BYTES = BYTES_PER_SECOND / 5
// Opening the microphone can make a loud click.
const CLICK_BYTES = BYTES_PER_SECOND / 5
// A child may stop for a breath in the middle of a wish.
const QUIET_BYTES = BYTES_PER_SECOND * 1.5

/**
 * Notices the end of a wish, so that one touch is enough to say it.
 * @returns {(samples: Uint8Array) => boolean} Takes the next recording and reports that the voice has stopped.
 */
export function createEndpoint() {
  let voiced = 0
  let quiet = 0
  let heard = 0
  return (samples) => {
    heard += samples.byteLength
    if (heard <= CLICK_BYTES) return false
    const view = new DataView(samples.buffer, samples.byteOffset, samples.byteLength)
    let loud = false
    // Every sixteenth sample is plenty to find a voice, and much cheaper.
    for (let at = 0; at + 1 < samples.byteLength && !loud; at += 32) {
      loud = Math.abs(view.getInt16(at, true)) > VOICE_LEVEL
    }
    if (loud) {
      voiced += samples.byteLength
      quiet = 0
    } else quiet += samples.byteLength
    return voiced >= VOICE_BYTES && quiet >= QUIET_BYTES
  }
}
