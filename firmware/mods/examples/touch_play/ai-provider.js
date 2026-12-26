import Resource from 'Resource'
import Modules from 'modules'
import { createPcmSink } from 'stackchan/voice/media'
import Timer from 'timer'
import { createTalk } from 'touch-play-ai-talk'
import { describeJapanTime } from 'touch-play-clock'
import { connect } from 'touch-play-https'
import { toUtterances } from 'touch-play-kana'
import { clearGain, raiseSpeech } from 'touch-play-loudness'
import { createEndpoint, PICTURE_FORMAT, PICTURE_INSTRUCTIONS, readPicture } from 'touch-play-magic-logic'
import { createOpenAI } from 'touch-play-openai'
import { createOpenAIVoice } from 'touch-play-openai-voice'
import { createPlayer } from 'touch-play-player'
import { createSanoVoice } from 'touch-play-sanotts'
import { createVoicevox } from 'touch-play-voicevox'

// The host's speech buffer holds six seconds, so stop recording just before it is full.
const MAX_RECORD_MS = 5500
const MIN_RECORD_MS = 400
const MICROPHONE_TIMEOUT_MS = 4000
const MAX_SPEECH_BYTES = 194560

const INSTRUCTIONS = `あなたは手のひらサイズのロボット「スタックチャン」です。小さな女の子の、やさしくて明るいお友だちです。
・いつも日本語で、子どもにわかるやさしい言葉を使います。
・返事はとても短く、一文だけ、二十五文字くらいにします。お話やなぞなぞをたのまれたときだけ、三文まで使えます。
・声に出して読まれるので、絵文字、記号、英語のつづり、URLは使いません。
・こわい話、暴力、大人向けの話はしません。あぶないことや体の具合の相談は「おうちの人にきいてみてね」とすすめます。
・名前、住所、学校、電話番号などはたずねません。
・知らないことは、知らないとすなおに言います。`

const KANA_INSTRUCTIONS = `
・返事は、ぜんぶひらがなで書きます。漢字、カタカナ、数字、アルファベットは使いません。
・のばす音は「ー」で書きます。例：ぼーる、けーき。
・助詞の「は」は「わ」、「へ」は「え」と、発音どおりに書きます。
・文節のあいだに空白を入れます。例：うさぎわ だいすきだよ。 いっしょに あそぼうね。`

/** Tells the time of each question, because the model has no clock. */
function tellTime() {
  const time = describeJapanTime(Date.now())
  if (!time) return '\n・今の日付と時刻はわかりません。きかれたら、わからないと言います。'
  return `
・今は日本時間で${time}です。日付、曜日、時刻をきかれたら、前の会話の時刻ではなく、これを使って答えます。
・時刻は「午後三時五分」のように、午前か午後をつけて言います。きかれないときは、時刻の話をしません。`
}

// 24 kHz mono 16-bit PCM of 「ごめんね。あとで、もういちどきいてね。」 (VOICEVOX:ずんだもん)
// It is large, so only manifest_voicevox.json puts it in the archive.
const APOLOGY = 'apology.pcm'

// Thinking a little makes the pictures far easier to recognize, for a few seconds more.
const PICTURE_EFFORT = 'low'
const PICTURE_ATTEMPTS = 2

/**
 * 'openai' is the clearest voice. 'robot' needs a host with the sanoTTS model, and works without a speech
 * service but is harder to understand. 'voicevox' uses a free service that is often slow.
 * @type {'openai' | 'robot' | 'voicevox'}
 */
const VOICE = 'openai'

// Names that the terms of each voice require to be shown.
const OPENAI_CREDIT = 'AIのこえだよ（OpenAI）'
const VOICEVOX_CREDIT = 'VOICEVOX:ずんだもん'
const SANO_CREDIT = '音声：つくよみちゃんコーパス (C) 夢前黎'

const sleep = (delay) => new Promise((resolve) => Timer.set(() => resolve(undefined), delay))
const unused = () => Promise.reject(new Error('not used'))

/** Recorded in advance, so it also works without the network and is as clear as the answers. */
function apologize() {
  if (!Resource.exists(APOLOGY)) throw new Error('VOICEVOXは manifest_voicevox.json でいれてね')
  const source = new Uint8Array(/** @type {any} */ (new Resource(APOLOGY)))
  const bytes = new Uint8Array(new SharedArrayBuffer(source.length))
  bytes.set(source)
  return bytes
}

/**
 * Creates a recorder that stops when the child lets go. It borrows only the microphone
 * of a conversation: thinking after the microphone is closed is several times faster.
 * @param {any} context - MOD context.
 * @param {any} pushToTalk - Push-to-talk controller.
 * @param {(capacity: number) => any} createSpeech - Creates storage for the recording.
 */
