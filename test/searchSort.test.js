import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { SORT_KEYS, classifySwarm, sortResults } from '../electron/utils/searchSort.js'

const rows = () => ([
  { name: 'Beta', seeders: 5, leechers: 20, size: 300 },
  { name: 'Alpha', seeders: 50, leechers: 2, size: 100 },
  { name: 'Gamma', seeders: 1, leechers: 7, size: 200 }
])

describe('sortResults', () => {
  it('sorts by seeders descending by default', () => {
    assert.deepEqual(sortResults(rows()).map(r => r.name), ['Alpha', 'Beta', 'Gamma'])
  })

  it('sorts by seeders ascending', () => {
    assert.deepEqual(sortResults(rows(), 'seeders', 'asc').map(r => r.name), ['Gamma', 'Beta', 'Alpha'])
  })

  it('sorts by leechers in both directions', () => {
    assert.deepEqual(sortResults(rows(), 'leechers', 'desc').map(r => r.name), ['Beta', 'Gamma', 'Alpha'])
    assert.deepEqual(sortResults(rows(), 'leechers', 'asc').map(r => r.name), ['Alpha', 'Gamma', 'Beta'])
  })

  it('sorts by size', () => {
    assert.deepEqual(sortResults(rows(), 'size', 'asc').map(r => r.name), ['Alpha', 'Gamma', 'Beta'])
  })

  it('sorts by name naturally, ignoring case', () => {
    assert.deepEqual(sortResults(rows(), 'name', 'asc').map(r => r.name), ['Alpha', 'Beta', 'Gamma'])
  })

  it('breaks seeders ties by name so the order is stable', () => {
    const tied = [
      { name: 'Zeta', seeders: 5, leechers: 0, size: 0 },
      { name: 'Alpha', seeders: 5, leechers: 0, size: 0 }
    ]
    assert.deepEqual(sortResults(tied, 'seeders', 'desc').map(r => r.name), ['Alpha', 'Zeta'])
  })

  it('breaks non-seeders ties by seeders descending', () => {
    const tied = [
      { name: 'A', seeders: 1, leechers: 5, size: 10 },
      { name: 'B', seeders: 9, leechers: 5, size: 10 }
    ]
    assert.deepEqual(sortResults(tied, 'leechers', 'desc').map(r => r.name), ['B', 'A'])
  })

  it('does not mutate the input array', () => {
    const input = rows()
    const before = input.map(r => r.name)
    sortResults(input, 'leechers', 'asc')
    assert.deepEqual(input.map(r => r.name), before)
  })

  it('falls back to seeders for an unknown key', () => {
    assert.deepEqual(sortResults(rows(), 'bogus', 'desc').map(r => r.name), ['Alpha', 'Beta', 'Gamma'])
  })

  it('tolerates missing and malformed values', () => {
    const messy = [{ name: 'x' }, { name: 'y', seeders: '3', leechers: null, size: undefined }]
    assert.equal(sortResults(messy).length, 2)
    assert.equal(sortResults(null).length, 0)
  })

  it('exposes the supported sort keys', () => {
    assert.deepEqual(SORT_KEYS, ['seeders', 'leechers', 'size', 'name'])
  })
})

describe('classifySwarm', () => {
  it('marks a zero-seeder torrent dead regardless of liveness', () => {
    assert.equal(classifySwarm({ seeders: 0, leechers: 9 }), 'dead')
    assert.equal(classifySwarm({ seeders: 0, leechers: 9 }, true), 'dead')
  })

  it('rates a well-seeded live swarm healthy', () => {
    assert.equal(classifySwarm({ seeders: 25, leechers: 4 }, true), 'healthy')
  })

  it('rates a thinly-seeded live swarm weak', () => {
    assert.equal(classifySwarm({ seeders: 2, leechers: 4 }, true), 'weak')
  })

  it('does not claim healthy on cached counts alone', () => {
    assert.equal(classifySwarm({ seeders: 25, leechers: 4 }, false), 'fair')
  })
})
