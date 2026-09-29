import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatBytes,
  formatClock,
  formatEta,
  formatRatio,
  formatSpeed
} from '../src/utils/format.js'

describe('formatBytes', () => {
  it('formats each binary unit', () => {
    assert.equal(formatBytes(0), '0 B')
    assert.equal(formatBytes(512), '512 B')
    assert.equal(formatBytes(1024), '1 KB')
    assert.equal(formatBytes(1536), '1.5 KB')
    assert.equal(formatBytes(1024 ** 3), '1 GB')
    assert.equal(formatBytes(1024 ** 4), '1 TB')
  })

  it('treats empty, zero and invalid input as 0 B', () => {
    assert.equal(formatBytes(null), '0 B')
    assert.equal(formatBytes(undefined), '0 B')
    assert.equal(formatBytes(0), '0 B')
    assert.equal(formatBytes('not a number'), '0 B')
  })

  it('honours the decimals argument and clamps negatives to zero', () => {
    assert.equal(formatBytes(1536, 0), '2 KB')
    assert.equal(formatBytes(1550, 1), '1.5 KB')
    assert.equal(formatBytes(1550, 3), '1.514 KB')
    assert.equal(formatBytes(1550, -1), '2 KB')
  })

  it('clamps to the last unit instead of running off the end of the ladder', () => {
    // 1 YB is the top of the default ladder; anything larger must not be undefined.
    const huge = 1024 ** 9
    assert.match(formatBytes(huge), /YB$/)
  })

  it('caps the range when given a shorter unit ladder', () => {
    // 1 PB is past the top of a B..TB ladder, so it stays in TB rather than
    // indexing past the end and rendering "undefined".
    assert.equal(formatBytes(1024 ** 5, 1, ['B', 'KB', 'MB', 'GB', 'TB']), '1024 TB')
  })
})

describe('formatSpeed', () => {
  it('appends a per-second suffix', () => {
    assert.equal(formatSpeed(1024 * 1024), '1 MB/s')
    assert.equal(formatSpeed(0), '0 B/s')
  })
})

describe('formatEta', () => {
  it('picks the largest two useful units', () => {
    assert.equal(formatEta(90000), '1d 1h')
    assert.equal(formatEta(3700), '1h 1m')
    assert.equal(formatEta(95), '1m 35s')
    assert.equal(formatEta(9), '9s')
  })

  it('shows a placeholder for unknown ETAs', () => {
    assert.equal(formatEta(Infinity), '∞')
    assert.equal(formatEta(0), '∞')
    assert.equal(formatEta(null), '∞')
    assert.equal(formatEta(NaN), '∞')
  })

  it('accepts a custom placeholder', () => {
    assert.equal(formatEta(Infinity, '--'), '--')
  })
})

describe('formatClock', () => {
  it('zero-pads minutes and seconds', () => {
    assert.equal(formatClock(65), '01:05')
    assert.equal(formatClock(600), '10:00')
  })

  it('adds an hours field only when needed', () => {
    assert.equal(formatClock(3725), '1:02:05')
    assert.equal(formatClock(3600), '1:00:00')
  })

  it('guards against bad input', () => {
    assert.equal(formatClock(-1), '00:00')
    assert.equal(formatClock(NaN), '00:00')
  })
})

describe('formatRatio', () => {
  it('rounds to two decimals', () => {
    assert.equal(formatRatio(1.234), '1.23')
    assert.equal(formatRatio(10), '10.00')
  })

  it('guards against non-finite and non-positive values', () => {
    assert.equal(formatRatio(Infinity), '0.00')
    assert.equal(formatRatio(-1), '0.00')
    assert.equal(formatRatio(undefined), '0.00')
  })
})
