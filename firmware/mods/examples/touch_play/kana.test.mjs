import assert from 'node:assert/strict'
import test from 'node:test'
import { toUtterances } from './kana.js'

const plain = (text) => toUtterances(text).map((utterance) => utterance.replaceAll('[', ''))

test('sentences become separate utterances and questions keep their intonation mark', () => {
  assert.deepEqual(plain('うさぎわ だいすきだよ。いっしょに、あそぶ？'), [
    'うさぎわ#だいすきだよ',
    'いっしょに_あそぶ?',
  ])
})

test('katakana is read, and characters the voice cannot read are dropped', () => {
  assert.deepEqual(plain('スタックチャン☆だよ！'), ['すたっくちゃんだよ'])
  assert.deepEqual(plain('😀。ABC。'), [])
})

test('greetings are spelled as they sound', () => {
  assert.deepEqual(plain('こんにちは。こんばんは！'), ['こんにちわ', 'こんばんわ'])
})

test('a pitch rise never splits a contracted sound', () => {
  assert.deepEqual(toUtterances('きょうわ'), ['きょ[うわ'])
})

test('small and long kana are only kept where they can be pronounced', () => {
  assert.deepEqual(plain('ゃま ーあ んー ふぁん すーぷ'), ['やま#あ#ん#ふぁん#すーぷ'])
})

test('long sentences are divided without losing or reordering sounds', () => {
  const words = Array.from({ length: 40 }, () => 'うさぎさん')
  const utterances = plain(words.join(' '))
  assert.ok(utterances.length > 1)
  assert.equal(utterances.join('').replaceAll('#', ''), words.join(''))
  const unbroken = 'あいうえお'.repeat(40)
  assert.equal(plain(unbroken).join('').replaceAll('#', ''), unbroken)
})
