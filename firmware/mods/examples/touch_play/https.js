import { createClosingClient, guardSocketCallbacks } from 'realtimeConversation/http-core'
import Headers from 'headers'
import Timer from 'timer'

const TIMEOUT_MS = 15000
const MAX_BODY_BYTES = 1024 * 1024

/**
 * Opens a connection immediately. Consecutive requests reuse it, which avoids repeated TLS handshakes.
 * @param {string} host - Host name.
 */
export function connect(host) {
  const provider = globalThis.device.network.https.client
  const { socket } = provider
  let closed = false
  let client
  let used = false
  /** @type {(error?: Error) => void} */
  const idle = () => {}
  let fail = idle

  const close = () => {
    if (closed) return
    closed = true
    fail(new Error('cancelled'))
    // Leave the socket callback before closing its connection.
    Timer.set(() => client?.close())
  }

  client = createClosingClient(provider.io, {
    ...provider,
    host,
    port: 443,
    ...(socket.TCP ? { socket: { ...socket, TCP: { ...socket.TCP, io: guardSocketCallbacks(socket.TCP.io) } } } : {}),
    onError(error) {
      if (fail === idle) close()
      else fail(error ?? new Error('connection failed'))
    },
  })

  return {
    host,
    /** True once the connection can no longer be used. */
    get closed() {
      return closed
    },
    /** True once a request has been sent. */
    get used() {
      return used
    },
    /**
     * Sends one request at a time.
     * @param {string} path - Absolute path.
     * @param {{type: string, body: Uint8Array, headers?: [string, string][]}} [post] - Sends a POST request when present.
     */
    request(path, post) {
      if (closed) return Promise.reject(new Error('cancelled'))
      return new Promise((resolve, reject) => {
        // Speech is kept outside the fixed-size script heap.
        let body = new Uint8Array(new SharedArrayBuffer(4096))
        let received = 0
        let status = 0
        let sent = 0
        const timer = Timer.set(() => finish(new Error('request timed out')), TIMEOUT_MS)
        const payload = post?.body
        used = true
        function finish(error) {
          fail = idle
          Timer.clear(timer)
          if (error) {
            reject(error)
            close()
          } else resolve({ status, body: body.subarray(0, received) })
        }
        fail = finish
        const settle = (error) => {
          if (fail === finish) finish(error)
        }
        const reserve = (size) => {
          if (size > MAX_BODY_BYTES) throw new Error('response too large')
          if (size <= body.length) return
          const larger = new Uint8Array(
            new SharedArrayBuffer(Math.min(MAX_BODY_BYTES, Math.max(size, body.length * 2))),
          )
          larger.set(body.subarray(0, received))
          body = larger
        }
        try {
          client.request({
            method: payload ? 'POST' : 'GET',
            path,
            headers: new Headers(
              payload
                ? [['Content-Type', post.type], ['Content-Length', String(payload.length)], ...(post.headers ?? [])]
                : [],
            ),
            onHeaders(code, headers) {
              status = code
              try {
                reserve(Number(headers.get('content-length')) || 0)
              } catch (error) {
                settle(error)
              }
            },
            onWritable(count) {
              const size = payload ? Math.min(count, payload.length - sent) : 0
              if (!size) return
              try {
                this.write(new DataView(payload.buffer, payload.byteOffset + sent, size))
                sent += size
              } catch (error) {
                settle(error)
              }
            },
            onReadable(count) {
              if (fail !== finish) return
              try {
                reserve(received + count)
                received += this.read(body.subarray(received, received + count)) ?? 0
              } catch (error) {
                settle(error)
              }
            },
            onDone(error) {
              settle(error ?? (status ? undefined : new Error('connection closed')))
            },
          })
        } catch (error) {
          settle(error)
        }
      })
    },
    close,
  }
}
