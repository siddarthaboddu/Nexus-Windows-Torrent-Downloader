import React, { useMemo, useRef, useState, useEffect } from 'react'
import { formatSpeed } from '../../utils/format'
import { PADDING, HEIGHT, buildPath, scaleFor } from './speedChartMath'

/**
 * Compact two-series area sparkline.
 *
 * This replaced recharts for one job: drawing ~25 speed samples with a gradient
 * fill and a hover readout. recharts is ~380 kB minified and pulls in the d3
 * shape/scale stack, which is most of what made the renderer bundle large. The
 * chart is a handful of SVG paths, so it is drawn directly here instead.
 *
 * A ResizeObserver drives the width because the chart lives in a flex/grid cell
 * with no intrinsic size; SVG cannot be made responsive with width="100%" alone
 * without distorting stroke widths and text.
 *
 * The path/scale maths lives in ./speedChartMath.js so it can be unit-tested.
 */

const SpeedChart = ({ data = [] }) => {
  const wrapRef = useRef(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    // Fall back to window resize where ResizeObserver is unavailable.
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const innerW = Math.max(width - PADDING.left - PADDING.right, 1)
  const innerH = Math.max(HEIGHT - PADDING.top - PADDING.bottom, 1)
  const baseline = PADDING.top + innerH

  const { dl, ul, max, ticks } = useMemo(
    () => scaleFor(
      data.map(d => d.download),
      data.map(d => d.upload)
    ),
    [data]
  )

  const dlPath = buildPath(dl, width, max)
  const ulPath = buildPath(ul, width, max)
  const areaPath = dlPath
    ? `${dlPath} L${(PADDING.left + innerW).toFixed(2)},${baseline} L${PADDING.left},${baseline} Z`
    : ''

  const handleMove = (e) => {
    if (data.length === 0 || width === 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientX - rect.left - PADDING.left) / innerW
    const idx = Math.round(ratio * (data.length - 1))
    if (idx >= 0 && idx < data.length) setHover(idx)
  }

  const point = hover !== null ? data[hover] : null
  // x of the hovered sample, used to draw the vertical guide line.
  const hoverX = point
    ? PADDING.left + (data.length > 1 ? (hover / (data.length - 1)) * innerW : 0)
    : 0

  return (
    <div ref={wrapRef} className="w-full h-full relative">
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          onMouseMove={handleMove}
          onMouseLeave={() => setHover(null)}
          className="block overflow-visible"
        >
          <defs>
            <linearGradient id="speedFillDl" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
            </linearGradient>
          </defs>

          {/* Horizontal grid + y labels */}
          {ticks.map((t, i) => {
            const y = PADDING.top + innerH - (max > 0 ? (t / max) * innerH : 0)
            return (
              <g key={i}>
                <line
                  x1={PADDING.left}
                  x2={width - PADDING.right}
                  y1={y}
                  y2={y}
                  stroke="hsl(var(--muted-foreground))"
                  strokeOpacity={0.12}
                  strokeDasharray="3 3"
                />
                <text
                  x={PADDING.left - 6}
                  y={y + 3}
                  textAnchor="end"
                  fontSize={10}
                  fill="hsl(var(--muted-foreground))"
                >
                  {t.toFixed(1)}
                </text>
              </g>
            )
          })}

          {areaPath && <path d={areaPath} fill="url(#speedFillDl)" />}
          {ulPath && <path d={ulPath} fill="none" stroke="#3b82f6" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {dlPath && <path d={dlPath} fill="none" stroke="#10b981" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}

          {point && (
            <line
              x1={hoverX}
              x2={hoverX}
              y1={PADDING.top}
              y2={baseline}
              stroke="hsl(var(--muted-foreground))"
              strokeOpacity={0.4}
            />
          )}
        </svg>
      )}

      {point && (
        <div className="absolute top-0 right-0 text-[11px] bg-popover border border-border rounded-lg px-2 py-1 shadow-lg pointer-events-none">
          <div className="text-muted-foreground">{point.time}</div>
          <div className="text-emerald-500">
            Download {formatSpeed((Number(point.download) || 0) * 1024 * 1024)}
          </div>
          <div className="text-blue-500">
            Upload {formatSpeed((Number(point.upload) || 0) * 1024 * 1024)}
          </div>
        </div>
      )}
    </div>
  )
}

export default SpeedChart

