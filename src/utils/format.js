/**
 * Shared display formatters.
 *
 * These lived as near-identical private copies in nine components, which had
 * already drifted into five different behaviours (different unit ladders,
 * different zero handling, different time formats). Centralising them keeps the
 * UI consistent and makes the edge cases testable in one place.
 *
 * Pure module with no dependencies so it can be unit-tested with plain node.
 */

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB']
const SHORT_UNITS = ['B', 'KB', 'MB', 'GB', 'TB']

/**
 * Human readable byte size, e.g. 1536 -> "1.5 KB".
 *
 * @param {number} bytes
 * @param {number} [decimals=2] fraction digits, clamped at 0
 * @param {string[]} [units=UNITS] unit ladder, for callers that cap the range
 * @returns {string} e.g. "1.5 KB", or "0 B" for empty/zero/invalid input
 */
export function formatBytes(bytes, decimals = 2, units = UNITS) {
  if (!+bytes) return '0 B'
  const k = 1024
  const dm = decimals < 0 ? 0 : decimals
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1)
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${units[i]}`
}

/**
 * Transfer rate with a trailing "/s", e.g. 1048576 -> "1 MB/s".
 * @param {number} bytes
 * @param {number} [decimals=1]
 * @returns {string}
 */
export function formatSpeed(bytes, decimals = 1) {
  return `${formatBytes(bytes, decimals, SHORT_UNITS)}/s`
}

/**
 * Estimated time remaining, coarse-grained like "2d 4h" / "13m 5s".
 *
 * @param {number} seconds
 * @param {string} [placeholder='∞'] shown when the ETA is unknown
 * @returns {string}
 */
export function formatEta(seconds, placeholder = '∞') {
  if (!seconds || seconds === Infinity || !isFinite(seconds) || isNaN(seconds)) return placeholder
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)

  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

/**
 * Media clock for playback positions, e.g. 3725 -> "1:02:05", 65 -> "1:05".
 * @param {number} seconds
 * @returns {string}
 */
export function formatClock(seconds) {
  if (isNaN(seconds) || seconds < 0) return '00:00'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  const pad = n => (n < 10 ? `0${n}` : `${n}`)
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

/**
 * Share ratio, e.g. 1.234 -> "1.23".
 * @param {number} ratio
 * @returns {string}
 */
export function formatRatio(ratio) {
  const r = Number(ratio)
  if (!isFinite(r) || r <= 0) return '0.00'
  return r.toFixed(2)
}
