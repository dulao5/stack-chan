const JAPAN_OFFSET_MS = 9 * 60 * 60 * 1000
const WEEKDAYS = '日月火水木金土'
// The clock starts at an early date and is set from the network.
const EARLIEST = Date.UTC(2026, 0, 1)

/**
 * Describes the date and time in Japan, whatever time zone the robot is set to.
 * @param {number} now - Milliseconds since 1970 in UTC.
 * @returns {string | undefined} Undefined while the clock is not set.
 */
export function describeJapanTime(now) {
  if (!(now >= EARLIEST)) return undefined
  const date = new Date(now + JAPAN_OFFSET_MS)
  const day = `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日`
  return `${day} ${WEEKDAYS[date.getUTCDay()]}曜日 ${date.getUTCHours()}時${date.getUTCMinutes()}分`
}
