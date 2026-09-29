import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import {
  ACTION_CONNECT,
  ACTION_SCRAPE,
  UDP_PROTOCOL_ID,
  decodeResponseHeader,
  decodeScrapeCounts,
  encodeRequest,
  parseTrackerUrl,
  scrapeSwarm,
  scrapeTracker
} from '../electron/utils/trackerScrape.js'

const HASH_A = '2c6b6858d61da9543d4231a71db4b1c9264b0685'
const HASH_B = 'a'.repeat(40)

// Minimal fake UDP socket: records sends and lets a test push replies back.
class FakeSocket extends EventEmitter {
  constructor() {
    super()
    this.sent = []
    this.closed = false
  }
  send(buf, offset, length, port, host) {
    this.sent.push({ buf, port, host })
  }
  close() {
    this.closed = true
  }
  lastRequest() {
    return this.sent[this.sent.length - 1]
  }
}

describe('encodeRequest', () => {
  it('encodes a connect request with the protocol id and action 0', () => {
    const tid = Buffer.from([1, 2, 3, 4])
    const buf = encodeRequest(ACTION_CONNECT, UDP_PROTOCOL_ID, Buffer.alloc(0), tid)
    assert.equal(buf.length, 16)
    assert.equal(buf.readBigUInt64BE(0), UDP_PROTOCOL_ID)
    assert.equal(buf.readUInt32BE(8), ACTION_CONNECT)
    assert.deepEqual(buf.subarray(12, 16), tid)
  })

  it('appends 20-byte hashes after the header for a scrape', () => {
    const payload = Buffer.concat([Buffer.from(HASH_A, 'hex'), Buffer.from(HASH_B, 'hex')])
    const buf = encodeRequest(ACTION_SCRAPE, 123n, payload, Buffer.from([9, 9, 9, 9]))
    assert.equal(buf.length, 16 + 40)
    assert.equal(buf.readUInt32BE(8), ACTION_SCRAPE)
    assert.equal(buf.readBigUInt64BE(0), 123n)
    assert.equal(buf.subarray(16, 36).toString('hex'), HASH_A)
    assert.equal(buf.subarray(36, 56).toString('hex'), HASH_B)
  })
})

describe('decodeResponseHeader', () => {
  it('reads action, transaction id and connection id', () => {
    const buf = Buffer.alloc(16)
    buf.writeUInt32BE(ACTION_CONNECT, 0)
    buf.writeUInt32BE(0xdeadbeef, 4)
    buf.writeBigUInt64BE(0x1122334455667788n, 8)
    const h = decodeResponseHeader(buf)
    assert.equal(h.action, ACTION_CONNECT)
    assert.equal(h.transactionId, 0xdeadbeef)
    assert.equal(h.connectionId, 0x1122334455667788n)
  })

  it('returns null for a short packet', () => {
    assert.equal(decodeResponseHeader(Buffer.alloc(8)), null)
    assert.equal(decodeResponseHeader(null), null)
  })
})

