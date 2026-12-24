import 'piu/MC'
import 'piu/shape'
import { FaceBase } from 'behaviors/face'
import { Outline } from 'commodetto/outline'
import { Emotion } from 'face-state'
import { getFillStrokeSkin } from 'parts/shape-utils'
import { EYE_SIZE, eyeParts, gazeOffset, MOUTH_SIZE, mouthParts } from 'touch-play-jelly-geometry'

const DARK = 0x5b2348
const SHEEN = 0xa34a86
const SHINE = 0xffffff
const TONGUE = 0xff86b6
const BLUSH = 0xff9cc4

const MOODS = {
  [Emotion.HAPPY]: 'happy',
  [Emotion.SAD]: 'sad',
  [Emotion.ANGRY]: 'angry',
  [Emotion.SLEEPY]: 'sleepy',
  [Emotion.HOT]: 'dizzy',
}

// Every key comes from a small fixed set, so the cache stays bounded.
const outlines = new Map()
const outlineOf = (part) => {
  let outline = outlines.get(part.key)
  if (!outline) {
    const path = new Outline.CanvasPath()
    part.draw(path)
    outline = part.weight
      ? Outline.stroke(path, part.weight, Outline.LINECAP_ROUND, Outline.LINEJOIN_ROUND)
      : Outline.fill(path)
    outlines.set(part.key, outline)
  }
  return outline
}

/** Creates a shape that redraws only when the part chosen for the face state changes. */
const createShape = (size, color, choose) => {
  class PartBehavior extends Behavior {
    #key = ''
    onFaceState(shape, face) {
      const part = choose(MOODS[face.emotion] ?? 'neutral', face)
      const key = part?.key ?? ''
      if (key === this.#key) return
      this.#key = key
      shape.visible = part !== undefined
      if (!part) return
      const outline = outlineOf(part)
      shape.fillOutline = part.weight ? undefined : outline
      shape.strokeOutline = part.weight ? outline : undefined
    }
  }
  return new Shape(null, {
    left: 0,
    top: 0,
    ...size,
    visible: false,
    skin: getFillStrokeSkin(color),
    Behavior: PartBehavior,
  })
}

const createEye = (side, left, top) => {
  const layer = (color, name) =>
    createShape(EYE_SIZE, color, (mood, face) => eyeParts(mood, side, face.eyes[side].open)[name])
  class EyeBehavior extends Behavior {
    #x = 0
    #y = 0
    onFaceState(content, face) {
      const x = gazeOffset(face.eyes[side].gazeX)
      const y = gazeOffset(face.eyes[side].gazeY)
      if (x === this.#x && y === this.#y) return
      content.moveBy(x - this.#x, y - this.#y)
      this.#x = x
      this.#y = y
    }
  }
  return new Container(null, {
    left,
    top,
    ...EYE_SIZE,
    Behavior: EyeBehavior,
    contents: [layer(DARK, 'base'), layer(SHEEN, 'sheen'), layer(SHINE, 'shine'), layer(DARK, 'brow')],
  })
}

const createMouth = (left, top) => {
  const layer = (color, name) => createShape(MOUTH_SIZE, color, (mood, face) => mouthParts(mood, face.mouth.open)[name])
  return new Container(null, { left, top, ...MOUTH_SIZE, contents: [layer(DARK, 'base'), layer(TONGUE, 'tongue')] })
}

const createBlush = (left, top) => {
  const path = new Outline.CanvasPath()
  path.ellipse(24, 13, 23, 12, 0, 0, 2 * Math.PI)
  path.closePath()
  const shape = new Shape(null, {
    left,
    top,
    width: 48,
    height: 26,
    skin: getFillStrokeSkin(BLUSH),
  })
  shape.fillOutline = Outline.fill(path)
  return shape
}

/** A pastel face with large glossy eyes and blushing cheeks. */
export function createJellyFace() {
  const face = new FaceBase({
    left: 10,
    top: 50,
    width: 300,
    height: 152,
    contents: [
      createBlush(14, 96),
      createBlush(238, 96),
      createEye('left', 38, 6),
      createEye('right', 178, 6),
      createMouth(114, 92),
    ],
  })
  // Use this face's own origin instead of inheriting the smaller default face's.
  Object.assign(face.behavior, { preservePositionOnSwap: false })
  return face
}

/** @param {any} face - Host face capability. */
export function applyJellyColors(face) {
  face.setColor('primary', 0x5b, 0x23, 0x48)
  face.setColor('secondary', 0xff, 0xd3, 0xe6)
}
