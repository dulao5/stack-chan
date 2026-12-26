// Host API motion events report shakes and falls, not the angle that a game needs, and the bus takes
// only one connection to the sensor. So listen in on the readings of the driver that the host creates.
let latest

/** Call when the MOD is loaded, which is before the host creates its motion sensor. */
export function listenToTilt() {
  const device = globalThis.device
  const Sensor = device?.sensor?.IMU
  if (!Sensor) return
  class Listened {
    #sensor
    constructor(options) {
      this.#sensor = new Sensor(options)
    }
    configure(options) {
      this.#sensor.configure?.(options)
    }
    sample() {
      const sample = this.#sensor.sample()
      if (sample.accelerometer) latest = { ...sample.accelerometer }
      return sample
    }
    close() {
      this.#sensor.close?.()
    }
  }
  try {
    // The device objects are frozen, so put a copy that differs in this one sensor in front of them.
    const sensor = Object.create(device.sensor, { IMU: { value: Listened, enumerable: true } })
    globalThis.device = Object.create(device, { sensor: { value: sensor, enumerable: true } })
  } catch (error) {
    trace(`[touch-play] no tilt sensor: ${error}\n`)
  }
}

/** The newest gravity reading. The host takes one several times a second while the MOD watches motion. */
export const readTilt = () => latest
