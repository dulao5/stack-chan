import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countQuestion, createQuiz, oddQuestion } from './quiz-logic.js'

const seeded = (seed) => () => {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}

test('a counting question offers three different numbers including the answer', () => {
  const random = seeded(3)
  let previous
  for (let turn = 0; turn < 200; turn += 1) {
    const round = turn % 5
    const question = countQuestion(round, random, previous)
    assert.equal(new Set(question.choices).size, 3)
    assert.equal(question.choices[question.answer], question.amount)
    assert.ok(question.choices.every((number) => number >= 1 && number <= (round < 2 ? 3 : 5)))
    if (previous && round >= 2) assert.notEqual(question.amount, previous.amount)
    previous = question
  }
})

test('exactly the answer differs from the other pictures', () => {
  const random = seeded(5)
  let previous
  for (let turn = 0; turn < 200; turn += 1) {
    const question = oddQuestion(0, random, previous)
    const odd = question.pictures[question.answer]
    assert.equal(question.pictures.filter((picture) => picture === odd).length, 1)
    assert.equal(new Set(question.pictures).size, 2)
    previous = question
  }
})

test('a wrong choice can be retried and the stars lead to the end', () => {
  const quiz = createQuiz(3, oddQuestion, seeded(7))
  for (let round = 1; round <= 3; round += 1) {
    const mistake = (quiz.question.answer + 1) % 6
    assert.equal(quiz.choose(mistake), 'wrong')
    assert.ok(quiz.isWrong(mistake))
    assert.equal(quiz.choose(mistake), undefined)
    assert.equal(quiz.next(), false)
    assert.equal(quiz.choose(quiz.question.answer), round === 3 ? 'won' : 'right')
    assert.equal(quiz.choose(quiz.question.answer), undefined)
    assert.equal(quiz.stars, round)
    assert.equal(quiz.next(), round < 3)
    if (round < 3) assert.ok(!quiz.isWrong(mistake))
  }
  assert.ok(quiz.won)
})
