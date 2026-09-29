/**
 * BEP 15 UDP tracker scraping for live swarm counts.
 *
 * Public torrent indexes (Apibay) report seeders/leechers from a cached
 * snapshot that can be years stale, so those numbers routinely disagree with
 * the real swarm. Scraping the trackers themselves is the only way to show
 * accurate counts: the UDP tracker protocol returns per-torrent seed, leech
 * and completed counts at request time.
 *
 * The wire-format helpers (encode/decode) are pure and dependency-free so they
 * can be unit-tested with plain node; the socket layer is injectable so tests
 * never touch the network.
 *
 * Protocol (BEP 15):
 *   connect request : connection_id(8)=0x41727101980, action=0, transaction_id(4)
 *   connect response: action=0, transaction_id(4), connection_id(8)
 *   scrape request  : connection_id(8), action=2, transaction_id(4), info_hash(20)*
 *   scrape response : action=2, transaction_id(4), [seeders(4), completed(4),
 *                     leechers(4)]*   (per requested hash, in order)
 */

import dgram from 'node:dgram'
import crypto from 'node:crypto'

export const UDP_PROTOCOL_ID = 0x41727101980n
export const ACTION_CONNECT = 0
export const ACTION_SCRAPE = 2
const HASH_BYTES = 20
const HEADER_BYTES = 16

/**
 * Build a BEP 15 request packet.
 * @param {number} action ACTION_CONNECT or ACTION_SCRAPE
 * @param {bigint} connectionId protocol id for connect, or the id returned by the tracker
 * @param {Buffer} payload concatenated 20-byte info hashes (empty for connect)
 * @param {Buffer} [transactionId] 4 random bytes; injectable for deterministic tests
 * @returns {Buffer}
 */
export function encodeRequest(action, connectionId, payload, transactionId) {
  const tid = transactionId || crypto.randomBytes(4)
  const buf = Buffer.alloc(HEADER_BYTES + payload.length)
  buf.writeBigUInt64BE(connectionId, 0)
  buf.writeUInt32BE(action, 8)
  tid.copy(buf, 12)
  payload.copy(buf, HEADER_BYTES)
  return buf
}

/**
 * Read a BEP 15 response header.
 * @param {Buffer} msg
 * @returns {{ action: number, transactionId: number, connectionId: bigint } | null}
 */
export function decodeResponseHeader(msg) {
  if (!Buffer.isBuffer(msg) || msg.length < 16) return null
  return {
    action: msg.readUInt32BE(0),
    transactionId: msg.readUInt32BE(4),
    connectionId: msg.readBigUInt64BE(8)
  }
}

/**
 * Decode a scrape response body into per-hash swarm counts.
 * Counts are 32-bit signed on the wire; negative values are protocol errors.
 * @param {Buffer} msg full response packet
 * @param {number} expected number of info hashes that were requested
 * @returns {Array<{ seeders: number, completed: number, leechers: number }>}
 */
export function decodeScrapeCounts(msg, expected) {
  const out = []
  if (!Buffer.isBuffer(msg)) return out
  const total = Math.min(expected, Math.floor((msg.length - 8) / 12))
  for (let i = 0; i < total; i++) {
    const o = 8 + i * 12
    const seeders = msg.readInt32BE(o)
    const completed = msg.readInt32BE(o + 4)
    const leechers = msg.readInt32BE(o + 8)
    // A negative count signals a protocol error for this hash; treat as unusable.
    if (seeders < 0 || leechers < 0 || completed < 0) continue
    out.push({ seeders, completed, leechers })
  }
  return out
}

/**
 * Parse a tracker URL into a scrape target. Only udp:// trackers speak BEP 15.
 * @param {string} url e.g. "udp://tracker.example.org:1337/announce"
 * @returns {{ host: string, port: number } | null}
 */
export function parseTrackerUrl(url) {
  const m = String(url || '').match(/^udp:\/\/([^/:]+):(\d+)/i)
  if (!m) return null
  const port = Number(m[2])
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null
  return { host: m[1], port }
}

