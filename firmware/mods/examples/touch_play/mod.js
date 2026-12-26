import 'piu/MC'
import { Emoticon } from 'effects/emoticon'
import { Emotion } from 'face-state'
import { defineMod } from 'mod-kit'
import Net from 'net'
import { randomBetween, wait } from 'stackchan-util'
import Timer from 'timer'
import { openTalk } from 'touch-play-ai-provider'
import { registerGames } from 'touch-play-games'
import { applyJellyColors, createJellyFace } from 'touch-play-jelly-face'
import { createDirector, createGestures } from 'touch-play-logic'
import { clearGain, limitRecording } from 'touch-play-loudness'
import { listenToTilt } from 'touch-play-tilt'

const RECORD_MS = 2000
const SLEEP_AFTER_SECONDS = 60
// After AI talk fails, use the parrot for this long before trying again.
const TALK_RETRY_MS = 20000
const NOTICE_MS = 5000
// Percent. A dim screen keeps the robot cooler while nobody plays with it.
const AWAKE_BRIGHTNESS = 60
const ASLEEP_BRIGHTNESS = 15
// Touching this strip shows the status bar and its menu button instead of playing.
const MENU_STRIP_HEIGHT = 44
// How often to check whether the app list or a game covers the face.
const WATCH_FACE_MS = 200

const MOTION_REACTIONS = {
  shake: 'dizzy',
  upsideDown: 'upsideDown',
  fallenForward: 'fallen',
  fallenBackward: 'fallen',
  fallenLeft: 'fallen',
  fallenRight: 'fallen',
}

listenToTilt()

