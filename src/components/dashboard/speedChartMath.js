/**
 * Pure geometry helpers for the speed sparkline.
 *
 * Split out of SpeedChart.jsx so the path maths can be unit-tested with plain
 * node, matching the other pure util modules in this project.
 */

export const PADDING = { top: 6, right: 8, bottom: 4, left: 34 }
export const HEIGHT = 200
export const TICKS = 4

/**
 * Derive the y-scale and gridline values for a set of series.
 * @param {number[]} downloads
 * @param {number[]} uploads
 * @returns {{ dl: number[], ul: number[], max: number, ticks: number[] }}
 */
export function scaleFor(downloads, uploads) {
  const dl = (downloads || []).map(v => Number(v) || 0)
  const ul = (uploads || []).map(v => Number(v) || 0)
  // Headroom so the peak is not flush with the ceiling.
  const top = Math.max(0, ...dl, ...ul) + 0.5
  return {
    dl,
    ul,
    max: top,
    ticks: Array.from({ length: TICKS + 1 }, (_, i) => (top / TICKS) * i)
  }
}

/**
 * Build an SVG path for a series.
 *
 * @param {number[]} values
 * @param {number} width container width in px
 * @param {number} max value mapped to the top of the plot area
 * @returns {string} SVG path data, or '' when there is nothing to draw
 */
export function buildPath(values, width, max) {
  if (!values || values.length === 0 || !(width > 0)) return ''
  const innerW = Math.max(width - PADDING.left - PADDING.right, 1)
  const innerH = Math.max(HEIGHT - PADDING.top - PADDING.bottom, 1)
  const step = values.length > 1 ? innerW / (values.length - 1) : 0

  return values
    .map((v, i) => {
      const x = PADDING.left + i * step
      // A flat series would divide by zero; park it on the baseline instead.
      const y = PADDING.top + innerH - (max > 0 ? (v / max) * innerH : 0)
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`
    })
    .join(' ')
}
