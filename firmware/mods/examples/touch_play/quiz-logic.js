const pick = (count, random) => Math.min(count - 1, Math.floor(random() * count))

function shuffle(list, random) {
  for (let index = list.length - 1; index > 0; index -= 1) {
    const other = pick(index + 1, random)
    ;[list[index], list[other]] = [list[other], list[index]]
  }
  return list
}

/**
 * How many pictures are there? The first rounds stay small, and three buttons offer the answer.
 * @returns {{picture: number, amount: number, choices: number[], answer: number}}
 */
export function countQuestion(round, random, previous, pictures = 6) {
  const most = round < 2 ? 3 : 5
  let amount = 1 + pick(most, random)
  if (previous && amount === previous.amount) amount = (amount % most) + 1
  const others = shuffle(
    [1, 2, 3, 4, 5].filter((number) => number !== amount && number <= Math.max(3, most)),
    random,
  )
  const choices = [amount, ...others.slice(0, 2)].sort((left, right) => left - right)
  return { picture: pick(pictures, random), amount, choices, answer: choices.indexOf(amount) }
}

/**
 * Which one is different? Every place shows the same picture except one.
 * @returns {{pictures: number[], answer: number}}
 */
export function oddQuestion(_round, random, previous, places = 6, pictures = 6) {
  const answer = pick(places, random)
  const common = pick(pictures, random)
  let odd = (common + 1 + pick(pictures - 1, random)) % pictures
  if (previous && answer === previous.answer && odd === previous.pictures[previous.answer]) {
    odd = (odd + 1) % pictures
    if (odd === common) odd = (odd + 1) % pictures
  }
  return { pictures: Array.from({ length: places }, (_, place) => (place === answer ? odd : common)), answer }
}

/** A game of several questions. A wrong choice can be tried again, so nobody loses. */
export function createQuiz(rounds, ask, random) {
  let stars = 0
  let solved = false
  let question = ask(0, random)
  const wrong = new Set()
  return {
    get question() {
      return question
    },
    get stars() {
      return stars
    },
    get solved() {
      return solved
    },
    get won() {
      return stars === rounds
    },
    isWrong: (choice) => wrong.has(choice),
    /** @returns {'right' | 'won' | 'wrong' | undefined} */
    choose(choice) {
      if (solved || wrong.has(choice)) return undefined
      if (choice !== question.answer) {
        wrong.add(choice)
        return 'wrong'
      }
      solved = true
      stars += 1
      return stars === rounds ? 'won' : 'right'
    },
    next() {
      if (!solved || stars === rounds) return false
      question = ask(stars, random, question)
      solved = false
      wrong.clear()
      return true
    },
  }
}