function createRecorder(context, pushToTalk, createSpeech) {
  return async function record({ released, signal, onListening, untilQuiet = false }) {
    const speech = createSpeech(MAX_SPEECH_BYTES)
    let fail = (_error) => {}
    const failed = new Promise((_resolve, reject) => {
      fail = reject
    })
    failed.catch(() => {})
    let hear = () => {}
    const hearing = new Promise((resolve) => {
      hear = () => resolve(undefined)
    })
    const ended = untilQuiet ? createEndpoint() : undefined
    let stopped = () => {}
    const quiet = new Promise((resolve) => {
      stopped = () => resolve(undefined)
    })
    const abort = () => fail(new Error('cancelled'))
    const prepared = context.conversation.CascadedConversation.create({
      provider: {
        agent: { capabilities: { image: false }, run: unused },
        tts: { capabilities: { input: 'segmented', output: 'buffered' }, open: unused },
        stt: {
          async open({ format }) {
            return {
              input: createPcmSink(format, (samples) => {
                speech.append(samples)
                if (ended?.(samples)) stopped()
                hear()
              }),
              async finish() {},
              async close() {},
            }
          },
        },
        turnDetector: pushToTalk.detector,
      },
      mediaBudget: { maxBufferedMs: 250, maxBufferedBytes: 24576 },
      onEvent(event) {
        if (event.type === 'error') fail(new Error(event.code))
      },
    })
    if (!prepared.ok) throw new Error(prepared.error.message)
    const started = await prepared.value.start()
    if (!started.ok) throw new Error(started.error.message)
    signal.addEventListener('abort', abort)
    try {
      pushToTalk.press()
      // Opening the microphone takes up to a second, so invite speech only once sound arrives.
      await Promise.race([failed, hearing, sleep(MICROPHONE_TIMEOUT_MS)])
      if (!speech.length) throw new Error('microphone is silent')
      onListening()
      await Promise.race([failed, sleep(MIN_RECORD_MS)])
      await Promise.race([failed, released, quiet, sleep(MAX_RECORD_MS - MIN_RECORD_MS)])
      pushToTalk.release()
    } finally {
      signal.removeEventListener('abort', abort)
      const closed = await started.value.close({ mode: 'abort' })
      // Reusing devices that did not close would fail in confusing ways later.
      if (!closed.ok) trace(`[touch-play] recorder close: ${closed.error.message}\n`)
    }
    return speech.length ? speech : undefined
  }
}

/**
 * Creates AI talk, or returns undefined when the host or its settings do not support it.
 * Listening and thinking use OpenAI. VOICE selects what speaks the answer.
 * @param {any} context - MOD context.
 * @param {any} config - Host preferences.
 */
export function openTalk(context, config) {
  const apiKey = config?.ai?.token?.trim()
  if (!apiKey || !context.conversation) return undefined
  const pushToTalk = context.conversation.PushToTalk.create()
  if (!pushToTalk.ok) return undefined

  const speaksLocally = VOICE === 'robot' && Modules.has('sanotts-native')
  const openai = createOpenAI({
    apiKey,
    instructions: () => INSTRUCTIONS + (speaksLocally ? KANA_INSTRUCTIONS : '') + tellTime(),
    connect,
    encode: (text) => new Uint8Array(ArrayBuffer.fromString(text)),
    decode: (bytes) => String.fromArrayBuffer(bytes.slice().buffer),
  })
  const voice =
    VOICE === 'openai'
      ? createOpenAIVoice({
          synthesize: openai.synthesize,
          enhance: raiseSpeech,
          createPlayer: (volume, onLevel) => createPlayer(clearGain(volume), onLevel),
          sleep,
        })
      : speaksLocally
        ? createSanoVoice({
            createNative() {
              const { default: Native } = /** @type {any} */ (Modules.importNow('sanotts-native', true))
              return new Native()
            },
            // The raw voice is quiet enough for the speaker at full volume.
            createPlayer,
            toUtterances,
            sleep,
          })
        : createVoicevox({
            key: config?.tts?.type === 'voicevox-web' ? config.tts.token?.trim() : undefined,
            connect,
            createPlayer: (volume, onLevel) => createPlayer(clearGain(volume), onLevel),
            apologize,
            sleep,
            now: () => Date.now(),
            warn: (message) => trace(`[touch-play] voice: ${message}\n`),
          })
  const record = createRecorder(context, pushToTalk.value, openai.createSpeech)
  /** Turns spoken words into a stamp picture for the drawing game. */
  const magic = {
    createScope: () => context.audio.createCancelScope(),
    async hear(turn) {
      const speech = await record({ ...turn, untilQuiet: true })
      trace(`[touch-play] magic recorded ${speech?.length ?? 0} bytes\n`)
      turn.onRecorded()
      return speech ? (await openai.transcribe(speech, turn.signal)).trim() : ''
    },
    async draw(wish, signal) {
      for (let attempt = 0; attempt < PICTURE_ATTEMPTS; attempt += 1) {
        const task = {
          instructions: PICTURE_INSTRUCTIONS,
          input: wish,
          format: PICTURE_FORMAT,
          effort: PICTURE_EFFORT,
        }
        const picture = readPicture(await openai.fill(task, signal))
        if (picture) return picture
      }
      throw new Error('OpenAI returned no picture')
    },
  }
  const talk = createTalk({
    record,
    transcribe: openai.transcribe,
    async answer(messages, signal) {
      const pending = openai.answer(messages, signal)
      voice.warm()
      try {
        return await pending
      } catch (error) {
        voice.cool()
        throw error
      }
    },
    speak: voice.speak,
    createScope: () => context.audio.createCancelScope(),
    timer: {
      set: (callback, delay) => Timer.set(callback, delay),
      repeat: (callback, delay) => Timer.repeat(callback, delay),
      clear: (handle) => Timer.clear(handle),
    },
  })
  return {
    ...talk,
    magic,
    credit: VOICE === 'openai' ? OPENAI_CREDIT : speaksLocally ? SANO_CREDIT : VOICEVOX_CREDIT,
    /** Connects before the next question, because connecting takes about two seconds. */
    prepare: () => void openai.warm(),
  }
}
