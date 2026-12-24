const REPLY_TIMEOUT_MS = 45000
const WATCH_INTERVAL_MS = 200
const REMEMBERED_TURNS = 4

/**
 * Runs one spoken exchange at a time: record while held, transcribe, think, and speak.
 * @param {object} options - Dependencies.
 * @param {(turn: {released: Promise<unknown>, signal: any, onListening(): void}) => Promise<any>} options.record - Records speech and releases the microphone. Resolves to undefined when nothing was recorded.
 * @param {(speech: any, signal: any) => Promise<string>} options.transcribe - Converts speech to text.
 * @param {(messages: {role: string, text: string}[], signal: any) => Promise<string>} options.answer - Creates a reply.
 * @param {(text: string, turn: {signal: any, volume?: number, onStart(): void, onLevel(level: number): void}) => Promise<void>} options.speak - Speaks a reply to its end.
 * @param {() => {signal: any, abort(reason?: unknown): void, dispose(): void}} options.createScope - Creates a cancellation scope.
 * @param {{set(callback: () => void, delay: number): any, repeat(callback: () => void, delay: number): any, clear(handle: any): void}} options.timer - Timer functions.
 */
export function createTalk({ record, transcribe, answer, speak, createScope, timer }) {
  /** @type {{role: string, text: string}[][]} */
  const memory = []

  return {
    /**
     * @param {object} turn - Callbacks for this exchange.
     * @param {Promise<unknown>} turn.released - Settles when the child lets go.
     * @param {() => boolean} turn.isInterrupted - Reports whether to give up early.
     * @param {() => void} turn.onListening - Recording has started.
     * @param {() => void} turn.onThinking - Recording has ended.
     * @param {() => void} turn.onAnswer - Speech is about to start.
     * @param {(level: number) => void} turn.onVoice - Output loudness from 0 to 1, or 0 when silent.
     * @param {number} [turn.volume] - Output volume from 0 to 1.
     * @returns {Promise<'answered' | 'silent' | 'interrupted'>}
     */
    async exchange({ released, isInterrupted, onListening, onThinking, onAnswer, onVoice, volume }) {
      const scope = createScope()
      const { signal } = scope
      let interrupted = false
      const watch = timer.repeat(() => {
        if (interrupted || !isInterrupted()) return
        interrupted = true
        scope.abort(new Error('interrupted'))
      }, WATCH_INTERVAL_MS)
      let deadline
      try {
        const speech = await record({ released, signal, onListening })
        if (interrupted) return 'interrupted'
        if (!speech) return 'silent'
        onThinking()
        deadline = timer.set(() => scope.abort(new Error('reply timed out')), REPLY_TIMEOUT_MS)
        const heard = (await transcribe(speech, signal)).trim()
        if (!heard) return 'silent'
        const question = { role: 'user', text: heard }
        const reply = await answer([...memory.flat(), question], signal)
        await speak(reply, { signal, volume, onStart: onAnswer, onLevel: onVoice })
        memory.push([question, { role: 'assistant', text: reply }])
        if (memory.length > REMEMBERED_TURNS) memory.shift()
        return 'answered'
      } catch (error) {
        if (interrupted) return 'interrupted'
        throw signal.aborted && signal.reason instanceof Error ? signal.reason : error
      } finally {
        timer.clear(watch)
        if (deadline) timer.clear(deadline)
        onVoice(0)
        scope.dispose()
      }
    },
  }
}
