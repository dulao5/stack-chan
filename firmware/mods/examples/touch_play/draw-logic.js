/** A picture made of square cells. Cell value 0 is blank paper. */
export function createCanvas(columns, rows) {
  const cells = new Uint8Array(columns * rows)
  /** The smallest rectangle of cells that holds both. */
  const join = (a, b) => {
    if (!a) return b
    if (!b) return a
    const x = Math.min(a.x, b.x)
    const y = Math.min(a.y, b.y)
    return {
      x,
      y,
      width: Math.max(a.x + a.width, b.x + b.width) - x,
      height: Math.max(a.y + a.height, b.y + b.height) - y,
    }
  }
  const set = (x, y, color) => {
    if (x < 0 || y < 0 || x >= columns || y >= rows || cells[y * columns + x] === color) return undefined
    cells[y * columns + x] = color
    return { x, y, width: 1, height: 1 }
  }
  /** A round dot. Returns the changed area, if any. */
  const dab = (x, y, radius, color) => {
    let changed
    const reach = Math.floor(radius)
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        if (dx * dx + dy * dy <= radius * radius) changed = join(changed, set(x + dx, y + dy, color))
      }
    }
    return changed
  }
  return {
    columns,
    rows,
    at: (x, y) => cells[y * columns + x],
    dab,
    /** Dots without gaps between two touches. `colorAt` counts the steps of a whole stroke. */
    line(from, to, radius, colorAt) {
      const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))
      let changed
      for (let step = 1; step <= steps; step += 1) {
        const x = Math.round(from.x + ((to.x - from.x) * step) / steps)
        const y = Math.round(from.y + ((to.y - from.y) * step) / steps)
        changed = join(changed, dab(x, y, radius, colorAt()))
      }
      return changed
    },
    /** Puts a small picture around a cell. Characters without a color leave the paper as it is. */
    stamp(x, y, picture, colorOf) {
      let changed
      const left = x - (picture[0].length >> 1)
      const top = y - (picture.length >> 1)
      for (const [dy, line] of picture.entries()) {
        for (let dx = 0; dx < line.length; dx += 1) {
          const color = colorOf(line[dx])
          if (color) changed = join(changed, set(left + dx, top + dy, color))
        }
      }
      return changed
    },
    clear() {
      cells.fill(0)
    },
    /** Painted stretches of one color inside an area, which draw much faster than single cells. */
    runs({ x, y, width, height }) {
      const found = []
      const right = Math.min(columns, x + width)
      for (let row = Math.max(0, y); row < Math.min(rows, y + height); row += 1) {
        for (let start = Math.max(0, x), end = start + 1; end <= right; end += 1) {
          const color = cells[row * columns + start]
          if (end < right && cells[row * columns + end] === color) continue
          if (color) found.push({ x: start, y: row, width: end - start, color })
          start = end
        }
      }
      return found
    },
  }
}
