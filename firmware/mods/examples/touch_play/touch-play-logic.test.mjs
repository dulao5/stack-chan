import assert from 'node:assert/strict'
import test from 'node:test'
import { createDirector, createGestures } from './touch-play-logic.js'

function gestureHarness() {
  let now = 0
  const timers = new Map()
  const emitted = []
  const gestures = createGestures(
    {
      set(callback, delay) {
        const handle = Symbol('timer')
        timers.set(handle, { callback, at: now + delay })
        return handle
      },
      clear: (handle) => timers.delete(handle),
    },
    (gesture) => emitted.push(gesture),
  )
  const advance = (milliseconds) => {
    now += milliseconds
    for (const [handle, { callback, at }] of [...timers]) {
      if (at > now) continue
      timers.delete(handle)
      callback()
    }
  }
  const tap = () => {
    gestures.down()
    advance(50)
    gestures.up()
    advance(50)
  }
  return { gestures, emitted, advance, tap, timers }
}

test('a short press responds immediately as a tap', () => {
  const { emitted, tap } = gestureHarness()
  tap()
  assert.deepEqual(emitted, ['tap'])
})

test('rapid taps become a tickle, but slow taps stay separate', () => {
  const rapid = gestureHarness()
  for (let i = 0; i < 3; i += 1) rapid.tap()
  assert.deepEqual(rapid.emitted, ['tap', 'tickle'])

  const slow = gestureHarness()
  for (let i = 0; i < 3; i += 1) {
    slow.tap()
    slow.advance(2000)
  }
  assert.deepEqual(slow.emitted, ['tap', 'tap', 'tap'])
})

test('a long press emits one hold and one release, not a tap', () => {
  const { gestures, emitted, advance } = gestureHarness()
  gestures.down()
  advance(2000)
  assert.deepEqual(emitted, ['hold'])
  gestures.up()
  gestures.up()
  assert.deepEqual(emitted, ['hold', 'release'])

  gestures.down()
  advance(2000)
  gestures.cancel()
  assert.deepEqual(emitted, ['hold', 'release', 'hold', 'release'])
})

test('cancel and close leave no gesture or timer behind', () => {
  const { gestures, emitted, advance, tap, timers } = gestureHarness()
  gestures.down()
  gestures.cancel()
  advance(2000)
  assert.deepEqual(emitted, [])
  tap()
  gestures.down()
  gestures.close()
  assert.equal(timers.size, 0)
})

function directorHarness() {
  const started = []
  const errors = []
  const finish = {}
  const interrupted = {}
  const reaction = (name, priority) => ({
    priority,
    run(isInterrupted) {
      started.push(name)
      interrupted[name] = isInterrupted
      return new Promise((resolve, reject) => {
        finish[name] = { resolve, reject }
      })
    },
  })
  const director = createDirector(
    { low: reaction('low', 1), other: reaction('other', 1), high: reaction('high', 2) },
    (error) => errors.push(error),
  )
  return { director, started, errors, finish, interrupted }
}

const settle = () => new Promise((resolve) => setImmediate(resolve))

test('a higher-priority reaction interrupts and then follows the current one', async () => {
  const { director, started, finish, interrupted } = directorHarness()
  director.play('low')
  assert.equal(director.play('other'), false)
  assert.equal(interrupted.low(), false)
  assert.equal(director.play('high'), true)
  assert.equal(interrupted.low(), true)
  assert.deepEqual(started, ['low'])
  finish.low.resolve()
  await settle()
  assert.deepEqual(started, ['low', 'high'])
  finish.high.resolve()
  await settle()
  assert.equal(director.busy, false)
})

test('a failed reaction is reported and does not block the next one', async () => {
  const { director, started, errors, finish } = directorHarness()
  director.play('low')
  finish.low.reject(new Error('failed'))
  await settle()
  assert.equal(errors.length, 1)
  assert.equal(director.play('other'), true)
  assert.deepEqual(started, ['low', 'other'])
})

test('close waits for the active reaction and rejects new ones', async () => {
  const { director, finish, interrupted, started } = directorHarness()
  director.play('low')
  let closed = false
  const closing = director.close().then(() => {
    closed = true
  })
  assert.equal(interrupted.low(), true)
  await settle()
  assert.equal(closed, false)
  finish.low.resolve()
  await closing
  assert.equal(director.play('high'), false)
  assert.deepEqual(started, ['low'])
})
