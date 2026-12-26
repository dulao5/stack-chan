import assert from 'node:assert/strict'
import test from 'node:test'
import { createMemory } from './memory-logic.js'

const pairOf = (game, picture) => game.cards.flatMap((card, index) => (card.picture === picture ? [index] : []))

function seeded() {
  let value = 1
  return () => {
    value = (value * 48271) % 2147483647
    return value / 2147483647
  }
}

test('every picture is on exactly two cards', () => {
  const game = createMemory(6, seeded())
  for (let picture = 0; picture < 6; picture += 1) assert.equal(pairOf(game, picture).length, 2)
  assert.equal(game.cards.length, 12)
})

test('a matching pair stays open and the same card does not count twice', () => {
  const game = createMemory(2, seeded())
  const [a, b] = pairOf(game, 0)
  assert.equal(game.flip(a), 'first')
  assert.equal(game.flip(a), undefined)
  assert.equal(game.flip(b), 'match')
  assert.equal(game.hide(), false)
  assert.equal(game.flip(a), undefined)
  assert.equal(game.cards[a].open && game.cards[b].open, true)
})

test('a wrong pair closes later, or at once when the child touches the next card', () => {
  const game = createMemory(3, seeded())
  const [a] = pairOf(game, 0)
  const [b] = pairOf(game, 1)
  const [c] = pairOf(game, 2)
  game.flip(a)
  assert.equal(game.flip(b), 'miss')
  assert.equal(game.hide(), true)
  assert.equal(
    game.cards.some((card) => card.open),
    false,
  )

  game.flip(a)
  game.flip(b)
  assert.equal(game.flip(c), 'first')
  assert.deepEqual(
    game.cards.map((card) => card.open),
    game.cards.map((_, index) => index === c),
  )

  game.flip(a)
  assert.equal(game.flip(a), 'first', 'a card of the wrong pair can be turned again')
})

test('finding the last pair wins', () => {
  const game = createMemory(2, seeded())
  const results = [...pairOf(game, 0), ...pairOf(game, 1)].map((index) => game.flip(index))
  assert.deepEqual(results, ['first', 'match', 'first', 'won'])
  assert.equal(game.won, true)
})