describe('decodeScrapeCounts', () => {
  it('decodes one triple per requested hash in order', () => {
    const buf = Buffer.alloc(8 + 24)
    buf.writeUInt32BE(ACTION_SCRAPE, 0)
    buf.writeInt32BE(10, 8)     // seeders hash A
    buf.writeInt32BE(99, 12)    // completed hash A
    buf.writeInt32BE(2, 16)     // leechers hash A
    buf.writeInt32BE(7, 20)     // seeders hash B
    buf.writeInt32BE(50, 24)    // completed hash B
    buf.writeInt32BE(0, 28)     // leechers hash B

    assert.deepEqual(decodeScrapeCounts(buf, 2), [
      { seeders: 10, completed: 99, leechers: 2 },
      { seeders: 7, completed: 50, leechers: 0 }
    ])
  })

  it('never returns more triples than were requested', () => {
    const buf = Buffer.alloc(8 + 24)
    buf.writeInt32BE(1, 8)
    buf.writeInt32BE(1, 12)
    buf.writeInt32BE(1, 16)
    assert.equal(decodeScrapeCounts(buf, 1).length, 1)

describe('parseTrackerUrl', () => {
  it('parses a udp tracker announce url', () => {
    assert.deepEqual(parseTrackerUrl('udp://tracker.example.org:1337/announce'),
      { host: 'tracker.example.org', port: 1337 })
  })

  it('rejects non-udp and malformed urls', () => {
    assert.equal(parseTrackerUrl('https://tracker.example.org:1337/announce'), null)
    assert.equal(parseTrackerUrl('udp://tracker.example.org/announce'), null)
    assert.equal(parseTrackerUrl('udp://tracker.example.org:0/announce'), null)
    assert.equal(parseTrackerUrl(null), null)
  })
})

describe('scrapeTracker', () => {
  const opts = sock => ({ createSocket: () => sock, timeout: 500 })

  it('completes the connect then scrape handshake', async () => {
    const sock = new FakeSocket()
    const p = scrapeTracker({ host: 'tr', port: 1337 }, [HASH_A], opts(sock))

    const connectReq = sock.sent[0].buf
    assert.equal(connectReq.readUInt32BE(8), ACTION_CONNECT)

    // Reply to connect with a fresh connection id.
    const connReply = Buffer.alloc(16)
    connReply.writeUInt32BE(ACTION_CONNECT, 0)
    connectReq.copy(connReply, 4, 12, 16)
    connReply.writeBigUInt64BE(0xabc123n, 8)
    sock.emit('message', connReply)

    // It must now have sent a scrape reusing that connection id.
    await new Promise(r => setImmediate(r))
    const scrapeReq = sock.lastRequest().buf
    assert.equal(scrapeReq.readUInt32BE(8), ACTION_SCRAPE)
    assert.equal(scrapeReq.readBigUInt64BE(0), 0xabc123n)

    const scrapeReply = Buffer.alloc(8 + 12)
    scrapeReply.writeUInt32BE(ACTION_SCRAPE, 0)
    scrapeReq.copy(scrapeReply, 4, 12, 16)
    scrapeReply.writeInt32BE(5, 8)
    scrapeReply.writeInt32BE(42, 12)
    scrapeReply.writeInt32BE(3, 16)
    sock.emit('message', scrapeReply)

    assert.deepEqual(await p, [{ seeders: 5, completed: 42, leechers: 3 }])
    assert.equal(sock.closed, true)
  })

  it('resolves null when the tracker never answers', async () => {
    const sock = new FakeSocket()
    assert.equal(await scrapeTracker({ host: 'tr', port: 1337 }, [HASH_A], opts(sock)), null)
  })

  it('resolves null on a socket error', async () => {
    const sock = new FakeSocket()
    const p = scrapeTracker({ host: 'tr', port: 1337 }, [HASH_A], opts(sock))
    sock.emit('error', new Error('ECONNREFUSED'))
    assert.equal(await p, null)
  })

  it('rejects invalid hashes without touching the network', async () => {
    const sock = new FakeSocket()
    assert.equal(await scrapeTracker({ host: 'tr', port: 1337 }, ['not-a-hash'], opts(sock)), null)
    assert.equal(sock.sent.length, 0)
  })
})

describe('scrapeSwarm', () => {
  it('returns an empty map when there are no usable trackers', async () => {
    assert.equal((await scrapeSwarm([], [HASH_A])).size, 0)
    assert.equal((await scrapeSwarm(['udp://a:1337/announce'], ['bad'])).size, 0)
  })

  it('merges trackers by taking the max per hash and counts sources', async () => {
    // Tracker A under-reports, tracker B over-reports. The merge must keep the
    // larger figure from whichever tracker answered, not average or sum them.
    const byHost = {
      'a.example': [{ seeders: 8, completed: 8, leechers: 1 }],
      'b.example': [{ seeders: 42, completed: 389, leechers: 3 }]
    }
    const fakeScrape = async (target) => byHost[target.host] || null

    const merged = await scrapeSwarm(
      ['udp://a.example:1337/announce', 'udp://b.example:1337/announce'],
      [HASH_A],
      { scrape: fakeScrape }
    )

    assert.equal(merged.size, 1)
    const row = merged.get(HASH_A)
    assert.equal(row.seeders, 42)
    assert.equal(row.leechers, 3)
    assert.equal(row.completed, 389)
    assert.equal(row.sources, 2)
  })

  it('ignores trackers that did not answer', async () => {
    const fakeScrape = async (target) =>
      target.host === 'good.example'
        ? [{ seeders: 4, completed: 4, leechers: 0 }]
        : null

    const merged = await scrapeSwarm(
      ['udp://dead.example:1337/announce', 'udp://good.example:1337/announce'],
      [HASH_A],
      { scrape: fakeScrape }
    )
    assert.equal(merged.get(HASH_A).seeders, 4)
    assert.equal(merged.get(HASH_A).sources, 1)
  })

  it('survives a scraper that throws', async () => {
    const fakeScrape = async () => { throw new Error('boom') }
    const merged = await scrapeSwarm(['udp://a.example:1337/announce'], [HASH_A], { scrape: fakeScrape })
    assert.equal(merged.size, 0)
  })
})

  })

  it('drops a negative count as a protocol error', () => {
    const buf = Buffer.alloc(8 + 12)
    buf.writeInt32BE(-1, 8)
    buf.writeInt32BE(0, 12)
    buf.writeInt32BE(0, 16)
    assert.deepEqual(decodeScrapeCounts(buf, 1), [])
  })
})
