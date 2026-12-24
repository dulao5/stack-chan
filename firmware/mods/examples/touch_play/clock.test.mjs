import assert from 'node:assert/strict'
import test from 'node:test'
import { describeJapanTime } from './clock.js'

test('the date, weekday, and time are those of Japan', () => {
  assert.equal(describeJapanTime(Date.UTC(2026, 11, 24, 6, 5, 59)), '2026年12月24日 木曜日 15時5分')
})

test('the day, month, and year change at midnight in Japan', () => {
  assert.equal(describeJapanTime(Date.UTC(2026, 11, 31, 14, 59)), '2026年12月31日 木曜日 23時59分')
  assert.equal(describeJapanTime(Date.UTC(2026, 11, 31, 15, 0)), '2027年1月1日 金曜日 0時0分')
})

test('no time is given while the clock is not set', () => {
  assert.equal(describeJapanTime(0), undefined)
  assert.equal(describeJapanTime(Number.NaN), undefined)
})