export default defineMod({
  async setup(context, { config }) {
    const { audio, face, input, lifecycle, log, motion, ui } = context
    let effect
    let asleep = false
    const setAsleep = (value) => {
      asleep = value
      if (globalThis.power) globalThis.power.brightness = value ? ASLEEP_BRIGHTNESS : AWAKE_BRIGHTNESS
    }
    setAsleep(false)
    let centered = false
    // The app list, a game, or another screen covers the face.
    let away = false
    let quietSeconds = 0
    let nextGlance = 6
    let talkRetryAt = 0
    let letGo = () => {}
    let released = Promise.resolve()

    const talk = openTalk(context, config)
    registerGames(ui.miniApps, talk?.magic)
    log.info(`[touch-play] AI talk ${talk ? 'available' : 'not configured'}`)
    let notice
    let noticeTimer
    /** Tells an adult why the parrot answered instead of AI. */
    const explain = (message) => {
      log.warn(`[touch-play] no AI: ${message}`)
      show(message)
    }
    const show = (message) => {
      if (noticeTimer) Timer.clear(noticeTimer)
      notice = ui.showBalloon(message)
      noticeTimer = Timer.set(hideNotice, NOTICE_MS)
    }
    const hideNotice = () => {
      if (!noticeTimer) return
      Timer.clear(noticeTimer)
      noticeTimer = undefined
      if (!lifecycle.closed) notice[Symbol.dispose]()
    }
    /** Checked for every hold because Wi-Fi can connect or drop at any time. */
    const talkProblem = () => {
      if (!talk) return 'AIのキーがないよ'
      if (!Net.get('IP')) return 'インターネットにつながってないよ'
      if (Date.now() < talkRetryAt) return 'AIはちょっとおやすみちゅう'
      return undefined
    }

    const check = (label, result) => {
      if (!result.ok && !lifecycle.closed) log.warn(`[touch-play] ${label}: ${result.error.message}`)
      return result.ok
    }
    const feel = (emotion, emoticon) => {
      if (lifecycle.closed) return
      face.setEmotion(emotion)
      if (effect) ui.removeEffect(effect)
      effect = emoticon ? new Emoticon({ key: emoticon, name: 'touch-play-emoticon' }) : undefined
      if (effect) ui.addEffect(effect)
    }
    // Yaw is positive to the left and pitch is positive downward, in radians.
    const look = (y, p, seconds = 0.25) => {
      void motion
        .setPose({ position: { ...motion.pose.body.position }, rotation: { y, p, r: 0 } }, seconds)
        .then((result) => check('motion', result))
    }
    const note = async (hz, milliseconds) => check('tone', await audio.tone(hz, milliseconds, clearGain(audio.volume)))
    const rest = () => {
      feel(Emotion.NEUTRAL)
      face.setMouthOpen(0)
      look(0, 0, 0.4)
    }
    const perform = async (isInterrupted, steps, holdMs = 600) => {
      for (const { hz, ms = 100, y, p, gap = 0 } of steps) {
        if (isInterrupted()) return
        if (p !== undefined) look(y ?? 0, p, 0.35)
        if (hz) await note(hz, ms)
        if (gap) await wait(gap)
      }
      if (isInterrupted()) return
      await wait(holdMs)
      if (!isInterrupted()) rest()
    }

    const reactions = {
      // Stops the running reaction and settles the head when something covers the face.
      pause: {
        priority: 5,
        async run() {
          if (!centered) rest()
        },
      },
      glance: {
        priority: 0,
        async run(isInterrupted) {
          look(randomBetween(-0.5, 0.5), randomBetween(-0.2, 0.02), 1)
          await wait(1500)
          if (!isInterrupted()) look(0, 0, 1)
        },
      },
      sleep: {
        priority: 0,
        async run() {
          setAsleep(true)
          feel(Emotion.SLEEPY, 'sleepy')
          look(0, 0.05, 1.5)
        },
      },
      wake: {
        priority: 1,
        async run(isInterrupted) {
          feel(Emotion.NEUTRAL, 'surprised')
          await perform(isInterrupted, [
            { hz: 660, ms: 80, p: -0.2 },
            { hz: 990, ms: 140, gap: 400 },
          ])
        },
      },
      tap: {
        priority: 1,
        async run(isInterrupted) {
          feel(Emotion.HAPPY, 'heart')
          await perform(isInterrupted, [
            { hz: 784, ms: 110, p: 0.05, gap: 250 },
            { hz: 1047, ms: 130, p: -0.12, gap: 250 },
            { hz: 1319, ms: 180, p: 0.03, gap: 200 },
          ])
        },
      },
      dizzy: {
        priority: 1,
        async run(isInterrupted) {
          feel(Emotion.HOT, 'sweat')
          await perform(isInterrupted, [
            { hz: 880, ms: 120, y: 0.25, p: 0, gap: 250 },
            { hz: 740, ms: 120, y: -0.25, p: 0, gap: 250 },
            { hz: 880, ms: 120, y: 0.15, p: 0, gap: 250 },
            { hz: 622, ms: 220, y: -0.15, p: 0, gap: 600 },
          ])
        },
      },
      upsideDown: {
        priority: 1,
        async run(isInterrupted) {
          feel(Emotion.SAD, 'tear')
          await perform(
            isInterrupted,
            [
              { hz: 523, ms: 220 },
              { hz: 440, ms: 220 },
              { hz: 349, ms: 450 },
            ],
            1500,
          )
        },
      },
      fallen: {
        priority: 1,
        async run(isInterrupted) {
          feel(Emotion.ANGRY, 'angry')
          await perform(
            isInterrupted,
            [
              { hz: 330, ms: 120, gap: 60 },
              { hz: 262, ms: 260 },
            ],
            1500,
          )
        },
      },
      tickle: {
        priority: 2,
        async run(isInterrupted) {
          feel(Emotion.HAPPY, 'blush')
          const giggle = [1, -1, 1, -1, 1].flatMap((side, index) => [
            { hz: 1319 + index * 60, ms: 60, y: side * 0.2, p: -0.05 },
            { hz: 1568 + index * 60, ms: 60, gap: 220 },
          ])
          await perform(isInterrupted, giggle)
        },
      },
      talk: {
        priority: 2,
        async run(isInterrupted) {
          let resumeMotion
          let lastMouthUpdate = 0
          try {
            const outcome = await talk.exchange({
              released,
              isInterrupted,
              volume: audio.volume,
              onListening() {
                feel(Emotion.NEUTRAL, 'listening')
                look(0, -0.12, 0.5)
              },
              onThinking() {
                feel(Emotion.NEUTRAL, 'thinking')
                look(0.12, -0.12, 0.8)
              },
              onAnswer() {
                show(talk.credit)
                feel(Emotion.NEUTRAL)
                look(0, 0, 0.5)
                // Drawing the animated face can take longer than the speech buffer lasts.
                resumeMotion = ui.pauseFaceMotion?.()
              },
              onVoice(level) {
                const now = Date.now()
                if (level > 0 && now - lastMouthUpdate < 150) return
                lastMouthUpdate = now
                face.setMouthOpen(Math.min(1, level * 6), true)
              },
            })
            log.info(`[touch-play] talk ${outcome}`)
          } catch (error) {
            talkRetryAt = Date.now() + TALK_RETRY_MS
            if (!isInterrupted()) explain(`AI: ${error instanceof Error ? error.message : String(error)}`)
            else log.warn(`[touch-play] talk failed: ${String(error)}`)
            if (!isInterrupted()) {
              feel(Emotion.SAD, 'sweat')
              await wait(1500)
            }
          } finally {
            resumeMotion?.()
            talk.prepare()
          }
          if (!isInterrupted()) rest()
        },
      },
      parrot: {
        priority: 2,
        async run(isInterrupted) {
          feel(Emotion.NEUTRAL, 'listening')
          look(0, -0.2)
          await note(988, 90)
          const recorded = await audio.record(RECORD_MS)
          check('record', recorded)
          if (isInterrupted()) return
          if (recorded.ok === false) {
            rest()
            return
          }
          feel(Emotion.HAPPY)
          look(0, 0)
          limitRecording(recorded.value, audio.volume)
          const mouth = Timer.repeat(() => face.setMouthOpen(randomBetween(0.1, 0.9)), 130)
          try {
            check('playback', await audio.playAudio(recorded.value))
          } finally {
            Timer.clear(mouth)
            face.setMouthOpen(0)
          }
          if (!isInterrupted()) rest()
        },
      },
      servoCheck: {
        priority: 3,
        async run(isInterrupted) {
          for (const [y, p] of [
            [Math.PI / 6, 0],
            [-Math.PI / 6, 0],
            [0, 0.09],
            [0, -Math.PI / 8],
            [0, 0],
          ]) {
            if (isInterrupted()) return
            look(y, p, 0.5)
            await wait(1000)
          }
          if (!isInterrupted()) rest()
        },
      },
      center: {
        priority: 4,
        async run() {
          feel(Emotion.NEUTRAL, 'thinking')
          look(0, 0, 0.8)
        },
      },
    }

    const director = createDirector(reactions, (error) => log.error(`[touch-play] ${String(error)}`))
    const respond = (name) => {
      if (centered || away) return
      quietSeconds = 0
      nextGlance = randomBetween(6, 12)
      const wasAsleep = asleep
      if (wasAsleep) setAsleep(false)
      director.play(wasAsleep && name === 'tap' ? 'wake' : name)
    }
    const gestures = createGestures(
      { set: (callback, delay) => Timer.set(callback, delay), clear: (handle) => Timer.clear(handle) },
      (gesture) => {
        log.info(`[touch-play] ${gesture}`)
        if (gesture === 'release') {
          letGo()
        } else if (gesture === 'hold') {
          released = new Promise((resolve) => {
            letGo = resolve
          })
          const problem = talkProblem()
          if (problem && !centered) explain(problem)
          respond(problem ? 'parrot' : 'talk')
        } else respond(gesture)
      },
    )

    /** Play on the face stops while it is covered, and starts afresh when it returns. */
    const setAway = (value) => {
      if (lifecycle.closed || away === value) return
      away = value
      quietSeconds = 0
      nextGlance = 6
      log.info(`[touch-play] face ${away ? 'hidden' : 'shown'}`)
      if (!away) return
      gestures.cancel()
      hideNotice()
      if (asleep) setAsleep(false)
      director.play('pause')
    }

    class TouchPadBehavior extends Behavior {
      onTouchBegan(content, _id, _x, y) {
        if (y < MENU_STRIP_HEIGHT) content.bubble('onFaceTouch')
        else gestures.down()
      }
      onTouchEnded() {
        gestures.up()
      }
      onTouchCancelled() {
        gestures.cancel()
      }
    }
    const pad = new Content(null, { left: 0, right: 0, top: 0, bottom: 0, active: true, Behavior: TouchPadBehavior })
    ui.addEffect(pad, 'touch-play-pad')
    // The pad leaves the screen along with the face. Piu has no hook for leaving, so look.
    const watch = Timer.repeat(() => setAway(!pad.application), WATCH_FACE_MS)

    input.imu?.subscribe((event) => {
      // Ignore movement caused by a reaction, including the head servos.
      if (!director.busy) respond(MOTION_REACTIONS[event.motion])
    })

    ui.drawer.addDrawerButton({
      key: 'touch-play:servo',
      label: context.i18n.localize('drawer.servo'),
      icon: 'play',
      callback() {
        ui.closeDrawer()
        respond('servoCheck')
      },
    })

    // Holds both servos at their midpoint, ignoring everything else, while the horns are fitted.
    ui.drawer.addDrawerButton({
      key: 'touch-play:center',
      label: 'Center / 90°',
      icon: 'play',
      callback() {
        ui.closeDrawer()
        centered = !centered
        setAsleep(false)
        quietSeconds = 0
        nextGlance = 6
        if (centered) director.play('center')
        else rest()
        log.info(`[touch-play] center ${centered ? 'on' : 'off'}`)
      },
    })

    const idle = Timer.repeat(() => {
      if (away || centered || asleep || director.busy) return
      quietSeconds += 1
      if (quietSeconds >= SLEEP_AFTER_SECONDS) director.play('sleep')
      else if (quietSeconds >= nextGlance) {
        nextGlance = quietSeconds + randomBetween(6, 12)
        director.play('glance')
      }
    }, 1000)

    lifecycle.onClose(async () => {
      Timer.clear(idle)
      Timer.clear(watch)
      gestures.close()
      ui.removeEffect(pad)
      if (effect) ui.removeEffect(effect)
      await director.close()
    })

    ui.setFace(createJellyFace())
    applyJellyColors(face)
    check('torque', await motion.setTorque(true))
    rest()
    if (talk) {
      show(talk.credit)
      void context.connectivity?.network?.ready.then((result) => {
        if (result.status === 'connected' && !lifecycle.closed) talk.prepare()
      })
    }
    log.info('[touch-play] ready')
  },
})
