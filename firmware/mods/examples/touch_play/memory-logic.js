/**
 * Cards of the matching game. A wrong pair stays open until hide() or the next flip.
 * @param {number} pairs - Number of pictures, each on two cards.
 * @param {() => number} random - Returns a number from 0 to less than 1.
 */
export function createMemory(pairs, random) {
  const cards = Array.from({ length: pairs * 2 }, (_, index) => ({ picture: index >> 1, open: false, found: false }))
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  let first
  /** @type {typeof cards} */
  let wrong = []

  const hide = () => {
    if (!wrong.length) return false
    for (const card of wrong) card.open = false
    wrong = []
    return true
  }
  const won = () => cards.every((card) => card.found)

  return {
    cards,
    hide,
    get won() {
      return won()
    },
    /**
     * @param {number} index - Card that was touched.
     * @returns {'first' | 'match' | 'miss' | 'won' | undefined} Undefined when the card cannot turn.
     */
    flip(index) {
      const card = cards[index]
      if (!card || card.found || (card.open && !wrong.length)) return undefined
      hide()
      card.open = true
      if (!first) {
        first = card
        return 'first'
      }
      const other = first
      first = undefined
      if (other.picture !== card.picture) {
        wrong = [other, card]
        return 'miss'
      }
      card.found = other.found = true
      return won() ? 'won' : 'match'
    },
  }
}