/**
 * Scrape one tracker for a batch of info hashes over a single UDP socket.
 *
 * @param {{host: string, port: number}} target
 * @param {string[]} hashes 40-char hex info hashes
 * @param {object} [opts]
 * @param {number} [opts.timeout=4000] per-step timeout in ms
 * @param {Function} [opts.createSocket] socket factory, injectable for tests
 * @returns {Promise<Array<{seeders:number,completed:number,leechers:number}>|null>}
 *   counts in the same order as `hashes`, or null when the tracker did not answer.
 */
export function scrapeTracker(target, hashes, opts = {}) {
  const { timeout = 4000, createSocket = dgram.createSocket } = opts
  const valid = (hashes || []).filter(h => /^[0-9a-fA-F]{40}$/.test(h))
  if (!target || valid.length === 0) return Promise.resolve(null)

  const payload = Buffer.concat(valid.map(h => Buffer.from(h, 'hex')))

  return new Promise(resolve => {
    let sock
    try {
      sock = createSocket('udp4')
    } catch {
      return resolve(null)
    }

    let settled = false
    let connectReq = null
    let scrapeReq = null

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { sock.close() } catch { /* already closed */ }
      resolve(result)
    }

    const timer = setTimeout(() => finish(null), timeout)

    sock.on('error', () => finish(null))

    sock.on('message', (msg) => {
      const header = decodeResponseHeader(msg)
      if (!header) return

      // Step 1 reply -> reuse its connection_id for the scrape.
      if (header.action === ACTION_CONNECT && connectReq &&
        header.transactionId === connectReq.readUInt32BE(12)) {
        if (scrapeReq) return
        scrapeReq = encodeRequest(ACTION_SCRAPE, header.connectionId, payload)
        try {
          sock.send(scrapeReq, 0, scrapeReq.length, target.port, target.host)
        } catch {
          finish(null)
        }
        return
      }

      // Step 2 reply -> real swarm counts.
      if (header.action === ACTION_SCRAPE && scrapeReq &&
        header.transactionId === scrapeReq.readUInt32BE(12)) {
        const counts = decodeScrapeCounts(msg, valid.length)
        finish(counts.length ? counts : null)
      }
    })

    connectReq = encodeRequest(ACTION_CONNECT, UDP_PROTOCOL_ID, Buffer.alloc(0))
    try {
      sock.send(connectReq, 0, connectReq.length, target.port, target.host)
    } catch {
      finish(null)
    }
  })
}

/**
 * Scrape several trackers concurrently and merge into one count per hash.
 *
 * Trackers disagree (they sample at different times and some under-report), so
 * the maximum seeders / maximum leechers across responding trackers is the most
 * useful figure for deciding whether a torrent is actually alive.
 *
 * @param {string[]} trackerUrls
 * @param {string[]} hashes
 * @param {object} [opts]
 * @param {Function} [opts.scrape] scrape implementation, injectable for tests
 * @returns {Promise<Map<string, {seeders:number, completed:number, leechers:number, sources:number}>>}
 */
export async function scrapeSwarm(trackerUrls, hashes, opts = {}) {
  const { scrape = scrapeTracker, ...scrapeOpts } = opts
  const valid = (hashes || []).filter(h => /^[0-9a-fA-F]{40}$/.test(h))
  const merged = new Map()
  if (valid.length === 0) return merged

  const targets = (trackerUrls || [])
    .map(parseTrackerUrl)
    .filter(Boolean)
    .slice(0, 8)

  if (targets.length === 0) return merged

  const results = await Promise.all(
    targets.map(t => scrape(t, valid, scrapeOpts).catch(() => null))
  )

  results.forEach(counts => {
    if (!counts) return
    counts.forEach((c, idx) => {
      const hash = valid[idx]
      if (!hash || !c) return
      const key = hash.toLowerCase()
      const prev = merged.get(key)
      if (!prev) {
        merged.set(key, { seeders: c.seeders, completed: c.completed, leechers: c.leechers, sources: 1 })
      } else {
        prev.seeders = Math.max(prev.seeders, c.seeders)
        prev.leechers = Math.max(prev.leechers, c.leechers)
        prev.completed = Math.max(prev.completed, c.completed)
        prev.sources += 1
      }
    })
  })

  return merged
}

