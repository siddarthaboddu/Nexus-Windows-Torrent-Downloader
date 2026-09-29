/**
 * Sorting and swarm-health helpers for torrent search results.
 *
 * Pure module with no dependencies so it can be unit-tested with plain node.
 * The renderer imports these directly for instant re-ordering; the main
 * process uses classifySwarm when it stamps live tracker counts onto rows.
 */

export const SORT_KEYS = ['seeders', 'leechers', 'size', 'name']

/**
 * Classify a swarm into a health band used for the row badge.
 *
 * `live` marks rows whose counts came from an actual tracker scrape. Cached
 * index counts are still useful for ranking, but they are not proof that the
 * swarm exists right now, so they are labelled separately.
 *
 * @param {{seeders:number, leechers:number}} row
 * @param {boolean} [isLive] true when counts were scraped from trackers
 * @returns {'dead'|'weak'|'fair'|'healthy'}
 */
export function classifySwarm(row, isLive = false) {
  const seeds = Number(row?.seeders) || 0

  if (seeds === 0) return 'dead'
  if (!isLive) return 'fair'
  if (seeds >= 10) return 'healthy'
  if (seeds >= 3) return 'fair'
  return 'weak'
}

/**
 * Sort search rows without mutating the input.
 *
 * Ties fall through to seeders (desc) then name so the order is stable and
 * reproducible across renders.
 *
 * @param {Array<object>} rows
 * @param {'seeders'|'leechers'|'size'|'name'} [key='seeders']
 * @param {'asc'|'desc'} [dir='desc']
 * @returns {Array<object>} new sorted array
 */
export function sortResults(rows, key = 'seeders', dir = 'desc') {
  const list = Array.isArray(rows) ? [...rows] : []
  const sortKey = SORT_KEYS.includes(key) ? key : 'seeders'
  const sign = dir === 'asc' ? 1 : -1

  return list.sort((a, b) => {
    let cmp = 0
    if (sortKey === 'name') {
      cmp = String(a?.name || '').localeCompare(String(b?.name || ''), undefined, { numeric: true, sensitivity: 'base' })
    } else {
      const av = Number(a?.[sortKey]) || 0
      const bv = Number(b?.[sortKey]) || 0
      cmp = av - bv
    }

    if (cmp !== 0) return cmp * sign
    if (sortKey !== 'seeders') {
      const as = Number(a?.seeders) || 0
      const bs = Number(b?.seeders) || 0
      if (as !== bs) return bs - as
    }
    return String(a?.name || '').localeCompare(String(b?.name || ''), undefined, { numeric: true, sensitivity: 'base' })
  })
}
