import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { buildPath, scaleFor } from '../src/components/dashboard/speedChartMath.js'

describe('scaleFor', () => {
  it('adds headroom so the peak is not flush with the ceiling', () => {
    const s = scaleFor([1, 5, 3], [0, 2])
    assert.equal(s.max, 5.5)
  })

  it('returns usable ticks from zero to the max', () => {
    const s = scaleFor([0, 4], [0])
    assert.equal(s.ticks.length, 5)
    assert.equal(s.ticks[0], 0)
    assert.equal(s.ticks[s.ticks.length - 1], s.max)
  })

  it('handles an empty series without dividing by zero', () => {
    const s = scaleFor([], [])
    assert.ok(isFinite(s.max))
    assert.equal(s.max, 0.5)
  })

  it('coerces garbage values to zero', () => {
    const s = scaleFor([NaN, undefined, 'x'], [null])
    assert.ok(isFinite(s.max))
  })
})

describe('buildPath', () => {
  it('emits a moveto followed by linetos', () => {
    const d = buildPath([1, 2, 3], 300, 5)
    assert.match(d, /^M[\d.]+,[\d.]+( L[\d.]+,[\d.]+){2}$/)
  })

  it('returns an empty string for no data or no width', () => {
    assert.equal(buildPath([], 300, 5), '')
    assert.equal(buildPath([1, 2], 0, 5), '')
  })

  it('never produces NaN when the max is zero', () => {
    const d = buildPath([0, 0, 0], 300, 0)
    assert.doesNotMatch(d, /NaN/)
  })

  it('keeps a single point on one line', () => {
    assert.match(buildPath([4], 300, 5), /^M[\d.]+,[\d.]+$/)
  })
})
