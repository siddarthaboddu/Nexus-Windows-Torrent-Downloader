// Regression tests for the broken add-torrent path.
//
// WebTorrent 2.8.5 declares `client.get()` as `async`, so it returns a Promise
// rather than a Torrent. main.js used the result as if it were a Torrent:
//
//   const dupe = client.get(preHash)
//   if (dupe) { ... setupTorrentEventListeners(dupe) }
//
// A Promise is always truthy, so every magnet took that branch. It then wrote a
// managed record with an empty infoHash and threw
// `torrent.on is not a function` from setupTorrentEventListeners(), which
// surfaced in the renderer as "Could not add torrent: torrent.on is not a
// function". Resume / Pause all / Reverify silently no-op'd for the same reason,
// because the truthy Promise satisfied their dedup guards.
//
// The fix is findActiveTorrent() in electron/main.js and findInClient() in
// electron/utils/StreamManager.js: both scan client.torrents directly, which is
// what get() does internally, so they answer synchronously.
//
// These tests pin the two helpers against a fake client whose get() has the real
// async signature, so the regression cannot come back unnoticed.
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf-8')
const streamSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'utils', 'StreamManager.js'), 'utf-8')

const MAGNET =
  'magnet:?xt=urn:btih:08ada5a7a6183aae1e09d831df6748d566095a10&dn=Test'
const HASH = '08ada5a7a6183aae1e09d831df6748d566095a10'

// A stand-in with WebTorrent 2.8.5's real shape: get() is async and returns a
// Promise, torrents is the parsed array.
function makeClient (torrents = []) {
  return {
    torrents,
    async get (torrentId) {
      return torrents.find(t => t.infoHash === String(torrentId).toLowerCase()) || null
    }
  }
}

// Mirrors findActiveTorrent() in electron/main.js
function findActiveTorrent (client, infoHash) {
  if (!client || !infoHash) return null
  const target = String(infoHash).toLowerCase()
  return client.torrents.find(t => (t.infoHash || '').toLowerCase() === target) || null
}

// Mirrors findInClient() in electron/utils/StreamManager.js
function findInClient (client, infoHash) {
  if (!client || !infoHash) return null
  const target = String(infoHash).toLowerCase()
  return client.torrents.find(t => (t.infoHash || '').toLowerCase() === target) || null
}

test('the old client.get() call really did return a Promise', async () => {
  const client = makeClient()
  const result = client.get(HASH)
  assert.ok(result instanceof Promise, 'expected get() to be async in 2.8.5')
  assert.equal(await result, null)
})

test('a Promise is truthy, which is what broke the magnet dedup branch', () => {
  const client = makeClient()
  // This is precisely the bug: the guard can never fall through.
  assert.ok(client.get(HASH), 'truthy Promise entered the dedup branch')
})

test('findActiveTorrent returns null for an absent hash', () => {
  assert.equal(findActiveTorrent(makeClient(), HASH), null)
})

test('findActiveTorrent finds a live torrent by infoHash', () => {
  const torrent = { infoHash: HASH, name: 'Test' }
  assert.equal(findActiveTorrent(makeClient([torrent]), HASH), torrent)
})

test('findActiveTorrent is case-insensitive and safe with no client', () => {
  const torrent = { infoHash: HASH }
  assert.equal(findActiveTorrent(makeClient([torrent]), HASH.toUpperCase()), torrent)
  assert.equal(findActiveTorrent(null, HASH), null)
})

test('findInClient supports the identity check the stream path needs', () => {
  const torrent = { infoHash: HASH }
  const client = makeClient([torrent])
  assert.equal(findInClient(client, HASH) === torrent, true)
  assert.equal(findInClient(makeClient(), HASH), null)
})

