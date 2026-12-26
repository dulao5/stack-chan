const HOST = 'api.openai.com'
const ANSWER_MODEL = 'gpt-6-luna'
const LISTENING_MODEL = 'gpt-transcribe'
const SPEECH_MODEL = 'gpt-4o-mini-tts'
const SPEECH_VOICE = 'marin'
const SPEECH_STYLE =
  '小さな女の子のお友だちのロボットとして、明るくかわいい声で話してください。一音一音はっきり、少しゆっくり発音してください。'
const MAX_OUTPUT_TOKENS = 300
// Room for a structured answer and for the thinking before it.
const MAX_FORMATTED_TOKENS = 2000
const SAMPLE_RATE = 16000
const WAV_HEADER_BYTES = 44
const BOUNDARY = 'touch-play-speech-boundary'

function writeWavHeader(bytes, length) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, WAV_HEADER_BYTES)
  const tag = (at, name) => {
    for (let i = 0; i < name.length; i += 1) bytes[at + i] = name.charCodeAt(i)
  }
  tag(0, 'RIFF')
  view.setUint32(4, 36 + length, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, SAMPLE_RATE, true)
  view.setUint32(28, SAMPLE_RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, length, true)
}

const field = (name, value) => `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`

/**
 * Listens and answers over one HTTPS connection that stays open between questions.
 * Each new connection takes about two seconds on the robot.
 * @param {object} options - Dependencies.
 * @param {string} options.apiKey - OpenAI API key.
 * @param {() => string} options.instructions - Character of the robot, and what it knows at the time of each answer.
 * @param {(host: string) => any} options.connect - Opens a reusable HTTPS connection.
 * @param {(text: string) => Uint8Array} options.encode - UTF-8 encoder.
 * @param {(bytes: Uint8Array) => string} options.decode - UTF-8 decoder.
 */
export function createOpenAI({ apiKey, instructions, connect, encode, decode }) {
  let connection

  const warm = () => {
    if (!connection || connection.closed) connection = connect(HOST)
    return connection
  }

  const parse = (bytes) => {
    try {
      return JSON.parse(decode(bytes))
    } catch {}
  }

  /** Sends a request, reconnecting once when the server has dropped the idle connection. */
  async function send(path, type, body, signal, read = parse) {
    const abort = () => connection?.close()
    signal.addEventListener('abort', abort)
    try {
      for (let attempt = 0; ; attempt += 1) {
        if (signal.aborted) throw new Error('cancelled')
        const reused = connection !== undefined && !connection.closed && connection.used
        let response
        try {
          response = await warm().request(path, { type, body, headers: [['Authorization', `Bearer ${apiKey}`]] })
        } catch (error) {
          if (signal.aborted || !reused || attempt > 0) throw error
          connection.close()
          continue
        }
        const result = response.status === 200 ? read(response.body) : undefined
        if (result) return result
        const code = parse(response.body)?.error?.code
        throw new Error(`OpenAI HTTP ${response.status}${code ? ` ${code}` : ''}`)
      }
    } finally {
      signal.removeEventListener('abort', abort)
    }
  }

  return {
    warm,
    /**
     * Prepares storage in which recorded speech can be uploaded without copying it.
     * @param {number} capacity - Bytes of 16 kHz mono 16-bit PCM.
     */
    createSpeech(capacity) {
      const head = encode(
        `${field('model', LISTENING_MODEL)}${field('languages[]', 'ja')}--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="speech.wav"\r\nContent-Type: audio/wav\r\n\r\n`,
      )
      const tail = encode(`\r\n--${BOUNDARY}--\r\n`)
      const start = head.length + WAV_HEADER_BYTES
      // Speech is kept outside the script heap.
      const bytes = new Uint8Array(new SharedArrayBuffer(start + capacity + tail.length))
      bytes.set(head)
      let used = 0
      return {
        get length() {
          return used
        },
        /** @param {Uint8Array} samples - Recorded PCM. Audio beyond the capacity is dropped. */
        append(samples) {
          const size = Math.min(samples.length, capacity - used)
          bytes.set(size === samples.length ? samples : samples.subarray(0, size), start + used)
          used += size
        },
        /** Returns the request body. */
        finish() {
          writeWavHeader(bytes.subarray(head.length), used)
          bytes.set(tail, start + used)
          return bytes.subarray(0, start + used + tail.length)
        },
      }
    },
    async transcribe(speech, signal) {
      const type = `multipart/form-data; boundary=${BOUNDARY}`
      return (await send('/v1/audio/transcriptions', type, speech.finish(), signal)).text ?? ''
    },
    async answer(messages, signal) {
      const body = {
        model: ANSWER_MODEL,
        store: false,
        reasoning: { effort: 'none' },
        max_output_tokens: MAX_OUTPUT_TOKENS,
        instructions: instructions(),
        input: messages.map(({ role, text }) => ({ role, content: text })),
      }
      const response = await send('/v1/responses', 'application/json', encode(JSON.stringify(body)), signal)
      const message = response.output?.find((item) => item.type === 'message')
      const text = (message?.content ?? []).map((part) => part.text ?? part.refusal ?? '').join('')
      if (!text) throw new Error('OpenAI returned no answer')
      return text
    },
    /**
     * Asks for an answer in a fixed JSON format, apart from any conversation.
     * @param {object} task - What to ask.
     * @param {string} task.instructions - How to answer.
     * @param {string} task.input - What to answer.
     * @param {object} task.format - JSON schema format of the Responses API.
     * @param {string} [task.effort] - How long the model may think.
     * @returns {Promise<string>} JSON text, or an empty string when the model did not answer.
     */
    async fill({ instructions: how, input, format, effort = 'none' }, signal) {
      const body = {
        model: ANSWER_MODEL,
        store: false,
        reasoning: { effort },
        max_output_tokens: MAX_FORMATTED_TOKENS,
        instructions: how,
        input: [{ role: 'user', content: input }],
        text: { format },
      }
      const response = await send('/v1/responses', 'application/json', encode(JSON.stringify(body)), signal)
      const message = response.output?.find((item) => item.type === 'message')
      return (message?.content ?? []).map((part) => part.text ?? '').join('')
    },
    /** Resolves to 24 kHz mono 16-bit PCM. */
    async synthesize(text, signal) {
      const body = {
        model: SPEECH_MODEL,
        voice: SPEECH_VOICE,
        input: text,
        instructions: SPEECH_STYLE,
        response_format: 'pcm',
      }
      const whole = (bytes) => bytes.subarray(0, bytes.length & ~1)
      return send('/v1/audio/speech', 'application/json', encode(JSON.stringify(body)), signal, whole)
    },
  }
}