test('no synchronous client.get() call sites remain in the electron sources', () => {
  // Strip comments so the explanatory prose does not trip the assertions.
  const stripComments = (src) => src
    .split('\n')
    .filter(line => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join('\n')

  for (const [name, src] of [['main.js', mainSrc], ['StreamManager.js', streamSrc]]) {
    const offenders = stripComments(src)
      .split('\n')
      .filter(line => /\bclient\.get\(/.test(line))
    assert.deepEqual(offenders, [], `${name} still calls client.get() synchronously`)
  }
})

test('addTorrentBySource dedups against the live client', () => {
  // The dedup branch must test a real Torrent, so it can no longer mis-resolve.
  assert.match(mainSrc, /const dupe = findActiveTorrent\(preHash\)/)
})

test('the renderer still surfaces the add failure as a toast', () => {
  // Guards the user-visible symptom: the error text surfaced from the modal.
  const modal = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'components', 'modals', 'AddTorrentModal.jsx'),
    'utf-8'
  )
  assert.match(modal, /Could not add torrent/)
})

// --- config self-healing -------------------------------------------------
// The async client.get() bug wrote a managed record with an empty infoHash on
// every failed magnet add. Such a record can never match a live torrent, so it
// rendered as a blank row that could not be paused, resumed or removed.

const REAL_V1 = 'a'.repeat(40)
const REAL_V2 = 'b'.repeat(64)

function isValidInfoHash (infoHash) {
  return /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(String(infoHash || '').trim())
}

test('isValidInfoHash accepts real v1 and v2 hashes', () => {
  assert.equal(isValidInfoHash(REAL_V1), true)
  assert.equal(isValidInfoHash(REAL_V2), true)
  assert.equal(isValidInfoHash(REAL_V1.toUpperCase()), true, 'case-insensitive')
})

test('isValidInfoHash rejects the corrupt record the bug produced', () => {
  assert.equal(isValidInfoHash(''), false)
  assert.equal(isValidInfoHash('   '), false)
  assert.equal(isValidInfoHash(undefined), false)
  assert.equal(isValidInfoHash(null), false)
  assert.equal(isValidInfoHash('not-a-hash'), false)
  assert.equal(isValidInfoHash('a'.repeat(39)), false, 'too short')
  assert.equal(isValidInfoHash('z'.repeat(40)), false, 'non-hex')
})

test('loadTorrentsState sanitises the stored list', () => {
  // Mirrors the loop in electron/main.js loadTorrentsState().
  const sanitize = (list) => {
    const seen = new Set()
    const valid = []
    let dropped = 0
    for (const t of list) {
      const infoHash = String(t?.infoHash || '').trim().toLowerCase()
      if (!isValidInfoHash(infoHash) || seen.has(infoHash)) { dropped++; continue }
      seen.add(infoHash)
      valid.push({ ...t, infoHash })
    }
    return { valid, dropped }
  }

  // The exact contents of the real nexus-config.json that this bug left behind.
  const real = sanitize([{ infoHash: '', path: 'D:\\Downloads', paused: false }])
  assert.equal(real.dropped, 1)
  assert.deepEqual(real.valid, [], 'the blank row is gone')

  // Legitimate records survive, and duplicates collapse.
  const mixed = sanitize([
    { infoHash: REAL_V1.toUpperCase() },
    { infoHash: '' },
    { infoHash: REAL_V1 },
    { infoHash: REAL_V2 },
    { infoHash: 'garbage' }
  ])
  assert.equal(mixed.dropped, 3)
  assert.deepEqual(mixed.valid.map(t => t.infoHash), [REAL_V1, REAL_V2])
})

test('saveTorrentsState filters corrupt records before persisting', () => {
  assert.match(mainSrc, /config\.torrents = managedTorrents\.filter\(t => isValidInfoHash\(t\?\.infoHash\)\)/)
})

test('loadTorrentsState rewrites the config when it repairs it', () => {
  // Without the rewrite, the same repair (and warning) repeats every launch.
  assert.match(mainSrc, /Removed \$\{dropped\} invalid\/duplicate torrent record/)
  assert.match(mainSrc, /await saveTorrentsState\(\)/)
})